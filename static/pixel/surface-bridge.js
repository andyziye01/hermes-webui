// hermes pixel office -- bridge between /api/agent-activity stream and the
// office state engine. Maps surfaces (webui / telegram / discord / weixin / cli /
// cron / ...) to pixel characters. Rewritten from OpenClaw's agentBridge.ts
// because the role semantics differ ("per surface" vs "per agent" -- design.md D3).
//
// Exposes HermesPixel.SurfaceBridge.sync(surfaces, office) — callable on every
// SSE snapshot/delta. Handles the 8-surface cap by collapsing overflow into an
// "+N" badge character (design D7).

(function(){
  'use strict';

  const CAP = 8;
  const { getSurfacePalette } = window.HermesPixel.Sprites;

  function sync(surfaces, office) {
    if (!Array.isArray(surfaces)) return;

    // Bucket by state. Offline surfaces are removed from the canvas.
    const live = [];
    const offline = new Set();
    for (const s of surfaces) {
      if (!s || !s.source) continue;
      if (s.state === 'offline') { offline.add(s.source); continue; }
      live.push(s);
    }

    // Cap: keep the top N by last_active_ts, collapse the rest.
    live.sort((a, b) => (b.last_active_ts || 0) - (a.last_active_ts || 0));
    const shown = live.slice(0, CAP);
    const overflow = live.slice(CAP);
    const shownSources = new Set(shown.map(s => s.source));

    // Remove surfaces that disappeared from the live set.
    for (const existing of office.getCharacters()) {
      if (existing.source === '__overflow__') continue;
      if (offline.has(existing.source) || !shownSources.has(existing.source)) {
        office.removeAgentBySource(existing.source);
      }
    }

    // Add / update live surfaces.
    for (const s of shown) {
      const palette = getSurfacePalette(s.source);
      office.addAgentBySource(s.source, (palette && palette.label) || s.source);
      // Map spec state → engine state
      const desired = (s.state === 'working') ? 'working'
                    : (s.state === 'waiting') ? 'waiting'
                    : 'idle';
      office.setAgentStateBySource(s.source, desired);
    }

    // Overflow: single "+N" character, only present when overflow > 0.
    const overflowExists = office.getCharacterBySource('__overflow__');
    if (overflow.length > 0) {
      const label = '+' + overflow.length;
      if (!overflowExists) office.addAgentBySource('__overflow__', label);
      else overflowExists.label = label;
      office.setAgentStateBySource('__overflow__', 'idle');
    } else if (overflowExists) {
      office.removeAgentBySource('__overflow__');
    }
  }

  window.HermesPixel = window.HermesPixel || {};
  window.HermesPixel.SurfaceBridge = {
    sync,
    CAP,
  };
})();
