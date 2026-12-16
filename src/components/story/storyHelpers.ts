import type {
  AudioClipMeta,
  CustomAssetMeta,
  CustomClipSlot,
  EntityKind,
  LevelEntity,
  MotionActorTarget,
  RigBoneRole,
  StoryAttachJoint,
  StoryLookSettings,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySceneItem,
} from '../../types/maker';

export type StoryAssetPreviewTarget =
  | {
      kind: 'character';
      id: string;
      name: string;
      subtitle: string;
      actorTarget: MotionActorTarget;
      thumbnail?: string;
      imported?: boolean;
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
      thumbnail?: string;
      imported?: boolean;
    }
  | {
      kind: 'backdrop';
      id: string;
      name: string;
      subtitle: string;
      backdropId: string;
      swatchTop: string;
      swatchBottom: string;
    }
  | {
      kind: 'audio';
      id: string;
      name: string;
      subtitle: string;
      audioClip: AudioClipMeta;
      imported?: boolean;
    };

export type StoryModifyContext =
  | { kind: 'sceneItem'; itemId: string }
  | { kind: 'light'; lightId: string }
  | { kind: 'camera'; cameraId: string }
  | { kind: 'asset'; asset: StoryAssetPreviewTarget }
  | { kind: 'motionPreset'; preset: StoryMotionPresetDef }
  | { kind: 'viseme'; visemeId: string; expressionId?: string }
  | { kind: 'puppetPart'; itemId: string; part: StoryPuppetPartId }
  | null;

export interface StoryMotionPresetDef {
  id: string;
  label: string;
  category: 'Idles' | 'Walks' | 'Runs' | 'Reactions' | 'Gestures';
  slot: CustomClipSlot;
  defaultSpeed: number;
  summary: string;
}

export const STORY_MOTION_PRESETS: StoryMotionPresetDef[] = [
  { id: 'mot_idle', label: 'Balanced Idle', category: 'Idles', slot: 'idle', defaultSpeed: 1.0, summary: 'Relaxed breathing stance' },
  { id: 'mot_sit', label: 'Seated Idle', category: 'Idles', slot: 'sit', defaultSpeed: 0.9, summary: 'Calm seated posture' },
  { id: 'mot_walk', label: 'Casual Walk', category: 'Walks', slot: 'walk', defaultSpeed: 1.0, summary: 'Steady natural stride' },
  { id: 'mot_walk_brisk', label: 'Brisk Walk', category: 'Walks', slot: 'walk', defaultSpeed: 1.3, summary: 'Energetic forward walk' },
  { id: 'mot_run', label: 'Steady Run', category: 'Runs', slot: 'run', defaultSpeed: 1.0, summary: 'Balanced athletic jog' },
  { id: 'mot_sprint', label: 'Fast Sprint', category: 'Runs', slot: 'run', defaultSpeed: 1.45, summary: 'High-tempo sprint cycle' },
  { id: 'mot_jump', label: 'Cheer Jump', category: 'Reactions', slot: 'jump', defaultSpeed: 1.0, summary: 'Upward hop & landing' },
  { id: 'mot_action', label: 'Action Strike', category: 'Reactions', slot: 'attack', defaultSpeed: 1.0, summary: 'Expressive forward lunge' },
  { id: 'mot_wave', label: 'Friendly Wave', category: 'Gestures', slot: 'wave', defaultSpeed: 1.0, summary: 'Open-hand greeting wave' },
  { id: 'mot_talk', label: 'Converse / Talk', category: 'Gestures', slot: 'talk', defaultSpeed: 1.0, summary: 'Conversational hand gestures' },
  { id: 'mot_dance', label: 'Joyful Dance', category: 'Gestures', slot: 'dance', defaultSpeed: 1.0, summary: 'Rhythmic celebration groove' },
];

export interface StoryVisemeDef {
  id: string;
  phonemeId: string;
  label: string;
  examples: string;
  mouthWidth: number; // 0.15..1
  mouthHeight: number; // 0.04..0.9
  roundness: number; // 0..1
}

export const STORY_VISEME_CHART: StoryVisemeDef[] = [
  { id: 'rest', phonemeId: 'rest', label: 'Rest / Neutral', examples: 'Silence', mouthWidth: 0.56, mouthHeight: 0.06, roundness: 0.15 },
  { id: 'ai', phonemeId: 'ai', label: 'A / I', examples: 'Ah, Cat, Bike', mouthWidth: 0.66, mouthHeight: 0.78, roundness: 0.35 },
  { id: 'e', phonemeId: 'e', label: 'E', examples: 'Bed, Yes, Eh', mouthWidth: 0.82, mouthHeight: 0.42, roundness: 0.2 },
  { id: 'o', phonemeId: 'o', label: 'O', examples: 'Go, Hot, Saw', mouthWidth: 0.42, mouthHeight: 0.68, roundness: 0.9 },
  { id: 'u', phonemeId: 'u', label: 'U', examples: 'You, Boot, Moon', mouthWidth: 0.26, mouthHeight: 0.44, roundness: 0.95 },
  { id: 'fv', phonemeId: 'fv', label: 'F / V', examples: 'Fish, Very', mouthWidth: 0.6, mouthHeight: 0.16, roundness: 0.1 },
  { id: 'mbp', phonemeId: 'mbp', label: 'M / B / P', examples: 'Mom, Bop, Pup', mouthWidth: 0.58, mouthHeight: 0.03, roundness: 0.05 },
  { id: 'lth', phonemeId: 'lth', label: 'L / T / D', examples: 'Lull, Tell, Day', mouthWidth: 0.62, mouthHeight: 0.32, roundness: 0.2 },
  { id: 'cdg', phonemeId: 'cdg', label: 'S / Z', examples: 'See, Sit, Zoo', mouthWidth: 0.76, mouthHeight: 0.18, roundness: 0.1 },
  { id: 'sh', phonemeId: 'sh', label: 'Ch / Sh / J', examples: 'Ship, Chop, Jam', mouthWidth: 0.48, mouthHeight: 0.36, roundness: 0.7 },
  { id: 'wq', phonemeId: 'wq', label: 'W / R', examples: 'We, Run, Wow', mouthWidth: 0.32, mouthHeight: 0.34, roundness: 0.85 },
];

export interface StoryExpressionDef {
  id: string;
  moodId: string;
  label: string;
}

export const STORY_EXPRESSION_PRESETS: StoryExpressionDef[] = [
  { id: 'neutral', moodId: 'neutral', label: 'Neutral' },
  { id: 'happy', moodId: 'happy', label: 'Happy' },
  { id: 'surprised', moodId: 'surprised', label: 'Surprised' },
  { id: 'angry', moodId: 'mad', label: 'Angry' },
  { id: 'sad', moodId: 'sad', label: 'Sad' },
  { id: 'confused', moodId: 'shy', label: 'Confused' },
  { id: 'smirk', moodId: 'bored', label: 'Smirk' },
  { id: 'excited', moodId: 'excited', label: 'Excited' },
];

export interface StoryPuppetPartDef {
  id: StoryPuppetPartId;
  label: string;
  shortLabel: string;
  role: RigBoneRole;
  oppositeId?: StoryPuppetPartId;
  limitsDeg: {
    rx: [number, number];
    ry: [number, number];
    rz: [number, number];
  };
}

export const STORY_PUPPET_PARTS: StoryPuppetPartDef[] = [
  {
    id: 'head',
    label: 'Head & Neck',
    shortLabel: 'Head',
    role: 'head',
    limitsDeg: { rx: [-45, 45], ry: [-70, 70], rz: [-35, 35] },
  },
  {
    id: 'torso',
    label: 'Torso / Spine',
    shortLabel: 'Torso',
    role: 'spine',
    limitsDeg: { rx: [-40, 50], ry: [-55, 55], rz: [-35, 35] },
  },
  {
    id: 'leftArm',
    label: 'Left Arm',
    shortLabel: 'L Arm',
    role: 'leftUpperArm',
    oppositeId: 'rightArm',
    limitsDeg: { rx: [-130, 130], ry: [-90, 90], rz: [-110, 110] },
  },
  {
    id: 'rightArm',
    label: 'Right Arm',
    shortLabel: 'R Arm',
    role: 'rightUpperArm',
    oppositeId: 'leftArm',
    limitsDeg: { rx: [-130, 130], ry: [-90, 90], rz: [-110, 110] },
  },
  {
    id: 'leftHand',
    label: 'Left Hand / Wrist',
    shortLabel: 'L Hand',
    role: 'leftHand',
    oppositeId: 'rightHand',
    limitsDeg: { rx: [-75, 75], ry: [-60, 60], rz: [-65, 65] },
  },
  {
    id: 'rightHand',
    label: 'Right Hand / Wrist',
    shortLabel: 'R Hand',
    role: 'rightHand',
    oppositeId: 'leftHand',
    limitsDeg: { rx: [-75, 75], ry: [-60, 60], rz: [-65, 65] },
  },
  {
    id: 'leftLeg',
    label: 'Left Leg / Foot',
    shortLabel: 'L Leg',
    role: 'leftUpperLeg',
    oppositeId: 'rightLeg',
    limitsDeg: { rx: [-105, 85], ry: [-45, 45], rz: [-50, 50] },
  },
  {
    id: 'rightLeg',
    label: 'Right Leg / Foot',
    shortLabel: 'R Leg',
    role: 'rightUpperLeg',
    oppositeId: 'leftLeg',
    limitsDeg: { rx: [-105, 85], ry: [-45, 45], rz: [-50, 50] },
  },
];

export const EMPTY_PUPPET_JOINT_POSE: StoryPuppetJointPose = {
  rxDeg: 0,
  ryDeg: 0,
  rzDeg: 0,
  offsetX: 0,
  offsetY: 0,
  offsetZ: 0,
};

export const STORY_ATTACH_JOINTS: { id: StoryAttachJoint; label: string; role?: RigBoneRole }[] = [
  { id: 'root', label: 'Character Root' },
  { id: 'head', label: 'Head', role: 'head' },
  { id: 'torso', label: 'Torso / Chest', role: 'chest' },
  { id: 'rightHand', label: 'Right Hand', role: 'rightHand' },
  { id: 'leftHand', label: 'Left Hand', role: 'leftHand' },
  { id: 'rightArm', label: 'Right Forearm', role: 'rightLowerArm' },
  { id: 'leftArm', label: 'Left Forearm', role: 'leftLowerArm' },
];

export interface StoryLookPresetDef {
  id: string;
  label: string;
  summary: string;
  swatchA: string;
  swatchB: string;
  patch: Partial<StoryLookSettings>;
  keyColor: string;
  keyIntensity: number;
}

export const STORY_LOOK_PRESETS: StoryLookPresetDef[] = [
  {
    id: 'studioNeutral',
    label: 'Studio Neutral',
    summary: 'Clean emerald dark stage',
    swatchA: '#0A1F13',
    swatchB: '#E7D26A',
    keyColor: '#FFF6E3',
    keyIntensity: 1.75,
    patch: {
      sunAngleDeg: 42,
      exposure: 1.0,
      ambientFill: 0.95,
      fogDensity: 0.0,
      fogColor: '#0A1F13',
      skyColor: '#0A1F13',
      contrast: 1.0,
    },
  },
  {
    id: 'daylight',
    label: 'Daylight',
    summary: 'Crisp sunlit sky & fill',
    swatchA: '#5FA7D8',
    swatchB: '#FFF2C6',
    keyColor: '#FFFDF4',
    keyIntensity: 2.15,
    patch: {
      sunAngleDeg: 58,
      exposure: 1.15,
      ambientFill: 1.25,
      fogDensity: 0.14,
      fogColor: '#9ED0EC',
      skyColor: '#3E7CA6',
      contrast: 1.02,
    },
  },
  {
    id: 'goldenHour',
    label: 'Golden Hour',
    summary: 'Warm low sunset rim glow',
    swatchA: '#3B2330',
    swatchB: '#F59E0B',
    keyColor: '#FFB86B',
    keyIntensity: 2.05,
    patch: {
      sunAngleDeg: 18,
      exposure: 1.08,
      ambientFill: 0.85,
      fogDensity: 0.24,
      fogColor: '#693B2A',
      skyColor: '#2B1A24',
      contrast: 1.15,
    },
  },
  {
    id: 'overcast',
    label: 'Overcast',
    summary: 'Diffused soft cool shadows',
    swatchA: '#3E4F59',
    swatchB: '#B8C9D1',
    keyColor: '#DCE8EF',
    keyIntensity: 1.15,
    patch: {
      sunAngleDeg: 75,
      exposure: 0.95,
      ambientFill: 1.35,
      fogDensity: 0.3,
      fogColor: '#4E626E',
      skyColor: '#33434D',
      contrast: 0.86,
    },
  },
  {
    id: 'dramatic',
    label: 'Dramatic',
    summary: 'Deep contrast spotlight mood',
    swatchA: '#081018',
    swatchB: '#F3C454',
    keyColor: '#FFE2A8',
    keyIntensity: 2.4,
    patch: {
      sunAngleDeg: 128,
      exposure: 0.88,
      ambientFill: 0.38,
      fogDensity: 0.34,
      fogColor: '#0A131C',
      skyColor: '#070E14',
      contrast: 1.32,
    },
  },
];

export const STORY_BACKDROPS: {
  id: string;
  name: string;
  subtitle: string;
  swatchTop: string;
  swatchBottom: string;
  skyColor: string;
  groundColor: string;
  worldImported?: boolean;
}[] = [
  {
    id: 'darkStudio',
    name: 'Dark Emerald Stage',
    subtitle: 'Clean blank grid stage',
    swatchTop: '#0A1F13',
    swatchBottom: '#133722',
    skyColor: '#0A1F13',
    groundColor: '#0E2819',
    worldImported: false,
  },
  {
    id: 'worldIsland',
    name: 'Built World Island',
    subtitle: 'Loads your World tab terrain',
    swatchTop: '#4A90B8',
    swatchBottom: '#2BB673',
    skyColor: '#1E4D6B',
    groundColor: '#255234',
    worldImported: true,
  },
  {
    id: 'forestClearing',
    name: 'Forest Clearing',
    subtitle: 'Mossy woodland floor & canopy tone',
    swatchTop: '#163526',
    swatchBottom: '#295838',
    skyColor: '#132B1E',
    groundColor: '#21452B',
    worldImported: false,
  },
  {
    id: 'stoneCourtyard',
    name: 'Stone Courtyard',
    subtitle: 'Warm slate rehearsal floor',
    swatchTop: '#262F38',
    swatchBottom: '#49535E',
    skyColor: '#1F2730',
    groundColor: '#3A434D',
    worldImported: false,
  },
  {
    id: 'warmCyclorama',
    name: 'Warm Cyclorama',
    subtitle: 'Soft amber portrait studio',
    swatchTop: '#2A2118',
    swatchBottom: '#59422C',
    skyColor: '#241B14',
    groundColor: '#3D2E20',
    worldImported: false,
  },
];

export type StoryCameraFramingPreset = 'wide' | 'medium' | 'closeup' | 'lowAngle';

export function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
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
  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  if (timeNorm <= sorted[0].time || sorted.length === 1) {
    return {
      position: sorted[0].position,
      rotationDeg: sorted[0].rotationDeg,
      scale: sorted[0].scale,
    };
  }
  const last = sorted[sorted.length - 1];
  if (timeNorm >= last.time) {
    return {
      position: last.position,
      rotationDeg: last.rotationDeg,
      scale: last.scale,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (timeNorm >= k0.time && timeNorm <= k1.time) {
      const span = Math.max(1e-4, k1.time - k0.time);
      const u = (timeNorm - k0.time) / span;
      return {
        position: lerpVec3(k0.position, k1.position, u),
        rotationDeg: lerpVec3(k0.rotationDeg, k1.rotationDeg, u),
        scale: lerpVec3(k0.scale, k1.scale, u),
      };
    }
  }
  return {
    position: item.position,
    rotationDeg: item.rotationDeg,
    scale: item.scale,
  };
}

export function makeStoryPreviewLevelEntity(
  id: string,
  name: string,
  entityKind: EntityKind,
  styleTint?: string
): LevelEntity {
  return {
    id,
    kind: entityKind,
    name,
    position: { x: 0.5, y: 0.5 },
    rotation: 0,
    scale: 1,
    isBoss: false,
    brain: 'stationary',
    health: 1,
    speed: 0,
    damage: 0,
    loot: '',
    puzzleType: 'none',
    dialogue: '',
    platformPreset: 'stoneLift',
    platformMotion: 'slide',
    platformSpeed: 1,
    platformWait: 0,
    platformRunning: false,
    conversation: [],
    notes: '',
    cards: [],
    styleTint: styleTint ?? '#F3C454',
  };
}

export function buildQuickSceneObjectDefaults(): {
  id: string;
  name: string;
  subtitle: string;
  entityKind: EntityKind;
  styleTint: string;
}[] {
  return [
    {
      id: 'obj_treasure_chest',
      name: 'Treasure Chest',
      subtitle: 'Interactive Prop · Chest',
      entityKind: 'treasure',
      styleTint: '#D99B26',
    },
    {
      id: 'obj_oak_tree',
      name: 'Storybook Tree',
      subtitle: 'Scenery · Foliage Prop',
      entityKind: 'scenery',
      styleTint: '#2BB673',
    },
    {
      id: 'obj_stone_pillar',
      name: 'Stone Pillar',
      subtitle: 'Architecture · Prop',
      entityKind: 'prop',
      styleTint: '#8FA597',
    },
    {
      id: 'obj_gold_coin',
      name: 'Gold Coin',
      subtitle: 'Hand Prop · Pickup',
      entityKind: 'pickup',
      styleTint: '#F3C454',
    },
    {
      id: 'obj_lantern_light',
      name: 'Lantern Beacon',
      subtitle: 'Stage Prop · Light',
      entityKind: 'light',
      styleTint: '#F59E0B',
    },
    {
      id: 'obj_wooden_sign',
      name: 'Wooden Signpost',
      subtitle: 'Scene Prop · Sign',
      entityKind: 'sign',
      styleTint: '#B7793F',
    },
  ];
}
