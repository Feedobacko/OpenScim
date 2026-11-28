// The five roles' gear. The player takes one role and starts in its setup;
// an NPC ally covers every other. These are the setups the concept was
// designed around (the original simulator generated their stats from the
// wiki), named here by the client's own item ids.
//
// Consumable ids: Saradomin brew 6685, super restore 3024, divine super
// combat 23685 — as the other encounters' loadouts use them.
const brew = 6685;
const restore = 3024;
const combatPotion = 23685; // Divine super combat potion

// A 28-slot inventory: three swap items, a combat potion, then brews and
// restores at the 3:1 ratio they are drunk in. A long fight burns far more
// than a handful, and the original died with its bag 40 % empty.
function supplies(swaps) {
  const inventory = [...swaps, combatPotion];
  const free = 28 - inventory.length;
  const brews = Math.round(free * 0.75);
  for (let i = 0; i < brews; i++) inventory.push(brew);
  for (let i = 0; i < free - brews; i++) inventory.push(restore);
  return inventory;
}

const meleeSupplies = { equippedAmmo: null, quiverAmmo: null, runePouch: null, blowpipe: null, selectedSpell: null, spellbook: "standard" };

export const bulwarkLoadouts = {
  // Holds the head. Dinh's bulwark behind full Justiciar; the rapier and an
  // Avernic ride in the bag as the damage swap.
  tank: {
    name: "Tank (Dinh's bulwark)",
    equipment: {
      weapon: 21015, // Dinh's bulwark
      head: 22326, // Justiciar faceguard
      body: 22327, // Justiciar chestguard
      legs: 22328, // Justiciar legguards
      boots: 13239, // Primordial boots
      hands: 22981, // Ferocious gloves
      amulet: 24780, // Amulet of blood fury
      cape: 21295, // Infernal cape
    },
    inventory: supplies([22324 /* Ghrazi rapier */, 22322 /* Avernic defender */, 12018 /* Salve amulet (ei) */]),
    supplies: meleeSupplies,
  },
  // Bleeds the run-energy bar with the whip's Energy Drain special.
  whip: {
    name: "Whip drainer",
    equipment: {
      weapon: 24417, // Inquisitor's mace
      shield: 22322, // Avernic defender
      head: 22326, // Justiciar faceguard
      body: 22327, // Justiciar chestguard
      legs: 22328, // Justiciar legguards
      boots: 13239, // Primordial boots
      hands: 22981, // Ferocious gloves
      amulet: 12018, // Salve amulet (ei): the flanks meet the undead
      cape: 21295, // Infernal cape
    },
    inventory: supplies([4151 /* Abyssal whip, for the special */, 12817 /* Elysian spirit shield */, 24780 /* Amulet of blood fury */]),
    supplies: meleeSupplies,
  },
  // The full Torag set, for its Corruption.
  torag: {
    name: "Torag drainer",
    equipment: {
      weapon: 4747, // Torag's hammers
      head: 4745, // Torag's helm
      body: 4749, // Torag's platebody
      legs: 4751, // Torag's platelegs
      boots: 13239, // Primordial boots
      hands: 22981, // Ferocious gloves
      amulet: 12018, // Salve amulet (ei)
      cape: 21295, // Infernal cape
    },
    inventory: supplies([22324 /* Ghrazi rapier */, 22322 /* Avernic defender */, 24780 /* Amulet of blood fury */]),
    supplies: meleeSupplies,
  },
  // Presses the wizard from the north flank.
  javelin: {
    name: "Twisted bow (ranged)",
    equipment: {
      weapon: 20997, // Twisted bow
      head: 27235, // Masori mask (f)
      body: 27238, // Masori body (f)
      legs: 27241, // Masori chaps (f)
      boots: 13237, // Pegasian boots
      hands: 26235, // Zaryte vambraces
      amulet: 12018, // Salve amulet (ei)
      cape: 28951, // Dizana's quiver
    },
    inventory: supplies([22324 /* Ghrazi rapier */, 22322 /* Avernic defender */, 24780 /* Amulet of blood fury */]),
    supplies: { equippedAmmo: { id: 11212 /* Dragon arrow */ }, quiverAmmo: null, runePouch: null, blowpipe: null, selectedSpell: null, spellbook: "standard" },
  },
  // Presses the wizard from the south flank.
  shaman: {
    name: "Crossbow (ranged)",
    equipment: {
      weapon: 9185, // Rune crossbow
      shield: 12817, // Elysian spirit shield
      head: 27235, // Masori mask (f)
      body: 27238, // Masori body (f)
      legs: 27241, // Masori chaps (f)
      boots: 13237, // Pegasian boots
      hands: 26235, // Zaryte vambraces
      amulet: 12018, // Salve amulet (ei)
      cape: 28951, // Dizana's quiver
    },
    inventory: supplies([22324 /* Ghrazi rapier */, 22322 /* Avernic defender */, 24780 /* Amulet of blood fury */]),
    supplies: { equippedAmmo: { id: 21944 /* Ruby dragon bolts (e) */ }, quiverAmmo: null, runePouch: null, blowpipe: null, selectedSpell: null, spellbook: "standard" },
  },
};
