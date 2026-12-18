import assert from 'node:assert/strict';
import test from 'node:test';
import type { StorySceneState, StoryStoryboardShot } from '../../types/maker';
import { evaluateItemTransformAtTime } from './storyHelpers';
import { compileStoryboardStateMachine } from './storyStoryboardCompiler';
import type { TargetPropBounds } from './storyPinPathPlanner';

function makeTestScene(): { scene: StorySceneState; logBounds: TargetPropBounds } {
  // Nigel starts ~3m (10ft) behind the log, which is in front-right at [1.5, 0, 1.5]
  const logBounds: TargetPropBounds = {
    min: [0.3, 0, 1.15],
    max: [2.7, 0.48, 1.85],
    center: [1.5, 0.24, 1.5],
    size: [2.4, 0.48, 0.7],
  };

  const scene: StorySceneState = {
    version: 1,
    duration: 12,
    activeCameraId: 'cam_main',
    cameras: [
      {
        id: 'cam_main',
        name: 'Main Camera',
        position: [4, 2.5, 5],
        target: [0, 1, 0],
        fov: 45,
      },
    ],
    cameraCues: [],
    lights: [],
    items: [
      {
        id: 'char_nigel',
        name: 'Nigel',
        kind: 'character',
        visible: true,
        position: [0.5, 0, -1.6],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        animSlot: 'idle',
        animSpeed: 1,
        keyframes: [],
        motionChain: [],
      },
      {
        id: 'prop_log',
        name: 'Fallen Log',
        kind: 'object',
        visible: true,
        position: [1.5, 0, 1.5],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        animSlot: 'idle',
        animSpeed: 1,
        keyframes: [],
      },
    ],
  } as unknown as StorySceneState;

  return { scene, logBounds };
}

test('compiles sit -> stay seated -> stand up & walk behind -> crouch -> walk back & sit with zero sliding and obstacle detours', () => {
  const { scene, logBounds } = makeTestScene();

  const shots: StoryStoryboardShot[] = [
    {
      id: 's1',
      title: 'Shot 1 · Sit on log',
      beatSummary: 'Nigel walks to the fallen log and sits down on it.',
      durationSec: 4.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'onTop',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_sit',
      motionSpeed: 1.0,
      expressionId: 'neutral',
      cameraFraming: 'medium',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
    {
      id: 's2',
      title: 'Shot 2 · Seated idle',
      beatSummary: 'He stays seated on the log looking around calmly.',
      durationSec: 3.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'onTop',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_sit',
      motionSpeed: 1.0,
      expressionId: 'confused',
      cameraFraming: 'medium',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
    {
      id: 's3',
      title: 'Shot 3 · Get up and walk behind log',
      beatSummary: 'Nigel gets up and walks around to the back of the log.',
      durationSec: 4.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'behind',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_walk',
      motionSpeed: 1.0,
      expressionId: 'neutral',
      cameraFraming: 'wide',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
    {
      id: 's4',
      title: 'Shot 4 · Crouch behind log',
      beatSummary: 'He crouches down behind the log to inspect it closely.',
      durationSec: 3.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'behind',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_idle',
      motionSpeed: 1.0,
      expressionId: 'confused',
      cameraFraming: 'closeup',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
    {
      id: 's5',
      title: 'Shot 5 · Walk back and sit down',
      beatSummary: 'He gets back up, walks back to the front of the log, and sits down.',
      durationSec: 4.0,
      characterId: 'char_nigel',
      characterName: 'Nigel',
      targetPropId: 'prop_log',
      targetPropName: 'Fallen Log',
      propSide: 'onTop',
      propOffset: [0, 0, 0],
      motionPresetId: 'mot_sit',
      motionSpeed: 1.0,
      expressionId: 'happy',
      cameraFraming: 'medium',
      cameraSide: 'threeQuarter',
      cameraFollow: false,
    },
  ];

  const { nextScene } = compileStoryboardStateMachine(shots, scene, {
    measureItemBounds: (id) => (id === 'prop_log' ? logBounds : null),
    sampleGroundY: () => 0,
  });

  const nigel = nextScene.items.find((i) => i.id === 'char_nigel')!;
  assert.ok(nigel, 'Nigel should exist');
  assert.equal(nextScene.duration, 18);

  const chain = nigel.motionChain ?? [];
  assert.ok(chain.length >= 6, 'Should emit explicit transition steps (walk, sit, stand-off, walk, crouch/idle, walk, sit)');

  // All locomotion steps must have autoTravel: false so spline keyframes control XZ without sliding
  for (const step of chain) {
    if (step.slot === 'walk' || step.slot === 'run') {
      assert.equal(step.autoTravel, false, `Locomotion step ${step.id} must have autoTravel: false`);
    }
  }

  // Shot 2 (t = 4s..7s => norm 4/18..7/18) is seated idle: position must be locked on top of the log with zero sliding!
  const s2Start = evaluateItemTransformAtTime(nigel, 4.2 / 18);
  const s2Mid = evaluateItemTransformAtTime(nigel, 5.5 / 18);
  const s2End = evaluateItemTransformAtTime(nigel, 6.8 / 18);
  assert.ok(s2Mid.position[1] > 0.3, `Expected seated Y on top of log (> 0.3), got ${s2Mid.position[1]}`);
  assert.ok(
    Math.hypot(s2End.position[0] - s2Start.position[0], s2End.position[2] - s2Start.position[2]) < 0.01,
    'Character must NOT slide while seated in Shot 2'
  );

  // Shot 3 (t = 7s..11s): must include a step-off idle transition AND a walk step to behind the log
  const s3StartPos = evaluateItemTransformAtTime(nigel, 7.05 / 18).position;
  const s3EndPos = evaluateItemTransformAtTime(nigel, 10.95 / 18).position;
  assert.ok(s3StartPos[1] > 0.3, 'Starts Shot 3 seated on log');
  assert.ok(s3EndPos[1] < 0.05, `Ends Shot 3 standing on ground behind log, got y=${s3EndPos[1]}`);
  assert.ok(s3EndPos[2] < logBounds.min[2], `Ends Shot 3 behind the log (z < ${logBounds.min[2]}), got z=${s3EndPos[2]}`);

  // Shot 4 (t = 11s..14s): emits crouch puppetPose keyframe
  const hasCrouchPose = (nigel.keyframes ?? []).some(
    (k) => k.kind === 'pose' && (k.puppetPose?.hips?.offsetY ?? 0) < -0.15
  );
  assert.ok(hasCrouchPose, 'Shot 4 should emit a crouch puppet pose keyframe');

  // Shot 5 (t = 14s..18s): returns to sit on top of the log at exact seat contact
  const s5End = evaluateItemTransformAtTime(nigel, 17.9 / 18);
  assert.ok(s5End.position[1] > 0.3, `Expected final seated Y on log (> 0.3), got ${s5End.position[1]}`);
  assert.ok(
    Math.hypot(s5End.position[0] - logBounds.center[0], s5End.position[2] - logBounds.center[2]) < 0.25,
    'Final seated position must be centered on the log'
  );

  // Stage-space cameras: steady tripod (followItemId: null) and deduplicated when framing/side match
  const sbCams = nextScene.cameras.filter((c) => c.id.startsWith('cam_sb_'));
  assert.equal(sbCams.length, 3, 'Should deduplicate identical (medium/threeQuarter) cameras into 3 unique stage cameras');
  for (const c of sbCams) {
    assert.equal(c.followItemId, null, 'Stage cameras should not spin with body-yaw follow');
    assert.equal(c.lookAtItemId, 'char_nigel', 'Stage cameras should stay focused on Nigel');
  }
});
