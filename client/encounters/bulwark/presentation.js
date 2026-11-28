// What draws the Bulwark. The default scene builder does all of it: the
// blank floor of the map square, the tunnel's walls as scene objects
// (arena.js), every NPC of the simulation in the sequences named here, and
// the visual events the encounter emits.
import { buildScene } from "../shared/buildScene.js";
import {
  bulwarkKind,
  bulwarkMapSquare,
  beastNpcTypeId,
  beastActorId,
  beastSize,
  beastStart,
  mageNpcTypeId,
  bonesNpcTypeId,
  roles,
  roleOrder,
} from "./constants.js";
import { bulwarkSceneObjects } from "./arena.js";

// Sequence ids, CACHE, copied from the fight each body comes from
// (client/encounters/inferno/sandbox.js for the Inferno's, the Colosseum's
// constants for the allies') rather than imported: those modules are their
// own encounters'.
const seqs = {
  zuk: { idle: 7564, attack: 7566, death: 7562 }, // CACHE
  mager: { idle: 7609, walk: 7608, magic: 7610, melee: 7612, death: 7613 }, // CACHE
  zukHealer: { idle: 2867, attack: 2868, death: 2866 }, // CACHE
};

const renderConfig = {
  terrainMapSquare: bulwarkMapSquare,
  // The ground burst the area attacks are telegraphed with.
  spotAnimIds: [1377], // CACHE: the ranger's projectile graphic, used as a ground mark
  preloadNpcTypes: [
    // TzKal-Zuk's body is the beast: the one size-7 model the trimmed cache
    // holds. Its magic blast reuses its one attack clip.
    {
      npcTypeId: beastNpcTypeId,
      idleSeqId: seqs.zuk.idle,
      attackClips: { attack: seqs.zuk.attack, magic: seqs.zuk.attack },
      deathSeqId: seqs.zuk.death,
      bossDeathAnimationEnabled: true,
    },
    // Jal-Zek rides it as the wizard.
    {
      npcTypeId: mageNpcTypeId,
      idleSeqId: seqs.mager.idle,
      walkSeqId: seqs.mager.walk,
      attackClips: { attack: seqs.mager.magic },
      deathSeqId: seqs.mager.death,
    },
    // Jal-MejJak, raised from the bones.
    {
      npcTypeId: bonesNpcTypeId,
      idleSeqId: seqs.zukHealer.idle,
      attackClips: { attack: seqs.zukHealer.attack },
      deathSeqId: seqs.zukHealer.death,
    },
    // The four ally bodies, each with the clips its own fight gives it. A
    // Colosseum monster's "spawn" is its standing pose; where one has none,
    // its attack stands in.
    ...roleOrder.map((id) => ({
      npcTypeId: roles[id].npcTypeId,
      idleSeqId: roles[id].clips.spawn ?? roles[id].clips.attack,
      attackClips: roles[id].clips,
      deathSeqId: roles[id].clips.attack,
    })),
  ],
  // The beast is the fight's primary NPC: the scene needs where it starts and
  // how big it is to place its death, not the type id alone.
  primaryNpc: {
    actorId: beastActorId,
    npcTypeId: beastNpcTypeId,
    basePosition: [...beastStart],
    size: beastSize,
    deathSeqId: seqs.zuk.death,
  },
  bossDeathAnimationEnabled: true,
  locRender: { bounds: null, levels: [0] },
  createSceneObjectController: bulwarkSceneObjects,
};

// `rendering.js` calls this with the base scene class: a presentation cannot
// import it, because the scene classes live in a bundle.
export const presentation = (BaseScene) => ({
  kind: bulwarkKind,
  renderConfig,
  sceneBuilder: (context) => buildScene(BaseScene, renderConfig, context),
  // Down the tunnel from the east, where the team stands.
  defaultCamera: { yaw: 270, pitch: -50, zoom: 520 },
  presentation: {
    title: "Zarosian Bulwark Beast",
    tagline: "Hold the tunnel",
    blurb:
      "A concept raid boss. A colossal beast walks east with a Zarosian wizard on its back; five roles hold it, and if its face reaches the far end the tunnel is lost.",
  },
});
