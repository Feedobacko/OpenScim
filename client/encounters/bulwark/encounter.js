// The Zarosian Bulwark Beast. See constants.js for what the fight is and
// where its numbers come from (all inferred: it is a concept boss, not an
// Old School RuneScape one).
//
// What lives here is everything that is the fight rather than one actor: the
// beast's four named area attacks, the wizard's shields and rotation, the
// team the player joins, and the two ways a run ends.
//
// Damage to the player is returned to the engine as hazards, so prayer, gear
// and the damage log all apply. Damage to the ally NPCs is dealt straight to
// them (combat.js, damageNpc) — the engine has no hazard path for an NPC.
import { getMonsterFormulaStats, getMonsterHitpoints } from "../../engine/monsterStats.js";
import { createSeededRandom } from "../../engine/random.js";
import { isNpcAlive as engineIsNpcAlive, startScriptedNpcDeath } from "../../engine/npcState.js";
import { NpcDefinitionRegistry } from "../shared/npcDefinitions.js";
import { healNpc } from "../shared/npcHelpers.js";
import { emitInfernoVisual } from "../inferno/events.js";
import {
  bulwarkKind,
  bulwarkMapSquare,
  tunnel,
  tunnelCentreY,
  beastNpcTypeId,
  beastSize,
  mageNpcTypeId,
  mageSize,
  bonesNpcTypeId,
  bonesSize,
  beastActorId,
  beastStart,
  mageActorId,
  roles,
  roleOrder,
  beast as beastTuning,
  ally as allyTuning,
  stomp as stompTuning,
  tailSweep as tailTuning,
  thunderLash as thunderTuning,
  charge as chargeTuning,
  mage as mageTuning,
  bones as bonesTuning,
  playerRoleKey,
  hardModeKey,
  skipToMageCommand,
  fillRunEnergyCommand,
  healTeamCommand,
} from "./constants.js";
import { bulwarkArenaConfig } from "./arena.js";
import { bulwarkLoadouts } from "./loadouts.js";
import {
  damageNpc,
  footprintOverlaps,
  stompFrontArea,
  stompSideAreas,
  tailArea,
  clipToTunnel,
  tilesOf,
  isEmptyArea,
  stationTile,
  isFrontHeld,
  hasBreachedTunnel,
  beastFootprint,
} from "./combat.js";
import { beastDefinition, beastDefinitionId } from "./beast.js";
import { allyDefinition, undeadDefinition } from "./allies.js";
import {
  mageDefinition,
  mageDefinitionId,
  mageTotalHp,
  shieldsRemaining,
  isFinalPhase,
  createMageState,
  castTick,
  currentBook,
  breakShield,
} from "./mage.js";

export { bulwarkKind, bulwarkMapSquare } from "./constants.js";

const ticksFromDefeatToVictory = 4;

// The engine takes a dead minion out of the world ten ticks after it falls,
// so every lookup here may come back null — the wizard's does, once it is
// killed. Guard once rather than at thirty call sites.
const isNpcAlive = (npc) => Boolean(npc) && engineIsNpcAlive(npc);
// inferred: the spot animation of a slam on a tile, as the Inferno draws its
// own ground effects.
const stompGraphicId = 1377; // CACHE: a ground-burst spot animation the cache holds

/** A telegraph: a spot animation on each tile of an area. */
function markTiles(context, area, delayCycles = 0) {
  if (isEmptyArea(area)) return;
  emitInfernoVisual(context.tickEvents, {
    animations: [],
    projectiles: [],
    graphics: tilesOf(area).map((position) => ({
      spotAnimId: stompGraphicId,
      target: { kind: "tile", position },
      height: 0,
      delayCycles,
    })),
  });
}

export class BulwarkEncounter {
  kind = bulwarkKind;

  constructor() {
    this.definitions = new NpcDefinitionRegistry([
      beastDefinition.register({
        isStomping: () => this.stompStage > 0,
        isBlockedAhead: (actor) => this.isBlockedAhead(actor),
        frontTarget: () => this.frontTarget(),
        attackSpeed: () => this.beastAttackSpeed(),
        meleeMaxHit: () => (this.hardMode ? Math.round(beastTuning.meleeMaxHit * 1.3) : beastTuning.meleeMaxHit),
      }),
      allyDefinition.register({
        getBeast: () => this.world?.getNpc(beastActorId) ?? null,
        beastId: beastActorId,
        pickEnemy: (role) => this.enemyForRole(role),
        drainRunEnergy: (drains, context) => this.drainRunEnergy(drains, context),
      }),
      mageDefinition.register({}),
      undeadDefinition.register({
        nearestTeamMember: (actor) => this.nearestTo(actor, this.teamMembers()),
        undeadMaxHit: () => bonesTuning.raisedDamage,
      }),
    ]);
    this.reset();
  }

  // --- a run -----------------------------------------------------------
  reset(seeds) {
    this.seed = seeds?.encounterSeed ?? Math.floor(Math.random() * 2 ** 32);
    this.random = createSeededRandom(this.seed);
    this.outcome = { phase: "active" };
    this.playerRole = "tank";
    this.hardMode = false;
    this.world = null;

    this.runEnergy = 0;
    this.chargeTimer = 0;
    this.chargeEnergy = 0;
    this.stompStage = 0;
    this.stompTimer = 0;
    this.stompCooldown = stompTuning.cooldownTicks;
    this.stompIncoming = false;
    this.tailCooldown = tailTuning.intervalTicks;
    this.noFrontTicks = 0;
    this.thunderCooldown = 0;
    this.beastEnraged = false;
    this.mageEnraged = false;
    this.bonePiles = [];
    this.raisedCount = 0;
    this.beastDefeated = false;
    this.mageDefeated = false;
    this.lastShields = mageTuning.shieldCount;
    this.phase = 1;
    this.speech = [];
  }

  getSeeds() {
    return { encounterSeed: this.seed };
  }

  getDefaultMechanicsConfig() {
    return { [playerRoleKey]: "tank", [hardModeKey]: false };
  }

  // The player starts on the station of the role they chose. With no
  // mechanics yet (the application asks before a run) that is the tank's.
  getDefaultPlayerStart(mechanics) {
    const role = roles[mechanics?.[playerRoleKey]] ?? roles.tank;
    return stationTile(role.station, [this.beastStartX(), this.beastStartY()]);
  }

  getIntroConfig() {
    return null;
  }

  getArenaConfig() {
    return bulwarkArenaConfig();
  }

  beastStartX() {
    return beastStart[0];
  }

  beastStartY() {
    return beastStart[1];
  }

  // --- the cast ---------------------------------------------------------
  createNpcs() {
    const start = [this.beastStartX(), this.beastStartY()];
    const npcs = [this.createBeast(start), this.createMage(start)];
    // Every role but the player's is filled by an ally, so the team is
    // always five strong whichever one the player takes.
    for (const roleId of roleOrder) {
      if (roleId === this.playerRole) continue;
      npcs.push(this.createAlly(roles[roleId], start));
    }
    return npcs;
  }

  baseActor(id, npcTypeId, size, position, role) {
    const hitpoints = getMonsterHitpoints(npcTypeId);
    return {
      id,
      kind: "npc",
      role,
      npcTypeId,
      archetypeId: `bulwark_${id}`,
      size,
      alive: true,
      position: [...position],
      previousPosition: [...position],
      facing: 0,
      history: new Map(),
      vitals: { hp: hitpoints, maxHp: hitpoints },
      formulaStats: structuredClone(getMonsterFormulaStats(npcTypeId)),
      combat: {
        attackSpeed: 4,
        attackRange: 1,
        attackStyle: "melee",
        nextActionTick: 0,
        targetId: null,
        lastAttackTick: null,
        animations: { idle: null, walk: null, run: null, attack: null, death: null },
      },
    };
  }

  createBeast(position) {
    const actor = this.baseActor(beastActorId, beastNpcTypeId, beastSize, position, "boss");
    actor.vitals = { hp: beastTuning.hitpoints, maxHp: beastTuning.hitpoints };
    actor.combat = {
      ...actor.combat,
      attackSpeed: beastTuning.attackSpeed,
      attackRange: beastTuning.attackRange,
      attackStyle: "melee",
      nextActionTick: beastTuning.attackSpeed,
      targetId: "player",
    };
    return beastDefinition.createActor(actor, { swings: 0, moveCooldown: 0 });
  }

  createMage(beastPosition) {
    const actor = this.baseActor(mageActorId, mageNpcTypeId, mageSize, this.mageSeat(beastPosition), "minion");
    actor.vitals = { hp: mageTotalHp, maxHp: mageTotalHp };
    actor.combat = { ...actor.combat, attackSpeed: mageTuning.castEveryTicks, attackRange: mageTuning.attackRange, attackStyle: "magic" };
    return mageDefinition.createActor(actor, createMageState(this.random));
  }

  createAlly(role, beastPosition) {
    const tile = stationTile(role.station, beastPosition);
    const actor = this.baseActor(`bulwark-ally-${role.id}`, role.npcTypeId, role.size, tile, "minion");
    const hp = role.id === "tank" ? allyTuning.tankHitpoints : allyTuning.hitpoints;
    actor.vitals = { hp, maxHp: hp };
    actor.combat = {
      ...actor.combat,
      attackSpeed: role.attackSpeed,
      attackRange: role.attackRange,
      attackStyle: role.style,
      nextActionTick: role.attackSpeed,
      targetId: beastActorId,
    };
    return allyDefinition.createActor(actor, {
      role: role.id,
      brews: allyTuning.brewCount,
      brewReadyTick: 0,
    });
  }

  /** Where the wizard rides: on top of the beast's back, a little off centre. */
  mageSeat(beastPosition) {
    const f = beastFootprint(beastPosition);
    return [f.minX + 2, f.minY + 2];
  }

  // --- who is who -------------------------------------------------------
  teamMembers() {
    if (!this.world) return [];
    const player = this.world.getPlayer();
    const allies = this.world.getNpcs().filter((npc) => npc.id.startsWith("bulwark-ally-") && isNpcAlive(npc));
    return player?.alive ? [player, ...allies] : allies;
  }

  allyOfRole(roleId) {
    return this.world?.getNpc(`bulwark-ally-${roleId}`) ?? null;
  }

  /** Whoever is holding the head: the tank, player or ally. */
  frontTarget() {
    if (!this.world) return null;
    const beast = this.world.getNpc(beastActorId);
    if (!beast) return null;
    const held = this.teamMembers().filter((actor) => isFrontHeld([actor], beast.position));
    if (held.length > 0) return held[0];
    // Nobody is holding it: it swings at whoever is nearest instead.
    return this.nearestTo(beast, this.teamMembers());
  }

  nearestTo(from, candidates) {
    let best = null;
    let bestDistance = Infinity;
    for (const actor of candidates) {
      if (!actor?.alive) continue;
      const d = Math.max(
        Math.abs(actor.position[0] - from.position[0]),
        Math.abs(actor.position[1] - from.position[1]),
      );
      if (d < bestDistance) {
        best = actor;
        bestDistance = d;
      }
    }
    return best;
  }

  /**
   * Whether the tile column the beast is about to step into is occupied by
   * anyone on the team. That — and only that — is what stops it: a team
   * standing beside it may as well not be there.
   */
  isBlockedAhead(beast) {
    const f = beastFootprint(beast.position);
    const ahead = clipToTunnel({ minX: f.maxX + 1, maxX: f.maxX + 1, minY: f.minY, maxY: f.maxY });
    if (isEmptyArea(ahead)) return true;
    return this.teamMembers().some((actor) => footprintOverlaps(actor, ahead));
  }

  /** The melee roles break the beast; the ranged roles press the wizard. */
  enemyForRole(role) {
    const beast = this.world?.getNpc(beastActorId);
    const mage = this.world?.getNpc(mageActorId);
    if (role.style === "melee") return isNpcAlive(beast) ? beast : null;
    if (isNpcAlive(mage)) return mage;
    return isNpcAlive(beast) ? beast : null;
  }

  beastAttackSpeed() {
    const base = beastTuning.attackSpeed;
    return this.beastEnraged ? Math.max(beastTuning.enragedAttackSpeedFloor, Math.floor(base / 2)) : base;
  }

  // --- the engine's hooks ----------------------------------------------
  getNpcDefinitions() {
    return this.definitions;
  }

  configureRunStart(mechanics) {
    this.playerRole = roles[mechanics?.[playerRoleKey]] ? mechanics[playerRoleKey] : "tank";
    this.hardMode = mechanics?.[hardModeKey] === true;
  }

  processNpcTick(npc, context) {
    this.world = context.world;
    return this.definitions.tick(npc, { ...context, random: this.random });
  }

  /**
   * Before the NPCs act: the beast's own attacks, which hit areas rather
   * than a target. The player's share is returned; the allies' is dealt
   * here, because the engine's hazards only reach the player.
   */
  resolveHazards(context) {
    this.world = context.world;
    const damages = [];
    const beast = context.world.getNpc(beastActorId);
    if (!isNpcAlive(beast) || this.outcome.phase !== "active") return damages;

    this.rideMage(context, beast);
    this.stompTick(context, beast, damages);
    this.tailSweepTick(context, beast, damages);
    this.thunderLashTick(context, beast, damages);
    this.chargeTick(context, beast, damages);
    return damages;
  }

  /** Keep the wizard on the beast's back as it walks. */
  rideMage(context, beast) {
    const mage = context.world.getNpc(mageActorId);
    if (!isNpcAlive(mage)) return;
    const seat = this.mageSeat(beast.position);
    mage.previousPosition = [...mage.position];
    mage.position = seat;
  }

  // STOMP — three beats: a tick of warning, the front face, then the flanks.
  stompTick(context, beast, damages) {
    if (this.phase < stompTuning.fromPhase && this.stompStage === 0) return;

    if (this.stompStage === 0) {
      if (this.stompCooldown > 0) {
        this.stompCooldown -= 1;
        return;
      }
      this.stompStage = 1;
      this.stompTimer = stompTuning.windupTicks;
      this.stompIncoming = true;
      markTiles(context, stompFrontArea(beast.position, stompTuning.frontDepth));
      this.say(beast.id, "STOMP!");
      return;
    }

    if (--this.stompTimer > 0) return;

    if (this.stompStage === 1) {
      // The slam itself: the whole front face, two tiles deep.
      const area = stompFrontArea(beast.position, stompTuning.frontDepth);
      markTiles(context, area);
      this.hitArea(context, area, stompTuning.frontDamage, "Stomp", damages);
      this.stompStage = 2;
      this.stompTimer = stompTuning.sideDelayTicks;
      this.stompIncoming = false;
      return;
    }

    // The shockwave down both flanks, for less.
    for (const area of stompSideAreas(beast.position)) {
      markTiles(context, area);
      this.hitArea(context, area, stompTuning.sideDamage, "Stomp (flank)", damages);
    }
    this.stompStage = 0;
    this.stompCooldown = stompTuning.cooldownTicks;
  }

  // TAIL SWEEP — the full width behind it, on its own short timer.
  tailSweepTick(context, beast, damages) {
    if (--this.tailCooldown > 0) return;
    this.tailCooldown = tailTuning.intervalTicks;
    const area = tailArea(beast.position, tailTuning.depth);
    if (isEmptyArea(area)) return;
    this.hitArea(context, area, tailTuning.damage, "Tail Sweep", damages);
  }

  // THUNDER LASH — the penalty for leaving the head unheld, after a few
  // ticks of grace so that dodging a Stomp does not set it off.
  thunderLashTick(context, beast, damages) {
    if (isFrontHeld(this.teamMembers(), beast.position)) {
      this.noFrontTicks = 0;
      return;
    }
    this.noFrontTicks += 1;
    if (this.noFrontTicks <= thunderTuning.graceTicks) return;
    if (--this.thunderCooldown > 0) return;
    this.thunderCooldown = thunderTuning.intervalTicks;
    this.say(beast.id, "The tunnel shakes!");
    for (const actor of this.teamMembers()) {
      if (actor.kind === "npc") damageNpc(actor, thunderTuning.damage, context);
      else damages.push({ baseDamage: thunderTuning.damage, attackType: "typeless", source: "Thunder Lash", playerPosition: [...actor.position] });
    }
  }

  // CHARGE — what a full run-energy bar buys. It bellows, waits three ticks,
  // then slams whoever holds the head, for damage that scales linearly with
  // the energy it spent: draining the bar weakens the blow, not just delays it.
  chargeTick(context, beast, damages) {
    this.runEnergy = Math.min(100, this.runEnergy + chargeTuning.energyPerTick);
    if (this.runEnergy >= 100 && this.chargeTimer === 0) {
      this.chargeTimer = chargeTuning.windupTicks;
      this.chargeEnergy = this.runEnergy;
      this.runEnergy = 0;
      this.say(beast.id, "CHARGE!");
      const target = this.frontTarget();
      if (target) markTiles(context, { minX: target.position[0], maxX: target.position[0], minY: target.position[1], maxY: target.position[1] });
      return;
    }
    if (this.chargeTimer === 0) return;
    if (--this.chargeTimer > 0) return;

    const target = this.frontTarget();
    if (!target) return;
    const scale = this.chargeEnergy / 100;
    const base = Math.round(chargeTuning.damageThroughPrayer * scale);
    if (target.kind === "npc") {
      // An ally has no prayer of its own: it takes the unprotected blow.
      damageNpc(target, Math.round(base * chargeTuning.unprotectedMultiplier), context);
    } else {
      // The engine applies the player's protection prayer to this; the
      // tuned 90 is what it should land for through the right one, so the
      // unprotected multiplier is left to the prayer to undo.
      damages.push({
        baseDamage: Math.round(base * chargeTuning.unprotectedMultiplier),
        attackType: "melee",
        source: "Charge",
        playerPosition: [...target.position],
      });
    }
  }

  /** Apply one area attack to everyone standing in it. */
  hitArea(context, area, damage, source, damages) {
    if (isEmptyArea(area)) return;
    for (const actor of this.teamMembers()) {
      if (!footprintOverlaps(actor, area)) continue;
      if (actor.kind === "npc") damageNpc(actor, damage, context);
      else damages.push({ baseDamage: damage, attackType: "typeless", source, playerPosition: [...actor.position] });
    }
  }

  /** Torag's Corruption and the whip's Energy Drain (see constants.js). */
  drainRunEnergy(drains, context) {
    if (drains.kind === "torag") {
      if (this.random() >= drains.chance) return;
      this.runEnergy = Math.max(0, this.runEnergy - drains.amount);
      this.say(`bulwark-ally-${roles.torag.id}`, "Corruption!");
      return;
    }
    if (drains.kind === "whip") {
      this.runEnergy = Math.max(0, this.runEnergy - this.runEnergy * drains.fraction);
    }
  }

  // --- after the player has acted ---------------------------------------
  processPostTick(context) {
    this.world = context.world;
    const damages = [];
    if (this.outcome.phase === "resolving" && context.tick >= this.outcome.completionTick) {
      this.outcome = { ...this.outcome, phase: "victory" };
      return damages;
    }
    if (this.outcome.phase !== "active") return damages;

    const beast = context.world.getNpc(beastActorId);
    const mage = context.world.getNpc(mageActorId);

    this.sweepUndead(context);
    this.updatePhase(beast);
    this.checkShields(context, mage);
    this.castMage(context, mage, damages);

    // The tunnel is lost if the beast's face reaches the east end.
    if (isNpcAlive(beast) && hasBreachedTunnel(beast.position)) {
      this.outcome = { phase: "defeat", reason: "breach" };
    }
    return damages;
  }

  /**
   * Take the undead out again. The engine leaves a dead NPC in the world
   * (where it still blocks), so an encounter that spawns its own has to
   * despawn them; they also crumble on their own after a while, so a team
   * that survives a wave is not fighting every one ever raised.
   */
  sweepUndead(context) {
    for (const npc of context.world.getNpcs()) {
      if (!npc.id.startsWith("bulwark-bones-")) continue;
      const expired = npc.state?.expiresTick !== undefined && context.tick >= npc.state.expiresTick;
      const deathPlayed = npc.death !== undefined && context.tick >= npc.death.killTick + 2;
      if (expired && isNpcAlive(npc)) startScriptedNpcDeath(npc, context.tick);
      else if (deathPlayed) context.despawnNpc(npc.id);
    }
  }

  updatePhase(beast) {
    if (!isNpcAlive(beast)) return;
    const fraction = beast.vitals.hp / beast.vitals.maxHp;
    this.phase = fraction > 0.7 ? 1 : fraction > 0.4 ? 2 : 3;
  }

  /** A shield band crossed swaps the wizard's book and sets the beast off. */
  checkShields(context, mage) {
    if (!isNpcAlive(mage)) return;
    const now = shieldsRemaining(mage.vitals.hp);
    if (now >= this.lastShields) return;
    this.lastShields = now;
    breakShield(mage.state);
    this.say(mage.id, now > 0 ? "Another ward falls!" : "I stand exposed!");
    // Every break is worth a special from the beast: bring the next stomp in.
    this.stompCooldown = 0;
  }

  castMage(context, mage, damages) {
    if (!isNpcAlive(mage) || this.phase < 2) return;
    const result = castTick(mage, { ...context, random: this.random }, {
      say: (actor, line) => this.say(actor.id, line),
      castEvery: () =>
        isFinalPhase(mage.vitals.hp) || this.mageEnraged ? mageTuning.castEveryTicksEnraged : mageTuning.castEveryTicks,
      pickTargetMode: () => this.pickTargetMode(),
      pickTarget: (mode) => this.pickTarget(mode),
      healBeast: (fraction, cost) => this.mageHealBeast(context, mage, fraction, cost),
      throwBones: () => this.throwBones(context),
      reanimate: () => this.reanimateBones(context),
    });
    if (result.npcAttacks?.length) this.pendingMageAttacks = result.npcAttacks;
  }

  pickTargetMode() {
    const modes = ["tank", "north", "south"];
    return modes[Math.floor(this.random() * modes.length)];
  }

  pickTarget(mode) {
    const team = this.teamMembers();
    if (team.length === 0) return null;
    if (mode === "tank") return this.frontTarget();
    const beast = this.world?.getNpc(beastActorId);
    if (!beast) return team[0];
    const centre = beast.position[1] + Math.floor(beastSize / 2);
    const side = team.filter((actor) => (mode === "north" ? actor.position[1] > centre : actor.position[1] < centre));
    return side.length > 0 ? side[Math.floor(this.random() * side.length)] : team[0];
  }

  mageHealBeast(context, mage, fraction, cost) {
    const beast = context.world.getNpc(beastActorId);
    if (!isNpcAlive(beast)) return;
    healNpc(beast, Math.round(beast.vitals.maxHp * fraction), context.tickEvents);
    // It pays for the heal in its own hitpoints, which is what makes
    // pressing the wizard worth doing.
    damageNpc(mage, cost, context);
  }

  // --- Arceuus: the bones and the Master Reanimation ---------------------
  throwBones(context) {
    const beast = context.world.getNpc(beastActorId);
    if (!isNpcAlive(beast)) return;
    const f = beastFootprint(beast.position);
    this.bonePiles = [];
    for (let i = 0; i < bonesTuning.perThrow; i++) {
      // Spread along the face, one per column, so the piles never stack.
      const x = Math.min(tunnel.maxX - 1, f.maxX + 2 + i * 2);
      const y = tunnel.minY + 1 + Math.floor(this.random() * (tunnel.maxY - tunnel.minY - 1));
      this.bonePiles.push([x, y]);
    }
    markTiles(context, { minX: f.maxX + 2, maxX: Math.min(tunnel.maxX - 1, f.maxX + 2 + bonesTuning.perThrow), minY: tunnel.minY, maxY: tunnel.maxY });
  }

  reanimateBones(context) {
    // The cap counts what is already standing, not just this casting: a
    // reanimation every book filled the tunnel with undead and the team never
    // got to attack anything else.
    const standing = context.world.getNpcs().filter((npc) => npc.id.startsWith("bulwark-bones-") && isNpcAlive(npc)).length;
    let raised = 0;
    for (const [x, y] of this.bonePiles) {
      if (standing + raised >= bonesTuning.maxRaised) break;
      const id = `bulwark-bones-${context.tick}-${raised}`;
      const actor = this.baseActor(id, bonesNpcTypeId, bonesSize, [x, y], "minion");
      actor.vitals = { hp: bonesTuning.raisedHp, maxHp: bonesTuning.raisedHp };
      actor.combat = { ...actor.combat, attackSpeed: 4, attackRange: 1, attackStyle: "melee", nextActionTick: context.tick + 4, targetId: "player" };
      context.spawnNpc(undeadDefinition.createActor(actor, { undead: true, expiresTick: context.tick + bonesTuning.lifetimeTicks }));
      raised += 1;
    }
    this.bonePiles = [];
    this.raisedCount += raised;
  }

  // --- endings ----------------------------------------------------------
  onNpcDefeated(defeat, context, completionOwnership) {
    if (completionOwnership !== "encounter-owned") return;
    if (defeat.npcId === mageActorId) {
      this.mageDefeated = true;
      // Mutual enrage: killing one sets the other off.
      this.beastEnraged = true;
      this.say(beastActorId, "RRRAAAGH!");
    }
    if (defeat.npcId === beastActorId) {
      this.beastDefeated = true;
      this.mageEnraged = true;
      this.say(mageActorId, "You will not leave this tunnel!");
    }
    if (this.beastDefeated && this.mageDefeated) {
      this.outcome = {
        phase: "resolving",
        decisiveTick: defeat.tick,
        completionTick: defeat.tick + ticksFromDefeatToVictory,
        primaryActorId: beastActorId,
        completionActorIds: [beastActorId, mageActorId],
      };
    }
  }

  getOutcome() {
    return this.outcome;
  }

  // --- what the interface and the scene are handed ----------------------
  getSnapshot({ world }) {
    const beast = world?.getNpc(beastActorId);
    const mage = world?.getNpc(mageActorId);
    const speech = this.speech;
    this.speech = [];
    return {
      kind: this.kind,
      state: {
        phase: this.phase,
        runEnergy: Math.round(this.runEnergy),
        shields: mage ? shieldsRemaining(mage.vitals.hp) : 0,
        shieldCount: mageTuning.shieldCount,
        finalPhase: mage ? isFinalPhase(mage.vitals.hp) : false,
        book: mage?.state ? currentBook(mage.state) : null,
        stompIncoming: this.stompIncoming,
        beastEnraged: this.beastEnraged,
        mageEnraged: this.mageEnraged,
        playerRole: this.playerRole,
        tunnelLeft: beast ? tunnel.maxX - beastFootprint(beast.position).maxX : 0,
        speech,
      },
      visuals: {},
    };
  }

  say(actorId, line) {
    this.speech.push({ actorId, line });
  }

  getNpcDamageSourceLabel(npcId) {
    if (npcId === beastActorId) return "Colossal Bulwark Beast";
    if (npcId === mageActorId) return "Zarosian Wizard";
    if (npcId.startsWith("bulwark-bones-")) return "Reanimated Bones";
    const roleId = npcId.replace("bulwark-ally-", "");
    return roles[roleId]?.label ?? "Ally";
  }

  // --- the debug actions -------------------------------------------------
  executeCommand(command, context) {
    if (command.type === skipToMageCommand.type) {
      const beast = context.world.getNpc(beastActorId);
      if (!isNpcAlive(beast)) return null;
      beast.vitals = { ...beast.vitals, hp: Math.max(1, Math.round(beast.vitals.maxHp * 0.35)) };
      return { gameEvents: [] };
    }
    if (command.type === fillRunEnergyCommand.type) {
      this.runEnergy = 100;
      return { gameEvents: [] };
    }
    if (command.type === healTeamCommand.type) {
      for (const actor of this.teamMembers()) {
        if (actor.kind === "npc") healNpc(actor, actor.vitals.maxHp, context.tickEvents);
      }
      return { gameEvents: [] };
    }
    return null;
  }
}

// The old simulator's sidebar, as this engine's menus: the role you play is
// a choice in the set-up, the beast's stat sliders are gone (they were a
// tuning panel, and the numbers are settled in constants.js now), and the
// three useful buttons stay as debug actions.
export const definition = {
  kind: bulwarkKind,
  factory: () => new BulwarkEncounter(),
  descriptor: {
    kind: bulwarkKind,
    displayName: "Zarosian Bulwark Beast",
    description:
      "A concept raid boss: a colossal beast walks a tunnel with a Zarosian wizard on its back. Five roles hold it — take one, and allies fill the rest.",
    mapSquare: bulwarkMapSquare,
    playerStart: [beastStart[0] + beastSize + 1, tunnelCentreY],
    loadsMapLocs: false,
    // The tunnel is the encounter's own geometry, not the map's: the square
    // is a blank floor and the walls are drawn by the scene (arena.js).
    collision: { mode: "custom" },
    victory: { title: "VICTORY", narrative: "THE TUNNEL HOLDS", accent: "gold" },
    isWorkInProgress: true,
    loadouts: bulwarkLoadouts,
    seo: {
      title: "Zarosian Bulwark Beast Simulator",
      description: "A concept raid boss for Old School RuneScape: hold a tunnel against a colossal beast and the wizard riding it.",
      noindex: true,
    },
  },
  controls: {
    defaultMechanicsConfig: { [playerRoleKey]: "tank", [hardModeKey]: false },
    mechanicsToggles: [
      {
        key: playerRoleKey,
        label: "Player role",
        setup: true,
        choices: roleOrder.map((id) => ({ value: id, label: roles[id].label })),
      },
      { key: hardModeKey, label: "Hard mode (the beast hits harder)", setup: true },
    ],
    debugActions: [
      { command: skipToMageCommand, label: "Skip to phase 3" },
      { command: fillRunEnergyCommand, label: "Fill the run-energy bar (Charge)" },
      { command: healTeamCommand, label: "Heal the allies" },
    ],
  },
};

// Just before the Inferno, after the fights that ship.
export const order = 90;
