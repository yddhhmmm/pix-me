/**
 * Hi-Bit pixel-art sprites for Theme #6: "Offshore Oil Rig" (Pengeboran Minyak Bawah Laut).
 * All drawing uses integer pixel coordinates on an offscreen pixel canvas with
 * imageSmoothingEnabled = false for razor-sharp HD-2D fidelity.
 */

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawPixelLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string
): void {
  let ix0 = Math.round(x0);
  let iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;

  ctx.fillStyle = color;
  while (true) {
    ctx.fillRect(ix0, iy0, 1, 1);
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ix0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      iy0 += sy;
    }
  }
}

export interface OilRigSpriteAnchors {
  /** Pixel coords inside the 160x110 sprite canvas */
  derrickTipX: number;
  derrickTipY: number;
  flareTipX: number;
  flareTipY: number;
  workLightPositions: Array<{ x: number; y: number }>;
  indicatorPositions: Array<{ x: number; y: number }>;
  riserOriginX: number;
  waterlineY: number;
}

export const OIL_RIG_SPRITE_W = 160;
export const OIL_RIG_SPRITE_H = 110;

export const OIL_RIG_ANCHORS: OilRigSpriteAnchors = {
  derrickTipX: 80,
  derrickTipY: 14,
  flareTipX: 139,
  flareTipY: 28,
  workLightPositions: [
    { x: 46, y: 67 },
    { x: 64, y: 64 },
    { x: 80, y: 54 },
    { x: 96, y: 64 },
    { x: 112, y: 67 },
  ],
  indicatorPositions: [
    { x: 54, y: 55 },
    { x: 75, y: 36 },
    { x: 85, y: 36 },
    { x: 103, y: 60 },
  ],
  riserOriginX: 80,
  waterlineY: 94,
};

/**
 * Draws the detailed Hi-Bit Offshore Oil Rig platform onto a 160x110 offscreen canvas.
 * Center X = 80 (aligned with vertical drill riser), Waterline Y = 94.
 */
export function drawHiBitOilRig(
  ctx: CanvasRenderingContext2D,
  accentColor: string,
  beaconLit: boolean,
  indicatorLit: boolean
): void {
  const cx = OIL_RIG_ANCHORS.riserOriginX;
  const wl = OIL_RIG_ANCHORS.waterlineY;
  const deckY = wl - 22; // y = 72 (main cellar deck)
  const upperDeckY = deckY - 8; // y = 64

  const steelDark = '#17212C';
  const steelMid = '#28384A';
  const steelLight = '#465D73';
  const steelHighlight = '#728DA6';
  const hazardYellow = '#E5A836';
  const hazardDark = '#A66F1A';
  const hullRed = '#8F3338';
  const hullRedLight = '#B8474B';
  const cabinWhite = '#CFD8E3';
  const cabinShade = '#8A9BB0';

  // 1. Heavy Steel Jacket Support Legs descending into ocean + cross-bracing
  const legXs = [cx - 34, cx - 18, cx + 18, cx + 34];
  for (const lx of legXs) {
    px(ctx, lx - 2, deckY + 2, 5, wl - deckY + 12, steelDark);
    px(ctx, lx - 1, deckY + 2, 3, wl - deckY + 12, steelMid);
    px(ctx, lx - 1, deckY + 2, 1, wl - deckY + 12, steelLight);
    // Splash-zone red anti-corrosion jacket band
    px(ctx, lx - 2, wl - 5, 5, 6, hullRed);
    px(ctx, lx - 1, wl - 5, 2, 6, hullRedLight);
  }

  // Diagonal underwater/splash-zone steel cross-braces
  drawPixelLine(ctx, cx - 34, deckY + 5, cx - 18, wl - 2, steelMid);
  drawPixelLine(ctx, cx - 18, deckY + 5, cx - 34, wl - 2, steelDark);
  drawPixelLine(ctx, cx + 18, deckY + 5, cx + 34, wl - 2, steelMid);
  drawPixelLine(ctx, cx + 34, deckY + 5, cx + 18, wl - 2, steelDark);
  drawPixelLine(ctx, cx - 18, deckY + 6, cx + 18, wl - 3, steelDark);
  drawPixelLine(ctx, cx + 18, deckY + 6, cx - 18, wl - 3, steelMid);

  // Sub-deck central riser collar / conductor housing
  px(ctx, cx - 5, deckY + 3, 10, 10, steelDark);
  px(ctx, cx - 4, deckY + 4, 8, 8, steelMid);
  px(ctx, cx - 2, deckY + 4, 4, wl - deckY + 10, '#394D63');
  px(ctx, cx - 1, deckY + 4, 1, wl - deckY + 10, steelHighlight);

  // 2. Main Structural Hull / Cellar Deck Platform (truss underside + main deck)
  px(ctx, cx - 42, deckY - 1, 84, 7, steelDark);
  px(ctx, cx - 41, deckY, 82, 5, steelMid);
  px(ctx, cx - 40, deckY, 80, 1, steelLight);
  // Under-deck red industrial trim stripe
  px(ctx, cx - 39, deckY + 3, 78, 2, hullRed);
  px(ctx, cx - 38, deckY + 3, 76, 1, hullRedLight);

  // Truss cutouts along deck beam
  for (let tx = cx - 36; tx <= cx + 32; tx += 6) {
    px(ctx, tx, deckY + 1, 3, 2, steelDark);
  }

  // Upper Process Deck
  px(ctx, cx - 38, upperDeckY, 76, 8, steelDark);
  px(ctx, cx - 37, upperDeckY + 1, 74, 6, steelMid);
  px(ctx, cx - 37, upperDeckY + 1, 74, 1, steelHighlight);

  // Yellow safety railings along main & upper decks
  for (let rx = cx - 37; rx <= cx + 36; rx += 4) {
    px(ctx, rx, upperDeckY - 2, 1, 2, hazardYellow);
  }
  px(ctx, cx - 37, upperDeckY - 2, 74, 1, hazardDark);

  // 3. Left Cantilever Helipad Deck (iconic offshore rig silhouette)
  px(ctx, cx - 55, upperDeckY - 3, 18, 3, steelDark);
  px(ctx, cx - 54, upperDeckY - 2, 16, 1, steelHighlight);
  px(ctx, cx - 50, upperDeckY - 2, 8, 1, hazardYellow);
  drawPixelLine(ctx, cx - 50, upperDeckY, cx - 38, deckY + 3, steelMid);
  drawPixelLine(ctx, cx - 45, upperDeckY, cx - 38, deckY + 1, steelLight);

  // 4. Left Living Quarters / Control Module (warm glowing cabin windows!)
  const qx = cx - 35;
  const qy = upperDeckY - 12;
  px(ctx, qx, qy, 20, 12, steelDark);
  px(ctx, qx + 1, qy + 1, 18, 10, cabinWhite);
  px(ctx, qx + 14, qy + 1, 5, 10, cabinShade);
  px(ctx, qx, qy, 20, 2, hullRed);
  // Warm lit control room windows (2 rows)
  const winGlow = accentColor;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const wx = qx + 3 + col * 4;
      const wy = qy + 3 + row * 4;
      px(ctx, wx, wy, 2, 2, row === 0 && col === 3 ? '#9AD6F5' : winGlow);
    }
  }
  // Comms mast & radar dish on quarters roof
  px(ctx, qx + 6, qy - 7, 1, 7, steelLight);
  px(ctx, qx + 4, qy - 5, 5, 1, steelHighlight);
  px(ctx, qx + 13, qy - 4, 3, 2, cabinWhite);
  px(ctx, qx + 14, qy - 2, 1, 2, steelMid);

  // 5. Right Side Yellow Industrial Pedestal Crane + Storage Tanks
  const tx0 = cx + 15;
  px(ctx, tx0, upperDeckY - 8, 10, 8, steelDark);
  px(ctx, tx0 + 1, upperDeckY - 7, 8, 6, '#394D62');
  px(ctx, tx0 + 2, upperDeckY - 7, 3, 6, steelLight);
  px(ctx, tx0 + 1, upperDeckY - 4, 8, 1, hazardYellow);

  // Crane pedestal & boom arm pointing right-up
  const craneX = cx + 29;
  const craneY = upperDeckY - 7;
  px(ctx, craneX - 2, craneY, 5, 7, hazardDark);
  px(ctx, craneX - 1, craneY + 1, 3, 5, hazardYellow);
  px(ctx, craneX - 1, craneY + 1, 2, 2, '#FFE08A');
  drawPixelLine(ctx, craneX + 1, craneY, craneX + 16, craneY - 12, hazardYellow);
  drawPixelLine(ctx, craneX + 2, craneY + 1, craneX + 16, craneY - 11, hazardDark);
  // Hanging crane cable
  px(ctx, craneX + 16, craneY - 11, 1, 10, '#8FA5BA');

  // 6. Angled Flare Stack Boom extending right & upward into the sky!
  const flareBaseX = cx + 33;
  const flareBaseY = upperDeckY - 2;
  const flareTipX = OIL_RIG_ANCHORS.flareTipX;
  const flareTipY = OIL_RIG_ANCHORS.flareTipY;
  drawPixelLine(ctx, flareBaseX, flareBaseY, flareTipX, flareTipY, steelDark);
  drawPixelLine(ctx, flareBaseX + 1, flareBaseY, flareTipX, flareTipY + 1, steelLight);
  drawPixelLine(ctx, flareBaseX + 2, flareBaseY + 2, flareTipX - 3, flareTipY + 4, steelMid);
  // Flare burner nozzle tip
  px(ctx, flareTipX - 1, flareTipY - 1, 3, 3, '#3B4856');
  px(ctx, flareTipX, flareTipY - 1, 1, 2, '#FF9E44');

  // 7. Central Tall Lattice Derrick Tower (iconic centerpiece!)
  const derrickBaseY = upperDeckY;
  const derrickTopY = OIL_RIG_ANCHORS.derrickTipY + 4;
  // Substructure drill floor
  px(ctx, cx - 10, derrickBaseY - 4, 20, 4, steelDark);
  px(ctx, cx - 9, derrickBaseY - 3, 18, 2, hazardDark);
  px(ctx, cx - 8, derrickBaseY - 3, 16, 1, hazardYellow);

  // Tapered steel legs of derrick
  drawPixelLine(ctx, cx - 9, derrickBaseY - 4, cx - 3, derrickTopY, steelDark);
  drawPixelLine(ctx, cx - 8, derrickBaseY - 4, cx - 2, derrickTopY, steelLight);
  drawPixelLine(ctx, cx + 9, derrickBaseY - 4, cx + 3, derrickTopY, steelDark);
  drawPixelLine(ctx, cx + 8, derrickBaseY - 4, cx + 2, derrickTopY, steelHighlight);

  // Horizontal & X-lattice cross members up the derrick tower
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers;
    const t1 = (i + 1) / tiers;
    const y0 = Math.round(derrickBaseY - 4 + (derrickTopY - (derrickBaseY - 4)) * t0);
    const y1 = Math.round(derrickBaseY - 4 + (derrickTopY - (derrickBaseY - 4)) * t1);
    const hw0 = Math.round(8 - 5.5 * t0);
    const hw1 = Math.round(8 - 5.5 * t1);
    px(ctx, cx - hw0, y0, hw0 * 2 + 1, 1, steelMid);
    drawPixelLine(ctx, cx - hw0 + 1, y0, cx + hw1 - 1, y1, steelLight);
    drawPixelLine(ctx, cx + hw0 - 1, y0, cx - hw1 + 1, y1, steelMid);
  }

  // Central Kelly / Top Drive drill stem inside derrick
  px(ctx, cx - 1, derrickTopY + 5, 2, derrickBaseY - derrickTopY - 5, '#59748F');
  px(ctx, cx - 2, derrickBaseY - 17, 4, 5, hazardYellow);
  px(ctx, cx - 1, derrickBaseY - 16, 2, 3, '#FFF2B2');

  // Crown block & red aviation warning beacon mast at derrick tip
  px(ctx, cx - 4, derrickTopY - 1, 9, 3, steelDark);
  px(ctx, cx - 3, derrickTopY, 7, 1, hazardYellow);
  px(ctx, cx, derrickTopY - 4, 1, 4, steelHighlight);
  px(
    ctx,
    OIL_RIG_ANCHORS.derrickTipX - 1,
    OIL_RIG_ANCHORS.derrickTipY - 1,
    3,
    2,
    beaconLit ? '#FF4D4D' : '#6B1F24'
  );
  if (beaconLit) {
    px(ctx, OIL_RIG_ANCHORS.derrickTipX, OIL_RIG_ANCHORS.derrickTipY - 1, 1, 1, '#FFD4D4');
  }

  // 8. Warm Work Lights & Rhythmic Process Indicator Beacons
  for (const wlPos of OIL_RIG_ANCHORS.workLightPositions) {
    px(ctx, wlPos.x - 1, wlPos.y, 3, 2, '#FFE082');
    px(ctx, wlPos.x, wlPos.y, 1, 1, '#FFFDF0');
  }

  for (const ind of OIL_RIG_ANCHORS.indicatorPositions) {
    px(
      ctx,
      ind.x,
      ind.y,
      2,
      2,
      indicatorLit ? '#38F2A6' : '#1E4A3E'
    );
  }
}

/**
 * Draws the Hi-Bit subsea Blowout Preventer (BOP) & wellhead stack sitting on the seabed.
 * Centered at (cx, seabedY).
 */
export function drawHiBitWellheadBop(
  ctx: CanvasRenderingContext2D,
  cx: number,
  seabedY: number,
  pumpingActive: boolean
): void {
  // Base mudmat foundation
  px(ctx, cx - 13, seabedY - 2, 26, 4, '#182430');
  px(ctx, cx - 11, seabedY - 2, 22, 2, '#34495E');

  // Heavy yellow BOP industrial protective cage
  px(ctx, cx - 9, seabedY - 16, 18, 14, '#16202B');
  px(ctx, cx - 8, seabedY - 15, 16, 12, '#A6721B');
  px(ctx, cx - 7, seabedY - 14, 14, 10, '#DBA02F');
  // Central dark interior & hydraulic rams
  px(ctx, cx - 5, seabedY - 13, 10, 9, '#233242');
  px(ctx, cx - 6, seabedY - 11, 12, 2, '#536D85');
  px(ctx, cx - 6, seabedY - 7, 12, 2, '#536D85');
  // Top riser flex joint flange
  px(ctx, cx - 4, seabedY - 19, 8, 3, '#3D5368');
  px(ctx, cx - 3, seabedY - 18, 6, 1, '#7995B0');
  // Subsea status LED
  px(ctx, cx + 5, seabedY - 13, 2, 2, pumpingActive ? '#47F5AE' : '#F59E3D');
}

/**
 * Draws a spinning Hi-Bit pixel tri-cone drill bit at the bottom tip of the drill string.
 * Centered at (cx, tipY) where tipY is the cutting nose.
 */
export function drawHiBitDrillBit(
  ctx: CanvasRenderingContext2D,
  cx: number,
  tipY: number,
  spinFrame: number
): void {
  const f = ((Math.floor(spinFrame) % 4) + 4) % 4;
  // Drill collar adapter
  px(ctx, cx - 4, tipY - 11, 8, 4, '#1C2632');
  px(ctx, cx - 3, tipY - 11, 6, 4, '#4B6075');
  px(ctx, cx - 2, tipY - 11, 2, 4, '#8DA6BF');

  // Heavy conical rotary cutter head
  px(ctx, cx - 5, tipY - 7, 10, 3, '#25313E');
  px(ctx, cx - 4, tipY - 4, 8, 2, '#25313E');
  px(ctx, cx - 2, tipY - 2, 4, 2, '#1A232E');

  // Animated metallic tungsten teeth scrolling across cone to convey rapid spin!
  const toothCol = '#F2C96B';
  const steelTooth = '#B8CDE0';
  const shift = f - 1;
  px(ctx, cx - 4 + (f % 2), tipY - 7, 2, 2, steelTooth);
  px(ctx, cx - 1 + (shift % 2), tipY - 6, 2, 2, toothCol);
  px(ctx, cx + 2 - (f % 2), tipY - 7, 2, 2, steelTooth);
  px(ctx, cx - 2 + ((f + 1) % 2), tipY - 4, 2, 2, toothCol);
  px(ctx, cx + 1 - (f % 2), tipY - 4, 2, 2, steelTooth);
  px(ctx, cx - 1, tipY - 2, 2, 2, f % 2 === 0 ? '#FFE8A3' : '#9CB2C7');
}

/**
 * Draws a crisp Hi-Bit mini underwater ROV (Remotely Operated Vehicle) submarine
 * with yellow buoyancy hull, thrusters, manipulator claw, and bright LED headlight.
 */
export function drawHiBitRov(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  facing: 1 | -1,
  phase: number
): void {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  if (facing < 0) ctx.scale(-1, 1);

  // Dark outline frame
  px(ctx, -8, -5, 16, 10, '#0D1722');
  // Iconic yellow ROV buoyancy syntactic foam top hull
  px(ctx, -7, -4, 14, 4, '#E8AE38');
  px(ctx, -6, -4, 10, 2, '#FFE084');
  // Dark mechanical chassis & thruster cage
  px(ctx, -7, 0, 14, 4, '#243546');
  px(ctx, -5, 1, 9, 2, '#3C546B');
  // Rear spinning thruster blade
  const spin = Math.floor(phase) % 2 === 0;
  px(ctx, -10, -2, 2, 5, '#192634');
  px(ctx, -11, spin ? -2 : 0, 1, 3, '#83B4D4');
  // Camera dome & warm LED headlight on nose
  px(ctx, 6, -2, 3, 4, '#13202E');
  px(ctx, 7, -1, 2, 2, '#FFF3B0');
  // Small articulated front robotic arm
  px(ctx, 5, 3, 4, 1, '#7892AB');
  px(ctx, 8, 2, 2, 2, '#A7C1D9');

  ctx.restore();
}

/**
 * Draws a crisp Hi-Bit deep-sea fish silhouette with gentle tail wiggle.
 */
export function drawHiBitFish(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  facing: 1 | -1,
  swimPhase: number
): void {
  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  if (facing < 0) ctx.scale(-1, 1);

  const wag = Math.round(Math.sin(swimPhase) * 1);
  // Subtle pelagic bioluminescent-rimmed silhouette
  px(ctx, -4, -2, 8, 4, '#143852');
  px(ctx, -2, -3, 5, 1, '#1E4E6E');
  px(ctx, -3, -1, 7, 2, '#22597A');
  px(ctx, -1, -2, 4, 1, '#3B7EA3');
  // Tail fin
  px(ctx, -6, -1 + wag, 2, 2, '#143852');
  px(ctx, -8, -2 + wag, 2, 4, '#1B4968');
  // Tiny glint eye
  px(ctx, 3, -1, 1, 1, '#8AD8FF');

  ctx.restore();
}

/**
 * Draws animated pixel flare-stack fire tongues at the flare tip.
 */
export function drawHiBitFlareFlame(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  flareScale: number,
  time: number
): void {
  const flicker = 0.88 + 0.24 * Math.sin(time * 18.5) + 0.1 * Math.cos(time * 31);
  const h = Math.max(5, Math.round(9 * flareScale * flicker));
  const w = Math.max(3, Math.round(4.5 * Math.sqrt(flareScale)));
  const sway = Math.round(Math.sin(time * 12) * 1.4);

  // Outer red-orange flame envelope leaning slightly right with offshore wind
  for (let row = 0; row < h; row++) {
    const t = row / h;
    const rowW = Math.max(1, Math.round(w * (1 - t * 0.82)));
    const ox = Math.round(t * 3.5 + sway * t);
    const col =
      t < 0.28
        ? '#FFF4C2'
        : t < 0.58
          ? '#FFB842'
          : t < 0.82
            ? '#F06429'
            : '#C9381E';
    px(ctx, tipX + ox - Math.floor(rowW / 2), tipY - row - 1, rowW, 1, col);
  }
}
