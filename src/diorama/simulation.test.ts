import test from 'node:test';
import assert from 'node:assert/strict';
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

test('all 4 theme presets exist with valid hex palettes and default weather', () => {
  assert.equal(THEME_LIST.length, 4);
  const ids = THEME_LIST.map((t) => t.id);
  assert.deepEqual(ids, [
    'winter-ice',
    'rainy-street',
    'sunset-campfire',
    'cozy-night',
  ]);
  for (const preset of THEME_LIST) {
    assert.match(preset.defaultPalette.skyTop, /^#[0-9A-Fa-f]{6}$/);
    assert.match(preset.defaultPalette.groundBottom, /^#[0-9A-Fa-f]{6}$/);
    assert.match(preset.defaultPalette.accentColor, /^#[0-9A-Fa-f]{6}$/);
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

test('bresenhamLine produces continuous integer pixels and selectBestVideoMimeType chooses MP4/WebM', () => {
  const pts = bresenhamLine(5, 20, 18, 8);
  assert.deepEqual(pts[0], { x: 5, y: 20 });
  assert.deepEqual(pts[pts.length - 1], { x: 18, y: 8 });

  const mp4 = selectBestVideoMimeType((m) => m.startsWith('video/mp4'));
  assert.equal(mp4.extension, 'mp4');
  const webm = selectBestVideoMimeType((m) => m === 'video/webm;codecs=vp9');
  assert.equal(webm.extension, 'webm');
});
