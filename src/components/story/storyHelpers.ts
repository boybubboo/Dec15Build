import type {
  AudioClipMeta,
  CustomAssetMeta,
  CustomMotionPreset,
  EntityKind,
  LevelEntity,
  MotionActorTarget,
  StorySceneItem,
  StorySceneKeyframe,
} from '../../types/maker';

export type StoryAssetPreviewTarget =
  | {
      kind: 'character';
      id: string;
      name: string;
      subtitle: string;
      actorTarget: MotionActorTarget;
    }
  | {
      kind: 'object';
      id: string;
      name: string;
      subtitle: string;
      customAssetId?: string;
      entityKind?: EntityKind;
      styleTint?: string;
      assetMeta?: CustomAssetMeta;
    }
  | {
      kind: 'audio';
      id: string;
      name: string;
      subtitle: string;
      audioClip: AudioClipMeta;
    };

export function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function evaluateItemTransformAtTime(
  item: StorySceneItem,
  timeNorm: number
): {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
} {
  const kfs = item.keyframes;
  if (!kfs || kfs.length === 0) {
    return {
      position: item.position,
      rotationDeg: item.rotationDeg,
      scale: item.scale,
    };
  }
  if (kfs.length === 1) {
    return {
      position: kfs[0].position,
      rotationDeg: kfs[0].rotationDeg,
      scale: kfs[0].scale,
    };
  }

  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  const t = clampNum(timeNorm, 0, 1);

  if (t <= sorted[0].time) {
    return {
      position: sorted[0].position,
      rotationDeg: sorted[0].rotationDeg,
      scale: sorted[0].scale,
    };
  }
  const last = sorted[sorted.length - 1];
  if (t >= last.time) {
    return {
      position: last.position,
      rotationDeg: last.rotationDeg,
      scale: last.scale,
    };
  }

  let prev: StorySceneKeyframe = sorted[0];
  let next: StorySceneKeyframe = last;
  for (let i = 0; i < sorted.length - 1; i++) {
    if (t >= sorted[i].time && t <= sorted[i + 1].time) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = Math.max(1e-5, next.time - prev.time);
  const alpha = clampNum((t - prev.time) / span, 0, 1);
  // Smoothstep for pleasing animation interpolation
  const s = alpha * alpha * (3 - 2 * alpha);

  return {
    position: [
      lerpNum(prev.position[0], next.position[0], s),
      lerpNum(prev.position[1], next.position[1], s),
      lerpNum(prev.position[2], next.position[2], s),
    ],
    rotationDeg: [
      lerpNum(prev.rotationDeg[0], next.rotationDeg[0], s),
      lerpNum(prev.rotationDeg[1], next.rotationDeg[1], s),
      lerpNum(prev.rotationDeg[2], next.rotationDeg[2], s),
    ],
    scale: [
      lerpNum(prev.scale[0], next.scale[0], s),
      lerpNum(prev.scale[1], next.scale[1], s),
      lerpNum(prev.scale[2], next.scale[2], s),
    ],
  };
}

export function buildQuickSceneObjectDefaults(): {
  id: string;
  name: string;
  subtitle: string;
  entityKind: EntityKind;
  styleTint?: string;
}[] {
  return [
    { id: 'obj_chest', name: 'Treasure Chest', subtitle: 'Interactive prop', entityKind: 'treasure' },
    { id: 'obj_tree', name: 'Storybook Tree', subtitle: 'Scenery prop', entityKind: 'scenery' },
    { id: 'obj_crate', name: 'Wooden Barrel / Crate', subtitle: 'Stage prop', entityKind: 'prop', styleTint: '#B4763E' },
    { id: 'obj_crystal', name: 'Glowing Gem / Coin', subtitle: 'Collectible prop', entityKind: 'pickup' },
    { id: 'obj_lantern', name: 'Stage Light / Torch', subtitle: 'Scene light prop', entityKind: 'light' },
    { id: 'obj_door', name: 'Archway Door', subtitle: 'Architecture prop', entityKind: 'door' },
    { id: 'obj_platform', name: 'Floating Platform', subtitle: 'Stage block', entityKind: 'platform' },
  ];
}

export function makeStoryPreviewLevelEntity(
  id: string,
  name: string,
  kind: EntityKind,
  styleTint?: string
): LevelEntity {
  return {
    id,
    kind,
    name,
    position: { x: 0, y: 0 },
    rotation: 0,
    scale: 1,
    isBoss: false,
    brain: 'Patroller',
    health: 3,
    speed: 0,
    damage: 0,
    loot: 'Coins',
    puzzleType: 'Pressure plate',
    dialogue: '',
    platformPreset: 'stoneLift',
    platformMotion: 'slide',
    platformSpeed: 1,
    platformWait: 0,
    platformRunning: false,
    conversation: [],
    notes: '',
    cards: [],
    styleTint,
  };
}

export function filterProjectPresetsForTarget(
  presets: CustomMotionPreset[] | undefined,
  slot: string
): CustomMotionPreset[] {
  if (!presets) return [];
  return presets.filter((p) => p.slot === slot);
}
