// The Colossal Bulwark Beast. It only ever walks east, one tile every other
// tick, and it only stops for something it can hit — or while it is mid-stomp.
// Its head swings crush and, every third swing, a magic blast, so whoever
// holds the front has to switch protection prayers instead of camping one.
//
// Everything it does besides auto-attacking (Stomp, Tail Sweep, Thunder Lash,
// Charge) belongs to the encounter, which drives them from its own tick:
// they hit areas, not one target, and they hurt the ally NPCs as well as the
// player.
import { defineNpc } from "../shared/npcDefinitions.js";
import { rollNpcAttack } from "../shared/npcAttack.js";
import { scheduleNextActionTick, faceActorToward } from "../shared/npcHelpers.js";
import { emitInfernoNpcAttack } from "../inferno/events.js";
import { beast as beastTuning, beastSize, tunnel } from "./constants.js";
import { beastFootprint, footprintOverlaps, clipToTunnel, isEmptyArea } from "./combat.js";

export const beastDefinitionId = "bulwark-beast";

/** Whether an actor is standing where the head can reach it. */
function isWithinReach(actor, beastPos, range) {
  const f = beastFootprint(beastPos);
  const reach = clipToTunnel({
    minX: f.minX - range,
    maxX: f.maxX + range,
    minY: f.minY - range,
    maxY: f.maxY + range,
  });
  return !isEmptyArea(reach) && footprintOverlaps(actor, reach);
}

export const beastDefinition = defineNpc({
  id: beastDefinitionId,

  // It walks east and nothing else — never around anybody, never back. It is
  // planted while a stomp is playing (a beast mid-slam should not be
  // strolling, and letting it walk during one handed it free ground every
  // time the tank sidestepped) and whenever it has something in reach, so it
  // stops to fight rather than shouldering past.
  move: ({ actor, config }) => {
    if (config.isStomping()) return [];
    // Blocked to the EAST and nowhere else. Standing north or south of it
    // does not slow it down — holding the ground in front of its face is the
    // whole job, and the engine will not stop it walking over anyone, so the
    // check is ours to make.
    if (config.isBlockedAhead(actor)) return [];
    if (actor.state.moveCooldown > 0) {
      actor.state.moveCooldown -= 1;
      return [];
    }
    actor.state.moveCooldown = beastTuning.moveEveryNTicks - 1;
    const [x, y] = actor.position;
    if (x + beastSize - 1 >= tunnel.maxX) return [];
    return [{ npcId: actor.id, path: [[x + 1, y]] }];
  },

  tick: ({ actor, context, config }) => {
    const idle = { environmentalDamages: [] };
    if (context.tick < actor.combat.nextActionTick) return idle;

    const target = config.frontTarget();
    if (!target || !target.alive) return idle;
    if (!isWithinReach(target, actor.position, actor.combat.attackRange)) return idle;

    // Crush and magic alternate on a fixed cadence: predictable on purpose,
    // so the prayer switch is learnable rather than a guess.
    actor.state.swings += 1;
    const isMagic = actor.state.swings % beastTuning.magicEveryNAttacks === 0;
    const plan = isMagic
      ? {
          formulaStyle: "magic",
          damageType: "magic",
          attackKind: "magic_fire",
          maxHit: beastTuning.magicMaxHit,
          impactDelayTicks: 1,
          sourceDeathPolicy: "cancel-before-impact",
        }
      : {
          formulaStyle: "melee_crush",
          damageType: "melee",
          attackKind: "melee_crush",
          maxHit: config.meleeMaxHit(),
          impactDelayTicks: 0,
          sourceDeathPolicy: "cancel-before-impact",
        };

    const attack = rollNpcAttack({ attacker: actor, target, plan, random: context.random });
    // Null only when the attacker has no formula stats: an NPC type the
    // monster table lacks. The beast's come from the table, so this is a bug.
    if (!attack) throw new TypeError(`Missing formula stats for ${actor.id}`);

    faceActorToward(actor, target);
    emitInfernoNpcAttack(context, {
      actor,
      target,
      clipId: isMagic ? "magic" : "attack",
      kind: isMagic ? "bulwark_beast_magic" : "bulwark_beast_melee",
      impactDelayTicks: plan.impactDelayTicks,
    });
    actor.combat.lastAttackTick = context.tick;
    scheduleNextActionTick(actor.combat, context.tick, config.attackSpeed());
    return { environmentalDamages: [], npcAttacks: [attack] };
  },
});

/** The style the next swing will use, so the tank's AI can pray for it. */
export const nextBeastStyle = (actor) =>
  (actor.state.swings + 1) % beastTuning.magicEveryNAttacks === 0 ? "magic" : "melee";
