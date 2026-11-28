// What the Bulwark's own mechanics need and the engine does not give them:
// damage an encounter deals straight to an NPC (the beast's area attacks hit
// the ally NPCs, not the player alone), the footprint maths the areas are
// cut from, and the tunnel's stations.
//
// Damage to the PLAYER never comes through here: it is returned from
// resolveHazards / processPostTick as the engine expects, so prayer, gear and
// the damage log all apply to it.
import { isNpcAlive, startScriptedNpcDeath } from "../../engine/npcState.js";
import { tunnel, tunnelCentreY, beastSize } from "./constants.js";

/**
 * Hurt an NPC directly, as healNpc of shared/npcHelpers.js heals one: change
 * its vitals and show a hitsplat. Returns what it actually took.
 */
export function damageNpc(npc, amount, context, hitsplatType = "damage") {
  if (!npc || !isNpcAlive(npc) || amount <= 0) return 0;
  const dealt = Math.min(Math.trunc(amount), npc.vitals.hp);
  npc.vitals = { ...npc.vitals, hp: npc.vitals.hp - dealt };
  context.tickEvents.emit({ type: "hitsplat_spawned", targetId: npc.id, amount: dealt, hitsplatType });
  if (npc.vitals.hp <= 0) startScriptedNpcDeath(npc, context.tick);
  return dealt;
}

/** The tiles an actor stands on: its south-west position plus its size. */
export function footprintOf(actor) {
  const size = actor.size ?? 1;
  const [x, y] = actor.position;
  return { minX: x, maxX: x + size - 1, minY: y, maxY: y + size - 1 };
}

/** Whether a footprint meets a rectangle of tiles. */
export function footprintOverlaps(actor, area) {
  const f = footprintOf(actor);
  return f.minX <= area.maxX && f.maxX >= area.minX && f.minY <= area.maxY && f.maxY >= area.minY;
}

/** A rectangle clipped to the tunnel, so no area reaches through a wall. */
export function clipToTunnel(area) {
  return {
    minX: Math.max(tunnel.minX, area.minX),
    maxX: Math.min(tunnel.maxX, area.maxX),
    minY: Math.max(tunnel.minY, area.minY),
    maxY: Math.min(tunnel.maxY, area.maxY),
  };
}

export const isEmptyArea = (area) => area.minX > area.maxX || area.minY > area.maxY;

/** Every tile of a rectangle, for a telegraph. */
export function tilesOf(area) {
  const tiles = [];
  for (let x = area.minX; x <= area.maxX; x++) for (let y = area.minY; y <= area.maxY; y++) tiles.push([x, y]);
  return tiles;
}

// --- the beast's areas -----------------------------------------------------
// The beast is anchored south-west and is `beastSize` tiles square, so its
// face is the column east of it and its back the column west of it.

export const beastFootprint = (beastPos) => ({
  minX: beastPos[0],
  maxX: beastPos[0] + beastSize - 1,
  minY: beastPos[1],
  maxY: beastPos[1] + beastSize - 1,
});

/** STOMP, first beat: the whole front face, `depth` tiles deep. */
export function stompFrontArea(beastPos, depth) {
  const f = beastFootprint(beastPos);
  return clipToTunnel({ minX: f.maxX + 1, maxX: f.maxX + depth, minY: f.minY, maxY: f.maxY });
}

/** STOMP, second beat: the rows against both flanks, over the beast's length. */
export function stompSideAreas(beastPos) {
  const f = beastFootprint(beastPos);
  return [
    clipToTunnel({ minX: f.minX, maxX: f.maxX, minY: f.maxY + 1, maxY: f.maxY + 1 }),
    clipToTunnel({ minX: f.minX, maxX: f.maxX, minY: f.minY - 1, maxY: f.minY - 1 }),
  ].filter((area) => !isEmptyArea(area));
}

/** TAIL SWEEP: the full width of the tunnel, `depth` tiles behind the beast. */
export function tailArea(beastPos, depth) {
  const f = beastFootprint(beastPos);
  return clipToTunnel({ minX: f.minX - depth, maxX: f.minX - 1, minY: tunnel.minY, maxY: tunnel.maxY });
}

/** Whether the beast's face has reached the east end: the tunnel is lost. */
export const hasBreachedTunnel = (beastPos) => beastFootprint(beastPos).maxX >= tunnel.maxX;

// --- stations --------------------------------------------------------------
// Where each role stands, as the beast moves. The front is the tile the tank
// holds against the head; the flanks sit beside the body, the rear flanks
// further back where the ranged roles can see the wizard.

export function stationTile(station, beastPos) {
  const f = beastFootprint(beastPos);
  switch (station) {
    case "front":
      return [Math.min(tunnel.maxX - 1, f.maxX + 2), tunnelCentreY];
    case "north":
      return [f.minX + 1, Math.min(tunnel.maxY - 1, f.maxY + 2)];
    case "south":
      return [f.minX + 1, Math.max(tunnel.minY + 1, f.minY - 2)];
    case "northRear":
      return [Math.min(tunnel.maxX - 1, f.maxX + 4), Math.min(tunnel.maxY - 1, f.maxY + 1)];
    case "southRear":
      return [Math.min(tunnel.maxX - 1, f.maxX + 4), Math.max(tunnel.minY + 1, f.minY - 1)];
    default:
      return [f.maxX + 2, tunnelCentreY];
  }
}

/** Whether anyone is holding the head, which is what keeps Thunder Lash off. */
export function isFrontHeld(actors, beastPos) {
  const f = beastFootprint(beastPos);
  const front = clipToTunnel({ minX: f.maxX + 1, maxX: f.maxX + 2, minY: f.minY, maxY: f.maxY });
  if (isEmptyArea(front)) return false;
  return actors.some((actor) => actor && actor.alive && footprintOverlaps(actor, front));
}
