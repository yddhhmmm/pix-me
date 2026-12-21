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
import {
  filterThemes,
  getThemePlugin,
  THEME_CATEGORY_FILTERS,
  THEME_PLUGINS,
  THEME_REGISTRY,
} from '../themes/registry';
import {
  detectSantaAudioEvents,
  evaluateSantaCamera,
  evaluateSantaState,
  SANTA_CAMERA_OPTIONS,
  SANTA_GIFT_DROP_POINTS,
  SANTA_STOCKING_MAGIC_POINT,
} from '../themes/santaDelivery';
import {
  computeParallaxLayerTransform,
  detectPalmAudioEvents,
  easeInOutCubic,
  evaluatePalmSceneState,
  evaluateVirtualCameraRig,
  PALM_DIRECTOR_CUT_EGREK_T,
  PALM_DIRECTOR_CUT_THUD_T,
  PALM_EGREK_CUT_LOCAL_T,
  PALM_OIL_CAMERA_OPTIONS,
  PALM_TBS_IMPACT_LOCAL_T,
  resolvePalmDirectorCut,
} from '../themes/palmOilPlantation';
import {
  createHeliumParticles,
  detectHeliumAudioEvents,
  evaluateGeminiHeliumState,
  evaluateHeliumElectrons,
  HELIUM_FLOOR_PULSE_TRIGGER_POINTS,
  HELIUM_SHIMMER_TRIGGER_POINTS,
  sampleHeliumParticlePos,
} from '../themes/geminiHelium';
import {
  Camera2D,
  computeXRayLayerWeights,
  TimeDilation,
} from '../engine/explainerKit';
import {
  CLIPPER_ACCEL_STEP_POINTS,
  CLIPPER_MACRO_SNIP_POINT,
  CLIPPER_WORLD,
  detectHairClipperAudioEvents,
  evaluateHairClipperState,
  sampleClipperTimeScale,
} from '../themes/hairClipperXray';
import {
  CHILI_BURN_ALARM_POINT,
  CHILI_ION_RUSH_POINT,
  CHILI_LOCK_POINT,
  CHILI_NERVE_PULSE_POINTS,
  detectChiliAudioEvents,
  evaluateChiliCapsaicinState,
  evaluatePerceivedTempC,
  sampleChiliTimeScale,
} from '../themes/chiliCapsaicinXray';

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

test('modular theme plugin registry exposes all 11 themes with valid categories, renderers, and audio specs', () => {
  assert.deepEqual([...THEME_CATEGORY_FILTERS], ['Semua', 'Ambient', 'Edukasi']);
  assert.equal(THEME_PLUGINS.length, 11);

  for (const plugin of THEME_PLUGINS) {
    assert.equal(THEME_REGISTRY[plugin.id], plugin);
    assert.equal(getThemePlugin(plugin.id), plugin);
    assert.ok(plugin.category === 'Ambient' || plugin.category === 'Edukasi');
    assert.equal(typeof plugin.renderBackdrop, 'function');
    assert.equal(typeof plugin.renderDynamic, 'function');
    assert.ok(plugin.audio.harmony.chords.length === 4);
    assert.ok(plugin.audio.harmony.melodyScale.length >= 5);
    assert.ok(plugin.audio.ambientBed.frequency > 0);
    assert.ok(plugin.bgmPrompt.length > 40);
    // Legacy themes must never opt into supportsExplainerHud
    if (
      plugin.id !== ('hair-clipper-xray' as never) &&
      plugin.id !== ('chili-capsaicin-xray' as never)
    ) {
      assert.equal(Boolean(plugin.supportsExplainerHud), false);
    }
  }

  // Offshore Oil Rig exposes 5 camera modes dynamically via its plugin definition
  const rig = getThemePlugin('offshore-oil-rig');
  assert.equal(rig.category, 'Edukasi');
  assert.equal(rig.cameraModes?.length, 5);
  assert.equal(rig.audio.enableMachineryDrone, true);
  assert.equal(typeof rig.getCameraTransform, 'function');

  // Santa Delivery registers under Ambient with 5 camera modes
  const santa = getThemePlugin('santa-delivery' as never);
  assert.equal(santa.id, 'santa-delivery');
  assert.equal(santa.category, 'Ambient');
  assert.equal(santa.cameraModes?.length, 5);
  assert.equal(typeof santa.getCameraTransform, 'function');

  // Palm Oil Plantation registers under Edukasi with 5 multi-angle camera modes
  const palm = getThemePlugin('palm-oil-plantation' as never);
  assert.equal(palm.id, 'palm-oil-plantation');
  assert.equal(palm.label, 'Kelapa Sawit — Multi-Angle Edukasi');
  assert.equal(palm.category, 'Edukasi');
  assert.equal(palm.cameraModes?.length, 5);

  // Gemini Helium Reveal registers under Edukasi as a single continuous scene (NO multi-camera dropdown!)
  const helium = getThemePlugin('gemini-helium' as never);
  assert.equal(helium.id, 'gemini-helium');
  assert.equal(helium.label, 'Gemini Helium — Reveal');
  assert.equal(helium.category, 'Edukasi');
  assert.equal(helium.cameraModes, undefined);

  // Hair Clipper 2D X-Ray Explainer registers under Edukasi with supportsExplainerHud: true & renderOverlay
  const clipper = getThemePlugin('hair-clipper-xray' as never);
  assert.equal(clipper.id, 'hair-clipper-xray');
  assert.equal(clipper.label, 'Hair Clipper — 2D X-Ray Explainer');
  assert.equal(clipper.category, 'Edukasi');
  assert.equal(clipper.supportsExplainerHud, true);
  assert.equal(typeof clipper.renderOverlay, 'function');

  // Chili Capsaicin 2D X-Ray Explainer registers under Edukasi with supportsExplainerHud: true & exact BGM prompt
  const chili = getThemePlugin('chili-capsaicin-xray' as never);
  assert.equal(chili.id, 'chili-capsaicin-xray');
  assert.equal(chili.label, 'Cabai & Rasa Pedas — 2D X-Ray Explainer');
  assert.equal(chili.category, 'Edukasi');
  assert.equal(chili.supportsExplainerHud, true);
  assert.equal(typeof chili.renderOverlay, 'function');
  assert.equal(
    chili.bgmPrompt,
    'sleek science explainer ambient instrumental, subtle pulsing synth, curious electronic plucks, building tension on climax, clean minimal mix, no vocals'
  );

  // Winter Ice exposes dual sub-scenes dynamically
  const winter = getThemePlugin('winter-ice');
  assert.equal(winter.category, 'Ambient');
  assert.equal(winter.supportsWinterSubScenes, true);
});

test('filterThemes filters accurately by category ("Semua", "Ambient", "Edukasi") and keyword query', () => {
  assert.equal(filterThemes('Semua', '').length, 11);
  assert.deepEqual(
    filterThemes('Ambient', '').map((t) => t.id),
    ['winter-ice', 'rainy-street', 'sunset-campfire', 'cozy-night', 'santa-delivery']
  );
  assert.deepEqual(
    filterThemes('Edukasi', '').map((t) => t.id),
    [
      'lumberjack-forest',
      'offshore-oil-rig',
      'palm-oil-plantation',
      'gemini-helium',
      'hair-clipper-xray',
      'chili-capsaicin-xray',
    ]
  );

  // Keyword matching across Indonesian & English terms
  assert.deepEqual(
    filterThemes('Semua', 'minyak').map((t) => t.id),
    ['offshore-oil-rig']
  );
  assert.deepEqual(
    filterThemes('Edukasi', 'sawit').map((t) => t.id),
    ['palm-oil-plantation']
  );
  assert.deepEqual(
    filterThemes('Edukasi', 'helium').map((t) => t.id),
    ['gemini-helium']
  );
  assert.deepEqual(
    filterThemes('Edukasi', 'clipper').map((t) => t.id),
    ['hair-clipper-xray']
  );
  assert.deepEqual(
    filterThemes('Edukasi', 'capsaicin').map((t) => t.id),
    ['chili-capsaicin-xray']
  );
  assert.deepEqual(
    filterThemes('Semua', 'cabai').map((t) => t.id),
    ['chili-capsaicin-xray']
  );
  assert.deepEqual(
    filterThemes('Ambient', 'natal').map((t) => t.id),
    ['santa-delivery']
  );
  assert.deepEqual(
    filterThemes('Semua', 'HUJAN').map((t) => t.id),
    ['rainy-street']
  );
  assert.deepEqual(
    filterThemes('Edukasi', 'penebang').map((t) => t.id),
    ['lumberjack-forest']
  );
  assert.deepEqual(
    filterThemes('Ambient', 'minyak').map((t) => t.id),
    []
  );
  assert.deepEqual(filterThemes('Semua', 'tema-yang-tidak-ada'), []);
});

test('Santa Delivery 4-phase state machine, 5 camera modes, and magical audio triggers loop seamlessly', () => {
  // Phase 1: Sleigh approach (0-25%)
  const p1 = evaluateSantaState(0.12, 15, 'full-cycle');
  assert.equal(p1.phase, 'sleigh_approach');
  assert.equal(p1.sleighVisible, true);
  assert.ok(p1.sleighBellLevel > 0.4);

  // Phase 2: Chimney delivery (25-52%) — arm raised & gifts dropping
  const p2 = evaluateSantaState(0.34, 15, 'full-cycle');
  assert.equal(p2.phase, 'chimney_delivery');
  assert.equal(p2.armRaised, true);
  assert.equal(p2.giftDrops[0].active, true);
  assert.equal(p2.neighborSparkle.active, true);

  // Phase 3: Fireplace magic (52-78%) — stockings plump & gifts appear under tree
  const p3 = evaluateSantaState(0.68, 15, 'full-cycle');
  assert.equal(p3.phase, 'fireplace_magic');
  assert.equal(p3.stockingFill, 1);
  assert.ok(p3.giftPop >= 0.9);

  // Phase 4: Fly away & seamless dissolve back to 0% state
  const p4 = evaluateSantaState(0.94, 15, 'full-cycle');
  assert.equal(p4.phase, 'fly_away');
  assert.ok(p4.stockingFill < 0.7 && p4.stockingFill > 0.1);
  const pStart = evaluateSantaState(0.0, 15, 'full-cycle');
  const pEnd = evaluateSantaState(0.999, 15, 'full-cycle');
  assert.equal(pStart.stockingFill, 0);
  assert.equal(pEnd.stockingFill, 0);
  assert.equal(pEnd.giftPop, 0);

  // Audio events fire exact gift drops (2) and stocking magic (1) per loop
  let drops = 0;
  let magic = 0;
  const steps = 400;
  for (let i = 0; i < steps; i++) {
    const evts = detectSantaAudioEvents(i / steps, (i + 1) / steps, 'full-cycle');
    for (const evt of evts) {
      if (evt.kind === 'gift_drop') drops++;
      if (evt.kind === 'stocking_magic') magic++;
    }
  }
  assert.equal(drops, SANTA_GIFT_DROP_POINTS.length);
  assert.equal(magic, 1);
  assert.equal(
    detectSantaAudioEvents(
      SANTA_STOCKING_MAGIC_POINT - 0.002,
      SANTA_STOCKING_MAGIC_POINT + 0.002
    )[0]?.kind,
    'stocking_magic'
  );

  // All 5 camera modes clamp inside canvas for both 9:16 and 1:1 & loop smoothly
  assert.equal(SANTA_CAMERA_OPTIONS.length, 5);
  for (const ratio of ['9:16', '1:1'] as const) {
    const dims = getCanvasDimensions(ratio);
    for (const opt of SANTA_CAMERA_OPTIONS) {
      const c0 = evaluateSantaCamera(opt.value, 0, dims.width, dims.height);
      const cEnd = evaluateSantaCamera(opt.value, 1, dims.width, dims.height);
      assert.ok(c0.zoom >= 1.0 && c0.zoom <= 1.55);
      assert.ok(c0.tx <= 0 && c0.tx >= dims.width * (1 - c0.zoom) - 1e-6);
      assert.ok(c0.ty <= 0 && c0.ty >= dims.height * (1 - c0.zoom) - 1e-6);
      assert.ok(Math.abs(c0.zoom - cEnd.zoom) < 1e-6);
      assert.ok(Math.abs(c0.tx - cEnd.tx) < 1e-4);
      assert.ok(Math.abs(c0.ty - cEnd.ty) < 1e-4);
    }
  }
});

test('Palm Oil Plantation Virtual Camera Rig uses smooth easeInOutCubic, multi-layer parallax, and safe focus zone (20%-70%)', () => {
  assert.equal(PALM_OIL_CAMERA_OPTIONS.length, 5);
  assert.equal(PALM_OIL_CAMERA_OPTIONS[0].label, "Director's Cut (4 Angle Otomatis)");
  assert.equal(PALM_OIL_CAMERA_OPTIONS[1].label, 'Adegan 1: Aerial Drone Kebun Sawit');
  assert.equal(PALM_OIL_CAMERA_OPTIONS[2].label, 'Adegan 2: Low-Angle Panen TBS');
  assert.equal(PALM_OIL_CAMERA_OPTIONS[3].label, 'Adegan 3: Tracking Angkut ke TPH');
  assert.equal(PALM_OIL_CAMERA_OPTIONS[4].label, 'Adegan 4: Cutaway Pabrik Kelapa Sawit (PKS)');

  // easeInOutCubic curve properties: slow start/end, symmetric midpoint
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);
  assert.ok(easeInOutCubic(0.25) < 0.25, 'Cubic ease must accelerate gently from 0');
  assert.ok(easeInOutCubic(0.75) > 0.75, 'Cubic ease must decelerate gently toward 1');

  // Keyframe rig interpolation & parallax scaling across depth layers
  const rigPose = evaluateVirtualCameraRig(
    [
      { t: 0, panX: -0.1, panY: 0, zoom: 1.0, tilt: -0.02, focusX: 0.4, focusY: 0.4, vignette: 0.18 },
      { t: 1, panX: 0.1, panY: 0.05, zoom: 1.2, tilt: 0.02, focusX: 0.6, focusY: 0.5, vignette: 0.24 },
    ],
    0.5,
    4,
    -3
  );
  assert.ok(Math.abs(rigPose.zoom - 1.1) < 1e-6);
  assert.equal(rigPose.shakeX, 4);

  const farLayer = computeParallaxLayerTransform(rigPose, 1080, 1920, 0.25);
  const fgLayer = computeParallaxLayerTransform(rigPose, 1080, 1920, 1.45);
  assert.ok(Math.abs(fgLayer.ty) > Math.abs(farLayer.ty), 'Foreground layer must parallax faster than far layer');

  // All 4 scenes keep camera focusY inside 20%-70% safe subtitle zone and vignette within 15%-26%
  for (const scene of [1, 2, 3, 4] as const) {
    for (let i = 0; i <= 10; i++) {
      const st = evaluatePalmSceneState(scene, i / 10, 15);
      assert.ok(
        st.camera.focusY >= 0.20 && st.camera.focusY <= 0.70,
        `Scene ${scene} focusY=${st.camera.focusY} outside 20%-70% safe zone`
      );
      assert.ok(st.camera.vignette >= 0.15 && st.camera.vignette <= 0.26);
    }
  }
});

test("Palm Oil Plantation Director's Cut chains all 4 angles seamlessly with synchronized harvest SFX & micro-shake", () => {
  // Director's Cut quarters: Q1=Scene1, Q2=Scene2, Q3=Scene3, Q4=Scene4
  assert.equal(resolvePalmDirectorCut(0.10, 'full-cycle').primaryScene, 1);
  assert.equal(resolvePalmDirectorCut(0.35, 'full-cycle').primaryScene, 2);
  assert.equal(resolvePalmDirectorCut(0.60, 'full-cycle').primaryScene, 3);
  assert.equal(resolvePalmDirectorCut(0.85, 'full-cycle').primaryScene, 4);

  // Smooth transition occurs in final 10% of each quarter and wraps Scene 4 -> Scene 1 seamlessly!
  const trans12 = resolvePalmDirectorCut(0.24, 'full-cycle');
  assert.equal(trans12.primaryScene, 1);
  assert.equal(trans12.secondaryScene, 2);
  assert.ok(trans12.transitionAlpha > 0 && trans12.transitionAlpha < 1);

  const trans41 = resolvePalmDirectorCut(0.99, 'full-cycle');
  assert.equal(trans41.primaryScene, 4);
  assert.equal(trans41.secondaryScene, 1);
  assert.ok(trans41.transitionAlpha > 0.4);

  // Scene 2: FFB detachment, impact micro-shake & dust puff
  const s2Pre = evaluatePalmSceneState(2, 0.2, 15);
  assert.equal(s2Pre.ffbDetached, false);
  const s2Cut = evaluatePalmSceneState(2, PALM_EGREK_CUT_LOCAL_T + 0.02, 15);
  assert.ok(s2Cut.cutFlash > 0);
  const s2Impact = evaluatePalmSceneState(2, PALM_TBS_IMPACT_LOCAL_T + 0.015, 15);
  assert.equal(s2Impact.ffbLanded, true);
  assert.ok(s2Impact.dustPuff > 0);
  assert.ok(
    Math.abs(s2Impact.camera.shakeX) > 0 || Math.abs(s2Impact.camera.shakeY) > 0,
    'Expected weighted micro screen-shake on FFB ground impact'
  );

  // Scene 4: PKS cutaway rack-focus across stations 1 -> 2 (vibrating press) -> 3 (golden CPO filling)
  const s4St1 = evaluatePalmSceneState(4, 0.12, 15);
  const s4St2 = evaluatePalmSceneState(4, 0.48, 15);
  const s4St3 = evaluatePalmSceneState(4, 0.80, 15);
  assert.equal(s4St1.activeMillStation, 1);
  assert.equal(s4St2.activeMillStation, 2);
  assert.equal(s4St3.activeMillStation, 3);
  assert.ok(s4St3.cpoFillLevel > s4St1.cpoFillLevel + 0.35, 'CPO tank should fill visibly toward end of mill cycle');

  // Synchronized audio events fire exactly once per loop in Director's Cut and in standalone Scene 2
  let dcCuts = 0;
  let dcThuds = 0;
  const steps = 500;
  for (let i = 0; i < steps; i++) {
    for (const evt of detectPalmAudioEvents(i / steps, (i + 1) / steps, 'full-cycle')) {
      if (evt.kind === 'egrek_cut') dcCuts++;
      if (evt.kind === 'tbs_thud') dcThuds++;
    }
  }
  assert.equal(dcCuts, 1);
  assert.equal(dcThuds, 1);
  assert.equal(
    detectPalmAudioEvents(PALM_DIRECTOR_CUT_EGREK_T - 0.002, PALM_DIRECTOR_CUT_EGREK_T + 0.002, 'full-cycle')[0]?.kind,
    'egrek_cut'
  );
  assert.equal(
    detectPalmAudioEvents(PALM_DIRECTOR_CUT_THUD_T - 0.002, PALM_DIRECTOR_CUT_THUD_T + 0.002, 'full-cycle')[0]?.kind,
    'tbs_thud'
  );
});

test('Gemini Helium Reveal guarantees seamless 0%===100% loop, 3D depth-sorted electrons, upward rising particles, and synchronized audio events', () => {
  // Exact seamless loop closure across 10s, 15s, and 30s
  for (const dur of EXPORT_DURATIONS) {
    const s0 = evaluateGeminiHeliumState(0, dur);
    const s1 = evaluateGeminiHeliumState(1, dur);
    assert.ok(Math.abs(s0.levitationY - s1.levitationY) < 1e-6);
    assert.ok(Math.abs(s0.starBreath - s1.starBreath) < 1e-6);
    assert.ok(Math.abs(s0.auroraMix - s1.auroraMix) < 1e-6);
    assert.ok(Math.abs(s0.gridScroll - s1.gridScroll) < 1e-6);
    assert.ok(Math.abs(s0.floorPulsePhases[0] - s1.floorPulsePhases[0]) < 1e-6);

    // Frame 0% must be clean thumbnail-ready (no shimmer cutting across text at t=0)
    assert.equal(s0.shimmerActive, false);

    // Shimmer sweep activates cleanly around 0.24 and 0.74
    const sMidShimmer = evaluateGeminiHeliumState(dur === 30 ? 0.12 : 0.24, dur);
    assert.equal(sMidShimmer.shimmerActive, true);
    assert.ok(sMidShimmer.shimmerPos > -0.35 && sMidShimmer.shimmerPos < 1.35);
  }

  // 2 Helium electrons pass both behind (z < 0, inFront === false) and in front (z >= 0, inFront === true)
  let sawBehind0 = false;
  let sawFront0 = false;
  let sawBehind1 = false;
  let sawFront1 = false;
  for (let i = 0; i < 60; i++) {
    const st = evaluateGeminiHeliumState(i / 60, 15);
    const [e0, e1] = evaluateHeliumElectrons(st, 320, 115);
    assert.equal(e0.trail.length, 8);
    assert.equal(e1.trail.length, 8);
    if (e0.inFront) sawFront0 = true;
    else sawBehind0 = true;
    if (e1.inFront) sawFront1 = true;
    else sawBehind1 = true;
  }
  assert.ok(sawBehind0 && sawFront0, 'Electron 0 must orbit both behind and in front of Gemini star');
  assert.ok(sawBehind1 && sawFront1, 'Electron 1 must orbit both behind and in front of Gemini star');

  // Rising helium particles drift UPWARD (decreasing y) and wrap seamlessly at 0% === 100%
  const particles = createHeliumParticles(48);
  assert.equal(particles.length, 48);
  for (const p of particles) {
    const pos0 = sampleHeliumParticlePos(p, 0);
    const pos1 = sampleHeliumParticlePos(p, 1);
    const posStep = sampleHeliumParticlePos(p, 0.01);
    assert.ok(Math.abs(pos0.nx - pos1.nx) < 1e-6);
    assert.ok(Math.abs(pos0.ny - pos1.ny) < 1e-6);
    // Upward motion means dy < 0 (accounting for wrap around 0->1)
    const dy = posStep.ny - pos0.ny;
    assert.ok(dy < 0 || dy > 0.9, 'Helium particle must drift upward');
  }

  // Synchronized audio triggers fire exact shimmer_chime (2) and floor_pulse (2) per loop
  let chimes = 0;
  let pulses = 0;
  const steps = 400;
  for (let i = 0; i < steps; i++) {
    const evts = detectHeliumAudioEvents(i / steps, (i + 1) / steps);
    for (const evt of evts) {
      if (evt.kind === 'shimmer_chime') chimes++;
      if (evt.kind === 'floor_pulse') pulses++;
    }
  }
  assert.equal(chimes, HELIUM_SHIMMER_TRIGGER_POINTS.length);
  assert.equal(pulses, HELIUM_FLOOR_PULSE_TRIGGER_POINTS.length);
});

test('explainerKit Camera2D, TimeDilation, and Layered X-Ray crossfade math are accurate and monotonic', () => {
  // Camera2D smooth keyframe interpolation + worldToScreen accuracy across upscaled pixel buffer
  const cam = new Camera2D([
    { t: 0, x: 0, y: 0, zoom: 1 },
    { t: 0.5, x: 10, y: -40, zoom: 2.5 },
    { t: 1, x: 0, y: 0, zoom: 1 },
  ]);
  const p0 = cam.evaluate(0);
  const pMid = cam.evaluate(0.5);
  const p1 = cam.evaluate(1);
  assert.equal(p0.zoom, 1);
  assert.equal(pMid.zoom, 2.5);
  assert.equal(pMid.y, -40);
  assert.equal(p1.zoom, 1);

  // World point equal to camera focus must project to exact center of HD canvas (540, 960)
  const centerScreen = cam.worldToScreen(10, -40, pMid, 1080, 1920, 1, 270, 480);
  assert.ok(Math.abs(centerScreen.x - 540) < 1e-6);
  assert.ok(Math.abs(centerScreen.y - 960) < 1e-6);

  // Offset world point (+10, 0) at zoom=2.5 on 270->1080 (4x upscale) shifts right by 10 * 2.5 * 4 = 100px
  const rightScreen = cam.worldToScreen(20, -40, pMid, 1080, 1920, 1, 270, 480);
  assert.ok(Math.abs(rightScreen.x - 640) < 1e-6);
  assert.ok(Math.abs(rightScreen.y - 960) < 1e-6);

  // TimeDilation stateful accumulator never jumps backwards as timeScale drops & accelerates
  const td = new TimeDilation();
  const scales = [1.0, 0.5, 1 / 128, 1 / 256, 1 / 64, 1 / 16, 1 / 4, 1.0];
  let prevPhase = 0;
  for (const s of scales) {
    const nextPhase = td.step(0.016, s, 60);
    assert.ok(nextPhase > prevPhase, `Phase must advance monotonically at timeScale=${s}`);
    prevPhase = nextPhase;
  }

  // X-Ray weights crossfade smoothly from solid (1.0) to translucent glass (0.12)
  const solid = computeXRayLayerWeights(1.0);
  const xray = computeXRayLayerWeights(0.12);
  assert.equal(solid.casingSolidAlpha, 1.0);
  assert.equal(solid.xrayOutlineAlpha, 0);
  assert.ok(Math.abs(xray.casingSolidAlpha - 0.12) < 1e-6);
  assert.ok(xray.xrayOutlineAlpha > 0.8);
});

test('Hair Clipper 2D X-Ray Explainer steps cleanly through all 5 continuous phases, loops seamlessly, and syncs time-dilated audio', () => {
  // Verify all 5 phases in order
  const f1 = evaluateHairClipperState(0.08, 30, false);
  assert.equal(f1.phase, 'hook');
  assert.equal(f1.stepNumber, 1);
  assert.equal(f1.rpm, 7200);
  assert.equal(f1.badgeText, 'REAL SPEED');
  assert.ok(f1.guardLift > 0.1 && f1.guardLift < 1);

  const f2 = evaluateHairClipperState(0.25, 30, false);
  assert.equal(f2.phase, 'macro_snip');
  assert.equal(f2.stepNumber, 2);
  assert.equal(f2.badgeText, '128x SLOWER');
  assert.equal(f2.rpm, 56);
  assert.equal(f2.macroHairCut, true);
  assert.ok(f2.snipPulseProgress > 0 && f2.snipPulseProgress < 1);
  assert.ok(f2.camera.zoom > 2.5, 'Phase 2 must zoom macro onto blade teeth');

  const f3 = evaluateHairClipperState(0.44, 30, false);
  assert.equal(f3.phase, 'xray_yoke');
  assert.equal(f3.stepNumber, 3);
  assert.ok(f3.casingAlpha <= 0.13, 'Phase 3 casing must crossfade to translucent X-Ray glass');
  assert.ok(
    Math.abs(f3.bladeOffsetX - Math.sin(f3.pinAngle) * CLIPPER_WORLD.PIN_RADIUS) < 1e-6,
    'Scotch-Yoke linear blade offset must match sin(pinAngle) * PIN_RADIUS'
  );

  const f4 = evaluateHairClipperState(0.65, 30, false);
  assert.equal(f4.phase, 'energy_pan');
  assert.equal(f4.stepNumber, 4);
  assert.ok(f4.camera.y > 40, 'Phase 4 camera must pan vertically down to battery');

  const f5Ramp = evaluateHairClipperState(0.81, 30, false);
  assert.equal(f5Ramp.phase, 'accel_reassemble');
  assert.equal(f5Ramp.stepNumber, 5);
  assert.equal(f5Ramp.badgeText, 'x2 FASTER!');
  assert.equal(f5Ramp.rpm, 900);

  // Monotonic accumulated phase + exact 0% === 100% seamless loop across 10s, 15s, 30s
  for (const dur of EXPORT_DURATIONS) {
    let lastMech = -1;
    for (let i = 0; i < 100; i++) {
      const st = evaluateHairClipperState(i / 100, dur, false);
      assert.ok(st.mechPhase >= lastMech, `mechPhase must never jump backwards (${dur}s)`);
      lastMech = st.mechPhase;
    }

    const start = evaluateHairClipperState(0.0, dur, false);
    const end = evaluateHairClipperState(0.99999, dur, false);
    assert.ok(Math.abs(start.camera.zoom - end.camera.zoom) < 0.01);
    assert.ok(Math.abs(start.camera.y - end.camera.y) < 0.5);
    assert.ok(Math.abs(start.casingAlpha - end.casingAlpha) < 0.02);
    assert.ok(Math.abs(start.guardLift - end.guardLift) < 0.02);
    assert.equal(start.rpm, 7200);
    assert.equal(end.rpm, 7200);
    assert.ok(Math.abs(Math.sin(start.mechPhase) - Math.sin(end.mechPhase)) < 0.06);
  }

  // Time scale drops to exact 1/128 in slow-mo and returns to 1.0 at end
  assert.ok(Math.abs(sampleClipperTimeScale(0.25) - 1 / 128) < 1e-6);
  assert.equal(sampleClipperTimeScale(0.95), 1.0);

  // Synchronized audio events fire exact 1 macro_snip + all 7 x2 accel steps per loop
  let macroSnips = 0;
  let accelSteps = 0;
  let bladeTicks = 0;
  const steps = 600;
  for (let i = 0; i < steps; i++) {
    for (const evt of detectHairClipperAudioEvents(i / steps, (i + 1) / steps, 30)) {
      if (evt.kind === 'macro_snip') macroSnips++;
      if (evt.kind.startsWith('accel_step_')) accelSteps++;
      if (evt.kind === 'blade_tick') bladeTicks++;
    }
  }
  assert.equal(macroSnips, 1);
  assert.equal(accelSteps, CLIPPER_ACCEL_STEP_POINTS.length);
  assert.ok(bladeTicks >= 10, 'Expected rhythmic mechanical blade snip ticks');
  assert.equal(
    detectHairClipperAudioEvents(
      CLIPPER_MACRO_SNIP_POINT - 0.002,
      CLIPPER_MACRO_SNIP_POINT + 0.002,
      30
    ).some((e) => e.kind === 'macro_snip'),
    true
  );
});

test('Chili & Capsaicin 2D X-Ray Explainer progresses through all 5 phases, spikes perceived heat 37->43.5->48->52->37°C, loops seamlessly, and syncs audio cues', () => {
  // Phase 1: Whole Chili -> X-Ray Scan (0-18%)
  const f1Start = evaluateChiliCapsaicinState(0.02, 30, false);
  const f1Xray = evaluateChiliCapsaicinState(0.12, 30, false);
  assert.equal(f1Start.phase, 'chili_xray');
  assert.equal(f1Start.stepNumber, 1);
  assert.equal(f1Start.badgeText, 'REAL SPEED');
  assert.equal(f1Start.perceivedTempC, 37.0);
  assert.equal(f1Xray.badgeText, 'X-RAY SCAN');
  assert.ok(f1Xray.chiliSkinAlpha <= 0.16, 'Chili skin must fade to X-Ray exposing placenta & seeds');

  // Phase 2: Macro Tongue & 128x Slow-Mo (18-38%)
  const f2 = evaluateChiliCapsaicinState(0.28, 30, false);
  assert.equal(f2.phase, 'tongue_slowmo');
  assert.equal(f2.stepNumber, 2);
  assert.equal(f2.badgeText, '128x SLOWER');
  assert.equal(f2.perceivedTempC, 37.0);
  assert.equal(f2.trpv1Open, 0);
  assert.ok(Math.abs(sampleChiliTimeScale(0.28) - 1 / 128) < 1e-6);
  assert.ok(f2.camera.zoom > 2.2);

  // Phase 3: TRPV1 Lock & Heat Hijack (38-60%)
  const f3Lock = evaluateChiliCapsaicinState(CHILI_LOCK_POINT + 0.01, 30, false);
  assert.equal(f3Lock.phase, 'trpv1_hijack');
  assert.equal(f3Lock.stepNumber, 3);
  assert.ok(f3Lock.lockPulseProgress > 0 && f3Lock.lockPulseProgress < 1);
  assert.ok(f3Lock.trpv1Open > 0.2);

  const f3Mid = evaluateChiliCapsaicinState(0.45, 30, false);
  assert.ok(Math.abs(f3Mid.perceivedTempC - 43.5) < 0.2, 'Expected temperature to jump past 43°C to 43.5°C');
  const f3Late = evaluateChiliCapsaicinState(0.599, 30, false);
  assert.ok(Math.abs(f3Late.perceivedTempC - 48.0) < 0.25, 'Expected temperature to reach ~48.0°C by end of Phase 3');
  assert.ok(f3Late.ionFlowIntensity > 0.9);

  // Phase 4: Vertical Pan up Trigeminal Nerve -> Brain Pain Center 52.0°C (60-82%)
  const f4Pan = evaluateChiliCapsaicinState(0.65, 30, false);
  assert.equal(f4Pan.phase, 'nerve_brain');
  assert.equal(f4Pan.stepNumber, 4);
  assert.equal(f4Pan.badgeText, 'SIGNAL x2!');
  assert.equal(sampleChiliTimeScale(0.70), 2.0);
  assert.ok(f4Pan.nerveSignalIntensity > 0.9);

  const f4Brain = evaluateChiliCapsaicinState(0.76, 30, false);
  assert.ok(f4Brain.camera.y < -70, 'Phase 4 camera must pan up to Brain Pain Center');
  assert.equal(f4Brain.perceivedTempC, 52.0);
  assert.equal(f4Brain.brainAlarmIntensity, 1);

  // Phase 5: False Alarm Chain Recap & Seamless Cooling Loop (82-100%)
  const f5Diagram = evaluateChiliCapsaicinState(0.86, 30, false);
  assert.equal(f5Diagram.phase, 'false_alarm_loop');
  assert.equal(f5Diagram.stepNumber, 5);
  assert.equal(f5Diagram.badgeText, 'FALSE ALARM!');
  assert.ok(f5Diagram.chainHighlightNode >= 0);

  // Exact 0% === 100% seamless loop closure across 10s, 15s, 30s
  for (const dur of EXPORT_DURATIONS) {
    let lastSim = -1;
    for (let i = 0; i < 100; i++) {
      const st = evaluateChiliCapsaicinState(i / 100, dur, false);
      assert.ok(st.simPhase >= lastSim, `simPhase must never jump backwards (${dur}s)`);
      lastSim = st.simPhase;
    }

    const start = evaluateChiliCapsaicinState(0.0, dur, false);
    const end = evaluateChiliCapsaicinState(0.99999, dur, false);
    assert.ok(Math.abs(start.camera.zoom - end.camera.zoom) < 0.01);
    assert.ok(Math.abs(start.camera.y - end.camera.y) < 0.5);
    assert.ok(Math.abs(start.chiliLayerAlpha - end.chiliLayerAlpha) < 0.02);
    assert.ok(Math.abs(start.chiliSkinAlpha - end.chiliSkinAlpha) < 0.02);
    assert.equal(start.perceivedTempC, 37.0);
    assert.equal(end.perceivedTempC, 37.0);
    assert.equal(evaluatePerceivedTempC(0.78), 52.0);
  }

  // Synchronized audio events fire exact 1 lock, 1 ion_rush, 6 nerve pulses, and 1 burn_alarm per loop
  let locks = 0;
  let ionRushes = 0;
  let nervePulses = 0;
  let burnAlarms = 0;
  const steps = 600;
  for (let i = 0; i < steps; i++) {
    for (const evt of detectChiliAudioEvents(i / steps, (i + 1) / steps)) {
      if (evt.kind === 'trpv1_lock') locks++;
      if (evt.kind === 'ion_rush') ionRushes++;
      if (evt.kind.startsWith('nerve_pulse_')) nervePulses++;
      if (evt.kind === 'burn_alarm') burnAlarms++;
    }
  }
  assert.equal(locks, 1);
  assert.equal(ionRushes, 1);
  assert.equal(nervePulses, CHILI_NERVE_PULSE_POINTS.length);
  assert.equal(burnAlarms, 1);
  assert.equal(
    detectChiliAudioEvents(CHILI_ION_RUSH_POINT - 0.002, CHILI_ION_RUSH_POINT + 0.002).some(
      (e) => e.kind === 'ion_rush'
    ),
    true
  );
  assert.equal(
    detectChiliAudioEvents(CHILI_BURN_ALARM_POINT - 0.002, CHILI_BURN_ALARM_POINT + 0.002).some(
      (e) => e.kind === 'burn_alarm'
    ),
    true
  );
});
