import type { CustomClipSlot, EntityKind, MotionActorTarget } from './maker';
import type { MouthShape } from '../three/animation/voiceDirector';

export type StoryTransformTool = 'select' | 'move' | 'rotate' | 'scale';

export type StoryViewAngle = 'F' | 'B' | 'T' | 'L' | 'R';

export type StoryLeftTab = 'scene' | 'assets' | 'animate' | 'layers' | 'look';

export type StoryFps = 24 | 30 | 60;

export interface StoryViewportStats {
  totalTriangles: number;
  selectedTriangles: number;
  vramMb: number;
  cpuPct: number;
}

export type StoryCurveInterpolation = 'linear' | 'smooth' | 'snappy' | 'stepped';

export interface StoryKeyframeChannelCurve {
  interp?: StoryCurveInterpolation;
  /** Normalized delta [dt <= 0, dv] for incoming Bezier tangent handle */
  inHandle?: [number, number];
  /** Normalized delta [dt >= 0, dv] for outgoing Bezier tangent handle */
  outHandle?: [number, number];
}

export type StoryAnimLayerBlendMode = 'override' | 'additive';

export type StoryAnimLayerMask =
  | 'fullBody'
  | 'upperBody'
  | 'headFace'
  | 'armsOnly'
  | 'legsOnly';

export interface StoryAnimationLayer {
  id: string;
  name: string;
  isBase?: boolean;
  visible: boolean;
  solo?: boolean;
  weight: number; // 0..1
  blendMode: StoryAnimLayerBlendMode;
  mask: StoryAnimLayerMask;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  keyframes: StorySceneKeyframe[];
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
  expressionId?: string;
  visemeId?: string;
}

export type StoryAttachJoint =
  | 'root'
  | 'head'
  | 'torso'
  | 'leftHand'
  | 'rightHand'
  | 'leftArm'
  | 'rightArm';

export type StoryPuppetPartId =
  | 'head'
  | 'neck'
  | 'chest'
  | 'torso'
  | 'hips'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftArm'
  | 'rightArm'
  | 'leftLowerArm'
  | 'rightLowerArm'
  | 'leftHand'
  | 'rightHand'
  | 'leftLeg'
  | 'rightLeg'
  | 'leftLowerLeg'
  | 'rightLowerLeg'
  | 'leftFoot'
  | 'rightFoot';

export type StoryHandGesturePresetId = 'open' | 'relaxed' | 'grip' | 'fist' | 'thumbsUp' | 'point';

export interface StoryHandPose {
  preset?: StoryHandGesturePresetId;
  fingerBend: number; // 0..1 (global curl)
  thumbBend: number;  // 0..1
  indexBend: number;  // 0..1
  middleBend: number; // 0..1
  ringBend: number;   // 0..1
  pinkyBend: number;  // 0..1
  splay?: number;     // -0.5..0.5
}

export interface StoryPuppetJointPose {
  rxDeg: number;
  ryDeg: number;
  rzDeg: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export interface StoryMotionChainStep {
  id: string;
  presetId: string;
  label: string;
  slot: CustomClipSlot;
  speed: number;
  blendIn: number;
  blendOut: number;
  mirror: boolean;
  loop: boolean;
  /** Normalized timeline start (0..1) and span (0.04..1) */
  startTime?: number;
  durationNorm?: number;
  /** Freezes final frame pose across the clip span */
  holdPose?: boolean;
  /** Which body region this motion clip drives ('fullBody' default, or 'upperBody'/'armsOnly'/'headFace'/'legsOnly' to layer over another clip) */
  bodyMask?: StoryAnimLayerMask;
}

export interface StoryLivingLifeSettings {
  enabled: boolean;
  autoBlink: boolean;
  eyeSaccades: boolean;
  breathing: boolean;
  dialogueHeadMotion: boolean;
  lookAtTargetId?: string | null;
}

export function createDefaultLivingLife(): StoryLivingLifeSettings {
  return {
    enabled: true,
    autoBlink: true,
    eyeSaccades: true,
    breathing: true,
    dialogueHeadMotion: true,
    lookAtTargetId: null,
  };
}

export type StoryMaterialFinish =
  | 'default'
  | 'matteClay'
  | 'brushedMetal'
  | 'warmWood'
  | 'stone';

export interface StoryCameraItem {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  locked?: boolean;
  dofEnabled?: boolean;
  dofFocusDistance?: number;
  dofFocalLength?: number;
  dofBokehScale?: number;
  lookAtItemId?: string | null;
}

export interface StoryLightItem {
  id: string;
  name: string;
  kind: 'directional' | 'point';
  color: string;
  intensity: number;
  softness: number; // 0..1
  castShadow: boolean;
  position: [number, number, number];
  target: [number, number, number];
  visible: boolean;
  locked?: boolean;
}

export type StoryRenderStyle = 'pbr' | 'matte' | 'stylized';

export interface StoryLookSettings {
  presetId: string;
  backdropId: string;
  sunAngleDeg: number;
  exposure: number;
  ambientFill: number;
  fogDensity: number;
  fogColor: string;
  skyColor: string;
  renderStyle: StoryRenderStyle;
  contrast: number;
  godRaysEnabled?: boolean;
  godRaysIntensity?: number;
  bloomEnabled?: boolean;
  bloomIntensity?: number;
  vignetteEnabled?: boolean;
}

export interface StorySceneKeyframe {
  id: string;
  time: number; // normalized 0..1 of scene duration
  kind?: 'transform' | 'pose' | 'face';
  holdPose?: boolean;
  curvePreset?: StoryCurveInterpolation;
  channelCurves?: Record<string, StoryKeyframeChannelCurve>;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
  expressionId?: string;
  visemeId?: string;
}

export interface StoryCameraLookCue {
  id: string;
  time: number; // 0..1 normalized
  kind: 'camera' | 'look';
  label: string;
  cameraId?: string;
  lookPresetId?: string;
}

export interface StoryBeatMarker {
  id: string;
  time: number; // 0..1 normalized
  name: string;
  cameraId?: string | null;
  color?: string;
}

export interface StorySecondaryMotionSettings {
  enabled: boolean;
  bounciness: number; // 0..1
  damping: number; // 0.05..1
  drag: number; // 0..1
}

export interface StoryPropPhysicsSettings {
  mode: 'static' | 'dynamic';
  gravityScale: number; // 0.1..3
  bounciness: number; // 0..0.95
  friction: number; // 0..1
}

export interface StoryCollisionTriggerRule {
  id: string;
  sourceItemId: string;
  targetItemId: string;
  actionKind: 'motion' | 'expression' | 'sound';
  motionSlot?: CustomClipSlot;
  expressionId?: string;
  audioClipId?: string;
}

export type StorySceneItemKind = 'character' | 'object' | 'audio';

export interface StorySceneItem {
  id: string;
  kind: StorySceneItemKind;
  name: string;
  subtitle?: string;
  /** For characters instantiated via universalMotionAdapter */
  actorTarget?: MotionActorTarget;
  /** For custom GLB / custom asset models */
  customAssetId?: string;
  /** For built-in procedural world/object entities */
  entityKind?: EntityKind;
  styleTint?: string;
  /** Surface material overrides */
  roughness?: number;
  textureStyle?: StoryMaterialFinish;
  /** Parenting / Attach To */
  parentItemId?: string | null;
  attachJoint?: StoryAttachJoint;
  /** For audio clips from the Sound library */
  audioClipId?: string;
  clipTrimStart?: number; // 0..0.9
  clipTrimEnd?: number; // 0.1..1
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  visible: boolean;
  locked?: boolean;
  animSlot: CustomClipSlot;
  animSpeed: number;
  animMirror?: boolean;
  /** Motion chaining queue */
  motionChain?: StoryMotionChainStep[];
  motionChainLoop?: boolean;
  /** Facial expression, speech & viseme state */
  expressionId?: string;
  visemeId?: string;
  dialogueText?: string;
  speechAudioClipId?: string;
  dialogueStartNorm?: number;
  dialogueDurationNorm?: number;
  /** Natural eye saccades, auto-blinking, subtle breathing, look-at target, and speech emphasis */
  livingLife?: StoryLivingLifeSettings;
  /** Puppet manipulation state */
  puppetMode?: 'FK' | 'IK';
  puppetSymmetry?: boolean;
  puppetClamp?: boolean;
  keepFeetPlanted?: boolean;
  autoBalance?: boolean;
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
  /** Non-destructive stacked animation layers */
  animationLayers?: StoryAnimationLayer[];
  activeLayerId?: string;
  /** Lightweight Cascadeur-style physics & triggers */
  secondaryMotion?: StorySecondaryMotionSettings;
  propPhysics?: StoryPropPhysicsSettings;
  collisionRules?: StoryCollisionTriggerRule[];
  clipStart: number; // normalized 0..1
  clipDuration: number; // normalized 0.05..1
  loop: boolean;
  volume: number; // 0..1 for audio items
  keyframes: StorySceneKeyframe[];
}

export interface StorySceneState {
  cameras: StoryCameraItem[];
  lights: StoryLightItem[];
  activeCameraId: string; // 'studio' for the default orbit camera or a StoryCameraItem.id
  items: StorySceneItem[];
  worldImported: boolean;
  showGrid: boolean;
  duration: number; // seconds
  fps?: StoryFps;
  loop: boolean;
  autoKey?: boolean;
  timelineZoom?: number;
  smoothPathStrength?: number;
  cameraLookCues?: StoryCameraLookCue[];
  beats?: StoryBeatMarker[];
  look: StoryLookSettings;
  visemeStrength?: number;
  customVisemeOverrides?: Record<string, Partial<MouthShape>>;
}

export interface StorySavedSetPreset {
  id: string;
  name: string;
  createdAt: string;
  thumbnailDataUrl?: string;
  cameras: StoryCameraItem[];
  lights: StoryLightItem[];
  activeCameraId: string;
  items: StorySceneItem[];
  look: StoryLookSettings;
  worldImported: boolean;
  duration: number;
  visemeStrength?: number;
  customVisemeOverrides?: Record<string, Partial<MouthShape>>;
}

export function createDefaultStoryLights(): StoryLightItem[] {
  return [
    {
      id: 'light_key_sun',
      name: 'Key Sun Light',
      kind: 'directional',
      color: '#FFF5E0',
      intensity: 1.75,
      softness: 0.45,
      castShadow: true,
      position: [6, 10, 7],
      target: [0, 0.8, 0],
      visible: true,
      locked: false,
    },
    {
      id: 'light_rim_gold',
      name: 'Rim Accent Light',
      kind: 'point',
      color: '#F3C454',
      intensity: 0.9,
      softness: 0.6,
      castShadow: false,
      position: [-4.5, 3.6, -4.5],
      target: [0, 0.8, 0],
      visible: true,
      locked: false,
    },
  ];
}

export function createDefaultStoryLook(): StoryLookSettings {
  return {
    presetId: 'studioNeutral',
    backdropId: 'darkStudio',
    sunAngleDeg: 42,
    exposure: 1.0,
    ambientFill: 0.95,
    fogDensity: 0.0,
    fogColor: '#0A1F13',
    skyColor: '#0A1F13',
    renderStyle: 'pbr',
    contrast: 1.0,
    godRaysEnabled: false,
    godRaysIntensity: 0.72,
    bloomEnabled: true,
    bloomIntensity: 0.35,
    vignetteEnabled: false,
  };
}

export function createDefaultStoryScene(): StorySceneState {
  return {
    cameras: [
      {
        id: 'cam_main',
        name: 'Camera 1',
        position: [0, 2.2, 6.5],
        target: [0, 0.9, 0],
        fov: 45,
        locked: false,
        dofEnabled: false,
        lookAtItemId: null,
      },
    ],
    lights: createDefaultStoryLights(),
    activeCameraId: 'studio',
    items: [
      {
        id: 'story_hero_1',
        kind: 'character',
        name: 'Standard Humanoid',
        subtitle: 'Articulated studio character',
        actorTarget: {
          kind: 'standardHumanoid',
          category: 'hero',
          label: 'Standard Humanoid',
        },
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        visible: true,
        locked: false,
        animSlot: 'idle',
        animSpeed: 1,
        animMirror: false,
        expressionId: 'neutral',
        visemeId: 'rest',
        dialogueText: '',
        livingLife: createDefaultLivingLife(),
        puppetMode: 'FK',
        puppetSymmetry: false,
        puppetClamp: true,
        keepFeetPlanted: true,
        autoBalance: true,
        secondaryMotion: {
          enabled: false,
          bounciness: 0.45,
          damping: 0.55,
          drag: 0.35,
        },
        clipStart: 0,
        clipDuration: 1,
        loop: true,
        volume: 1,
        keyframes: [
          {
            id: 'kf_hero_start',
            time: 0,
            kind: 'transform',
            position: [0, 0, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
          },
        ],
      },
    ],
    worldImported: false,
    showGrid: true,
    duration: 8,
    fps: 30,
    loop: true,
    autoKey: false,
    timelineZoom: 1,
    smoothPathStrength: 0.35,
    cameraLookCues: [],
    beats: [
      {
        id: 'beat_intro',
        time: 0,
        name: 'Opening',
        cameraId: 'studio',
        color: '#2BB673',
      },
    ],
    look: createDefaultStoryLook(),
    visemeStrength: 1.0,
    customVisemeOverrides: {},
  };
}
