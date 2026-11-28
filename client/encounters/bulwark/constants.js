// The Zarosian Bulwark Beast: a concept fight, ported from a simulator built
// on the osrs-sdk (InfernoTrainer) engine. It is not an Old School RuneScape
// boss, so none of its numbers are WIKI or OBS: every one is "inferred"
// (designed and then balanced in the simulator). Only the cast is real —
// models, sequences and the monster table's stats of NPCs the trimmed cache
// already holds, because other encounters draw them.
//
// The fight: a colossal beast walks a tunnel from west to east with a
// Zarosian wizard riding it. Five roles hold it: a tank in front of its head,
// two drainers on the flanks bleeding its run energy, two ranged attackers
// pressing the wizard. The player takes one of the five; NPC allies fill the
// other four. If the beast's leading face reaches the east end, the tunnel is
// lost.

export const bulwarkKind = "bulwark";

// --- the arena -------------------------------------------------------------
// Map square 25,96 (CACHE: region 6496) is 64 x 64 tiles of one textured
// floor at one height with no map object at all — the blank square the
// sandbox's open arena uses. The tunnel is a strip of it, walled by the
// scene (arena.js); the map itself has no walls to collide with, so the
// arena is "custom" collision.
export const bulwarkMapSquare = { x: 25, y: 96 };
// inferred: 56 long and 15 across. The original was 100 x 17, which no single
// map square holds; the shape (a corridor far longer than it is wide, with
// room for a flank either side of a 7-tile beast) is what the fight needs.
export const tunnel = { minX: 4, maxX: 59, minY: 25, maxY: 39 };
export const tunnelCentreY = 32; // (25 + 39) / 2

// --- the cast --------------------------------------------------------------
// NPC type ids are CACHE; sizes are CACHE/TABLE. Each is already drawn by
// another encounter, so the trimmed cache holds its model and sequences.
export const beastNpcTypeId = 7706; // CACHE: TzKal-Zuk, the one size-7 body in the cache
export const beastSize = 7; // CACHE
export const mageNpcTypeId = 7699; // CACHE: Jal-Zek (the Inferno's mager)
export const mageSize = 4; // CACHE
export const bonesNpcTypeId = 7708; // CACHE/TABLE: Jal-MejJak (Zuk's healer), raised from the bones
export const bonesSize = 1; // CACHE

export const beastActorId = "bulwark-beast";
// Where the beast stands at the start, as the encounter places it: the west
// end of the tunnel, centred across it. The presentation needs the same tile.
export const beastStart = [tunnel.minX + 2, tunnelCentreY - Math.floor(beastSize / 2)];
export const mageActorId = "bulwark-mage";

// --- the five roles --------------------------------------------------------
// Each role is a station and a body. The player takes one; an ally NPC fills
// every other, so the team is always five strong.
export const roles = {
  tank: {
    id: "tank",
    label: "Tank",
    // CACHE: colosseum_minotaur — a heavy body that reads as the one holding the head.
    npcTypeId: 12812,
    size: 3, // CACHE
    style: "melee",
    attackSpeed: 5, // CACHE (colosseum/constants.js)
    attackRange: 1, // CACHE
    clips: { attack: 10843, heal: 10844, spawn: 10845 }, // CACHE
    station: "front",
    maxHit: 30, // inferred: a defensive setup, not a damage one
    drains: null,
  },
  whip: {
    id: "whip",
    label: "Whip drainer",
    npcTypeId: 12810, // CACHE: colosseum_jaguar_warrior
    size: 2, // CACHE
    style: "melee",
    attackSpeed: 5, // CACHE
    attackRange: 1, // CACHE
    clips: { attack: 10847, spawn: 10862 }, // CACHE
    station: "south",
    maxHit: 45, // inferred
    // The Abyssal whip's Energy Drain: 50% of special energy for 10% of the
    // target's run energy (WIKI). In real OSRS that half of the special is
    // PvP-only and does nothing to an NPC; here it works on the beast on
    // purpose, because the fight is built around draining that bar.
    drains: { kind: "whip", cost: 50, fraction: 0.1 },
  },
  torag: {
    id: "torag",
    label: "Torag drainer",
    npcTypeId: 12819, // CACHE: colosseum_shockwave_colossus
    size: 3, // CACHE
    style: "melee",
    attackSpeed: 5, // CACHE
    attackRange: 1, // CACHE
    clips: { attack: 10903 }, // CACHE
    station: "north",
    maxHit: 35, // inferred
    // Torag's Corruption: "Successful melee attacks have a 25% chance of
    // lowering the victim's run energy by 20%" (WIKI). Rolled once per landed
    // hit, not once per tick. PvP-only in real OSRS, as the whip's is.
    drains: { kind: "torag", chance: 0.25, amount: 20 },
  },
  javelin: {
    id: "javelin",
    label: "Javelin (ranged)",
    npcTypeId: 12817, // CACHE: colosseum_javelin_colossus
    size: 3, // CACHE
    style: "range",
    attackSpeed: 5, // CACHE
    attackRange: 15, // CACHE
    clips: { attack: 10892, throwHigh: 10893 }, // CACHE
    station: "northRear",
    maxHit: 48, // CACHE/SIM (colosseum/sandbox.js uses 48 for its javelin)
    drains: null,
  },
  shaman: {
    id: "shaman",
    label: "Shaman (magic)",
    npcTypeId: 12811, // CACHE: colosseum_standard_mager
    size: 1, // CACHE
    style: "magic",
    attackSpeed: 5, // CACHE
    attackRange: 10, // CACHE
    clips: { attack: 10859, spawn: 10861 }, // CACHE
    station: "southRear",
    maxHit: 28, // CACHE/SIM (colosseum/sandbox.js uses 28 for its shaman)
    drains: null,
  },
};
export const roleOrder = ["tank", "whip", "torag", "javelin", "shaman"];

// An ally stands in for a geared player, so the monster table's hitpoints for
// the body it borrows are far too few (125 for a jaguar warrior). It gets a
// player's pool and a player's sustain instead: a brew when it drops low,
// which heals a slice and cannot be drunk again for a few ticks — the pot
// delay the original simulator modelled, and the reason a team can hold a
// tunnel for ten minutes rather than two.
export const ally = {
  hitpoints: 350, // inferred: a brewed-up player's effective pool
  tankHitpoints: 450, // inferred: the one taking the head needs more
  brewAtFraction: 0.7,
  brewHeal: 55, // inferred: a Saradomin brew's heal, scaled to the pool
  brewDelayTicks: 5, // inferred: the pot delay, so healing is not instant
  brewCount: 17, // inferred: a full 28-slot inventory's worth
};

// --- the beast -------------------------------------------------------------
// All inferred: tuned in the original simulator until a five-role team could
// hold the tunnel for ten minutes or so.
export const beast = {
  hitpoints: 2700,
  attackSpeed: 6, // ticks
  attackRange: 1,
  moveEveryNTicks: 2, // one tile every two ticks
  magicEveryNAttacks: 3, // every third swing is a magic blast, so the tank can learn it
  meleeMaxHit: 34,
  magicMaxHit: 22,
  // Enrage, when the wizard dies: it swings twice as often (floored at 2).
  enragedAttackSpeedFloor: 2,
};

// --- the beast's named attacks --------------------------------------------
// STOMP: a telegraphed slam in three beats — a tick of warning, the front
// face, then both flanks two ticks later for less.
export const stomp = {
  cooldownTicks: 10,
  windupTicks: 1,
  sideDelayTicks: 2,
  frontDepth: 2, // tiles ahead of the face the slam covers
  frontDamage: 22,
  sideDamage: 8,
  fromPhase: 2,
};
// TAIL SWEEP: the full width of the tunnel behind it, on its own short timer.
export const tailSweep = { intervalTicks: 3, damage: 14, depth: 5 };
// THUNDER LASH: the penalty for leaving the head unheld. Four ticks of grace
// so that dodging a stomp does not trigger it.
export const thunderLash = { graceTicks: 4, damage: 6, intervalTicks: 2 };
// CHARGE: what a full run-energy bar buys. It bellows, waits, then slams the
// one holding the front. Damage scales linearly with the energy it spent, so
// draining the bar weakens the blow as well as delaying it.
export const charge = {
  windupTicks: 3,
  damageThroughPrayer: 90, // at a full bar, with the right protection prayer up
  unprotectedMultiplier: 1.5,
  energyPerTick: 1,
};

// --- the wizard ------------------------------------------------------------
// Phosani-style shields: each absorbs everything until it breaks, and every
// break swaps its spellbook and sets the beast off.
export const mage = {
  shieldCount: 5,
  shieldHp: 500,
  finalHp: 700,
  castEveryTicks: 4,
  castEveryTicksEnraged: 3,
  castsPerBook: 4,
  castsPerTarget: 6,
  maxHit: 40,
  // Heal Group costs it hitpoints: without that the beast could not be killed.
  beastHealFraction: 0.02,
  healSelfCost: 25,
  attackRange: 20,
};
export const spellbooks = ["standard", "ancient", "lunar", "arceuus"];
export const spellbookPhrases = {
  standard: ["The gods lend me their power!", "Witness divine wrath!"],
  ancient: ["Feel the cold of Zaros!", "The Ancients answer me!"],
  lunar: ["I sustain the beast!", "Rise, my Bulwark!"],
  arceuus: ["The dead serve me!", "Rot and decay!"],
};
// Bones and the Master Reanimation are the Arceuus book's signature, and
// keeping them to one book in four stops the tunnel filling with undead.
export const bones = {
  perThrow: 4,
  maxRaised: 3, // at once, counting those already up
  raisedHp: 60,
  raisedDamage: 7,
  lifetimeTicks: 100, // inferred: about a minute, as the original's thralls lasted
};

// --- mechanics keys (the menus' toggles) -----------------------------------
export const playerRoleKey = "bulwarkPlayerRole";
export const hardModeKey = "bulwarkHardMode";

export const skipToMageCommand = { encounter: bulwarkKind, type: "skip-to-mage" };
export const fillRunEnergyCommand = { encounter: bulwarkKind, type: "fill-run-energy" };
export const healTeamCommand = { encounter: bulwarkKind, type: "heal-team" };
