import { loadAiPreferences } from '../../ai/aiPreferences';
import type { StorySceneState, StoryStoryboardShot } from '../../types/maker';
import { uid } from '../../utils/terrain';
import {
  clampNum,
  STORY_EXPRESSION_PRESETS,
  STORY_MOTION_PRESETS,
} from './storyHelpers';
import {
  compileStoryboardStateMachine,
  type StoryboardCompileOptions,
} from './storyStoryboardCompiler';

const VALID_FRAMINGS = new Set(['wide', 'medium', 'closeup', 'lowAngle']);
const VALID_SIDES = new Set(['front', 'threeQuarter', 'side', 'behind']);

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function inferMotionAndEmotionFromBeat(beat: string): {
  motionPresetId: string;
  walkStyle?: string;
  expressionId: string;
  propSide: StoryStoryboardShot['propSide'];
  cameraFraming: StoryStoryboardShot['cameraFraming'];
  cameraSide: StoryStoryboardShot['cameraSide'];
  cameraFollow: boolean;
  headTiltLRDeg: number;
  headTurnLRDeg: number;
} {
  const lower = beat.toLowerCase();
  let motionPresetId = 'mot_idle';
  let walkStyle: string | undefined;
  let cameraFollow = false;
  const hasSitVerb = /\b(sit|sits|sitting|sat|seat|seats|seated)\b/.test(lower);
  const hasStandUpVerb = /\b(gets? up|got up|stands? up|standing up|stood up|rises?|rising|steps? off)\b/.test(lower);
  const hasWalkVerb =
    /\b(walk|walks|walking|walked|stroll|strolls|strolling|step|steps|stepping|enter|enters|approach|approaches|wander|wanders|march|marches|creep|creeps|sneak|sneaks|sneaking|pace|paces|pacing|comes? back|comes? over)\b/.test(
      lower
    );

  if (/\b(run|runs|running|ran|sprint|sprints|dash|dashes|chase|chases)\b/.test(lower)) {
    motionPresetId = 'mot_run';
  } else if (hasSitVerb && !hasStandUpVerb) {
    motionPresetId = 'mot_sit';
  } else if (hasWalkVerb) {
    motionPresetId = 'mot_walk';
    if (/\b(happy|joy|skip|bounce)\b/.test(lower)) walkStyle = 'happy';
    else if (/\b(sad|slump|tired|slow)\b/.test(lower)) walkStyle = 'sad';
    else if (/\b(sneak|tiptoe|creep)\b/.test(lower)) walkStyle = 'sneaky';
    else if (/\b(strut|proud|bold)\b/.test(lower)) walkStyle = 'strut';
  } else if (/\b(wave|waves|waving|greet|greets|hello|hey)\b/.test(lower)) {
    motionPresetId = 'mot_wave';
  } else if (/\b(dance|dances|dancing|celebrate|groove)\b/.test(lower)) {
    motionPresetId = 'mot_dance';
  } else if (/\b(jump|jumps|jumping|leap|leaps|hop|hops)\b/.test(lower)) {
    motionPresetId = 'mot_jump';
  } else if (/\b(talk|talks|talking|say|says|ask|asks|whisper|whispers|shout|shouts|explain|explains|speak|speaks)\b|"/.test(lower)) {
    motionPresetId = 'mot_talk';
  }

  let propSide: StoryStoryboardShot['propSide'] | undefined = undefined;
  if (motionPresetId === 'mot_sit') propSide = 'onTop';
  else if (/\b(in front of|front of)\b/.test(lower)) propSide = 'front';
  else if (/\b(behind|back of|rear of|around the back)\b/.test(lower)) propSide = 'behind';
  else if (/\b(left of|to the left)\b/.test(lower)) propSide = 'left';
  else if (/\b(right of|to the right)\b/.test(lower)) propSide = 'right';

  let expressionId = 'neutral';
  let headTiltLRDeg = 0;
  let headTurnLRDeg = 0;
  if (/\b(laugh|laughs|smile|smiles|happy|grin|grins|joy|delight|cheer)\b/.test(lower)) {
    expressionId = 'happy';
    headTiltLRDeg = 6;
  } else if (/\b(surpris|gasp|gasps|shock|whoa|wait|what\?!)\b/.test(lower)) {
    expressionId = 'surprised';
    headTiltLRDeg = -5;
  } else if (/\b(angr|mad|furious|glare|glares|yell|yells|annoy)\b/.test(lower)) {
    expressionId = 'angry';
  } else if (/\b(sad|sigh|sighs|cry|cries|upset|lonely|sorrow)\b/.test(lower)) {
    expressionId = 'sad';
  } else if (/\b(confus|wonder|wonders|huh|think|thinks|puzzl|scratch)\b/.test(lower)) {
    expressionId = 'confused';
    headTiltLRDeg = 12;
    headTurnLRDeg = -14;
  } else if (/\b(smirk|smirks|sly|mischief|wink|winks)\b/.test(lower)) {
    expressionId = 'smirk';
    headTurnLRDeg = 10;
  } else if (/\b(excit|thrill|amazing|wow)\b/.test(lower)) {
    expressionId = 'excited';
  }

  let cameraFraming: StoryStoryboardShot['cameraFraming'] = 'medium';
  let cameraSide: StoryStoryboardShot['cameraSide'] = 'front';
  if (motionPresetId === 'mot_walk' || motionPresetId === 'mot_run') {
    cameraFraming = 'wide';
    cameraSide = 'threeQuarter';
  } else if (expressionId !== 'neutral' || /\b(face|eyes|whisper|react|stare)\b/.test(lower)) {
    cameraFraming = 'closeup';
  }

  return {
    motionPresetId,
    walkStyle,
    expressionId,
    propSide,
    cameraFraming,
    cameraSide,
    cameraFollow,
    headTiltLRDeg,
    headTurnLRDeg,
  };
}

function findMentionedProp(
  text: string,
  sceneState: StorySceneState
): { id: string; name: string } | null {
  const lower = text.toLowerCase();
  const props = sceneState.items.filter((i) => i.kind === 'object' && i.visible);
  for (const p of props) {
    const pLower = p.name.toLowerCase();
    if (lower.includes(pLower)) return { id: p.id, name: p.name };
    const tokens = pLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    if (tokens.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(lower))) {
      return { id: p.id, name: p.name };
    }
  }
  return null;
}

function applyStoryboardContinuity(
  shots: StoryStoryboardShot[],
  sceneState: StorySceneState
): StoryStoryboardShot[] {
  const defaultSitProp = sceneState.items.find(
    (p) =>
      p.kind === 'object' &&
      p.visible &&
      /log|bench|chair|seat|stump|crate|sofa|couch/i.test(p.name)
  );
  const charState = new Map<
    string,
    {
      seated: boolean;
      propId: string | null;
      propName: string | null;
      propSide: StoryStoryboardShot['propSide'];
      cameraFraming: StoryStoryboardShot['cameraFraming'];
      cameraSide: StoryStoryboardShot['cameraSide'];
    }
  >();

  return shots.map((shot, idx) => {
    const key = shot.characterId ?? shot.characterName ?? 'default';
    const prev = charState.get(key);
    const lowerBeat = shot.beatSummary.toLowerCase();
    const standsUp =
      /\b(gets? up|got up|stands? up|standing up|stood up|rises?|rising|steps? off)\b/.test(
        lowerBeat
      );
    const isLoco =
      shot.motionPresetId === 'mot_walk' ||
      shot.motionPresetId === 'mot_walk_brisk' ||
      shot.motionPresetId === 'mot_run' ||
      shot.motionPresetId === 'mot_sprint' ||
      shot.motionPresetId === 'mot_jump' ||
      shot.motionPresetId === 'mot_dance';

    let nextMotion = shot.motionPresetId;
    let nextTargetPropId = shot.targetPropId ?? prev?.propId ?? null;
    let nextTargetPropName = shot.targetPropName ?? prev?.propName ?? null;
    const explicitSide = shot.propSide;
    let nextPropSide = explicitSide ?? prev?.propSide ?? (nextMotion === 'mot_sit' ? 'onTop' : 'front');

    // Only treat as a side change when the beat EXPLICITLY names a different side (e.g. 'behind' after 'onTop'/'front')
    const explicitSideChanged = Boolean(
      prev && explicitSide && nextTargetPropId && explicitSide !== prev.propSide
    );

    // Context-aware pose continuity: if already seated and not getting up, not moving to a new side, and not walking, STAY SEATED!
    if (
      prev?.seated &&
      !standsUp &&
      !isLoco &&
      !explicitSideChanged &&
      (nextMotion === 'mot_idle' || nextMotion === 'mot_talk')
    ) {
      nextMotion = 'mot_sit';
      nextPropSide = 'onTop';
    }

    // If explicitly moving to a different side of the prop (e.g. behind/left/right) without a walk verb, walk there
    if (
      explicitSideChanged &&
      explicitSide !== 'onTop' &&
      nextMotion !== 'mot_sit' &&
      !isLoco &&
      nextTargetPropId
    ) {
      nextMotion = 'mot_walk';
    }

    let sitBlendStart = shot.sitBlendStart;
    let sitBlendEnd = shot.sitBlendEnd;
    if (prev?.seated && standsUp && nextMotion === 'mot_idle') {
      // Smoothly stand up in place instead of walking!
      sitBlendStart = 1;
      sitBlendEnd = 0;
      nextPropSide = 'front';
    }

    if (nextMotion === 'mot_sit') {
      if (!nextTargetPropId && defaultSitProp) {
        nextTargetPropId = defaultSitProp.id;
        nextTargetPropName = defaultSitProp.name;
      }
      nextPropSide = 'onTop';
    } else if (nextPropSide === 'onTop') {
      nextPropSide = 'front';
    }

    // Camera continuity: gravitate toward previous shot's framing & side unless moving or strong reaction
    const sameSpotAsPrev =
      Boolean(prev) &&
      nextTargetPropId === prev?.propId &&
      nextPropSide === prev?.propSide &&
      !isLoco &&
      !explicitSideChanged;
    const hasStrongReaction = shot.expressionId !== 'neutral' || Boolean(shot.dialogueText);
    const nextCameraSide =
      idx > 0 && prev && !explicitSideChanged ? prev.cameraSide : shot.cameraSide;
    const nextCameraFraming =
      sameSpotAsPrev && prev && !hasStrongReaction
        ? prev.cameraFraming
        : shot.cameraFraming;

    charState.set(key, {
      seated: nextMotion === 'mot_sit',
      propId: nextTargetPropId,
      propName: nextTargetPropName,
      propSide: nextPropSide,
      cameraFraming: nextCameraFraming,
      cameraSide: nextCameraSide,
    });

    const motionLabel =
      STORY_MOTION_PRESETS.find((m) => m.id === nextMotion)?.label ?? 'Beat';
    const syncedTitle = /^Shot \d+ · /.test(shot.title)
      ? `Shot ${idx + 1} · ${motionLabel}`
      : shot.title;

    return {
      ...shot,
      title: syncedTitle,
      motionPresetId: nextMotion,
      targetPropId: nextTargetPropId,
      targetPropName: nextTargetPropName,
      propSide: nextPropSide,
      sitBlendStart,
      sitBlendEnd,
      cameraFraming: nextCameraFraming,
      cameraSide: nextCameraSide,
      cameraFollow: false,
    };
  });
}

export function buildHeuristicStoryboard(
  scriptText: string,
  sceneState: StorySceneState
): StoryStoryboardShot[] {
  const chars = sceneState.items.filter((i) => i.kind === 'character');
  const defaultChar = chars[0] ?? null;
  const rawChunks = scriptText
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  const beats = rawChunks.length > 0 ? rawChunks.slice(0, 10) : ['Character stands ready and looks around'];

  let lastProp: { id: string; name: string } | null = null;
  const rawShots: StoryStoryboardShot[] = beats.map((beat, idx) => {
    const matchedChar =
      chars.find((c) => beat.toLowerCase().includes(c.name.toLowerCase())) ?? defaultChar;
    const mentionedProp = findMentionedProp(beat, sceneState);
    if (mentionedProp) lastProp = mentionedProp;
    const quotedMatch = beat.match(/["“]([^"”]+)["”]/);
    const colonMatch = beat.match(/^[A-Za-z0-9 _-]+:\s*(.+)$/);
    const dialogueText = quotedMatch?.[1] ?? colonMatch?.[1] ?? undefined;
    const inferred = inferMotionAndEmotionFromBeat(beat);
    const targetProp =
      mentionedProp ??
      (inferred.motionPresetId === 'mot_sit' ? lastProp ?? findMentionedProp('log bench chair seat', sceneState) : null);
    const dur = dialogueText
      ? clampNum(Number((1.6 + dialogueText.split(/\s+/).length * 0.38).toFixed(1)), 2.2, 8)
      : inferred.motionPresetId === 'mot_walk'
      ? 3.5
      : 2.5;

    return {
      id: `shot_${uid()}`,
      title: `Shot ${idx + 1} · ${
        STORY_MOTION_PRESETS.find((m) => m.id === inferred.motionPresetId)?.label ?? 'Beat'
      }`,
      beatSummary: beat,
      durationSec: dur,
      characterId: matchedChar?.id ?? null,
      characterName: matchedChar?.name ?? 'Character',
      targetPropId: targetProp?.id ?? null,
      targetPropName: targetProp?.name ?? null,
      propSide: inferred.propSide,
      propOffset: [0, 0, 0],
      motionPresetId: inferred.motionPresetId,
      walkStyle: inferred.walkStyle,
      motionSpeed: 1.0,
      expressionId: inferred.expressionId,
      headTiltLRDeg: inferred.headTiltLRDeg,
      headTiltFBDeg: 0,
      headTurnLRDeg: inferred.headTurnLRDeg,
      dialogueText,
      cameraFraming: inferred.cameraFraming,
      cameraSide: inferred.cameraSide,
      cameraFollow: inferred.cameraFollow,
      lookAtTargetName: chars.length > 1
        ? chars.find((c) => c.id !== matchedChar?.id)?.name ?? 'camera'
        : 'camera',
    };
  });
  return applyStoryboardContinuity(rawShots, sceneState);
}

function sanitizeShotFromAi(
  raw: Record<string, unknown>,
  idx: number,
  sceneState: StorySceneState
): StoryStoryboardShot {
  const chars = sceneState.items.filter((i) => i.kind === 'character');
  const charNameRaw = typeof raw.characterName === 'string' ? raw.characterName.trim() : '';
  const matchedChar =
    chars.find((c) => c.id === raw.characterId) ??
    chars.find((c) => c.name.toLowerCase() === charNameRaw.toLowerCase()) ??
    chars[0] ??
    null;

  const motionIdRaw = typeof raw.motionPresetId === 'string' ? raw.motionPresetId : 'mot_idle';
  const motionPresetId = STORY_MOTION_PRESETS.some((m) => m.id === motionIdRaw)
    ? motionIdRaw
    : 'mot_idle';

  const expRaw = typeof raw.expressionId === 'string' ? raw.expressionId : 'neutral';
  const expressionId = STORY_EXPRESSION_PRESETS.some((e) => e.id === expRaw)
    ? expRaw
    : 'neutral';

  const framingRaw = typeof raw.cameraFraming === 'string' ? raw.cameraFraming : 'medium';
  const cameraFraming = VALID_FRAMINGS.has(framingRaw)
    ? (framingRaw as StoryStoryboardShot['cameraFraming'])
    : 'medium';

  const sideRaw = typeof raw.cameraSide === 'string' ? raw.cameraSide : 'front';
  const cameraSide = VALID_SIDES.has(sideRaw)
    ? (sideRaw as StoryStoryboardShot['cameraSide'])
    : 'front';

  const propNameRaw = typeof raw.targetPropName === 'string' ? raw.targetPropName.trim() : '';
  const beatStr = typeof raw.beatSummary === 'string' ? raw.beatSummary : '';
  const matchedProp =
    (typeof raw.targetPropId === 'string'
      ? sceneState.items.find((i) => i.id === raw.targetPropId && i.kind === 'object')
      : undefined) ??
    (propNameRaw
      ? sceneState.items.find(
          (i) => i.kind === 'object' && i.name.toLowerCase() === propNameRaw.toLowerCase()
        )
      : undefined) ??
    findMentionedProp(beatStr, sceneState);

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `shot_${uid()}`,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim()
        : `Shot ${idx + 1}`,
    beatSummary:
      typeof raw.beatSummary === 'string' && raw.beatSummary.trim()
        ? raw.beatSummary.trim()
        : `Beat ${idx + 1}`,
    durationSec: clampNum(Number(raw.durationSec) || 2.8, 1.0, 15),
    characterId: matchedChar?.id ?? null,
    characterName: matchedChar?.name ?? (charNameRaw || 'Character'),
    targetPropId: matchedProp?.id ?? null,
    targetPropName: matchedProp?.name ?? null,
    propSide: (['onTop', 'front', 'behind', 'left', 'right'].includes(String(raw.propSide))
      ? raw.propSide
      : motionPresetId === 'mot_sit'
      ? 'onTop'
      : undefined) as StoryStoryboardShot['propSide'],
    propOffset: [0, 0, 0],
    motionPresetId,
    walkStyle: typeof raw.walkStyle === 'string' ? raw.walkStyle : undefined,
    motionSpeed: clampNum(Number(raw.motionSpeed) || 1.0, 0.5, 1.8),
    expressionId,
    headTiltLRDeg: clampNum(Number(raw.headTiltLRDeg) || 0, -45, 45),
    headTiltFBDeg: clampNum(Number(raw.headTiltFBDeg) || 0, -45, 45),
    headTurnLRDeg: clampNum(Number(raw.headTurnLRDeg) || 0, -75, 75),
    dialogueText:
      typeof raw.dialogueText === 'string' && raw.dialogueText.trim()
        ? raw.dialogueText.trim()
        : undefined,
    cameraFraming,
    cameraSide,
    cameraFollow: Boolean(raw.cameraFollow),
    lookAtTargetName:
      typeof raw.lookAtTargetName === 'string' && raw.lookAtTargetName.trim()
        ? raw.lookAtTargetName.trim()
        : null,
  };
}

export async function generateStoryboardFromScript(
  scriptText: string,
  sceneState: StorySceneState
): Promise<{ shots: StoryStoryboardShot[]; usedAi: boolean; note?: string }> {
  const chars = sceneState.items
    .filter((i) => i.kind === 'character')
    .map((c) => c.name);
  const props = sceneState.items
    .filter((i) => i.kind === 'object')
    .map((p) => p.name);

  const prefs = loadAiPreferences();
  const systemPrompt = `You are a 3D Film Storyboarder. Break the user's pure narrative/dialogue script into a clear sequence of camera & acting shots.
Rules:
- Each shot MUST take context from its previous beat: preserve location (targetPropName), pose (stay mot_sit if seated until explicitly standing up/walking), and camera (keep cameraSide and cameraFraming stable unless the character moves to a new spot or has a key reaction).
- Only use mot_walk / mot_walk_brisk / mot_run / mot_sprint when the character is physically walking or traveling to a new spot.
- Set propSide to "onTop" ONLY when sitting on a prop; use "front", "behind", "left", or "right" when standing or walking near a prop. Keep cameraFollow false unless actively tracking a long walk.
Return ONLY valid JSON:
{
  "shots": [
    {
      "title": "Shot 1 · Short Label",
      "beatSummary": "One-sentence description of what happens",
      "durationSec": 2.8,
      "characterName": "exact name from cast",
      "targetPropName"?: "exact prop name from SCENE PROPS if interacting with/sitting on/walking to a prop, else null",
      "propSide"?: "onTop" | "front" | "behind" | "left" | "right",
      "motionPresetId": "mot_idle" | "mot_sit" | "mot_walk" | "mot_walk_brisk" | "mot_run" | "mot_sprint" | "mot_jump" | "mot_action" | "mot_wave" | "mot_talk" | "mot_dance",
      "walkStyle"?: "casual" | "optimistic" | "happy" | "sad" | "babySteps" | "slow" | "strut" | "sneaky",
      "motionSpeed": 1.0,
      "expressionId": "neutral" | "happy" | "surprised" | "angry" | "sad" | "confused" | "smirk" | "excited",
      "headTiltLRDeg"?: number (-30..30),
      "headTiltFBDeg"?: number (-25..25),
      "headTurnLRDeg"?: number (-50..50),
      "dialogueText"?: string,
      "cameraFraming": "wide" | "medium" | "closeup" | "lowAngle",
      "cameraSide": "front" | "threeQuarter" | "side" | "behind",
      "cameraFollow": boolean,
      "lookAtTargetName"?: "camera" | string | null
    }
  ]
}`;

  const userPrompt = `SCENE CAST: ${chars.join(', ') || 'Character'}
SCENE PROPS: ${props.join(', ') || 'None'}

SCRIPT:
${scriptText}`;

  try {
    const resp = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: prefs.provider,
        model: prefs.provider === 'gemini' ? prefs.geminiModel : prefs.openaiModel,
        apiKey: prefs.provider === 'gemini' ? prefs.geminiApiKey : prefs.openaiApiKey,
        systemPrompt,
        userPrompt,
        temperature: 0.45,
      }),
    });
    if (!resp.ok) {
      return {
        shots: buildHeuristicStoryboard(scriptText, sceneState),
        usedAi: false,
        note: 'Generated locally from script beats (configure an AI key in AI Preferences for full LLM directing).',
      };
    }
    const data = (await resp.json()) as { text?: string };
    const parsed = data.text ? extractJsonObject(data.text) : null;
    const rawShots = parsed && Array.isArray(parsed.shots) ? parsed.shots : null;
    if (!rawShots || rawShots.length === 0) {
      return {
        shots: buildHeuristicStoryboard(scriptText, sceneState),
        usedAi: false,
        note: 'Parsed locally from script beats.',
      };
    }
    return {
      shots: applyStoryboardContinuity(
        rawShots
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((s, idx) => sanitizeShotFromAi(s, idx, sceneState)),
        sceneState
      ),
      usedAi: true,
    };
  } catch {
    return {
      shots: buildHeuristicStoryboard(scriptText, sceneState),
      usedAi: false,
      note: 'Generated locally from script beats.',
    };
  }
}

export async function refineStoryboardShot(
  shot: StoryStoryboardShot,
  instruction: string,
  sceneState: StorySceneState
): Promise<StoryStoryboardShot> {
  const prefs = loadAiPreferences();
  const systemPrompt = `You refine a single 3D Storyboard Shot JSON based on the director's note. Return ONLY valid JSON for the updated shot object.`;
  const userPrompt = `CURRENT SHOT:
${JSON.stringify(shot, null, 2)}

DIRECTOR NOTE:
${instruction}`;

  try {
    const resp = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: prefs.provider,
        model: prefs.provider === 'gemini' ? prefs.geminiModel : prefs.openaiModel,
        apiKey: prefs.provider === 'gemini' ? prefs.geminiApiKey : prefs.openaiApiKey,
        systemPrompt,
        userPrompt,
        temperature: 0.35,
      }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { text?: string };
      const parsed = data.text ? extractJsonObject(data.text) : null;
      if (parsed) {
        return {
          ...sanitizeShotFromAi(parsed, 0, sceneState),
          id: shot.id,
          thumbnailUrl: shot.thumbnailUrl,
        };
      }
    }
  } catch {
    // fall through to local refinement
  }

  const inferred = inferMotionAndEmotionFromBeat(`${shot.beatSummary} ${instruction}`);
  return {
    ...shot,
    motionPresetId: inferred.motionPresetId !== 'mot_idle' ? inferred.motionPresetId : shot.motionPresetId,
    expressionId: inferred.expressionId !== 'neutral' ? inferred.expressionId : shot.expressionId,
    cameraFraming: /\b(close|head|face)\b/i.test(instruction)
      ? 'closeup'
      : /\b(wide|full)\b/i.test(instruction)
      ? 'wide'
      : /\b(low)\b/i.test(instruction)
      ? 'lowAngle'
      : shot.cameraFraming,
    cameraSide: /\b(behind|back)\b/i.test(instruction)
      ? 'behind'
      : /\b(side|profile)\b/i.test(instruction)
      ? 'side'
      : /\b(3\/4|quarter)\b/i.test(instruction)
      ? 'threeQuarter'
      : shot.cameraSide,
  };
}

export function compileStoryboardToScene(
  shots: StoryStoryboardShot[],
  sceneState: StorySceneState,
  options?: StoryboardCompileOptions
): { nextScene: StorySceneState; summary: string } {
  return compileStoryboardStateMachine(shots, sceneState, options);
}
