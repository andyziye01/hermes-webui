// hermes pixel office -- palette + surface colour mapping.
// NOT a port of OpenClaw's 1254-line spriteData.ts (those base64 sprites stay in
// OpenClaw, MIT). We render characters as primitive rects so the engine is
// self-contained and builds pixel-art feel via palette + simple 16×16 framing.

(function(){
  'use strict';

  // Tile-size in CSS pixels before devicePixelRatio scaling.
  const TILE_SIZE = 16;

  const FloorPalette = {
    light: '#d8cfb5',
    base:  '#c3b692',
    grid:  '#b3a37c',
    wall:  '#5a3e28',
    wallTop: '#7a5b3e',
  };

  // One stable palette per surface. Characters draw body + head in these.
  // Keys must match `sessions.source` enum (design D3).
  const SurfacePalette = {
    cli:       { body: '#4ade80', head: '#e7e9da', accent: '#166534', label: 'CLI' },
    webui:     { body: '#60a5fa', head: '#e7e9da', accent: '#1e3a8a', label: 'WebUI' },
    weixin:    { body: '#22c55e', head: '#fde68a', accent: '#14532d', label: '微信' },
    telegram:  { body: '#38bdf8', head: '#e7e9da', accent: '#075985', label: 'Telegram' },
    discord:   { body: '#8b5cf6', head: '#e7e9da', accent: '#4c1d95', label: 'Discord' },
    slack:     { body: '#a855f7', head: '#e7e9da', accent: '#581c87', label: 'Slack' },
    signal:    { body: '#3b82f6', head: '#e7e9da', accent: '#1e40af', label: 'Signal' },
    whatsapp:  { body: '#16a34a', head: '#e7e9da', accent: '#14532d', label: 'WhatsApp' },
    sms:       { body: '#0ea5e9', head: '#e7e9da', accent: '#075985', label: 'SMS' },
    email:     { body: '#f59e0b', head: '#e7e9da', accent: '#78350f', label: 'Email' },
    cron:      { body: '#ef4444', head: '#e7e9da', accent: '#7f1d1d', label: 'Cron' },
    other:     { body: '#9ca3af', head: '#e7e9da', accent: '#374151', label: 'Other' },
  };

  function getSurfacePalette(source) {
    return SurfacePalette[source] || {
      body: '#9ca3af', head: '#e7e9da', accent: '#374151',
      label: source || 'surface',
    };
  }

  window.HermesPixel = window.HermesPixel || {};
  window.HermesPixel.Sprites = {
    TILE_SIZE,
    FloorPalette,
    SurfacePalette,
    getSurfacePalette,
  };
})();
