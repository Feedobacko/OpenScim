// The four NPC allies. They are ordinary NPCs on the player's side: the
// engine's NPC-on-NPC attacks are what they hit the beast and the wizard
// with, the same way the Inferno's nibblers hit its pillars.
//
// Each one holds a station rather than chasing: the tunnel is narrow, the
// beast is seven tiles wide, and a team that pursued freely piled into the
// head and died to one Stomp. The melee roles hold the flanks and the front,
// the ranged roles stand further back where they can see the wizard.
import { defineNpc } from "../shared/npcDefinitions.js";
import { rollNpcAttack } from "../shared/npcAttack.js";
import { scheduleNextActionTick, faceActorToward } from "../shared/npcHelpers.js";
import { emitInfernoNpcAttack } from "../inferno/events.js";
import { healNpc } from "../shared/npcHelpers.js";
import { roles, ally as allyTuning } from "./constants.js";
import { stationTile, footprintOf } from "./combat.js";

export const allyDefinitionId = "bulwark-ally";

const planOfStyle = {
  melee: { formulaStyle: "melee_slash", damageType: "melee", attackKind: "melee_slash", impactDelayTicks: 0 },
  range: { formulaStyle: "ranged", damageType: "range", attackKind: "range_arrow", impactDelayTicks: 2 },
  magic: { formulaStyle: "magic", damageType: "magic", attackKind: "magic_fire", impactDelayTicks: 2 },
};

/** One step of a straight walk toward a tile; [] once it is standing there. */
function stepToward(actor, tile) {
  const [x, y] = actor.position;
  const [tx, ty] = tile;
  if (x === tx && y === ty) return [];
  const nx = x + Math.sign(tx - x);
  const ny = y + Math.sign(ty - y);
  return [{ npcId: actor.id, path: [[nx, ny]] }];
}

/** Chebyshev gap between two footprints: 0 when they touch or overlap. */
function footprintGap(a, b) {
  const fa = footprintOf(a);
  const fb = footprintOf(b);
  const dx = Math.max(fa.minX - fb.maxX, fb.minX - fa.maxX, 0);
  const dy = Math.max(fa.minY - fb.maxY, fb.minY - fa.maxY, 0);
  return Math.max(dx, dy);
}

export const allyDefinition = defineNpc({
  id: allyDefinitionId,

  move: ({ actor, config }) => {
    const beast = config.getBeast();
    if (!beast) return [];
    const role = roles[actor.state.role];
    return stepToward(actor, stationTile(role.station, beast.position));
  },

  tick: ({ actor, context, config }) => {
    const idle = { environmentalDamages: [] };

    // Supplies first: a brew when it drops low, subject to the pot delay, and
    // only while it still has one. An ally that runs dry is on its own, which
    // is what turns a long fight into a race against the bag.
    if (
      actor.state.brews > 0 &&
      context.tick >= actor.state.brewReadyTick &&
      actor.vitals.hp <= actor.vitals.maxHp * allyTuning.brewAtFraction
    ) {
      healNpc(actor, allyTuning.brewHeal, context.tickEvents);
      actor.state.brews -= 1;
      actor.state.brewReadyTick = context.tick + allyTuning.brewDelayTicks;
    }

    if (context.tick < actor.combat.nextActionTick) return idle;

    const role = roles[actor.state.role];
    const target = config.pickEnemy(role);
    if (!target || !target.alive) return idle;
    if (footprintGap(actor, target) > role.attackRange) return idle;

    const plan = { ...planOfStyle[role.style], maxHit: role.maxHit, sourceDeathPolicy: "cancel-before-impact" };
    const attack = rollNpcAttack({ attacker: actor, target, plan, random: context.random });
    if (!attack) throw new TypeError(`Missing formula stats for ${actor.id}`);

    faceActorToward(actor, target);
    emitInfernoNpcAttack(context, {
      actor,
      target,
      clipId: "attack",
      kind: `bulwark_ally_${role.style}`,
      impactDelayTicks: plan.impactDelayTicks,
    });

    // The run-energy drains ride on a landed hit, as the wiki has them, not
    // on a timer. Both are PvP-only in real OSRS; see constants.js.
    if (role.drains && attack.accuracySucceeded && target.id === config.beastId) {
      config.drainRunEnergy(role.drains, context);
    }

    actor.combat.lastAttackTick = context.tick;
    scheduleNextActionTick(actor.combat, context.tick, role.attackSpeed);
    return { environmentalDamages: [], npcAttacks: [attack] };
  },
});

export const undeadDefinitionId = "bulwark-undead";

// What the Master Reanimation raises from a pile of bones. It walks at the
// nearest of the team and hits it — the healing half of the body it borrows
// is left out on purpose: this exists to pressure the team, never to top the
// beast back up.
export const undeadDefinition = defineNpc({
  id: undeadDefinitionId,

  move: ({ actor, config }) => {
    const target = config.nearestTeamMember(actor);
    if (!target) return [];
    return stepToward(actor, target.position);
  },

  tick: ({ actor, context, config }) => {
    const idle = { environmentalDamages: [] };
    if (context.tick < actor.combat.nextActionTick) return idle;
    const target = config.nearestTeamMember(actor);
    if (!target || !target.alive) return idle;
    if (footprintGap(actor, target) > actor.combat.attackRange) return idle;

    const attack = rollNpcAttack({
      attacker: actor,
      target,
      plan: {
        formulaStyle: "melee_crush",
        damageType: "melee",
        attackKind: "melee_crush",
        maxHit: config.undeadMaxHit(),
        impactDelayTicks: 0,
        sourceDeathPolicy: "cancel-before-impact",
      },
      random: context.random,
    });
    if (!attack) throw new TypeError(`Missing formula stats for ${actor.id}`);

    faceActorToward(actor, target);
    emitInfernoNpcAttack(context, { actor, target, clipId: "attack", kind: "bulwark_undead", impactDelayTicks: 0 });
    actor.combat.lastAttackTick = context.tick;
    scheduleNextActionTick(actor.combat, context.tick, actor.combat.attackSpeed);
    return { environmentalDamages: [], npcAttacks: [attack] };
  },
});
