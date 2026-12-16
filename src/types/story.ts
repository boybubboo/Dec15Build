import type { CustomClipSlot, EntityKind, MotionActorTarget } from './maker';

export type StoryTransformTool = 'select' | 'move' | 'rotate' | 'scale';

export type StoryViewAngle = 'F' | 'B' | 'T' | 'L' | 'R';

export type StoryLeftTab = 'scene' | 'assets' | 'animate' | 'look';

export interface StoryCameraItem {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface StorySceneKeyframe {
  id: string;
  time: number; // normalized 0..1 of scene duration
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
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
  /** For audio clips from the Sound library */
  audioClipId?: string;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  visible: boolean;
  animSlot: CustomClipSlot;
  animSpeed: number;
  clipStart: number; // normalized 0..1
  clipDuration: number; // normalized 0.05..1
  loop: boolean;
  volume: number; // 0..1 for audio items
  keyframes: StorySceneKeyframe[];
}

export interface StorySceneState {
  cameras: StoryCameraItem[];
  activeCameraId: string; // 'studio' for the default orbit camera or a StoryCameraItem.id
  items: StorySceneItem[];
  worldImported: boolean;
  showGrid: boolean;
  duration: number; // seconds
  loop: boolean;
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
      },
    ],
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
        animSlot: 'idle',
        animSpeed: 1,
        clipStart: 0,
        clipDuration: 1,
        loop: true,
        volume: 1,
        keyframes: [
          {
            id: 'kf_hero_start',
            time: 0,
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
    loop: true,
  };
}
