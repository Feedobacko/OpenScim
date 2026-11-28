// The tunnel. Map square 25,96 is a blank floor with no map object at all,
// so the arena is "custom" collision: the walkable tiles are the strip named
// in constants.js, and the walls are drawn by the scene the way the
// sandbox's open arena draws its own (openArena.js).
import { tunnel } from "./constants.js";

const wallLocId = 44999; // CACHE: the Tombs of Amascut's sandstone wall, a straight wall (type 0)

/** The arena the engine runs on: the tunnel's tiles walkable, nothing else. */
export function bulwarkArenaConfig() {
  const { minX, maxX, minY, maxY } = tunnel;
  const walkableTiles = new Set();
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) walkableTiles.add(`${x},${y}`);
  return {
    bounds: { minX, maxX, minY, maxY, width: maxX - minX + 1, height: maxY - minY + 1 },
    collisionMap: null,
    walkableTiles,
  };
}

// A thick wall of type 0 stands on one side of its own tile — 0 west, 1
// north, 2 east, 3 south (the cache's rotations) — so each sits on the tile
// outside the tunnel, facing in, and the floor's edge stays clear.
const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const wall = (x, y, rotation) => ({
  id: `bulwark-wall-${x}-${y}-${rotation}`,
  meshId: `bulwark-wall-${x}-${y}-${rotation}`,
  materialId: "osrs-npc",
  modelMatrix: identity,
  lifecycle: { kind: "sync" },
  classification: "sceneMesh",
  data: { kind: "loc", locId: wallLocId, modelType: 0, rotation, localX: x, localY: y, level: 0, seqId: -1 },
});

const walls = (() => {
  const { minX, maxX, minY, maxY } = tunnel;
  const list = [];
  // The long sides, north and south.
  for (let x = minX; x <= maxX; x++) list.push(wall(x, maxY + 1, 3), wall(x, minY - 1, 1));
  // The two ends: the west the beast comes from, the east it must not reach.
  for (let y = minY; y <= maxY; y++) list.push(wall(minX - 1, y, 2), wall(maxX + 1, y, 0));
  return list;
})();

/** A render config's createSceneObjectController: the tunnel's walls. */
export const bulwarkSceneObjects = () => ({
  consumeEvents() {},
  update() {
    return walls;
  },
});
