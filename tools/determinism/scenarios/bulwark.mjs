// The Zarosian Bulwark Beast (client/encounters/bulwark/). A concept boss:
// the beast walks east down a tunnel with a wizard on its back, four ally
// NPCs hold stations around it and the player takes the fifth role.
//
// What these cover: the beast's march and its crush/magic cadence, the four
// named area attacks (Stomp's three beats, Tail Sweep, Thunder Lash, Charge),
// the allies fighting it, the wizard's shields and spellbook rotation, and
// the two endings (the tunnel breached, and both of them dead).
import { attack, command, item, meleeGear, protect, rangedGear } from "./common.mjs";

const KIND = "bulwark";
const BEAST = "bulwark-beast";
const MAGE = "bulwark-mage";

const fillRunEnergy = { encounter: KIND, type: "fill-run-energy" };
const skipToMage = { encounter: KIND, type: "skip-to-mage" };

/** Stand on the beast's front face, where the tank belongs. */
function holdTheFront(api) {
  const beast = api.npcs().find((npc) => npc.id === BEAST);
  if (!beast) return;
  const [x, y] = beast.position;
  api.act({ type: "moveTo", position: [x + 7 + 1, y + 3] });
}

export const scenarios = [
  {
    // The opening: the beast advances, the team forms up, the allies start
    // breaking it. Nothing is skipped, so this is the fight as it begins.
    name: "bulwark/opening",
    kind: KIND,
    seed: 3,
    ticks: 120,
    mechanics: { infiniteHealth: true },
    ...meleeGear,
    script(tick, api) {
      if (tick === 1) protect(api, "ProtectMelee");
      if (tick >= 2) holdTheFront(api);
      if (tick % 8 === 4) attack(api, BEAST);
    },
  },
  {
    // Phase 2 and 3: the Stomp comes in, the wizard casts, its shields fall
    // and its books rotate. Skipped straight there so the ticks are spent on
    // the mechanics rather than the walk down.
    name: "bulwark/stomp-and-wizard",
    kind: KIND,
    seed: 11,
    ticks: 200,
    mechanics: { infiniteHealth: true },
    ...meleeGear,
    script(tick, api) {
      if (tick === 1) protect(api, "ProtectMelee");
      if (tick === 2) command(api, skipToMage);
      if (tick >= 3) holdTheFront(api);
      // The beast, not the wizard: chasing the wizard means leaving the head,
      // and the tunnel is lost within the run. That punishment is its own
      // scenario (bulwark/unheld-front).
      if (tick % 8 === 4) attack(api, BEAST);
    },
  },
  {
    // Charge: the bar is filled by hand, so the bellow, the three ticks of
    // wind-up and the blow all land inside the run.
    name: "bulwark/charge",
    kind: KIND,
    seed: 7,
    ticks: 60,
    mechanics: { infiniteHealth: true },
    ...meleeGear,
    script(tick, api) {
      if (tick === 1) protect(api, "ProtectMelee");
      if (tick >= 2) holdTheFront(api);
      if (tick === 6) command(api, fillRunEnergy);
    },
  },
  {
    // Thunder Lash: the player plays a ranged role and nobody is sent to the
    // head, so the beast's punishment for an unheld front fires.
    name: "bulwark/unheld-front",
    kind: KIND,
    seed: 19,
    ticks: 90,
    mechanics: { infiniteHealth: true, bulwarkPlayerRole: "javelin" },
    ...rangedGear,
    script(tick, api) {
      if (tick === 1) protect(api, "ProtectMagic");
      if (tick % 8 === 4) attack(api, MAGE);
    },
  },,
  {
    // The whole fight, start to finish: the beast walks in, the team holds
    // it, the wizard's five shields fall and both of them die. The run ends
    // in victory, so this covers the ending as well as the mechanics.
    name: "bulwark/full-fight",
    kind: KIND,
    seed: 5,
    ticks: 1400,
    mechanics: { infiniteHealth: true },
    ...meleeGear,
    script(tick, api) {
      if (tick === 1) protect(api, "ProtectMelee");
      if (tick >= 2) holdTheFront(api);
      if (tick % 8 === 4) attack(api, BEAST);
    },
  },
];
