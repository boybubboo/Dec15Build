import type {
  StoryBeatMarker,
  StoryCameraLookCue,
  StoryMotionChainStep,
  StorySceneItem,
  StorySceneKeyframe,
  StorySceneState,
} from '../../types/maker';
import { clampNum, resolveMotionChainSpans } from './storyHelpers';
import { commitLayerPatchToItem, getActiveTargetLayer } from './storyLayerCurveHelpers';

export type TimelineSelectableTarget =
  | { kind: 'motionClip'; itemId: string; stepId: string }
  | { kind: 'keyframe'; itemId: string; keyframeId: string }
  | { kind: 'audioClip'; itemId: string }
  | { kind: 'cameraLookCue'; cueId: string }
  | { kind: 'beat'; beatId: string };

export interface ClipboardMotionClip {
  sourceItemId: string;
  step: StoryMotionChainStep;
  relStart: number;
  durationNorm: number;
}

export interface ClipboardAudioClip {
  item: StorySceneItem;
  relStart: number;
}

export interface ClipboardKeyframe {
  sourceItemId: string;
  kf: StorySceneKeyframe;
  relTime: number;
}

export interface ClipboardCameraLookCue {
  cue: StoryCameraLookCue;
  relTime: number;
}

export interface ClipboardBeat {
  beat: StoryBeatMarker;
  relTime: number;
}

export interface StoryTimelineClipboard {
  anchorNorm: number;
  motionClips: ClipboardMotionClip[];
  audioClips: ClipboardAudioClip[];
  keyframes: ClipboardKeyframe[];
  cues: ClipboardCameraLookCue[];
  beats: ClipboardBeat[];
}

export function timelineTargetKey(target: TimelineSelectableTarget): string {
  switch (target.kind) {
    case 'motionClip':
      return `motionClip:${target.itemId}:${target.stepId}`;
    case 'keyframe':
      return `keyframe:${target.itemId}:${target.keyframeId}`;
    case 'audioClip':
      return `audioClip:${target.itemId}`;
    case 'cameraLookCue':
      return `cameraLookCue:${target.cueId}`;
    case 'beat':
      return `beat:${target.beatId}`;
  }
}

export function dedupeTimelineTargets(
  targets: TimelineSelectableTarget[]
): TimelineSelectableTarget[] {
  const seen = new Set<string>();
  const out: TimelineSelectableTarget[] = [];
  for (const t of targets) {
    const k = timelineTargetKey(t);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(t);
    }
  }
  return out;
}

export function filterExistingTimelineTargets(
  scene: StorySceneState,
  targets: TimelineSelectableTarget[]
): TimelineSelectableTarget[] {
  return dedupeTimelineTargets(targets).filter((t) => {
    if (t.kind === 'motionClip') {
      const item = scene.items.find((i) => i.id === t.itemId);
      return Boolean(item?.motionChain?.some((s) => s.id === t.stepId));
    }
    if (t.kind === 'audioClip') {
      return scene.items.some((i) => i.id === t.itemId && i.kind === 'audio');
    }
    if (t.kind === 'keyframe') {
      const item = scene.items.find((i) => i.id === t.itemId);
      if (!item) return false;
      const layer = getActiveTargetLayer(item);
      return (
        layer.keyframes.some((k) => k.id === t.keyframeId) ||
        item.keyframes.some((k) => k.id === t.keyframeId)
      );
    }
    if (t.kind === 'cameraLookCue') {
      return Boolean((scene.cameraLookCues ?? []).some((c) => c.id === t.cueId));
    }
    if (t.kind === 'beat') {
      return Boolean((scene.beats ?? []).some((b) => b.id === t.beatId));
    }
    return false;
  });
}

export function clipboardItemCount(clipboard: StoryTimelineClipboard | null): number {
  if (!clipboard) return 0;
  return (
    clipboard.motionClips.length +
    clipboard.audioClips.length +
    clipboard.keyframes.length +
    clipboard.cues.length +
    clipboard.beats.length
  );
}

/**
 * Captures a deep snapshot of all selected timeline items anchored to the earliest
 * selected time so multi-clip relative timing is preserved when pasted at the playhead.
 */
export function snapshotTimelineClipboard(
  scene: StorySceneState,
  targets: TimelineSelectableTarget[]
): StoryTimelineClipboard | null {
  const valid = filterExistingTimelineTargets(scene, targets);
  if (valid.length === 0) return null;

  const rawMotion: { sourceItemId: string; step: StoryMotionChainStep; startTime: number; durationNorm: number }[] = [];
  const rawAudio: { item: StorySceneItem; startTime: number }[] = [];
  const rawKf: { sourceItemId: string; kf: StorySceneKeyframe; time: number }[] = [];
  const rawCues: { cue: StoryCameraLookCue; time: number }[] = [];
  const rawBeats: { beat: StoryBeatMarker; time: number }[] = [];

  for (const t of valid) {
    if (t.kind === 'motionClip') {
      const item = scene.items.find((i) => i.id === t.itemId);
      if (!item) continue;
      const spans = resolveMotionChainSpans(item.motionChain ?? []);
      const found = spans.find((sp) => sp.step.id === t.stepId);
      if (!found) continue;
      rawMotion.push({
        sourceItemId: item.id,
        step: { ...found.step },
        startTime: found.startTime,
        durationNorm: found.durationNorm,
      });
    } else if (t.kind === 'audioClip') {
      const item = scene.items.find((i) => i.id === t.itemId && i.kind === 'audio');
      if (!item) continue;
      rawAudio.push({
        item: {
          ...item,
          position: [...item.position],
          rotationDeg: [...item.rotationDeg],
          scale: [...item.scale],
          keyframes: item.keyframes.map((k) => ({ ...k })),
        },
        startTime: item.clipStart,
      });
    } else if (t.kind === 'keyframe') {
      const item = scene.items.find((i) => i.id === t.itemId);
      if (!item) continue;
      const layer = getActiveTargetLayer(item);
      const kf =
        layer.keyframes.find((k) => k.id === t.keyframeId) ??
        item.keyframes.find((k) => k.id === t.keyframeId);
      if (!kf) continue;
      rawKf.push({
        sourceItemId: item.id,
        kf: {
          ...kf,
          position: [...kf.position],
          rotationDeg: [...kf.rotationDeg],
          scale: [...kf.scale],
          puppetPose: kf.puppetPose
            ? Object.fromEntries(
                Object.entries(kf.puppetPose).map(([k, v]) => [k, v ? { ...v } : v])
              )
            : undefined,
          handPoses: kf.handPoses
            ? {
                left: kf.handPoses.left ? { ...kf.handPoses.left } : undefined,
                right: kf.handPoses.right ? { ...kf.handPoses.right } : undefined,
              }
            : undefined,
        },
        time: kf.time,
      });
    } else if (t.kind === 'cameraLookCue') {
      const cue = (scene.cameraLookCues ?? []).find((c) => c.id === t.cueId);
      if (!cue) continue;
      rawCues.push({ cue: { ...cue }, time: cue.time });
    } else if (t.kind === 'beat') {
      const beat = (scene.beats ?? []).find((b) => b.id === t.beatId);
      if (!beat) continue;
      rawBeats.push({ beat: { ...beat }, time: beat.time });
    }
  }

  const allTimes = [
    ...rawMotion.map((m) => m.startTime),
    ...rawAudio.map((a) => a.startTime),
    ...rawKf.map((k) => k.time),
    ...rawCues.map((c) => c.time),
    ...rawBeats.map((b) => b.time),
  ];
  if (allTimes.length === 0) return null;

  const anchorNorm = Math.min(...allTimes);
  return {
    anchorNorm,
    motionClips: rawMotion.map((m) => ({
      sourceItemId: m.sourceItemId,
      step: m.step,
      relStart: m.startTime - anchorNorm,
      durationNorm: m.durationNorm,
    })),
    audioClips: rawAudio.map((a) => ({
      item: a.item,
      relStart: a.startTime - anchorNorm,
    })),
    keyframes: rawKf.map((k) => ({
      sourceItemId: k.sourceItemId,
      kf: k.kf,
      relTime: k.time - anchorNorm,
    })),
    cues: rawCues.map((c) => ({
      cue: c.cue,
      relTime: c.time - anchorNorm,
    })),
    beats: rawBeats.map((b) => ({
      beat: b.beat,
      relTime: b.time - anchorNorm,
    })),
  };
}

/**
 * Deletes any combination of selected motion clips, audio clips, keyframes, cues, and beats
 * in a single immutable scene update.
 */
export function applyBatchDeleteTimelineTargets(
  scene: StorySceneState,
  targets: TimelineSelectableTarget[]
): StorySceneState {
  if (targets.length === 0) return scene;

  const motionByItem = new Map<string, Set<string>>();
  const kfByItem = new Map<string, Set<string>>();
  const audioIds = new Set<string>();
  const cueIds = new Set<string>();
  const beatIds = new Set<string>();

  for (const t of targets) {
    if (t.kind === 'motionClip') {
      let set = motionByItem.get(t.itemId);
      if (!set) {
        set = new Set();
        motionByItem.set(t.itemId, set);
      }
      set.add(t.stepId);
    } else if (t.kind === 'keyframe') {
      let set = kfByItem.get(t.itemId);
      if (!set) {
        set = new Set();
        kfByItem.set(t.itemId, set);
      }
      set.add(t.keyframeId);
    } else if (t.kind === 'audioClip') {
      audioIds.add(t.itemId);
    } else if (t.kind === 'cameraLookCue') {
      cueIds.add(t.cueId);
    } else if (t.kind === 'beat') {
      beatIds.add(t.beatId);
    }
  }

  const nextItems = scene.items
    .filter((item) => !(item.kind === 'audio' && audioIds.has(item.id)))
    .map((item) => {
      let updated = item;
      const dropSteps = motionByItem.get(item.id);
      if (dropSteps && dropSteps.size > 0) {
        const nextChain = (updated.motionChain ?? []).filter((st) => !dropSteps.has(st.id));
        const hasBaseLeft = nextChain.some(
          (s) => !s.bodyMask || s.bodyMask === 'fullBody' || s.bodyMask === 'legsOnly'
        );
        updated = {
          ...updated,
          motionChain: nextChain,
          ...(hasBaseLeft ? {} : { animSlot: 'idle', animSpeed: 1, animMirror: false }),
        };
      }
      const dropKfs = kfByItem.get(item.id);
      if (dropKfs && dropKfs.size > 0) {
        const activeLayer = getActiveTargetLayer(updated);
        updated = commitLayerPatchToItem(updated, activeLayer.id, (layer) => ({
          ...layer,
          keyframes: layer.keyframes.filter((kf) => !dropKfs.has(kf.id)),
        }));
      }
      return updated;
    });

  return {
    ...scene,
    items: nextItems,
    cameraLookCues:
      cueIds.size > 0
        ? (scene.cameraLookCues ?? []).filter((c) => !cueIds.has(c.id))
        : scene.cameraLookCues,
    beats:
      beatIds.size > 0
        ? (scene.beats ?? []).filter((b) => !beatIds.has(b.id))
        : scene.beats,
  };
}

/**
 * Pastes all clips/keyframes/cues/beats from a timeline clipboard starting at `playheadNorm`,
 * preserving relative timing offsets and assigning fresh IDs.
 */
export function applyPasteTimelineClipboard(
  scene: StorySceneState,
  clipboard: StoryTimelineClipboard,
  playheadNorm: number,
  preferredMotionItemId: string | null,
  makeId: () => string
): { nextScene: StorySceneState; pastedTargets: TimelineSelectableTarget[] } {
  const baseTime = clampNum(playheadNorm, 0, 0.96);
  const pastedTargets: TimelineSelectableTarget[] = [];

  // Group motion clips and keyframes by target character item (falling back to preferred item)
  const motionAdditions = new Map<string, StoryMotionChainStep[]>();
  const kfAdditions = new Map<string, StorySceneKeyframe[]>();

  const fallbackCharId =
    preferredMotionItemId && scene.items.some((i) => i.id === preferredMotionItemId && i.kind !== 'audio')
      ? preferredMotionItemId
      : scene.items.find((i) => i.kind !== 'audio')?.id ?? null;

  for (const m of clipboard.motionClips) {
    const targetItemId = scene.items.some((i) => i.id === m.sourceItemId && i.kind !== 'audio')
      ? m.sourceItemId
      : fallbackCharId;
    if (!targetItemId) continue;
    const startTime = clampNum(baseTime + m.relStart, 0, 0.96);
    const durationNorm = clampNum(m.durationNorm, 0.04, Math.max(0.04, 1 - startTime));
    const newId = `chain_${makeId()}`;
    const copy: StoryMotionChainStep = {
      ...m.step,
      id: newId,
      startTime,
      durationNorm,
    };
    const arr = motionAdditions.get(targetItemId) ?? [];
    arr.push(copy);
    motionAdditions.set(targetItemId, arr);
    pastedTargets.push({ kind: 'motionClip', itemId: targetItemId, stepId: newId });
  }

  for (const k of clipboard.keyframes) {
    const targetItemId = scene.items.some((i) => i.id === k.sourceItemId && i.kind !== 'audio')
      ? k.sourceItemId
      : fallbackCharId;
    if (!targetItemId) continue;
    const newId = `kf_${makeId()}`;
    const copy: StorySceneKeyframe = {
      ...k.kf,
      id: newId,
      time: clampNum(baseTime + k.relTime, 0, 1),
      position: [...k.kf.position],
      rotationDeg: [...k.kf.rotationDeg],
      scale: [...k.kf.scale],
      puppetPose: k.kf.puppetPose
        ? Object.fromEntries(
            Object.entries(k.kf.puppetPose).map(([pk, pv]) => [pk, pv ? { ...pv } : pv])
          )
        : undefined,
      handPoses: k.kf.handPoses
        ? {
            left: k.kf.handPoses.left ? { ...k.kf.handPoses.left } : undefined,
            right: k.kf.handPoses.right ? { ...k.kf.handPoses.right } : undefined,
          }
        : undefined,
    };
    const arr = kfAdditions.get(targetItemId) ?? [];
    arr.push(copy);
    kfAdditions.set(targetItemId, arr);
    pastedTargets.push({ kind: 'keyframe', itemId: targetItemId, keyframeId: newId });
  }

  let nextItems = scene.items.map((item) => {
    let updated = item;
    const addSteps = motionAdditions.get(item.id);
    if (addSteps && addSteps.length > 0) {
      // Materialize existing spans first so existing clips don't shift when new clips are appended
      const existingSpans = resolveMotionChainSpans(updated.motionChain ?? []).map((sp) => ({
        ...sp.step,
        startTime: sp.startTime,
        durationNorm: sp.durationNorm,
      }));
      updated = {
        ...updated,
        motionChain: [...existingSpans, ...addSteps],
      };
    }
    const addKfs = kfAdditions.get(item.id);
    if (addKfs && addKfs.length > 0) {
      const activeLayer = getActiveTargetLayer(updated);
      updated = commitLayerPatchToItem(updated, activeLayer.id, (layer) => ({
        ...layer,
        keyframes: [...layer.keyframes, ...addKfs].sort((a, b) => a.time - b.time),
      }));
    }
    return updated;
  });

  if (clipboard.audioClips.length > 0) {
    const pastedAudio: StorySceneItem[] = clipboard.audioClips.map((a) => {
      const newId = `story_${makeId()}`;
      const clipStart = clampNum(baseTime + a.relStart, 0, 0.96);
      const clipDuration = clampNum(a.item.clipDuration, 0.04, Math.max(0.04, 1 - clipStart));
      pastedTargets.push({ kind: 'audioClip', itemId: newId });
      return {
        ...a.item,
        id: newId,
        name: a.item.name.endsWith(' Copy') ? a.item.name : `${a.item.name} Copy`,
        clipStart,
        clipDuration,
        position: [...a.item.position],
        rotationDeg: [...a.item.rotationDeg],
        scale: [...a.item.scale],
        keyframes: a.item.keyframes.map((k) => ({ ...k })),
      };
    });
    nextItems = [...nextItems, ...pastedAudio];
  }

  let nextCues = scene.cameraLookCues ?? [];
  if (clipboard.cues.length > 0) {
    const pastedCues = clipboard.cues.map((c) => {
      const newId = `cue_${makeId()}`;
      pastedTargets.push({ kind: 'cameraLookCue', cueId: newId });
      return {
        ...c.cue,
        id: newId,
        time: clampNum(baseTime + c.relTime, 0, 1),
      };
    });
    nextCues = [...nextCues, ...pastedCues].sort((a, b) => a.time - b.time);
  }

  let nextBeats = scene.beats ?? [];
  if (clipboard.beats.length > 0) {
    const pastedBeats = clipboard.beats.map((b) => {
      const newId = `beat_${makeId()}`;
      pastedTargets.push({ kind: 'beat', beatId: newId });
      return {
        ...b.beat,
        id: newId,
        time: clampNum(baseTime + b.relTime, 0, 1),
      };
    });
    nextBeats = [...nextBeats, ...pastedBeats].sort((a, b) => a.time - b.time);
  }

  return {
    nextScene: {
      ...scene,
      items: nextItems,
      cameraLookCues: nextCues,
      beats: nextBeats,
    },
    pastedTargets,
  };
}

export interface TimelineBatchMoveOrigin {
  target: TimelineSelectableTarget;
  origTime: number;
  durationNorm: number;
}

/**
 * Moves a group of selected timeline elements together by `dxNorm` while keeping
 * every element clamped inside `[0, 1]`.
 */
export function applyBatchMoveTimelineTargets(
  scene: StorySceneState,
  origins: TimelineBatchMoveOrigin[],
  dxNorm: number
): StorySceneState {
  if (origins.length === 0) return scene;

  // Clamp group delta so the earliest item stays >= 0 and latest end stays <= 1
  let minAllowedDx = -Infinity;
  let maxAllowedDx = Infinity;
  for (const o of origins) {
    minAllowedDx = Math.max(minAllowedDx, -o.origTime);
    maxAllowedDx = Math.min(maxAllowedDx, 1 - (o.origTime + o.durationNorm));
  }
  const safeDx = clampNum(dxNorm, minAllowedDx, maxAllowedDx);

  const motionMoves = new Map<string, Map<string, number>>();
  const kfMoves = new Map<string, Map<string, number>>();
  const audioMoves = new Map<string, number>();
  const cueMoves = new Map<string, number>();
  const beatMoves = new Map<string, number>();

  for (const o of origins) {
    const nextStart = clampNum(o.origTime + safeDx, 0, Math.max(0, 1 - o.durationNorm));
    if (o.target.kind === 'motionClip') {
      let map = motionMoves.get(o.target.itemId);
      if (!map) {
        map = new Map();
        motionMoves.set(o.target.itemId, map);
      }
      map.set(o.target.stepId, nextStart);
    } else if (o.target.kind === 'keyframe') {
      let map = kfMoves.get(o.target.itemId);
      if (!map) {
        map = new Map();
        kfMoves.set(o.target.itemId, map);
      }
      map.set(o.target.keyframeId, clampNum(o.origTime + safeDx, 0, 1));
    } else if (o.target.kind === 'audioClip') {
      audioMoves.set(o.target.itemId, nextStart);
    } else if (o.target.kind === 'cameraLookCue') {
      cueMoves.set(o.target.cueId, clampNum(o.origTime + safeDx, 0, 1));
    } else if (o.target.kind === 'beat') {
      beatMoves.set(o.target.beatId, clampNum(o.origTime + safeDx, 0, 1));
    }
  }

  const nextItems = scene.items.map((item) => {
    let updated = item;
    if (item.kind === 'audio' && audioMoves.has(item.id)) {
      updated = { ...updated, clipStart: audioMoves.get(item.id)! };
    }
    const mMap = motionMoves.get(item.id);
    if (mMap && mMap.size > 0) {
      const spans = resolveMotionChainSpans(updated.motionChain ?? []);
      updated = {
        ...updated,
        motionChain: spans.map((sp) => ({
          ...sp.step,
          startTime: mMap.has(sp.step.id) ? mMap.get(sp.step.id)! : sp.startTime,
          durationNorm: sp.durationNorm,
        })),
      };
    }
    const kMap = kfMoves.get(item.id);
    if (kMap && kMap.size > 0) {
      const activeLayer = getActiveTargetLayer(updated);
      updated = commitLayerPatchToItem(updated, activeLayer.id, (layer) => ({
        ...layer,
        keyframes: layer.keyframes
          .map((kf) => (kMap.has(kf.id) ? { ...kf, time: kMap.get(kf.id)! } : kf))
          .sort((a, b) => a.time - b.time),
      }));
    }
    return updated;
  });

  return {
    ...scene,
    items: nextItems,
    cameraLookCues:
      cueMoves.size > 0
        ? (scene.cameraLookCues ?? [])
            .map((c) => (cueMoves.has(c.id) ? { ...c, time: cueMoves.get(c.id)! } : c))
            .sort((a, b) => a.time - b.time)
        : scene.cameraLookCues,
    beats:
      beatMoves.size > 0
        ? (scene.beats ?? [])
            .map((b) => (beatMoves.has(b.id) ? { ...b, time: beatMoves.get(b.id)! } : b))
            .sort((a, b) => a.time - b.time)
        : scene.beats,
  };
}
