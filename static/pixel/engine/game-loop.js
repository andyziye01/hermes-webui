// hermes pixel office -- requestAnimationFrame game loop.
// Ported (by rewrite) from OpenClaw-bot-review lib/pixel-office/engine/gameLoop.ts (MIT).
// Pauses when document.visibilityState === 'hidden'.

(function(){
  'use strict';

  const MAX_DELTA_TIME_SEC = 0.1;  // clamp delta to avoid huge jumps after tab resume

  function startGameLoop(canvas, callbacks) {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    let lastTime = 0;
    let rafId = 0;
    let stopped = false;

    const onVisibility = () => {
      // When returning from a hidden tab, reset lastTime so dt is small.
      if (document.visibilityState === 'visible') lastTime = 0;
    };
    document.addEventListener('visibilitychange', onVisibility);

    const frame = (time) => {
      if (stopped) return;
      // Skip update/render entirely while tab is hidden.
      if (document.visibilityState === 'hidden') {
        rafId = requestAnimationFrame(frame);
        return;
      }
      const dt = lastTime === 0 ? 0 : Math.min((time - lastTime) / 1000, MAX_DELTA_TIME_SEC);
      lastTime = time;

      try { callbacks.update(dt); }
      catch (e) { console.error('[pixel] update error', e); }

      ctx.imageSmoothingEnabled = false;
      try { callbacks.render(ctx); }
      catch (e) { console.error('[pixel] render error', e); }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return function stop() {
      stopped = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  window.HermesPixel = window.HermesPixel || {};
  window.HermesPixel.GameLoop = { startGameLoop, MAX_DELTA_TIME_SEC };
})();
