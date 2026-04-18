// hermes pixel office -- character finite state machine helpers.
// Minimal rewrite of OpenClaw-bot-review lib/pixel-office/engine/characters.ts (MIT).
// State transitions live inline in state.js for MVP simplicity. This module
// holds the small constants and pure functions shared with the renderer
// (e.g. bob offsets for walk/type animation).

(function(){
  'use strict';

  const CharacterState = { IDLE: 'idle', WALK: 'walk', TYPE: 'type' };

  /** Pixel offset applied to the sprite Y so it bobs up/down while walking
   *  or type-shakes while typing. Pure function of (state, frame).
   *  Returns { dx, dy } in pixels. */
  function animOffset(state, frame) {
    if (state === CharacterState.WALK) {
      // Bob 1 px up on frames 0/2
      return { dx: 0, dy: (frame % 2 === 0) ? -1 : 0 };
    }
    if (state === CharacterState.TYPE) {
      // Tiny horizontal shake ±1 px — conveys "typing" even without pixel sprites
      return { dx: (frame === 0) ? -1 : (frame === 2) ? 1 : 0, dy: 0 };
    }
    return { dx: 0, dy: 0 };
  }

  window.HermesPixel = window.HermesPixel || {};
  window.HermesPixel.Characters = {
    CharacterState,
    animOffset,
  };
})();
