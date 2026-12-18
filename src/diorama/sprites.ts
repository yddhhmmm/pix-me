import type { KitePalette, OutfitPalette } from './types';

export function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  w: number = 1,
  h: number = 1
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export interface HiBitCharacterOptions {
  pose: 'kite' | 'skating' | 'umbrella' | 'seated' | 'idle' | 'walk';
  facing: 1 | -1;
  palette: OutfitPalette;
  time: number;
  stridePhase?: number;
  tugAmount?: number;
  vx?: number;
  vy?: number;
  wearBeanie?: boolean;
  scarfVisible?: boolean;
  umbrella?: {
    color: string;
    shade: string;
    highlight: string;
  };
}

/**
 * Draws a richly detailed 27px-tall Hi-Bit pixel-art character onto a crisp pixel scratch canvas.
 * Features 3-level shading (highlight, base, shade), soft dark sel-out outline,
 * multi-frame sinusoidal stride/arm swing, and a continuous wave-simulated flowing scarf.
 * Origin: (cx, footY) is bottom-center of boots/skates.
 */
export function drawHiBitCharacter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  opts: HiBitCharacterOptions
): void {
  const x = Math.round(cx);
  const y = Math.round(footY);
  const f = opts.facing;
  const p = opts.palette;
  const stride = opts.stridePhase ?? 0;
  const tug = opts.tugAmount ?? 0;
  const wearBeanie = opts.wearBeanie ?? true;
  const showScarf = opts.scarfVisible ?? true;

  const sVal = Math.sin(stride);
  const cVal = Math.cos(stride);

  // Micro breathing / step vertical bounce
  const bob =
    opts.pose === 'skating'
      ? Math.round(Math.sin(stride * 2) * 0.6)
      : opts.pose === 'umbrella' || opts.pose === 'walk'
        ? Math.abs(sVal) > 0.55 ? -1 : 0
        : opts.pose === 'seated'
          ? 0
          : Math.sin(opts.time * 2.2 + x) > 0.7 ? -1 : 0;

  const by = y + bob;

  // --- 1. CONTINUOUS WAVE-SIMULATED FLOWING SCARF (BEHIND BACK) ---
  if (showScarf && opts.pose !== 'seated') {
    const neckX = x - f * 2;
    const neckY = by - 16;
    const speedMag = Math.hypot(opts.vx ?? 0, opts.vy ?? 0);
    const windStrength =
      opts.pose === 'skating'
        ? Math.min(1.5, 0.85 + speedMag * 0.004)
        : opts.pose === 'umbrella' || opts.pose === 'walk'
          ? 0.65
          : 0.8;
    const tailDir = -f;
    const steps = opts.pose === 'skating' ? 11 : 7;

    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const sx = neckX + tailDir * (i * 0.95);
      const wave =
        Math.sin(opts.time * 5.2 - i * 0.55 + cx * 0.05) *
        (0.5 + t * 1.9 * windStrength);
      const drop = opts.pose === 'skating' ? t * 1.4 : t * 3.4;
      const sy = neckY + drop + wave;
      const thick = i <= 4 ? 2 : 2;
      // Soft dark sel-out underside
      px(ctx, sx, sy + thick, p.outline, 2, 1);
      // Shaded continuous scarf ribbon
      px(ctx, sx, sy, i % 3 === 0 ? p.scarfShade : p.scarf, 2, thick);
      if (i <= 3) {
        px(ctx, sx, sy, p.scarf, 2, 1);
      }
    }
  }

  // --- 2. LEGS, BOOTS, OR ICE SKATES (MULTI-FRAME STRIDE) ---
  if (opts.pose === 'seated') {
    // Cozy wooden log bench underneath seated camper
    px(ctx, x - 6, y - 3, p.outline, 13, 5);
    px(ctx, x - 5, y - 2, '#5C3B2B', 11, 3);
    px(ctx, x - 5, y - 2, '#7A513C', 11, 1);
    px(ctx, x - 4, y, '#3D251A', 9, 1);

    // Bent seated legs & cozy boots
    px(ctx, x + f * 1, y - 6, p.outline, 5, 5);
    px(ctx, x + f * 1 + (f > 0 ? 1 : 0), y - 5, p.pants, 3, 3);
    px(ctx, x + f * 3, y - 3, p.outline, 4, 3);
    px(ctx, x + f * 3 + (f > 0 ? 1 : 0), y - 2, '#3E2E29', 2, 2);
  } else if (opts.pose === 'skating') {
    const legSwing = Math.round(sVal * 2.5);
    const backX = x - f * (2 + Math.max(0, legSwing));
    const frontX = x + f * (1 + Math.max(0, -legSwing));
    const liftBack = legSwing > 1 ? -1 : 0;

    // Back leg + skate
    px(ctx, backX - 1, by - 7 + liftBack, p.outline, 4, 6);
    px(ctx, backX, by - 7 + liftBack, p.pantsShade, 2, 4);
    px(ctx, backX, by - 3 + liftBack, '#242A36', 2, 2);
    px(ctx, backX - 1, by - 1 + liftBack, '#CBEBFF', 5, 1);

    // Front gliding leg + bright blade
    px(ctx, frontX - 1, by - 7, p.outline, 4, 6);
    px(ctx, frontX, by - 7, p.pants, 2, 4);
    px(ctx, frontX, by - 3, '#1D2430', 2, 2);
    px(ctx, frontX - 1, by - 1, '#F2FAFF', 5, 1);
  } else if (opts.pose === 'walk' || opts.pose === 'umbrella') {
    const step = Math.round(sVal * 2.4);
    const lx = x - 2 - step;
    const rx = x + 1 + step;
    const liftL = cVal > 0.35 ? -1 : 0;
    const liftR = cVal < -0.35 ? -1 : 0;

    // Left/back leg
    px(ctx, lx - 1, by - 7 + liftL, p.outline, 4, 7);
    px(ctx, lx, by - 7 + liftL, p.pantsShade, 2, 4);
    px(ctx, lx, by - 3 + liftL, '#2D2422', 2, 2);
    // Right/front leg
    px(ctx, rx - 1, by - 7 + liftR, p.outline, 4, 7);
    px(ctx, rx, by - 7 + liftR, p.pants, 2, 4);
    px(ctx, rx, by - 3 + liftR, '#3D312D', 2, 2);
  } else {
    // Standing cozy winter boots (kite / idle)
    px(ctx, x - 4, by - 7, p.outline, 4, 7);
    px(ctx, x + 1, by - 7, p.outline, 4, 7);
    px(ctx, x - 3, by - 7, p.pants, 2, 4);
    px(ctx, x + 2, by - 7, p.pants, 2, 4);
    px(ctx, x - 3, by - 3, '#332824', 2, 2);
    px(ctx, x + 2, by - 3, '#332824', 2, 2);
    px(ctx, x - 3, by - 3, '#5C4B44', 1, 1);
    px(ctx, x + 2, by - 3, '#5C4B44', 1, 1);
  }

  // --- 3. BACK ARM (SWINGING / BALANCING) ---
  const torsoY = opts.pose === 'seated' ? by - 14 : by - 16;
  const armSwing = Math.round(sVal * 1.5);
  if (opts.pose === 'skating') {
    px(ctx, x - f * 6, torsoY + 2, p.outline, 4, 4);
    px(ctx, x - f * 5, torsoY + 3, p.jacketShade, 2, 2);
    px(ctx, x - f * 6, torsoY + 3, p.beanieAccent, 1, 1);
  } else if (opts.pose === 'walk') {
    px(ctx, x - f * 4 - armSwing, torsoY + 2, p.outline, 3, 5);
    px(ctx, x - f * 3 - armSwing, torsoY + 3, p.jacketShade, 1, 3);
  }

  // --- 4. COZY LAYERED WINTER PARKA / JACKET (3-TONE SHADED + SEL-OUT) ---
  // Outer soft dark silhouette
  px(ctx, x - 5, torsoY, p.outline, 11, 10);
  // Base parka fill
  px(ctx, x - 4, torsoY + 1, p.jacket, 9, 8);
  // 3-tone shading: highlight on upper-left/front shoulder
  px(ctx, x - 4, torsoY + 1, p.jacketHighlight, 3, 5);
  px(ctx, x - 3, torsoY + 1, p.jacketHighlight, 4, 2);
  // Deep jacket shade on back & bottom hem
  px(ctx, x + 2, torsoY + 2, p.jacketShade, 3, 7);
  px(ctx, x - 4, torsoY + 7, p.jacketShade, 9, 2);
  // Cozy fur/trim bottom hem detail
  px(ctx, x - 3, torsoY + 8, p.beanieAccent, 7, 1);
  // Front button/zipper placket
  px(ctx, x + f * 1, torsoY + 2, p.jacketShade, 1, 6);

  // --- 5. FRONT ARM (HOLDING KITE / UMBRELLA / WARMING HANDS / SKATING) ---
  if (opts.pose === 'kite') {
    const raise = Math.round(tug * 1.6);
    px(ctx, x + f * 3, torsoY - 1 - raise, p.outline, 5, 4);
    px(ctx, x + f * 3 + (f > 0 ? 1 : 0), torsoY - raise, p.jacket, 3, 2);
    px(ctx, x + f * 5, torsoY - 1 - raise, p.beanieAccent, 2, 2); // mitten holding string
  } else if (opts.pose === 'skating') {
    px(ctx, x + f * 4, torsoY + 1, p.outline, 5, 4);
    px(ctx, x + f * 4 + (f > 0 ? 1 : 0), torsoY + 2, p.jacketHighlight, 3, 2);
    px(ctx, x + f * 7, torsoY + 2, p.beanieAccent, 1, 2);
  } else if (opts.pose === 'seated') {
    // Outstretched hands warming by the campfire
    const warmBob = Math.sin(opts.time * 2.5 + cx) > 0.3 ? -1 : 0;
    px(ctx, x + f * 3, torsoY + 3 + warmBob, p.outline, 5, 3);
    px(ctx, x + f * 4, torsoY + 4 + warmBob, p.jacketHighlight, 2, 1);
    px(ctx, x + f * 6, torsoY + 4 + warmBob, p.skin, 2, 1);
  } else if (opts.pose === 'umbrella') {
    px(ctx, x + f * 3, torsoY + 1, p.outline, 4, 4);
    px(ctx, x + f * 4, torsoY + 2, p.jacketHighlight, 2, 2);
    px(ctx, x + f * 5, torsoY + 2, p.skin, 1, 1);
  } else {
    px(ctx, x + f * 3 + armSwing, torsoY + 2, p.outline, 3, 5);
    px(ctx, x + f * 4 + armSwing, torsoY + 3, p.jacketHighlight, 1, 3);
  }

  // --- 6. SCARF COLLAR ---
  if (showScarf) {
    px(ctx, x - 4, torsoY - 1, p.outline, 9, 4);
    px(ctx, x - 3, torsoY, p.scarf, 7, 2);
    px(ctx, x - 3, torsoY + 1, p.scarfShade, 3, 1);
    px(ctx, x + 2, torsoY + 1, p.scarfShade, 2, 1);
  }

  // --- 7. EXPRESSIVE HEAD, HAIR & COZY KNIT BEANIE (KUPLUK) ---
  const headY = torsoY - 7;
  // Head outline
  px(ctx, x - 4, headY, p.outline, 9, 7);
  // Warm skin face with subtle jaw shading
  px(ctx, x - 3, headY + 1, p.skin, 7, 5);
  px(ctx, x - 3, headY + 5, p.skinShade, 7, 1);
  px(ctx, x - f * 3, headY + 1, p.hair, 2, 4); // back hair tuft

  // Expressive eye(s) & cozy rosy cheek
  const frontEyeX = f > 0 ? x + 2 : x - 2;
  const backEyeX = f > 0 ? x - 1 : x + 1;
  const eyeY = opts.pose === 'kite' ? headY + 2 : headY + 3;
  px(ctx, frontEyeX, eyeY, '#1B1A26', 1, 2);
  px(ctx, backEyeX, eyeY, '#1B1A26', 1, 2);
  px(ctx, frontEyeX, eyeY, '#49546E', 1, 1); // subtle eye shine
  px(ctx, frontEyeX - f, headY + 4, '#ED9688', 1, 1); // rosy cheek

  if (wearBeanie) {
    // Ribbed knit cuff
    px(ctx, x - 5, headY - 1, p.outline, 11, 3);
    px(ctx, x - 4, headY, p.beanieAccent, 9, 1);
    // Knit beanie dome with 2-tone shading
    px(ctx, x - 4, headY - 3, p.outline, 9, 3);
    px(ctx, x - 3, headY - 3, p.beanie, 7, 3);
    px(ctx, x - 3, headY - 3, '#FFFFFF', 2, 1); // moonlight highlight
    px(ctx, x - 2, headY - 4, p.outline, 5, 2);
    px(ctx, x - 1, headY - 4, p.beanie, 3, 1);
    // Bouncing knit pom-pom on top!
    const pomLag = opts.pose === 'skating' ? -f : 0;
    px(ctx, x - 2 + pomLag, headY - 7, p.outline, 4, 4);
    px(ctx, x - 1 + pomLag, headY - 6, p.beanieAccent, 2, 2);
  } else {
    // Cozy stylized hair dome (for Rainy Street / Cozy Night variety)
    px(ctx, x - 4, headY - 2, p.outline, 9, 3);
    px(ctx, x - 3, headY - 1, p.hair, 7, 2);
    px(ctx, x - 2, headY - 2, p.hair, 5, 1);
    px(ctx, x - 2, headY - 1, p.jacketHighlight, 1, 1); // subtle rim sheen
  }

  // --- 8. PIXEL UMBRELLA (RAINY STREET) ---
  if (opts.pose === 'umbrella' && opts.umbrella) {
    const ux = x + f * 3;
    const canopyY = headY - 10;
    const u = opts.umbrella;

    // Slender pole
    px(ctx, ux + f * 2, canopyY + 5, '#1B1E28', 1, 16);
    // Ferrule tip on top
    px(ctx, ux, canopyY - 2, '#D8E3EE', 1, 2);

    // Detailed 21px-wide domed umbrella canopy with sel-out & 3-tone shading
    const rows = [
      { dy: 0, hw: 2 },
      { dy: 1, hw: 5 },
      { dy: 2, hw: 7 },
      { dy: 3, hw: 9 },
      { dy: 4, hw: 10 },
      { dy: 5, hw: 10 },
    ];
    for (const r of rows) {
      px(ctx, ux - r.hw - 1, canopyY + r.dy, p.outline, r.hw * 2 + 3, 1);
    }
    px(ctx, ux - 10, canopyY + 6, p.outline, 21, 1);

    for (const r of rows) {
      px(ctx, ux - r.hw, canopyY + r.dy, u.color, r.hw * 2 + 1, 1);
      // Left-top glossy rain highlight
      if (r.dy <= 3) {
        px(ctx, ux - Math.max(1, r.hw - 1), canopyY + r.dy, u.highlight, Math.max(2, Math.floor(r.hw * 0.7)), 1);
      }
      // Right-bottom shade
      px(ctx, ux + Math.max(1, Math.floor(r.hw * 0.35)), canopyY + r.dy, u.shade, Math.ceil(r.hw * 0.65), 1);
    }
    // Scalloped underside rib notches
    px(ctx, ux - 6, canopyY + 5, u.shade, 1, 1);
    px(ctx, ux, canopyY + 5, u.shade, 1, 1);
    px(ctx, ux + 6, canopyY + 5, u.shade, 1, 1);
  }
}

/**
 * Draws a richly detailed 18x20 Hi-Bit pixel diamond kite with sel-out outline and bright cross-spars.
 */
export function drawHiBitKite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  palette: KitePalette
): void {
  const x = Math.round(cx);
  const y = Math.round(cy);

  const rows = [
    { dy: -8, hw: 0 },
    { dy: -7, hw: 1 },
    { dy: -6, hw: 2 },
    { dy: -5, hw: 3 },
    { dy: -4, hw: 4 },
    { dy: -3, hw: 5 },
    { dy: -2, hw: 6 },
    { dy: -1, hw: 6 },
    { dy: 0, hw: 5 },
    { dy: 1, hw: 5 },
    { dy: 2, hw: 4 },
    { dy: 3, hw: 4 },
    { dy: 4, hw: 3 },
    { dy: 5, hw: 2 },
    { dy: 6, hw: 2 },
    { dy: 7, hw: 1 },
    { dy: 8, hw: 0 },
  ];

  // Outer sel-out silhouette
  for (const r of rows) {
    px(ctx, x - r.hw - 1, y + r.dy, palette.outline, r.hw * 2 + 3, 1);
  }
  px(ctx, x, y - 9, palette.outline, 1, 1);
  px(ctx, x, y + 9, palette.outline, 1, 1);

  // Inner colorful 4-quadrant panels + crisp highlight spar
  for (const r of rows) {
    for (let dx = -r.hw; dx <= r.hw; dx++) {
      if (dx === 0 || r.dy === -2) {
        px(ctx, x + dx, y + r.dy, palette.highlight);
      } else {
        const upper = r.dy < -2;
        const left = dx < 0;
        const usePrimary = (upper && left) || (!upper && !left);
        px(ctx, x + dx, y + r.dy, usePrimary ? palette.primary : palette.secondary);
      }
    }
  }
  // Tiny luminous diamond center knot
  px(ctx, x - 1, y - 3, '#FFFFFF', 3, 2);
}

/**
 * Draws a detailed Hi-Bit snow-roofed lakeside cabin with glowing warm windows.
 */
export function drawHiBitCabin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  accentWindow: string = '#FFBE4F'
): void {
  const x = Math.round(cx);
  const y = Math.round(baseY);

  // Timber walls with dark sel-out & 2-tone shading
  px(ctx, x - 11, y - 10, '#161116', 22, 11);
  px(ctx, x - 10, y - 9, '#4B332A', 14, 9);
  px(ctx, x + 4, y - 9, '#31201C', 6, 9);
  // Horizontal log plank lines
  px(ctx, x - 10, y - 7, '#38241D', 14, 1);
  px(ctx, x - 10, y - 4, '#38241D', 14, 1);

  // Chimney
  px(ctx, x + 5, y - 19, '#1A1822', 4, 7);
  px(ctx, x + 6, y - 18, '#544B57', 2, 5);
  px(ctx, x + 5, y - 19, '#DCEBF6', 4, 1);

  // Snow-laden pitched gable roof
  for (let row = 0; row < 7; row++) {
    const hw = 12 - row;
    px(ctx, x - hw - 1, y - 10 - row, '#182433', hw * 2 + 3, 1);
    const roofCol = row >= 4 ? '#EAF5FC' : row >= 2 ? '#CBE0EE' : '#9CC0D8';
    px(ctx, x - hw, y - 10 - row, roofCol, hw * 2 + 1, 1);
  }

  // Cozy wooden door
  px(ctx, x + 5, y - 6, '#1D1412', 4, 6);
  px(ctx, x + 6, y - 5, '#684637', 2, 5);

  // Glowing 4-pane cabin window
  px(ctx, x - 8, y - 7, '#221512', 6, 5);
  px(ctx, x - 7, y - 6, accentWindow, 4, 3);
  px(ctx, x - 7, y - 6, '#FFF2B8', 2, 1);
  px(ctx, x - 5, y - 6, '#472B1D', 1, 3); // vertical muntin
  px(ctx, x - 7, y - 5, '#472B1D', 4, 1); // horizontal muntin

  // Second side window
  px(ctx, x - 1, y - 7, '#221512', 4, 4);
  px(ctx, x, y - 6, accentWindow, 2, 2);
}

/**
 * Draws a layered Hi-Bit winter pine tree (snow-capped or silhouette).
 */
export function drawHiBitPine(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  height: number,
  snowCapped: boolean = true,
  tintDark: string = '#12202E',
  tintMid: string = '#1E354A'
): void {
  const x = Math.round(cx);
  const y = Math.round(baseY);

  // Trunk
  px(ctx, x - 1, y - 3, '#221817', 3, 4);
  px(ctx, x, y - 3, '#3D2B24', 1, 3);

  const tiers = Math.max(4, Math.round(height / 4));
  let curY = y - 3;
  for (let t = 0; t < tiers; t++) {
    const halfW = Math.max(1, Math.round(((tiers - t) / tiers) * (height * 0.34)));
    for (let r = 0; r < 4; r++) {
      const w = Math.max(0, halfW - Math.floor(r * 0.85));
      const ry = curY - r;
      px(ctx, x - w, ry, tintDark, w * 2 + 1, 1);
      if (w >= 1) {
        px(ctx, x + 1, ry, tintMid, w, 1);
      }
      if (snowCapped && (r === 3 || (t === tiers - 1 && r >= 1))) {
        px(ctx, x - Math.max(0, w - 1), ry, '#CFE4F2', Math.max(1, w * 2 - 1), 1);
      }
    }
    curY -= 3;
  }
  px(ctx, x, curY, snowCapped ? '#EAF5FC' : tintMid, 1, 2);
}

/**
 * Draws a Hi-Bit vintage cast-iron streetlamp for the Rainy Street theme.
 */
export function drawHiBitStreetLamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  facing: 1 | -1,
  lampGlowColor: string = '#FFD166'
): { lampHeadX: number; lampHeadY: number } {
  const x = Math.round(cx);
  const y = Math.round(baseY);

  // Cast-iron base plinth
  px(ctx, x - 3, y - 4, '#0D1018', 7, 5);
  px(ctx, x - 2, y - 3, '#252E3E', 5, 3);
  px(ctx, x - 2, y - 7, '#0D1018', 5, 4);
  px(ctx, x - 1, y - 6, '#2E3A4E', 3, 3);

  // Tall slender column
  px(ctx, x - 1, y - 46, '#0E121B', 3, 40);
  px(ctx, x, y - 46, '#2C384C', 1, 39);

  // Ornate curved lantern arm
  const armX = x + facing * 6;
  px(ctx, Math.min(x, armX), y - 48, '#0E121B', 8, 2);
  px(ctx, Math.min(x, armX) + 1, y - 47, '#3A4A63', 6, 1);

  // Lantern housing
  const lx = armX;
  const ly = y - 45;
  px(ctx, lx - 3, ly - 2, '#0E121B', 7, 2); // cap
  px(ctx, lx - 2, ly - 3, '#334157', 5, 1);
  px(ctx, lx - 2, ly, '#0E121B', 5, 6);
  px(ctx, lx - 1, ly + 1, lampGlowColor, 3, 4);
  px(ctx, lx, ly + 1, '#FFF9DE', 1, 3); // bright filament core
  px(ctx, lx - 1, ly + 6, '#0E121B', 3, 1);

  return { lampHeadX: lx, lampHeadY: ly + 3 };
}

/**
 * Draws a multi-frame crackling Hi-Bit pixel campfire with stone ring, crossed logs, and animated flames.
 */
export function drawHiBitCampfire(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  time: number,
  accentColor: string = '#FF8A3D'
): void {
  const x = Math.round(cx);
  const y = Math.round(baseY);

  // Ring of shaded river stones
  const stones = [
    { dx: -10, dy: 0, w: 4, h: 3 },
    { dx: -6, dy: 1, w: 4, h: 3 },
    { dx: -1, dy: 2, w: 5, h: 3 },
    { dx: 4, dy: 1, w: 4, h: 3 },
    { dx: 8, dy: 0, w: 4, h: 3 },
    { dx: -8, dy: -2, w: 3, h: 2 },
    { dx: 6, dy: -2, w: 3, h: 2 },
  ];
  for (const s of stones) {
    px(ctx, x + s.dx - 1, y + s.dy - 1, '#1A131C', s.w + 2, s.h + 2);
    px(ctx, x + s.dx, y + s.dy, '#564E5C', s.w, s.h);
    px(ctx, x + s.dx, y + s.dy, '#8C7A82', Math.max(1, s.w - 1), 1);
  }

  // Crossed charred wooden logs
  px(ctx, x - 7, y - 3, '#1E1214', 15, 4);
  px(ctx, x - 6, y - 2, '#5E3426', 13, 2);
  px(ctx, x - 4, y - 3, '#7C4834', 9, 1);
  // Glowing hot ember coal bed
  px(ctx, x - 5, y - 2, '#E64626', 11, 2);
  px(ctx, x - 3, y - 2, '#FFB636', 7, 1);

  // Multi-frame animated dancing pixel flames
  const frame = Math.floor(time * 8) % 4;
  const swayA = frame === 1 ? -1 : frame === 3 ? 1 : 0;
  const swayB = frame === 2 ? -1 : frame === 0 ? 1 : 0;
  const flameH = 11 + (frame % 2) * 2;

  // Outer warm red-orange flame tongues
  for (let row = 0; row < flameH; row++) {
    const t = row / flameH;
    const hw = Math.max(0, Math.round((1 - t * 0.88) * 6));
    const shift = Math.round(Math.sin(t * 3.2 + frame * 1.4) * 1.3);
    px(ctx, x - hw + shift, y - 3 - row, '#E84A27', hw * 2 + 1, 1);
  }
  // Detached leaping pixel tongue
  px(ctx, x + swayA * 2, y - 5 - flameH, accentColor, 2, 2);
  px(ctx, x - 3 + swayB, y - 10, accentColor, 2, 3);
  px(ctx, x + 3 - swayA, y - 9, accentColor, 2, 3);

  // Middle vibrant orange-gold flame
  const midH = Math.round(flameH * 0.76);
  for (let row = 0; row < midH; row++) {
    const t = row / midH;
    const hw = Math.max(0, Math.round((1 - t * 0.85) * 4));
    const shift = Math.round(Math.cos(t * 2.8 + frame) * 0.8);
    px(ctx, x - hw + shift, y - 3 - row, '#FFA92E', hw * 2 + 1, 1);
  }

  // Bright cream-yellow core heart
  const coreH = Math.round(flameH * 0.45);
  for (let row = 0; row < coreH; row++) {
    const hw = Math.max(0, Math.round((1 - row / coreH) * 2.5));
    px(ctx, x - hw, y - 3 - row, '#FFF4C2', hw * 2 + 1, 1);
  }
}

/**
 * Draws a cozy Hi-Bit A-frame camping tent lit warmly from inside.
 */
export function drawHiBitTent(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  warmAccent: string = '#FF9C4A'
): void {
  const x = Math.round(cx);
  const y = Math.round(baseY);
  const h = 19;

  for (let row = 0; row < h; row++) {
    const hw = Math.round(((h - row) / h) * 16);
    px(ctx, x - hw - 1, y - row, '#1A1320', hw * 2 + 3, 1);
    px(ctx, x - hw, y - row, '#8B3F46', hw * 2 + 1, 1);
    // Warm sunset/firelight highlight on right slope
    if (hw > 1) {
      px(ctx, x + 1, y - row, '#B85B52', hw, 1);
    }
  }
  // Glowing triangular tent entrance flap
  for (let row = 0; row < 11; row++) {
    const hw = Math.max(0, Math.round(((11 - row) / 11) * 6));
    px(ctx, x - hw, y - row, row < 6 ? '#FFE299' : warmAccent, hw * 2 + 1, 1);
  }
}

/**
 * Draws delicate Hi-Bit corner ice crystal filigree for the Winter Ice theme.
 */
export function drawCornerFrostCrystals(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
  accentColor: string = '#B8E5FF'
): void {
  const stamp = [
    '###########.#..#.#......',
    '#########..#.#..#.#.....',
    '#######.#..#..#..#......',
    '######.#.#..#..#..#.....',
    '#####.#...#..#...#......',
    '####.#..#..#..#.........',
    '####..#...#....#..#.....',
    '###.#...#..#....#.......',
    '###..#....#..#..........',
    '##.#..#....#............',
    '##..#...#....#..........',
    '#....#..#...............',
    '.#.#...#................',
    '#...#....#..............',
    '.#...#..................',
    '#..#....................',
    '..#.....................',
    '#.......................',
  ];

  const shimmerPhase = Math.floor(time * 2.4);

  const drawCorner = (flipX: boolean, flipY: boolean, cornerIdx: number) => {
    for (let r = 0; r < stamp.length; r++) {
      for (let c = 0; c < stamp[r].length; c++) {
        if (stamp[r][c] !== '#') continue;
        const dist = Math.hypot(r, c);
        const pxX = flipX ? width - 1 - c : c;
        const pxY = flipY ? height - 1 - r : r;
        const isGlint = (r * 7 + c * 13 + cornerIdx * 5 + shimmerPhase) % 17 === 0;

        ctx.globalAlpha = isGlint ? 0.85 : dist < 6 ? 0.58 : dist < 12 ? 0.38 : 0.24;
        px(ctx, pxX, pxY, isGlint ? '#FFFFFF' : accentColor, 1, 1);
      }
    }
  };

  ctx.save();
  drawCorner(false, false, 0);
  drawCorner(true, false, 1);
  drawCorner(false, true, 2);
  drawCorner(true, true, 3);
  ctx.restore();
}

export interface LumberjackCharacterOptions {
  pose: 'walk_axe' | 'chop' | 'pickup' | 'carry_logs' | 'idle_axe';
  facing: 1 | -1;
  time: number;
  walkPhase: number;
  axeSwingAngle: number; // -1 (raised back) to +1 (forward strike)
  carryLogs: boolean;
}

/**
 * Draws a richly detailed 27px-tall Hi-Bit Lumberjack character in red buffalo-plaid flannel,
 * cozy knit beanie, rugged beard, denim overalls, leather boots, wielding an axe or carrying logs.
 * Origin: (cx, footY) is bottom-center of boots.
 */
export function drawLumberjackCharacter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  footY: number,
  opts: LumberjackCharacterOptions
): void {
  const x = Math.round(cx);
  const y = Math.round(footY);
  const f = opts.facing;
  const outline = '#1B1418';

  const sVal = Math.sin(opts.walkPhase);
  const cVal = Math.cos(opts.walkPhase);
  const isWalking = opts.pose === 'walk_axe' || opts.pose === 'carry_logs';
  const isPickup = opts.pose === 'pickup';

  const bob = isWalking
    ? Math.abs(sVal) > 0.55 ? -1 : 0
    : isPickup
      ? 2
      : Math.sin(opts.time * 2.1) > 0.72 ? -1 : 0;

  const by = y + bob;
  const torsoY = isPickup ? by - 14 : by - 16;
  const bendX = isPickup ? f * 2 : 0;

  // --- 1. LEGS & RUGGED WORK BOOTS ---
  if (isWalking) {
    const step = Math.round(sVal * 2.4);
    const lx = x - 2 - step;
    const rx = x + 1 + step;
    const liftL = cVal > 0.35 ? -1 : 0;
    const liftR = cVal < -0.35 ? -1 : 0;

    // Back leg
    px(ctx, lx - 1, by - 7 + liftL, outline, 4, 7);
    px(ctx, lx, by - 7 + liftL, '#24364E', 2, 4);
    px(ctx, lx, by - 3 + liftL, '#3B2318', 2, 2);
    // Front leg
    px(ctx, rx - 1, by - 7 + liftR, outline, 4, 7);
    px(ctx, rx, by - 7 + liftR, '#355070', 2, 4);
    px(ctx, rx, by - 3 + liftR, '#5A3623', 2, 2);
    px(ctx, rx, by - 3 + liftR, '#7D4D34', 1, 1);
  } else {
    const stance = opts.pose === 'chop' ? 1 : 0;
    px(ctx, x - 4 - stance, y - 7, outline, 4, 7);
    px(ctx, x + 1 + stance, y - 7, outline, 4, 7);
    px(ctx, x - 3 - stance, y - 7, '#2A3F5B', 2, 4);
    px(ctx, x + 2 + stance, y - 7, '#355070', 2, 4);
    px(ctx, x - 3 - stance, y - 3, '#4A2C1D', 2, 2);
    px(ctx, x + 2 + stance, y - 3, '#5C3825', 2, 2);
    px(ctx, x + 2 + stance, y - 3, '#825238', 1, 1);
  }

  // --- 2. BACK ARM ---
  const armSwing = isWalking ? Math.round(sVal * 1.4) : 0;
  if (opts.pose === 'walk_axe' || opts.pose === 'idle_axe') {
    px(ctx, x - f * 4 - armSwing, torsoY + 2, outline, 3, 5);
    px(ctx, x - f * 3 - armSwing, torsoY + 3, '#8B2327', 1, 3);
  }

  // --- 3. RED & CHARCOAL BUFFALO-PLAID FLANNEL SHIRT + SUSPENDERS ---
  px(ctx, x - 5 + bendX, torsoY, outline, 11, 10);
  // Base rich crimson flannel
  px(ctx, x - 4 + bendX, torsoY + 1, '#C93836', 9, 8);
  // Sunlit highlight on shoulder
  px(ctx, x - 4 + bendX, torsoY + 1, '#E65E52', 3, 4);
  // Deep flannel shade on back edge
  px(ctx, x + 2 + bendX, torsoY + 2, '#8A2124', 3, 7);
  // Iconic buffalo-plaid dark charcoal check pattern
  px(ctx, x - 2 + bendX, torsoY + 2, '#2B1D22', 2, 2);
  px(ctx, x + 1 + bendX, torsoY + 2, '#2B1D22', 2, 2);
  px(ctx, x - 4 + bendX, torsoY + 4, '#2B1D22', 2, 2);
  px(ctx, x - 1 + bendX, torsoY + 4, '#2B1D22', 2, 2);
  px(ctx, x + 2 + bendX, torsoY + 5, '#2B1D22', 2, 2);
  px(ctx, x - 3 + bendX, torsoY + 6, '#2B1D22', 2, 2);
  // Leather belt & brass buckle
  px(ctx, x - 4 + bendX, torsoY + 8, '#3B2318', 9, 1);
  px(ctx, x + f * 1 + bendX, torsoY + 8, '#E6B655', 2, 1);

  // --- 4. HEAD, COZY BEARD & KNIT BEANIE ---
  const headY = torsoY - 7;
  px(ctx, x - 4 + bendX, headY, outline, 9, 7);
  px(ctx, x - 3 + bendX, headY + 1, '#F2C29B', 7, 5);
  px(ctx, x - 3 + bendX, headY + 5, '#CFA07D', 7, 1);

  // Full cozy chestnut lumberjack beard
  px(ctx, x - 3 + bendX, headY + 4, '#4F2E1E', 7, 3);
  px(ctx, x - 2 + bendX, headY + 6, '#3B2014', 5, 1);
  px(ctx, x + f * 1 + bendX, headY + 4, '#6E422C', 3, 2);

  // Expressive eyes
  const frontEyeX = f > 0 ? x + 2 + bendX : x - 2 + bendX;
  const backEyeX = f > 0 ? x - 1 + bendX : x + 1 + bendX;
  px(ctx, frontEyeX, headY + 2, '#1A161E', 1, 2);
  px(ctx, backEyeX, headY + 2, '#1A161E', 1, 2);

  // Warm ochre/mustard knit wool beanie (kupluk)
  px(ctx, x - 5 + bendX, headY - 1, outline, 11, 3);
  px(ctx, x - 4 + bendX, headY, '#D49A3A', 9, 1); // ribbed cuff
  px(ctx, x - 4 + bendX, headY - 3, outline, 9, 3);
  px(ctx, x - 3 + bendX, headY - 3, '#B87B24', 7, 3);
  px(ctx, x - 3 + bendX, headY - 3, '#EFC268', 3, 1); // warm sunlight rim
  px(ctx, x - 2 + bendX, headY - 4, outline, 5, 2);
  px(ctx, x - 1 + bendX, headY - 4, '#C98A2E', 3, 1);

  // --- 5. FRONT ARM + AXE OR BUNDLE OF CUT LOGS ---
  if (opts.carryLogs || opts.pose === 'carry_logs') {
    // Stacked bundle of 3 cut timber logs resting across shoulder!
    const lx = x - 8;
    const ly = torsoY - 5;
    // Lower two logs
    px(ctx, lx - 1, ly + 1, outline, 18, 4);
    px(ctx, lx, ly + 2, '#7D5134', 16, 2);
    px(ctx, lx, ly + 2, '#A36E49', 14, 1);
    px(ctx, lx + (f > 0 ? 14 : 0), ly + 2, '#E8C99B', 2, 2); // freshly cut log end

    // Upper log resting on top
    px(ctx, lx, ly - 2, outline, 16, 4);
    px(ctx, lx + 1, ly - 1, '#8C5C3C', 14, 2);
    px(ctx, lx + 1, ly - 1, '#B88058', 12, 1);
    px(ctx, lx + (f > 0 ? 13 : 1), ly - 1, '#F2D8AE', 2, 2);

    // Raised front arm holding logs steady
    px(ctx, x + f * 1, torsoY + 1, outline, 4, 5);
    px(ctx, x + f * 2, torsoY + 2, '#E0524A', 2, 2);
    px(ctx, x + f * 2, torsoY + 1, '#F2C29B', 2, 1);
  } else if (opts.pose === 'pickup') {
    // Reaching arms down toward logs
    px(ctx, x + f * 3 + bendX, torsoY + 4, outline, 4, 6);
    px(ctx, x + f * 4 + bendX, torsoY + 5, '#D4443E', 2, 3);
    px(ctx, x + f * 4 + bendX, torsoY + 8, '#F2C29B', 2, 1);
  } else if (opts.pose === 'chop') {
    // Dynamic chopping pose driven by axeSwingAngle (-1 raised back -> +1 striking forward!)
    const swing = opts.axeSwingAngle;
    const handX = x + f * Math.round(3 + swing * 3);
    const handY = torsoY + Math.round(2 - Math.max(0, -swing) * 4 + Math.max(0, swing) * 1);

    // Front gripping arm
    px(ctx, x + f * 2, torsoY + 1, outline, 4, 4);
    px(ctx, x + f * 3, torsoY + 2, '#E0524A', 2, 2);
    px(ctx, handX, handY, '#F2C29B', 2, 2);

    // Pixel axe handle & gleaming steel blade pivoting cleanly
    const angle = swing < 0
      ? -Math.PI * 0.72 + (swing + 1) * Math.PI * 0.25
      : -Math.PI * 0.47 + swing * Math.PI * 0.56;
    const dx = Math.cos(angle) * f;
    const dy = Math.sin(angle);

    for (let s = -2; s <= 11; s++) {
      const hx = Math.round(handX + dx * s);
      const hy = Math.round(handY + dy * s);
      px(ctx, hx, hy, s < 9 ? '#8F5B36' : '#5E381F', 2, 2);
    }
    // Gleaming curved steel axe head at tip
    const tipX = Math.round(handX + dx * 11);
    const tipY = Math.round(handY + dy * 11);
    px(ctx, tipX - 2, tipY - 2, outline, 6, 5);
    px(ctx, tipX - 1, tipY - 1, '#9BAAB8', 4, 3);
    px(ctx, tipX + (f > 0 ? 2 : -1), tipY - 1, '#EAF4FC', 1, 3); // sharp silver edge
  } else {
    // Walking / idle carrying axe cleanly over shoulder
    px(ctx, x + f * 3 + armSwing, torsoY + 2, outline, 3, 5);
    px(ctx, x + f * 4 + armSwing, torsoY + 3, '#E0524A', 1, 3);

    // Axe resting diagonally across back/shoulder
    const axBaseX = x + f * 4 + armSwing;
    const axBaseY = torsoY + 4;
    for (let s = 0; s <= 11; s++) {
      px(ctx, axBaseX - f * Math.round(s * 0.65), axBaseY - s, '#8A5632', 2, 1);
    }
    const headAxX = axBaseX - f * 7;
    const headAxY = axBaseY - 11;
    px(ctx, headAxX - 2, headAxY - 2, outline, 6, 5);
    px(ctx, headAxX - 1, headAxY - 1, '#A6B5C4', 4, 3);
    px(ctx, headAxX - f * 1, headAxY - 1, '#F0F7FC', 1, 3);
  }
}

/**
 * Draws a cozy rustic Lumberjack Forest log cabin (left side of clearing) with stone chimney,
 * warm shingled roof, porch overhang, and glowing amber hearth window.
 */
export function drawLumberjackCabin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  accentWindow: string = '#FFBE55'
): void {
  const x = Math.round(cx);
  const y = Math.round(baseY);

  // Stone foundation base
  px(ctx, x - 22, y - 3, '#1B1517', 44, 4);
  px(ctx, x - 21, y - 2, '#5D5659', 42, 2);
  px(ctx, x - 20, y - 2, '#7D7578', 18, 1);

  // Timber log walls (2-tone shaded horizontal cedar logs)
  px(ctx, x - 21, y - 22, '#1B1314', 42, 20);
  px(ctx, x - 20, y - 21, '#734832', 28, 18);
  px(ctx, x + 8, y - 21, '#4F3022', 12, 18);
  for (let ly = y - 19; ly <= y - 5; ly += 3) {
    px(ctx, x - 20, ly, '#4D2E20', 28, 1);
    px(ctx, x - 20, ly - 1, '#8C5B3E', 26, 1);
    px(ctx, x + 8, ly, '#382016', 12, 1);
  }
  // Interlocking protruding corner log ends
  for (let ly = y - 20; ly <= y - 6; ly += 3) {
    px(ctx, x - 22, ly, '#9C6947', 2, 2);
    px(ctx, x + 20, ly, '#452A1D', 2, 2);
  }

  // Cobblestone chimney on left slope
  px(ctx, x - 15, y - 39, '#191418', 7, 15);
  px(ctx, x - 14, y - 38, '#665C61', 5, 13);
  px(ctx, x - 14, y - 37, '#877B80', 2, 3);
  px(ctx, x - 12, y - 32, '#877B80', 2, 3);
  px(ctx, x - 16, y - 40, '#191418', 9, 2);
  px(ctx, x - 15, y - 39, '#8E8285', 7, 1);

  // Warm cedar-shingled pitched gable roof
  for (let row = 0; row < 14; row++) {
    const hw = 24 - Math.round(row * 1.45);
    if (hw < 2) break;
    px(ctx, x - hw - 1, y - 22 - row, '#1A1318', hw * 2 + 3, 1);
    const roofBase = row % 2 === 0 ? '#4D322E' : '#3E2726';
    px(ctx, x - hw, y - 22 - row, roofBase, hw * 2 + 1, 1);
    // Warm sunlit upper-left roof rim
    px(ctx, x - hw, y - 22 - row, '#7A4E40', Math.max(2, Math.round(hw * 0.55)), 1);
  }
  // Roof ridge beam
  px(ctx, x - 5, y - 36, '#8F604C', 11, 2);

  // Welcoming timber door on right side facing the forest
  px(ctx, x + 10, y - 15, '#1B1110', 8, 13);
  px(ctx, x + 11, y - 14, '#6E4229', 6, 12);
  px(ctx, x + 11, y - 14, '#8A5637', 2, 11);
  px(ctx, x + 15, y - 9, '#F0C45A', 1, 1); // brass doorknob

  // Warm glowing 4-pane window with timber shutters
  px(ctx, x - 14, y - 17, '#1C1110', 14, 10);
  px(ctx, x - 13, y - 16, accentWindow, 12, 8);
  px(ctx, x - 13, y - 16, '#FFF2C2', 5, 3); // warm lantern glow reflection
  px(ctx, x - 7, y - 16, '#4D2C1D', 1, 8);
  px(ctx, x - 13, y - 12, '#4D2C1D', 12, 1);
  // Wooden flower sill
  px(ctx, x - 15, y - 7, '#1B1110', 16, 2);
  px(ctx, x - 14, y - 7, '#8A5A3C', 14, 1);
}

/**
 * Draws the large majestic target Hi-Bit pine tree on the right side of the clearing.
 * Supports optional axe notch cut marks as chopping progresses!
 * Origin: (cx, baseY) is bottom-center of trunk.
 */
export function drawLargeTargetPine(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  notchLevel: number = 0
): void {
  const x = Math.round(cx);
  const y = Math.round(baseY);
  const outline = '#131A16';

  // Thick textured pine trunk with sunlit left bark highlight
  px(ctx, x - 5, y - 18, outline, 11, 19);
  px(ctx, x - 4, y - 17, '#6B422B', 9, 17);
  px(ctx, x - 4, y - 17, '#8E5A3C', 3, 16);
  px(ctx, x + 2, y - 17, '#47291A', 3, 17);
  // Root flare
  px(ctx, x - 7, y - 2, outline, 15, 3);
  px(ctx, x - 6, y - 1, '#5D3824', 13, 2);

  // V-shaped axe cut notch appearing on left side of trunk during chopping
  if (notchLevel > 0) {
    const depth = Math.min(5, 1 + notchLevel);
    px(ctx, x - 5, y - 8, '#1B1412', depth, 3);
    px(ctx, x - 4, y - 7, '#E8C896', Math.max(1, depth - 1), 2); // pale fresh inner wood!
  }

  // 6 lush layered evergreen bough tiers (tall, ~62px total height)
  const tiers = [
    { baseY: y - 14, hw: 20, h: 10 },
    { baseY: y - 22, hw: 18, h: 10 },
    { baseY: y - 30, hw: 15, h: 9 },
    { baseY: y - 38, hw: 12, h: 9 },
    { baseY: y - 45, hw: 9, h: 8 },
    { baseY: y - 51, hw: 6, h: 8 },
  ];

  for (const tier of tiers) {
    for (let r = 0; r < tier.h; r++) {
      const w = Math.max(0, Math.round(tier.hw * (1 - r / (tier.h + 1))));
      const ry = tier.baseY - r;
      // Soft dark sel-out border
      px(ctx, x - w - 1, ry, outline, w * 2 + 3, 1);
      // Deep shaded forest pine base
      px(ctx, x - w, ry, '#1B3A2C', w * 2 + 1, 1);
      // Midtone lush evergreen center/left
      if (w >= 1) {
        px(ctx, x - w, ry, '#2A5940', Math.max(1, Math.round(w * 1.35)), 1);
      }
      // Golden morning/afternoon sunlight rim highlight on left/upper needles
      if (w >= 2 && r >= 2) {
        px(ctx, x - w, ry, '#4C8456', Math.max(1, Math.round(w * 0.55)), 1);
        if (r >= tier.h - 3) {
          px(ctx, x - Math.max(1, w - 1), ry, '#7BA864', Math.max(1, Math.round(w * 0.35)), 1);
        }
      }
    }
    // Scalloped lower pine bough shadow tufts
    px(ctx, x - tier.hw + 2, tier.baseY + 1, outline, 3, 1);
    px(ctx, x - 1, tier.baseY + 1, outline, 3, 1);
    px(ctx, x + tier.hw - 4, tier.baseY + 1, outline, 3, 1);
  }

  // Pointed sunlit crown tip
  px(ctx, x - 1, y - 61, outline, 3, 3);
  px(ctx, x, y - 60, '#6B9C5A', 1, 2);
}

/**
 * Draws the remaining pine tree stump with fresh pale wood cross-section ring.
 */
export function drawTreeStump(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number
): void {
  const x = Math.round(cx);
  const y = Math.round(baseY);
  const outline = '#1B1414';

  px(ctx, x - 7, y - 2, outline, 15, 3);
  px(ctx, x - 5, y - 7, outline, 11, 7);
  px(ctx, x - 4, y - 6, '#6B422B', 9, 6);
  px(ctx, x - 4, y - 6, '#8F5B3D', 3, 5);
  px(ctx, x + 2, y - 6, '#46281A', 3, 6);
  // Freshly sawn pale top wood surface
  px(ctx, x - 4, y - 7, '#F0D5A6', 9, 2);
  px(ctx, x - 2, y - 7, '#D8B178', 5, 1);
}

/**
 * Draws a neat stacked pile of cut firewood/timber logs with pale circular cut ends.
 */
export function drawLogPile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  rows: number = 2
): void {
  const x = Math.round(cx);
  const y = Math.round(baseY);
  const outline = '#1A1314';

  const drawSingleLog = (lx: number, ly: number) => {
    px(ctx, lx - 8, ly - 3, outline, 17, 5);
    px(ctx, lx - 7, ly - 2, '#7B4E32', 15, 3);
    px(ctx, lx - 7, ly - 2, '#A36D48', 13, 1);
    // Freshly cut circular pale wood end on right
    px(ctx, lx + 5, ly - 2, '#EED3A4', 3, 3);
    px(ctx, lx + 6, ly - 1, '#C79B63', 1, 1);
  };

  drawSingleLog(x - 3, y);
  drawSingleLog(x + 4, y + 1);
  if (rows >= 2) {
    drawSingleLog(x, y - 3);
  }
  if (rows >= 3) {
    drawSingleLog(x - 4, y - 6);
    drawSingleLog(x + 2, y - 6);
  }
}

