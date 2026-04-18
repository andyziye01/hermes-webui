// hermes pixel office -- Canvas 2D renderer (z-sort, primitive-drawn characters,
// labels, waiting bubble).
// Inspired by OpenClaw-bot-review lib/pixel-office/engine/renderer.ts (MIT) but
// does NOT reuse any OpenClaw sprite data — characters are drawn with
// fillRect so the engine is self-contained.

(function(){
  'use strict';

  const { TileType } = window.HermesPixel.TileMap;
  const { TILE_SIZE, FloorPalette } = window.HermesPixel.Sprites;
  const { CharacterState, animOffset } = window.HermesPixel.Characters;

  /** Resize the backing store for devicePixelRatio, capping at 2× per design D-risk. */
  function resizeCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    canvas.width  = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    return { width: w, height: h };
  }

  /** Compute a world→screen transform that letterboxes the tile grid into the
   *  canvas while preserving the pixel-art integer scale factor. */
  function computeWorldTransform(canvas, office) {
    const cols = office.getCols();
    const rows = office.getRows();
    const worldW = cols * TILE_SIZE;
    const worldH = rows * TILE_SIZE;
    const rect = canvas.getBoundingClientRect();
    const scale = Math.max(1, Math.floor(Math.min(rect.width / worldW, rect.height / worldH)));
    const offsetX = Math.floor((rect.width  - worldW * scale) / 2);
    const offsetY = Math.floor((rect.height - worldH * scale) / 2);
    return { scale, offsetX, offsetY, worldW, worldH };
  }

  function render(ctx, canvas, office) {
    const rect = canvas.getBoundingClientRect();
    ctx.fillStyle = '#1a1a1e';
    ctx.fillRect(0, 0, rect.width, rect.height);

    const t = computeWorldTransform(canvas, office);
    ctx.save();
    ctx.translate(t.offsetX, t.offsetY);
    ctx.scale(t.scale, t.scale);

    _drawTiles(ctx, office);
    _drawFurniture(ctx, office);
    _drawCharacters(ctx, office);

    ctx.restore();
  }

  function _drawTiles(ctx, office) {
    const tileMap = office.getTileMap();
    const rows = tileMap.length;
    const cols = rows ? tileMap[0].length : 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const t = tileMap[r][c];
        const x = c * TILE_SIZE, y = r * TILE_SIZE;
        if (t === TileType.WALL) {
          ctx.fillStyle = FloorPalette.wall;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          // top highlight on top edge of wall
          if (r > 0 && tileMap[r - 1][c] !== TileType.WALL) {
            ctx.fillStyle = FloorPalette.wallTop;
            ctx.fillRect(x, y, TILE_SIZE, 3);
          }
        } else if (t === TileType.VOID) {
          // leave background-dark
        } else {
          // Checkerboard floor for pixel-art feel
          const isLight = ((c + r) & 1) === 0;
          ctx.fillStyle = isLight ? FloorPalette.light : FloorPalette.base;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = FloorPalette.grid;
          ctx.fillRect(x, y + TILE_SIZE - 1, TILE_SIZE, 1);
          ctx.fillRect(x + TILE_SIZE - 1, y, 1, TILE_SIZE);
        }
      }
    }
  }

  function _drawFurniture(ctx, office) {
    const fs = office.getFurniture();
    for (const f of fs) {
      if (f.type === 'desk') {
        const x = f.col * TILE_SIZE, y = f.row * TILE_SIZE;
        // Desk top
        ctx.fillStyle = '#6b4c2b';
        ctx.fillRect(x + 1, y + 2, TILE_SIZE - 2, TILE_SIZE - 4);
        ctx.fillStyle = '#8a643a';
        ctx.fillRect(x + 1, y + 2, TILE_SIZE - 2, 2);
        // Monitor
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(x + 4, y + 3, 8, 6);
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(x + 5, y + 4, 6, 4);
      }
    }
  }

  function _drawCharacters(ctx, office) {
    const chars = office.getCharacters().slice();
    // z-sort by y so lower-row characters render on top
    chars.sort((a, b) => a.y - b.y);
    for (const char of chars) {
      _drawCharacter(ctx, char);
    }
  }

  function _drawCharacter(ctx, char) {
    const off = animOffset(char.state, char.frame);
    const px = char.x + off.dx;
    const py = char.y + off.dy;
    const pal = char.appearance || { body: '#9ca3af', head: '#e7e9da', accent: '#374151' };

    // Body (10×8 centred in bottom of tile)
    ctx.fillStyle = pal.body;
    ctx.fillRect(px + 3, py + 7, 10, 7);
    // Accent stripe
    ctx.fillStyle = pal.accent;
    ctx.fillRect(px + 3, py + 12, 10, 1);
    // Head (8×6 centred on top)
    ctx.fillStyle = pal.head;
    ctx.fillRect(px + 4, py + 1, 8, 6);
    // Eyes (2 pixels)
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(px + 6,  py + 4, 1, 1);
    ctx.fillRect(px + 9,  py + 4, 1, 1);

    // Typing hint: a small pixel at the front of the body
    if (char.state === CharacterState.TYPE) {
      ctx.fillStyle = '#fde68a';
      // Yellow keystroke indicator next to desk edge
      ctx.fillRect(px + 7, py + 15, 2, 1);
    }

    // Waiting bubble (⏱-style clock rendered from primitives)
    if (char.bubble === 'waiting') {
      const bx = px + TILE_SIZE - 4;
      const by = py - 6;
      // bubble background
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(bx - 4, by - 4, 8, 8);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx - 4, by - 4, 8, 1);                 // top border
      ctx.fillRect(bx - 4, by + 3, 8, 1);                 // bottom border
      ctx.fillRect(bx - 4, by - 4, 1, 8);                 // left border
      ctx.fillRect(bx + 3, by - 4, 1, 8);                 // right border
      // clock dot + hand
      ctx.fillRect(bx - 1, by - 1, 2, 2);
      ctx.fillRect(bx,      by - 3, 1, 2);
    }

    // Label (under the character)
    const label = char.label || '';
    if (label) {
      ctx.save();
      // Scale text DOWN — base transform is in world units (1 unit == 1 tile px).
      // The logical pixel-world is 16 per tile, but the canvas is scaled by
      // ~2× typically, so we render at world units directly.
      ctx.font = '6px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const tw = ctx.measureText(label).width;
      const lx = px + TILE_SIZE / 2;
      const ly = py + TILE_SIZE + 1;
      // background
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(Math.floor(lx - tw / 2) - 1, ly - 1, Math.ceil(tw) + 2, 7);
      // text
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, lx, ly);
      ctx.restore();
    }
  }

  window.HermesPixel = window.HermesPixel || {};
  window.HermesPixel.Renderer = {
    resizeCanvas,
    render,
    computeWorldTransform,
  };
})();
