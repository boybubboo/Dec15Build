import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import * as ort from 'onnxruntime-web';
import type { FaceParams, MouthShape } from '../animation/voiceDirector';
import type { StoryFaceHeadPose } from '../../types/story';

/**
 * Standard 52 ARKit blendshape channel order (also emitted by MediaPipe FaceLandmarker).
 */
export const ARKIT_52_NAMES = [
  'browDownLeft',
  'browDownRight',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'cheekPuff',
  'cheekSquintLeft',
  'cheekSquintRight',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeLookDownLeft',
  'eyeLookDownRight',
  'eyeLookInLeft',
  'eyeLookInRight',
  'eyeLookOutLeft',
  'eyeLookOutRight',
  'eyeLookUpLeft',
  'eyeLookUpRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'eyeWideLeft',
  'eyeWideRight',
  'jawForward',
  'jawLeft',
  'jawOpen',
  'jawRight',
  'mouthClose',
  'mouthDimpleLeft',
  'mouthDimpleRight',
  'mouthFrownLeft',
  'mouthFrownRight',
  'mouthFunnel',
  'mouthLeft',
  'mouthLowerDownLeft',
  'mouthLowerDownRight',
  'mouthPressLeft',
  'mouthPressRight',
  'mouthPucker',
  'mouthRight',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthShrugLower',
  'mouthShrugUpper',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthStretchLeft',
  'mouthStretchRight',
  'mouthUpperUpLeft',
  'mouthUpperUpRight',
  'noseSneerLeft',
  'noseSneerRight',
  'tongueOut',
] as const;

/**
 * OpenXR 68 facial expression channels (63 face + 5 articulated tongue channels)
 * matching Google GNM Prediction's OpenXR blendshape export specification.
 */
export const OPENXR_68_NAMES = [
  ...ARKIT_52_NAMES,
  'cheekRaiserLeft',
  'cheekRaiserRight',
  'chinRaiserBottom',
  'chinRaiserTop',
  'lipCornerDepressorLeft',
  'lipCornerDepressorRight',
  'lipSuckLowerBottom',
  'lipSuckLowerTop',
  'lipSuckUpperBottom',
  'lipSuckUpperTop',
  'lipTightenerLeft',
  'tongueUp',
  'tongueDown',
  'tongueLeft',
  'tongueRight',
  'tongueRoll',
] as const;

export type FaceTrackerEngineKind = 'mediapipe-gpu' | 'gnm-onnx-webgpu' | 'gnm-onnx-wasm';

export interface LiveFaceCaptureFrame {
  active: boolean;
  hasFace: boolean;
  timestampMs: number;
  engine: FaceTrackerEngineKind;
  faceParams: Partial<FaceParams>;
  mouthShape: Partial<MouthShape>;
  headPose: StoryFaceHeadPose;
  blendshapes: Record<string, number>;
  /** Normalized 2D face landmarks (x, y in 0..1) for lightweight corner mirror overlay */
  landmarks2D?: Array<{ x: number; y: number }>;
}

export interface LiveFaceInvertOptions {
  turnLR: boolean;
  tiltFB: boolean;
  tiltLR: boolean;
  eyeGaze: boolean;
  mirrorFace: boolean;
}

export const DEFAULT_LIVE_FACE_INVERT: LiveFaceInvertOptions = {
  turnLR: false,
  tiltFB: false,
  tiltLR: false,
  eyeGaze: false,
  mirrorFace: false,
};

export interface GnmOnnxModelInfo {
  fileName: string;
  provider: 'webgpu' | 'wasm';
  inputName: string;
  outputName: string;
  inputWidth: number;
  inputHeight: number;
  isNhwc: boolean;
  outputChannels: number;
}

const MEDIAPIPE_WASM_ROOT =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const MEDIAPIPE_FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Extracts yaw (turnLRDeg), pitch (tiltFBDeg), and roll (tiltLRDeg) in degrees
 * from MediaPipe's column-major 4x4 facial transformation matrix.
 */
export function extractHeadPoseFromMatrix(matrixData: Float32Array | number[]): StoryFaceHeadPose {
  if (!matrixData || matrixData.length < 16) {
    return { turnLRDeg: 0, tiltFBDeg: 0, tiltLRDeg: 0 };
  }
  // Column-major 4x4: r00=m[0], r10=m[1], r20=m[2], r01=m[4], r11=m[5], r21=m[6], r02=m[8], r12=m[9], r22=m[10]
  const r00 = matrixData[0];
  const r10 = matrixData[1];
  const r20 = matrixData[2];
  const r21 = matrixData[6];
  const r22 = matrixData[10];

  const sy = Math.sqrt(r00 * r00 + r10 * r10);
  const singular = sy < 1e-5;
  let pitchRad: number;
  let yawRad: number;
  let rollRad: number;

  if (!singular) {
    pitchRad = Math.atan2(r21, r22);
    yawRad = Math.atan2(-r20, sy);
    rollRad = Math.atan2(r10, r00);
  } else {
    pitchRad = Math.atan2(-matrixData[9], matrixData[5]);
    yawRad = Math.atan2(-r20, sy);
    rollRad = 0;
  }

  const radToDeg = 180 / Math.PI;
  // Natural mirror mapping facing the character:
  // +turnLRDeg = turn toward screen right, +tiltFBDeg = nod chin down, -tiltLRDeg = tilt head toward screen right
  return {
    turnLRDeg: clamp(round3(yawRad * radToDeg), -65, 65),
    tiltFBDeg: clamp(round3(pitchRad * radToDeg), -40, 40),
    tiltLRDeg: clamp(round3(-rollRad * radToDeg), -40, 40),
  };
}

/**
 * Translates 52 ARKit or 68 OpenXR/GNM facial blendshapes into the app's unified
 * FaceParams (eyes, eyelids, gaze, brows, cheeks, smile), MouthShape (jaw, lips,
 * pucker, funnel, tongue, + raw GLB morphOverrides), ready for both built-in
 * procedural rigs and imported CC4/CC5/ARKit/OpenXR characters.
 */
export function mapBlendshapesToRigFrame(
  raw: Record<string, number>,
  options?: {
    expressionGain?: number;
    includeRawMorphOverrides?: boolean;
    invertEyeGaze?: boolean;
    mirrorFace?: boolean;
  }
): {
  faceParams: Partial<FaceParams>;
  mouthShape: Partial<MouthShape>;
} {
  const gain = options?.expressionGain ?? 1.0;
  const swapLR = (name: string): string => {
    if (!options?.mirrorFace) return name;
    if (name.endsWith('Left')) return `${name.slice(0, -4)}Right`;
    if (name.endsWith('Right')) return `${name.slice(0, -5)}Left`;
    return name;
  };
  const g = (name: string): number => clamp((raw[swapLR(name)] ?? 0) * gain, 0, 1.35);
  const avg = (a: string, b: string): number => (g(a) + g(b)) * 0.5;

  const blinkL = g('eyeBlinkLeft');
  const blinkR = g('eyeBlinkRight');
  const blink = (blinkL + blinkR) * 0.5;
  const eyeWide = avg('eyeWideLeft', 'eyeWideRight');
  const eyeSquint = avg('eyeSquintLeft', 'eyeSquintRight');

  const upperLidOpen = clamp(1 - blink * 1.12 + eyeWide * 0.38 - eyeSquint * 0.25, 0, 1.45);
  const lowerLidOpen = clamp(1 - blink * 0.35 - eyeSquint * 0.48 + eyeWide * 0.15, 0, 1.35);
  const eyeOpen = clamp(1 - blink * 1.08 + eyeWide * 0.32, 0, 1.45);

  const lookLeft = (g('eyeLookOutLeft') + g('eyeLookInRight')) * 0.5;
  const lookRight = (g('eyeLookInLeft') + g('eyeLookOutRight')) * 0.5;
  const lookUp = avg('eyeLookUpLeft', 'eyeLookUpRight');
  const lookDown = avg('eyeLookDownLeft', 'eyeLookDownRight');
  const eyeSign = options?.invertEyeGaze ? -1 : 1;
  const eyeYaw = clamp((lookLeft - lookRight) * 1.35 * eyeSign, -1, 1);
  const eyePitch = clamp((lookUp - lookDown) * 1.25, -1, 1);

  const browInnerUp = g('browInnerUp');
  const browOuterUp = avg('browOuterUpLeft', 'browOuterUpRight');
  const browDown = avg('browDownLeft', 'browDownRight');
  const browRaise = clamp((browInnerUp * 0.55 + browOuterUp * 0.45) * 1.25 - browDown * 1.1, -1, 1.2);
  const browAngle = clamp(browDown * 0.85 - browInnerUp * 0.65, -1, 1);
  const browInner = clamp(browInnerUp * 1.25 - browDown * 1.05, -1, 1);
  const browMid = clamp((browInnerUp * 0.5 + browOuterUp * 0.5) * 1.15 - browDown * 0.9, -1, 1);
  const browOuter = clamp(browOuterUp * 1.25 - browDown * 0.65, -1, 1);

  const smile = avg('mouthSmileLeft', 'mouthSmileRight');
  const frown = avg('mouthFrownLeft', 'mouthFrownRight');
  const stretch = avg('mouthStretchLeft', 'mouthStretchRight');
  const pucker = g('mouthPucker');
  const funnel = g('mouthFunnel');
  const jawOpen = g('jawOpen');
  const jawForward = g('jawForward');
  const mouthClose = g('mouthClose');
  const mouthPress = avg('mouthPressLeft', 'mouthPressRight');
  const upperLipUp = avg('mouthUpperUpLeft', 'mouthUpperUpRight');
  const lowerLipDown = avg('mouthLowerDownLeft', 'mouthLowerDownRight');
  const rollUpper = g('mouthRollUpper');
  const rollLower = g('mouthRollLower');
  const shrugUpper = g('mouthShrugUpper');
  const cheekPuff = g('cheekPuff');
  const noseSneer = avg('noseSneerLeft', 'noseSneerRight');

  // OpenXR/GNM tongue channels (68-channel GNM models emit tongueUp/Down/Left/Right too)
  const tongueOut = clamp(g('tongueOut'), 0, 1);
  const tongueUp = g('tongueUp');
  const tongueDown = g('tongueDown');
  const tongueLift = clamp(tongueUp - tongueDown, -1, 1);
  const tongueTip = clamp((tongueUp - tongueDown) * 0.85 + tongueOut * 0.25, -1, 1);

  const faceParams: Partial<FaceParams> = {
    smile: round3(clamp(smile * 1.25 - frown * 1.05, -1, 1.4)),
    mouthCornerY: round3(clamp(smile * 1.1 - frown * 1.1, -1, 1.2)),
    mouthWidth: round3(clamp(stretch * 0.95 + smile * 0.45 - pucker * 1.05 - funnel * 0.45, -1, 1.2)),
    upperLipLift: round3(clamp(upperLipUp * 1.15 + shrugUpper * 0.35 - rollUpper * 0.6, -1, 1)),
    lowerLipDrop: round3(clamp(lowerLipDown * 1.15 - rollLower * 0.55, -1, 1)),
    mouthClose: round3(clamp(mouthClose * 0.9 + mouthPress * 0.55, 0, 1)),
    cheekPuff: round3(clamp(cheekPuff * 1.2, -0.5, 1)),
    nostrilFlare: round3(clamp(noseSneer * 1.25, 0, 1.4)),
    eyeOpen: round3(eyeOpen),
    upperLidOpen: round3(upperLidOpen),
    lowerLidOpen: round3(lowerLidOpen),
    eyeSquint: round3(clamp(eyeSquint * 1.15, 0, 1)),
    eyeYaw: round3(eyeYaw),
    eyePitch: round3(eyePitch),
    browRaise: round3(browRaise),
    browAngle: round3(browAngle),
    browInner: round3(browInner),
    browMid: round3(browMid),
    browOuter: round3(browOuter),
  };

  const mouthShape: Partial<MouthShape> = {
    openAh: round3(clamp(jawOpen * 1.22, 0, 1.35)),
    jawForward: round3(clamp(jawForward * 1.1, -1, 1)),
    close: round3(clamp(mouthClose * 0.95 + mouthPress * 0.5, 0, 1)),
    roundOo: round3(clamp(pucker * 1.15 + funnel * 0.55, 0, 1.3)),
    pursed: round3(clamp(pucker * 1.05, 0, 1)),
    mouthFunnelO: round3(clamp(funnel * 1.15, 0, 1)),
    wideEe: round3(clamp(stretch * 1.05 + smile * 0.5, 0, 1.3)),
    smile: round3(clamp(smile * 1.2, 0, 1.35)),
    snarl: round3(clamp(noseSneer * 0.85 + upperLipUp * 0.5 - frown * 0.7, -1, 1)),
    upperLipRoll: round3(clamp(rollUpper * 1.1, -1, 1)),
    lowerLipRoll: round3(clamp(rollLower * 1.1, -1, 1)),
    upperLipRaise: round3(clamp(upperLipUp * 1.05, -1, 1)),
    lowerLipRaise: round3(clamp(-lowerLipDown * 1.05, -1, 1)),
    cheekPuff: round3(clamp(cheekPuff * 1.15, -0.35, 1)),
    teeth: round3(clamp(jawOpen * 0.95 + upperLipUp * 0.35, 0, 1.3)),
    tongueOut: round3(tongueOut),
    tongueLift: round3(tongueLift),
    tongueTip: round3(tongueTip),
  };

  if (options?.includeRawMorphOverrides !== false) {
    const morphOverrides: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) {
      const targetKey = swapLR(k);
      const scaled = clamp(v * gain, 0, 1);
      if (scaled > 0.004) {
        morphOverrides[targetKey] = round3(scaled);
      }
    }
    mouthShape.morphOverrides = morphOverrides;
  }

  return { faceParams, mouthShape };
}

/**
 * Local real-time Face Tracker combining:
 * 1. Instant local browser face landmarks + 52 blendshapes + 3D head pose (MediaPipe GPU/WASM)
 * 2. Optional user-loaded GNM ONNX predictor running locally via onnxruntime-web (WebGPU -> WASM)
 */
export class LocalGnmFaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private initPromise: Promise<void> | null = null;
  private onnxSession: ort.InferenceSession | null = null;
  private onnxInfo: GnmOnnxModelInfo | null = null;
  private cropCanvas: HTMLCanvasElement | null = null;
  private cropCtx: CanvasRenderingContext2D | null = null;
  private onnxBusy = false;
  private lastOnnxBlendshapes: Record<string, number> | null = null;
  private lastVideoTime = -1;

  private neutralHead: StoryFaceHeadPose = { turnLRDeg: 0, tiltFBDeg: 0, tiltLRDeg: 0 };
  private smoothHead: StoryFaceHeadPose = { turnLRDeg: 0, tiltFBDeg: 0, tiltLRDeg: 0 };
  private smoothBlendshapes: Record<string, number> = {};
  private latestRawHead: StoryFaceHeadPose = { turnLRDeg: 0, tiltFBDeg: 0, tiltLRDeg: 0 };

  public async init(): Promise<void> {
    if (this.landmarker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
      try {
        this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEDIAPIPE_FACE_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      } catch {
        this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEDIAPIPE_FACE_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        });
      }
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  /**
   * Loads an exported GNM ONNX facial blendshape predictor model locally on WebGPU (with WASM fallback).
   */
  public async loadCustomGnmOnnxModel(file: File): Promise<GnmOnnxModelInfo> {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;

    let session: ort.InferenceSession;
    let provider: 'webgpu' | 'wasm' = 'wasm';

    if (hasWebGpu) {
      try {
        session = await ort.InferenceSession.create(buffer, {
          executionProviders: ['webgpu', 'wasm'],
          graphOptimizationLevel: 'all',
        });
        provider = 'webgpu';
      } catch {
        session = await ort.InferenceSession.create(buffer, {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all',
        });
        provider = 'wasm';
      }
    } else {
      session = await ort.InferenceSession.create(buffer, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      provider = 'wasm';
    }

    const inputName = session.inputNames[0] ?? 'input';
    const outputName = session.outputNames[0] ?? 'output';

    // Inspect input metadata if available (defaults to 224x224 NCHW RGB)
    let inputHeight = 224;
    let inputWidth = 224;
    let isNhwc = false;
    const meta = (
      session as unknown as {
        inputMetadata?: Array<{ dimensions?: Array<number | string> }>;
      }
    ).inputMetadata?.[0];
    const dims = meta?.dimensions;
    if (Array.isArray(dims) && dims.length === 4) {
      const d1 = typeof dims[1] === 'number' && dims[1] > 0 ? dims[1] : null;
      const d2 = typeof dims[2] === 'number' && dims[2] > 0 ? dims[2] : null;
      const d3 = typeof dims[3] === 'number' && dims[3] > 0 ? dims[3] : null;
      if (d3 === 3 && d1 && d2) {
        isNhwc = true;
        inputHeight = d1;
        inputWidth = d2;
      } else if (d1 === 3 && d2 && d3) {
        isNhwc = false;
        inputHeight = d2;
        inputWidth = d3;
      }
    }

    let outputChannels = 68;
    const outMeta = (
      session as unknown as {
        outputMetadata?: Array<{ dimensions?: Array<number | string> }>;
      }
    ).outputMetadata?.[0];
    const outDims = outMeta?.dimensions;
    if (Array.isArray(outDims) && outDims.length >= 1) {
      const lastDim = outDims[outDims.length - 1];
      if (typeof lastDim === 'number' && lastDim > 0) {
        outputChannels = lastDim;
      }
    }

    if (this.onnxSession) {
      await this.onnxSession.release().catch(() => {});
    }
    this.onnxSession = session;
    this.lastOnnxBlendshapes = null;
    this.onnxInfo = {
      fileName: file.name,
      provider,
      inputName,
      outputName,
      inputWidth,
      inputHeight,
      isNhwc,
      outputChannels,
    };

    if (!this.cropCanvas) {
      this.cropCanvas = document.createElement('canvas');
      this.cropCtx = this.cropCanvas.getContext('2d', { willReadFrequently: true });
    }
    this.cropCanvas.width = inputWidth;
    this.cropCanvas.height = inputHeight;

    return this.onnxInfo;
  }

  public unloadCustomGnmOnnxModel(): void {
    if (this.onnxSession) {
      void this.onnxSession.release().catch(() => {});
      this.onnxSession = null;
    }
    this.onnxInfo = null;
    this.lastOnnxBlendshapes = null;
  }

  public getOnnxModelInfo(): GnmOnnxModelInfo | null {
    return this.onnxInfo;
  }

  public getActiveEngineKind(): FaceTrackerEngineKind {
    if (this.onnxInfo) {
      return this.onnxInfo.provider === 'webgpu' ? 'gnm-onnx-webgpu' : 'gnm-onnx-wasm';
    }
    return 'mediapipe-gpu';
  }

  /**
   * Sets the current observed head rotation as neutral (0 deg).
   */
  public recenterNeutralPose(): void {
    this.neutralHead = {
      turnLRDeg: this.latestRawHead.turnLRDeg,
      tiltFBDeg: this.latestRawHead.tiltFBDeg,
      tiltLRDeg: this.latestRawHead.tiltLRDeg,
    };
  }

  private dispatchOnnxFaceInference(
    video: HTMLVideoElement,
    landmarks: Array<{ x: number; y: number }>
  ): void {
    if (!this.onnxSession || !this.onnxInfo || !this.cropCanvas || !this.cropCtx || this.onnxBusy) {
      return;
    }
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw < 8 || vh < 8) return;

    // Compute tight padded square bounding box around face landmarks
    let minX = 1;
    let maxX = 0;
    let minY = 1;
    let maxY = 0;
    for (let i = 0; i < landmarks.length; i += 2) {
      const p = landmarks[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = ((minX + maxX) * 0.5) * vw;
    const cy = ((minY + maxY) * 0.5) * vh;
    const boxSize = Math.max((maxX - minX) * vw, (maxY - minY) * vh) * 1.45;
    const sx = clamp(cx - boxSize * 0.5, 0, Math.max(0, vw - 4));
    const sy = clamp(cy - boxSize * 0.5, 0, Math.max(0, vh - 4));
    const sw = clamp(boxSize, 4, vw - sx);
    const sh = clamp(boxSize, 4, vh - sy);

    const { inputWidth, inputHeight, isNhwc, inputName, outputName } = this.onnxInfo;
    this.cropCtx.drawImage(video, sx, sy, sw, sh, 0, 0, inputWidth, inputHeight);
    const imgData = this.cropCtx.getImageData(0, 0, inputWidth, inputHeight).data;

    const pixelCount = inputWidth * inputHeight;
    const floatData = new Float32Array(pixelCount * 3);
    if (isNhwc) {
      for (let i = 0, j = 0; i < pixelCount; i++, j += 4) {
        floatData[i * 3] = imgData[j] / 255;
        floatData[i * 3 + 1] = imgData[j + 1] / 255;
        floatData[i * 3 + 2] = imgData[j + 2] / 255;
      }
    } else {
      for (let i = 0, j = 0; i < pixelCount; i++, j += 4) {
        floatData[i] = imgData[j] / 255;
        floatData[pixelCount + i] = imgData[j + 1] / 255;
        floatData[pixelCount * 2 + i] = imgData[j + 2] / 255;
      }
    }

    const shape = isNhwc
      ? [1, inputHeight, inputWidth, 3]
      : [1, 3, inputHeight, inputWidth];
    const tensor = new ort.Tensor('float32', floatData, shape);
    this.onnxBusy = true;

    void this.onnxSession
      .run({ [inputName]: tensor })
      .then((outputs) => {
        const out = outputs[outputName] ?? Object.values(outputs)[0];
        if (!out || !(out.data instanceof Float32Array)) return;
        const arr = out.data;
        const names = arr.length >= 68 ? OPENXR_68_NAMES : ARKIT_52_NAMES;
        const mapped: Record<string, number> = {};
        const count = Math.min(arr.length, names.length);
        for (let i = 0; i < count; i++) {
          mapped[names[i]] = clamp(arr[i], 0, 1);
        }
        this.lastOnnxBlendshapes = mapped;
      })
      .catch(() => {
        // Keep last valid blendshapes if a single frame fails
      })
      .finally(() => {
        this.onnxBusy = false;
      });
  }

  /**
   * Processes one video frame locally and returns smoothed facial rig data.
   */
  public processVideoFrame(
    video: HTMLVideoElement,
    nowMs: number,
    options?: {
      smoothing?: number;
      expressionGain?: number;
      headGain?: number;
      invert?: Partial<LiveFaceInvertOptions>;
    }
  ): LiveFaceCaptureFrame | null {
    if (!this.landmarker || video.readyState < 2 || video.videoWidth < 8) {
      return null;
    }
    if (video.currentTime === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = video.currentTime;

    const result = this.landmarker.detectForVideo(video, nowMs);
    const landmarks = result.faceLandmarks?.[0];
    if (!landmarks || landmarks.length === 0) {
      return {
        active: true,
        hasFace: false,
        timestampMs: nowMs,
        engine: this.getActiveEngineKind(),
        faceParams: {},
        mouthShape: {},
        headPose: { ...this.smoothHead },
        blendshapes: {},
      };
    }

    // Extract base blendshapes from MediaPipe FaceLandmarker
    const mpBlendshapes: Record<string, number> = {};
    const categories = result.faceBlendshapes?.[0]?.categories;
    if (categories) {
      for (let i = 0; i < categories.length; i++) {
        const c = categories[i];
        if (c.categoryName && c.categoryName !== '_neutral') {
          mpBlendshapes[c.categoryName] = c.score;
        }
      }
    }

    // If user loaded a custom GNM ONNX WebGPU model, run async cropped inference and overlay its weights
    if (this.onnxSession && this.onnxInfo) {
      this.dispatchOnnxFaceInference(video, landmarks);
    }

    const rawBlendshapes = this.lastOnnxBlendshapes
      ? { ...mpBlendshapes, ...this.lastOnnxBlendshapes }
      : mpBlendshapes;

    // Exponential temporal smoothing for jitter-free cinematic facial animation
    const alpha = clamp(1 - (options?.smoothing ?? 0.35), 0.15, 0.92);
    for (const [key, val] of Object.entries(rawBlendshapes)) {
      const prev = this.smoothBlendshapes[key] ?? val;
      this.smoothBlendshapes[key] = prev + (val - prev) * alpha;
    }

    // Extract 3D head pose from facial transformation matrix
    const mat = result.facialTransformationMatrixes?.[0]?.data;
    if (mat) {
      this.latestRawHead = extractHeadPoseFromMatrix(mat);
    }
    const headGain = options?.headGain ?? 1.0;
    const inv = options?.invert;
    const turnSign = inv?.turnLR ? -1 : 1;
    const nodSign = inv?.tiltFB ? -1 : 1;
    const tiltSign = inv?.tiltLR ? -1 : 1;

    const targetTurn = clamp(
      ((this.latestRawHead.turnLRDeg ?? 0) - (this.neutralHead.turnLRDeg ?? 0)) *
        headGain *
        turnSign,
      -65,
      65
    );
    const targetTiltFB = clamp(
      ((this.latestRawHead.tiltFBDeg ?? 0) - (this.neutralHead.tiltFBDeg ?? 0)) *
        headGain *
        nodSign,
      -40,
      40
    );
    const targetTiltLR = clamp(
      ((this.latestRawHead.tiltLRDeg ?? 0) - (this.neutralHead.tiltLRDeg ?? 0)) *
        headGain *
        tiltSign,
      -40,
      40
    );

    const headAlpha = clamp(alpha * 0.85, 0.12, 0.85);
    this.smoothHead = {
      turnLRDeg: round3(
        (this.smoothHead.turnLRDeg ?? 0) + (targetTurn - (this.smoothHead.turnLRDeg ?? 0)) * headAlpha
      ),
      tiltFBDeg: round3(
        (this.smoothHead.tiltFBDeg ?? 0) + (targetTiltFB - (this.smoothHead.tiltFBDeg ?? 0)) * headAlpha
      ),
      tiltLRDeg: round3(
        (this.smoothHead.tiltLRDeg ?? 0) + (targetTiltLR - (this.smoothHead.tiltLRDeg ?? 0)) * headAlpha
      ),
    };

    const { faceParams, mouthShape } = mapBlendshapesToRigFrame(this.smoothBlendshapes, {
      expressionGain: options?.expressionGain ?? 1.0,
      includeRawMorphOverrides: true,
      invertEyeGaze: Boolean(inv?.eyeGaze),
      mirrorFace: Boolean(inv?.mirrorFace),
    });

    // Subsample landmarks (every 3rd point -> ~160 crisp overlay dots) for lightweight canvas drawing
    const landmarks2D: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < landmarks.length; i += 3) {
      landmarks2D.push({ x: landmarks[i].x, y: landmarks[i].y });
    }

    return {
      active: true,
      hasFace: true,
      timestampMs: nowMs,
      engine: this.getActiveEngineKind(),
      faceParams,
      mouthShape,
      headPose: { ...this.smoothHead },
      blendshapes: { ...this.smoothBlendshapes },
      landmarks2D,
    };
  }

  public dispose(): void {
    this.unloadCustomGnmOnnxModel();
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // ignore
      }
      this.landmarker = null;
    }
    this.initPromise = null;
    this.cropCanvas = null;
    this.cropCtx = null;
  }
}
