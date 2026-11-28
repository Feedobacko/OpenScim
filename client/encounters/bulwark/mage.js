// The Zarosian wizard. It rides the beast — the encounter puts it back on the
// head every tick — and never moves or auto-attacks on its own: all of its
// offence is the scripted rotation below.
//
// Shields, Phosani-style. Rather than intercept every hit, the shields are
// the top of one hitpoint bar: `shieldCount` bands of `shieldHp` stacked over
// the real `finalHp`. The engine's damage then works unchanged, the health
// bar reads correctly, and a band boundary crossed is a shield broken — which
// swaps its spellbook and sets the beast off.
import { defineNpc } from "../shared/npcDefinitions.js";
import { rollNpcAttack } from "../shared/npcAttack.js";
import { faceActorToward } from "../shared/npcHelpers.js";
import { emitInfernoNpcAttack, emitInfernoVisual } from "../inferno/events.js";
import { mage as mageTuning, spellbooks, spellbookPhrases } from "./constants.js";

export const mageDefinitionId = "bulwark-mage";

export const mageTotalHp = mageTuning.shieldCount * mageTuning.shieldHp + mageTuning.finalHp;

/** How many shields are still up at a given hitpoint total. */
export const shieldsRemaining = (hp) =>
  Math.max(0, Math.ceil((hp - mageTuning.finalHp) / mageTuning.shieldHp));

/** True once every shield is down and the real bar is exposed. */
export const isFinalPhase = (hp) => hp <= mageTuning.finalHp;

// The spells each book casts, purely as the line the wizard announces. The
// damage is the same roll whichever book is open; the book decides who is
// aimed at and what else happens when it opens and closes.
const spellsOfBook = {
  standard: ["Saradomin Strike", "Claws of Guthix", "Flames of Zamorak", "Fire Surge"],
  ancient: ["Ice Barrage", "Blood Barrage", "Shadow Barrage", "Smoke Barrage"],
  lunar: ["Heal Group", "Vengeance Group", "Energy Transfer", "Stat Spy"],
  arceuus: ["Undead Grasp", "Dark Lure", "Mark of Darkness", "Master Reanimation"],
};

export const mageDefinition = defineNpc({
  id: mageDefinitionId,
  // It rides the beast; the encounter sets its position.
  move: false,
  // Its casting is driven by the encounter (castTick below), not by a turn of
  // its own, so that the book, the target and the beast's state stay in step.
  tick: () => ({ environmentalDamages: [] }),
});

/** A new wizard's own state: the book order is drawn from the run's seed. */
export function createMageState(random) {
  const order = [...spellbooks];
  // Fisher-Yates from the seeded generator: a replay repeats the order.
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return {
    bookOrder: order,
    bookIndex: 0,
    castsInBook: 0,
    castsTotal: 0,
    castCooldown: 0,
    targetMode: "tank",
    openedBook: false,
    shields: mageTuning.shieldCount,
  };
}

export const currentBook = (state) => state.bookOrder[state.bookIndex];

/**
 * One tick of the wizard's rotation. The encounter calls it and supplies the
 * hooks the book needs: who to aim at, and what the Arceuus book does when it
 * opens (bones) and closes (the Master Reanimation).
 */
export function castTick(actor, context, hooks) {
  const state = actor.state;
  const out = { npcAttacks: [] };
  if (state.castCooldown > 0) {
    state.castCooldown -= 1;
    return out;
  }

  // A fresh book: announce it and run whatever opening it has.
  if (!state.openedBook) {
    state.openedBook = true;
    const phrases = spellbookPhrases[currentBook(state)];
    hooks.say(actor, phrases[Math.floor(context.random() * phrases.length)]);
    if (currentBook(state) === "arceuus") hooks.throwBones();
    // The swap itself is the tick's action, so the book change reads.
    state.castCooldown = hooks.castEvery() - 1;
    return out;
  }

  // Re-aim every so many casts, not every cast, so a run of spells lands on
  // one part of the team and the player can react to it.
  if (state.castsTotal % mageTuning.castsPerTarget === 0) {
    state.targetMode = hooks.pickTargetMode();
  }

  const spell = spellsOfBook[currentBook(state)][state.castsInBook % mageTuning.castsPerBook];

  if (currentBook(state) === "lunar") {
    // The support book: it sustains the beast instead of attacking. Healing
    // costs it hitpoints — without that price the beast cannot be killed.
    hooks.say(actor, spell);
    hooks.healBeast(mageTuning.beastHealFraction, mageTuning.healSelfCost);
  } else {
    const target = hooks.pickTarget(state.targetMode);
    if (target) {
      faceActorToward(actor, target);
      hooks.say(actor, spell);
      const attack = rollNpcAttack({
        attacker: actor,
        target,
        plan: {
          formulaStyle: "magic",
          damageType: "magic",
          attackKind: "magic_fire",
          maxHit: mageTuning.maxHit,
          impactDelayTicks: 2,
          sourceDeathPolicy: "persist",
        },
        random: context.random,
      });
      if (attack) {
        emitInfernoNpcAttack(context, {
          actor,
          target,
          clipId: "attack",
          kind: "bulwark_mage_cast",
          impactDelayTicks: 2,
        });
        out.npcAttacks.push(attack);
      }
    }
  }

  state.castsInBook += 1;
  state.castsTotal += 1;
  state.castCooldown = hooks.castEvery() - 1;

  if (state.castsInBook >= mageTuning.castsPerBook) {
    // Closing the Arceuus book raises whatever bones are still on the floor.
    if (currentBook(state) === "arceuus") hooks.reanimate();
    advanceBook(state);
  }
  return out;
}

/** Move to the next book in the run's order. */
export function advanceBook(state) {
  state.castsInBook = 0;
  state.openedBook = false;
  state.bookIndex = (state.bookIndex + 1) % state.bookOrder.length;
}

/** A shield break: swap the book at once, whatever the count was. */
export function breakShield(state) {
  advanceBook(state);
}

/** The wizard's swap flourish, for the scene. */
export function emitSwapVisual(actor, context) {
  emitInfernoVisual(context.tickEvents, {
    animations: [{ actorId: actor.id, clipId: "attack", delayCycles: 0 }],
    projectiles: [],
    graphics: [],
  });
}
