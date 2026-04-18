// hermes pixel office -- panel entry point.
// showPixelOffice() is invoked by static/panels.js::switchPanel('pixel').
// hidePixelOffice() tears down engine + SSE when the tab loses focus.
//
// Mobile (<640px) fallback: surface the Surfaces dashboard instead of the
// canvas, per design D (pixel-office spec "Requirement: 移动端降级").

(function(){
  'use strict';

  const MOBILE_THRESHOLD_PX = 640;

  const state = {
    canvas: null,
    stopLoop: null,
    sse: null,
    reconnectTimer: null,
    office: null,
    resizeObserver: null,
    active: false,
  };

  window.showPixelOffice = async function() {
    if (state.active) return;
    state.active = true;

    if (_isMobile()) {
      _showMobileFallback();
      if (typeof window.showSurfaces === 'function') await window.showSurfaces();
      return;
    }

    _setupCanvas();
    _openStream();
  };

  window.hidePixelOffice = function() {
    if (!state.active) return;
    state.active = false;
    _closeStream();
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
    if (state.stopLoop) { try { state.stopLoop(); } catch (_) {} state.stopLoop = null; }
    if (state.resizeObserver) { try { state.resizeObserver.disconnect(); } catch (_) {} state.resizeObserver = null; }
    const wrap = document.getElementById('pixelCanvasWrap');
    if (wrap) wrap.innerHTML = '';
    state.canvas = null;
    state.office = null;
  };

  function _isMobile() {
    return typeof window !== 'undefined' && window.innerWidth < MOBILE_THRESHOLD_PX;
  }

  function _showMobileFallback() {
    const wrap = document.getElementById('pixelCanvasWrap');
    if (!wrap) return;
    wrap.innerHTML = `
      <div class="insights-empty" style="padding:32px 16px;text-align:center">
        Pixel office requires a desktop browser. Showing Surfaces dashboard instead.
      </div>`;
  }

  function _setupCanvas() {
    const wrap = document.getElementById('pixelCanvasWrap');
    if (!wrap) return;
    wrap.innerHTML = '';
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100%;height:100%;display:block;image-rendering:pixelated';
    wrap.appendChild(canvas);
    state.canvas = canvas;

    const office = window.HermesPixel.OfficeState.create();
    state.office = office;

    window.HermesPixel.Renderer.resizeCanvas(canvas);
    if (typeof ResizeObserver !== 'undefined') {
      state.resizeObserver = new ResizeObserver(() => window.HermesPixel.Renderer.resizeCanvas(canvas));
      state.resizeObserver.observe(wrap);
    }

    state.stopLoop = window.HermesPixel.GameLoop.startGameLoop(canvas, {
      update: (dt) => office.update(dt),
      render: (ctx) => window.HermesPixel.Renderer.render(ctx, canvas, office),
    });
  }

  function _openStream() {
    _closeStream();
    try {
      state.sse = new EventSource('api/agent-activity/stream', { withCredentials: true });
    } catch (e) { return _scheduleReconnect(); }
    state.sse.addEventListener('snapshot', _onSnapshot);
    state.sse.addEventListener('delta', _onDelta);
    state.sse.addEventListener('heartbeat', () => { /* no-op */ });
    state.sse.addEventListener('profile_changed', _onProfileChanged);
    state.sse.addEventListener('error', _onError);
  }

  function _closeStream() {
    if (state.sse) { try { state.sse.close(); } catch (_) {} state.sse = null; }
  }

  function _scheduleReconnect() {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = setTimeout(() => {
      if (state.active) _openStream();
    }, 5000);
  }

  function _onSnapshot(ev) {
    try {
      const data = JSON.parse(ev.data);
      if (state.office && data && Array.isArray(data.surfaces)) {
        window.HermesPixel.SurfaceBridge.sync(data.surfaces, state.office);
      }
    } catch (_) {}
  }

  function _onDelta(ev) {
    // For Pixel Office the simplest correct behaviour is to always re-sync the
    // full current state — we don't attempt delta-only patches because the
    // bridge already reconciles additions / removals / mutations.
    try {
      const data = JSON.parse(ev.data);
      if (state.office && data && Array.isArray(data.surfaces)) {
        // Delta only contains the changed subset. For simplicity, merge with
        // whatever the office already knows about and re-sync.
        const merged = _mergeDelta(data.surfaces);
        window.HermesPixel.SurfaceBridge.sync(merged, state.office);
      }
    } catch (_) {}
  }

  function _mergeDelta(deltaSurfaces) {
    // Start from current office characters (their source+state) and overlay delta.
    const byKey = new Map();
    for (const char of state.office.getCharacters()) {
      if (char.source === '__overflow__') continue;
      byKey.set(char.source, {
        source: char.source,
        state: char.desiredState === 'idle' ? 'idle'
             : char.desiredState === 'waiting' ? 'waiting'
             : 'working',
        last_active_ts: char.lastActiveTs || 0,
      });
    }
    for (const s of deltaSurfaces) {
      if (!s || !s.source) continue;
      byKey.set(s.source, s);
    }
    return Array.from(byKey.values());
  }

  function _onProfileChanged() {
    // Server closed the connection. Clear all characters so we repopulate fresh
    // when the reconnect fires a fresh snapshot.
    if (state.office) {
      for (const char of state.office.getCharacters()) {
        state.office.removeAgentBySource(char.source);
      }
    }
    _closeStream();
    _scheduleReconnect();
  }

  function _onError() {
    _closeStream();
    _scheduleReconnect();
  }
})();
