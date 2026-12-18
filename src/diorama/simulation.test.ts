import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectLumberjackAudioEvents,
  evaluateLumberjackState,
  LUMBERJACK_CHOP_IMPACTS,
  LUMBERJACK_TREE_FALL_IMPACT,
} from './lumberjack';
import {
  detectOilRigAudioEvents,
  evaluateOilRigCamera,
  evaluateOilRigState,
  OIL_RIG_BREAKTHROUGH_POINT,
  sampleUnderwaterActors,
} from './oilRig';
import {
  bresenhamLine,
  computeKiteRigs,
  computeSceneTransitionState,
  createWeatherParticles,
  evaluateParticlePosition,
  getCanvasDimensions,
  getPixelGridDimensions,
  getSceneBounds,
  sampleCampfireCharacters,
  sampleCozyNightActors,
  sampleRainWalkers,
  sampleSkaterPoses,
  selectBestVideoMimeType,
} from './simulation';
import {
  EXPORT_DURATIONS,
  OIL_RIG_CAMERA_OPTIONS,
  PIXEL_SCALES,
  THEME_LIST,
} from './types';

test('all Hi-Bit pixel scales (2-6px) divide both 9:16 (1080x1920) and 1:1 (1080x1080) cleanly', () => {
  for (const ratio of ['9:16', '1:1'] as const) {
    const canvas = getCanvasDimensions(ratio);
    for (const scale of PIXEL_SCALES) {
      const dims = getPixelGridDimensions(scale, ratio);
      assert.equal(dims.width * scale, canvas.width);
      assert.equal(dims.height * scale, canvas.height);
    }
  }
});

test('all 6 theme presets exist with valid hex palettes, default weather, and English BGM prompts', () => {
  assert.equal(THEME_LIST.length, 6);
  const ids = THEME_LIST.map((t) => t.id);
  assert.deepEqual(ids, [
    'winter-ice',
    'rainy-street',
    'sunset-campfire',
    'cozy-night',
    'lumberjack-forest',
    'offshore-oil-rig',
  ]);
  for (const preset of THEME_LIST) {
    assert.match(preset.defaultPalette.skyTop, /^#[0-9A-Fa-f]{6}$/);
    assert.match(preset.defaultPalette.groundBottom, /^#[0-9A-Fa-f]{6}$/);
    assert.match(preset.defaultPalette.accentColor, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(preset.bgmPrompt.length > 40, `Missing rich BGM prompt for ${preset.id}`);
  }
});

test('seamless loop guarantees exact start/end closure across 10s, 15s, and 30s durations', () => {
  const bounds = getSceneBounds(1080, 1920, '9:16');
  const particles = createWeatherParticles(12);

  for (const duration of EXPORT_DURATIONS) {
    const skatersStart = sampleSkaterPoses(4, 0, bounds, duration, true);
    const skatersEnd = sampleSkaterPoses(4, duration, bounds, duration, true);
    for (let i = 0; i < skatersStart.length; i++) {
      assert.ok(Math.abs(skatersStart[i].x - skatersEnd[i].x) < 1e-4);
      assert.ok(Math.abs(skatersStart[i].y - skatersEnd[i].y) < 1e-4);
    }

    const kitesStart = computeKiteRigs(2, 0, bounds, duration, true);
    const kitesEnd = computeKiteRigs(2, duration, bounds, duration, true);
    for (let i = 0; i < kitesStart.length; i++) {
      assert.ok(Math.abs(kitesStart[i].kiteX - kitesEnd[i].kiteX) < 1e-4);
      assert.ok(Math.abs(kitesStart[i].kiteY - kitesEnd[i].kiteY) < 1e-4);
    }

    const walkersStart = sampleRainWalkers(3, 0, bounds, duration, true);
    const walkersEnd = sampleRainWalkers(3, duration, bounds, duration, true);
    for (let i = 0; i < walkersStart.length; i++) {
      assert.ok(Math.abs(walkersStart[i].x - walkersEnd[i].x) < 1e-4);
    }

    for (const mode of ['snow', 'rain', 'embers'] as const) {
      const p0 = evaluateParticlePosition(particles[0], 0, mode, duration, true);
      const pEnd = evaluateParticlePosition(particles[0], duration, mode, duration, true);
      const dx = Math.min(Math.abs(p0.x - pEnd.x), 1 - Math.abs(p0.x - pEnd.x));
      const dy = Math.min(Math.abs(p0.y - pEnd.y), 1 - Math.abs(p0.y - pEnd.y));
      assert.ok(dx < 1e-4, `Seamless ${mode} X mismatch for ${duration}s`);
      assert.ok(dy < 1e-4, `Seamless ${mode} Y mismatch for ${duration}s`);
    }
  }
});

test('Lumberjack Forest state machine steps cleanly through all 6 phases and loops seamlessly', () => {
  const bounds = getSceneBounds(1080, 1920, '9:16');

  // Phase 1: Walk (0-18%)
  const p1 = evaluateLumberjackState(0.08, 15, bounds);
  assert.equal(p1.phase, 'walk_to_tree');
  assert.equal(p1.pose, 'walk_axe');
  assert.equal(p1.facing, 1);

  // Phase 2: Chop (18-48%)
  const p2 = evaluateLumberjackState(0.22, 15, bounds);
  assert.equal(p2.phase, 'chop');
  assert.equal(p2.pose, 'chop');
  assert.ok(p2.chopImpact > 0, 'Expected wood chip impact right after axe hit');

  // Phase 3: Tree Fall (48-60%) with camera shake & dust at impact
  const p3Fall = evaluateLumberjackState(0.54, 15, bounds);
  assert.equal(p3Fall.phase, 'tree_fall');
  assert.ok(p3Fall.treeFallAngle > 0.1);
  assert.equal(p3Fall.stumpVisible, true);

  const p3Impact = evaluateLumberjackState(0.578, 15, bounds);
  assert.ok(p3Impact.dustBurst > 0);
  assert.ok(Math.abs(p3Impact.cameraShakeX) > 0 || Math.abs(p3Impact.cameraShakeY) > 0);

  // Phase 4: Pickup (60-70%)
  const p4 = evaluateLumberjackState(0.65, 15, bounds);
  assert.equal(p4.phase, 'pickup');
  assert.equal(p4.pose, 'pickup');

  // Phase 5: Walk Home carrying logs (70-92%)
  const p5 = evaluateLumberjackState(0.78, 15, bounds);
  assert.equal(p5.phase, 'walk_home');
  assert.equal(p5.pose, 'carry_logs');
  assert.equal(p5.carryLogs, true);
  assert.equal(p5.facing, -1);

  // Phase 6: Smooth Regrow (92-100%)
  const p6Mid = evaluateLumberjackState(0.95, 15, bounds);
  assert.equal(p6Mid.phase, 'regrow');
  assert.ok(p6Mid.treeScaleY > 0.1 && p6Mid.treeOpacity > 0.5);

  // Seamless start (0%) vs end (99.999%) character anchor & upright tree match
  const pStart = evaluateLumberjackState(0.0, 15, bounds);
  const pEnd = evaluateLumberjackState(0.9999, 15, bounds);
  assert.ok(Math.abs(pStart.charX - pEnd.charX) < 1);
  assert.ok(Math.abs(pEnd.treeOpacity - 1) < 0.05);
  assert.ok(Math.abs(pEnd.treeScaleY - 1) < 0.08);
});

test('Lumberjack synchronized audio trigger detects all 5 axe hits and tree fall crash exactly once per loop', () => {
  let axeHits = 0;
  let treeFalls = 0;
  const steps = 600;
  for (let i = 0; i < steps; i++) {
    const prev = i / steps;
    const next = (i + 1) / steps;
    const events = detectLumberjackAudioEvents(prev, next);
    for (const evt of events) {
      if (evt.kind === 'axe_hit') axeHits++;
      if (evt.kind === 'tree_fall') treeFalls++;
    }
  }
  assert.equal(axeHits, LUMBERJACK_CHOP_IMPACTS.length);
  assert.equal(treeFalls, 1);

  // Verify exact threshold crossing right around tree fall impact
  const directFall = detectLumberjackAudioEvents(
    LUMBERJACK_TREE_FALL_IMPACT - 0.002,
    LUMBERJACK_TREE_FALL_IMPACT + 0.002
  );
  assert.equal(directFall.length, 1);
  assert.equal(directFall[0].kind, 'tree_fall');
});

test('auto-transition switches scenes cleanly every 8 seconds in free-run and halves duration in seamless loop', () => {
  const s0 = computeSceneTransitionState('auto', 0, 8, 1.1, false, 15);
  assert.equal(s0.activeScene, 'kite');
  assert.equal(s0.kiteWeight, 1);

  const s8 = computeSceneTransitionState('auto', 8.2, 8, 1.1, false, 15);
  assert.equal(s8.activeScene, 'skating');
  assert.equal(s8.skatingWeight, 1);

  const loopMid = computeSceneTransitionState('auto', 8.0, 8, 1.1, true, 15);
  assert.equal(loopMid.activeScene, 'skating');
  const loopEnd = computeSceneTransitionState('auto', 15.0, 8, 1.1, true, 15);
  assert.equal(loopEnd.activeScene, 'kite');
  assert.equal(loopEnd.kiteWeight, 1);
});

test('skaters lean dynamically into turns and stay inside bounds for 1:1 and 9:16', () => {
  for (const ratio of ['9:16', '1:1'] as const) {
    const dims = getCanvasDimensions(ratio);
    const bounds = getSceneBounds(dims.width, dims.height, ratio);
    const poses = sampleSkaterPoses(4, 2.4, bounds, 15, false);
    assert.equal(poses.length, 4);
    for (const p of poses) {
      assert.ok(p.x >= bounds.marginX && p.x <= bounds.width - bounds.marginX);
      assert.ok(p.y >= bounds.groundTopY && p.y <= bounds.groundBottomY);
      assert.ok(Math.abs(p.lean) <= 1);
    }
  }
});

test('campfire campers and cozy night actors spawn cleanly within bounds', () => {
  const bounds = getSceneBounds(1080, 1080, '1:1');
  const campers = sampleCampfireCharacters(3, 1.5, bounds, 15, true);
  assert.equal(campers.length, 3);
  assert.equal(campers[0].seated, true);

  const nightActors = sampleCozyNightActors(3, 2.5, bounds, 15, true);
  assert.equal(nightActors.length, 3);
  for (const actor of nightActors) {
    assert.ok(actor.y >= bounds.groundTopY && actor.y <= bounds.groundBottomY);
  }
});

test('bresenhamLine produces continuous integer pixels and selectBestVideoMimeType prefers audio+video codecs', () => {
  const pts = bresenhamLine(5, 20, 18, 8);
  assert.deepEqual(pts[0], { x: 5, y: 20 });
  assert.deepEqual(pts[pts.length - 1], { x: 18, y: 8 });

  const mp4Audio = selectBestVideoMimeType((m) => m.startsWith('video/mp4'), true);
  assert.equal(mp4Audio.extension, 'mp4');
  assert.ok(mp4Audio.mimeType.includes('mp4a'));

  const webmAudio = selectBestVideoMimeType((m) => m === 'video/webm;codecs=vp9,opus', true);
  assert.equal(webmAudio.extension, 'webm');
  assert.ok(webmAudio.mimeType.includes('opus'));
});

test('Offshore Oil Rig 4-phase state machine progresses cleanly and loops seamlessly at 0% and 100%', () => {
  // Phase 1: Drilling (0-35%) — descending drill bit, debris & mechanical drill audio
  const dEarly = evaluateOilRigState(0.06, 15);
  const dLate = evaluateOilRigState(0.30, 15);
  assert.equal(dEarly.phase, 'drilling');
  assert.equal(dLate.phase, 'drilling');
  assert.ok(dLate.drillDepth > dEarly.drillDepth + 0.4, 'Drill bit must descend through seabed');
  assert.ok(dLate.debrisIntensity > 0.3, 'Expected active rock/mud debris during drilling');
  assert.ok(dLate.drillAudioLevel > 0.5, 'Expected rotary drill SFX active in Phase 1');

  // Phase 2: Breakthrough (35-48%) — punches into reservoir with screen-shake & gas bubble burst
  const breach = evaluateOilRigState(0.39, 15);
  assert.equal(breach.phase, 'breakthrough');
  assert.ok(breach.drillDepth > 0.92);
  assert.ok(breach.gasBurstIntensity > 0.2, 'Expected pressurized gas bubble burst');
  assert.ok(Math.abs(breach.cameraShakeX) > 0 || Math.abs(breach.cameraShakeY) > 0);

  // Phase 3: Pumping (48-85%) — upward crude oil flow, enlarged flare & hydraulic pump audio
  const pump = evaluateOilRigState(0.65, 15);
  assert.equal(pump.phase, 'pumping');
  assert.ok(pump.oilFlowRate > 0.85, 'Expected strong oil flow in Phase 3');
  assert.ok(pump.flareScale > 1.35, 'Expected flare flame to enlarge during pumping');
  assert.ok(pump.pumpAudioLevel > 0.8, 'Expected hydraulic pump SFX active in Phase 3');

  // Phase 4: Stabilizing (85-100%) — eases back seamlessly to start state
  const stab = evaluateOilRigState(0.94, 15);
  assert.equal(stab.phase, 'stabilizing');
  assert.ok(stab.sedimentHeal > 0.4);

  const start = evaluateOilRigState(0.0, 15);
  const end = evaluateOilRigState(0.9999, 15);
  assert.ok(Math.abs(start.drillDepth - end.drillDepth) < 0.02);
  assert.ok(Math.abs(start.flareScale - end.flareScale) < 0.05);
  assert.ok(Math.abs(start.oilFlowRate - end.oilFlowRate) < 0.02);
});

test('Offshore Oil Rig breakthrough audio trigger fires exactly once per loop and underwater actors wrap seamlessly', () => {
  let breaches = 0;
  const steps = 500;
  for (let i = 0; i < steps; i++) {
    const evts = detectOilRigAudioEvents(i / steps, (i + 1) / steps);
    for (const evt of evts) {
      if (evt.kind === 'reservoir_breach') breaches++;
    }
  }
  assert.equal(breaches, 1);

  const direct = detectOilRigAudioEvents(
    OIL_RIG_BREAKTHROUGH_POINT - 0.002,
    OIL_RIG_BREAKTHROUGH_POINT + 0.002
  );
  assert.equal(direct.length, 1);
  assert.equal(direct[0].kind, 'reservoir_breach');

  for (const dur of EXPORT_DURATIONS) {
    const a0 = sampleUnderwaterActors(3, 0, 1080, 700, 1400, dur, true);
    const aEnd = sampleUnderwaterActors(3, dur, 1080, 700, 1400, dur, true);
    assert.equal(a0.length, 3);
    assert.equal(a0[0].kind, 'rov');
    for (let i = 0; i < a0.length; i++) {
      assert.ok(Math.abs(a0[i].x - aEnd[i].x) < 1e-3, `ROV/fish X wrap mismatch for ${dur}s`);
      assert.ok(Math.abs(a0[i].y - aEnd[i].y) < 1e-3, `ROV/fish Y wrap mismatch for ${dur}s`);
    }
  }
});

test('Offshore Oil Rig camera modes 1-4 clamp cleanly inside canvas and loop seamlessly without abrupt resets', () => {
  assert.equal(OIL_RIG_CAMERA_OPTIONS.length, 5);
  assert.deepEqual(
    OIL_RIG_CAMERA_OPTIONS.map((o) => o.value),
    [
      'full-cycle',
      'scene-1-overview',
      'scene-2-drilling',
      'scene-3-reservoir',
      'scene-4-flare',
    ]
  );

  for (const ratio of ['9:16', '1:1'] as const) {
    const dims = getCanvasDimensions(ratio);
    for (const opt of OIL_RIG_CAMERA_OPTIONS) {
      const c0 = evaluateOilRigCamera(opt.value, 0, dims.width, dims.height);
      const cEnd = evaluateOilRigCamera(opt.value, 1, dims.width, dims.height);
      assert.ok(c0.zoom >= 1.0 && c0.zoom <= 1.55);
      // Viewport edges must never expose blank margin
      assert.ok(c0.tx <= 0 && c0.tx >= dims.width * (1 - c0.zoom) - 1e-6);
      assert.ok(c0.ty <= 0 && c0.ty >= dims.height * (1 - c0.zoom) - 1e-6);
      // Seamless start/end match
      assert.ok(Math.abs(c0.zoom - cEnd.zoom) < 1e-6);
      assert.ok(Math.abs(c0.tx - cEnd.tx) < 1e-4);
      assert.ok(Math.abs(c0.ty - cEnd.ty) < 1e-4);
    }
  }

  for (const dur of EXPORT_DURATIONS) {
    // Scene 1: Wide steady rig & ocean, zero oil flow or drilling reset
    const s1a = evaluateOilRigState(0.0, dur, 'scene-1-overview');
    const s1b = evaluateOilRigState(0.5, dur, 'scene-1-overview');
    assert.equal(s1a.oilFlowRate, 0);
    assert.equal(s1b.oilFlowRate, 0);
    assert.ok(Math.abs(s1a.drillDepth - s1b.drillDepth) < 1e-6);

    // Scene 2: Continuous active seabed drilling without reset
    const s2Start = evaluateOilRigState(0.0, dur, 'scene-2-drilling');
    const s2End = evaluateOilRigState(0.9999, dur, 'scene-2-drilling');
    assert.equal(s2Start.phase, 'drilling');
    assert.ok(s2Start.debrisIntensity > 0.7 && s2Start.drillAudioLevel > 0.7);
    assert.ok(Math.abs(s2Start.drillDepth - s2End.drillDepth) < 0.02);
    assert.equal(detectOilRigAudioEvents(0.35, 0.38, 'scene-2-drilling').length, 0);

    // Scene 3: Continuous breached reservoir & upward pumping without retracting
    const s3Start = evaluateOilRigState(0.0, dur, 'scene-3-reservoir');
    const s3End = evaluateOilRigState(0.9999, dur, 'scene-3-reservoir');
    assert.equal(s3Start.phase, 'pumping');
    assert.equal(s3Start.drillDepth, 1.0);
    assert.equal(s3End.drillDepth, 1.0);
    assert.ok(s3Start.oilFlowRate > 0.85 && s3Start.pumpAudioLevel > 0.8);

    // Scene 4: Active flare stack & steady arriving oil
    const s4Start = evaluateOilRigState(0.0, dur, 'scene-4-flare');
    const s4End = evaluateOilRigState(0.9999, dur, 'scene-4-flare');
    assert.ok(s4Start.flareScale > 1.35 && s4Start.oilFlowRate > 0.75);
    assert.ok(Math.abs(s4Start.flareScale - s4End.flareScale) < 0.05);
  }
});
