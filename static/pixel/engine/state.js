// hermes pixel office -- office state: characters, seats, update loop driver.
// Inspired by OpenClaw-bot-review lib/pixel-office/engine/officeState.ts (MIT),
// reduced to MVP (no subagent / editor / matrix / lobster / cat / photo features).
//
// API (consumed by surface-bridge.js):
//   const office = HermesPixel.OfficeState.create();
//   office.addAgentBySource(source, label) → charId | existing charId
//   office.removeAgentBySource(source)
//   office.setAgentStateBySource(source, 'working'|'waiting'|'idle')
//   office.update(dt)
//   office.getCharacters() / getTileMap() / getBlockedTiles() / getFurniture()

(function(){
  'use strict';

  const { TileType, Direction, isWalkable, findPath, buildDefaultLayout, getWalkableTiles } = window.HermesPixel.TileMap;
  const { TILE_SIZE, getSurfacePalette } = window.HermesPixel.Sprites;

  const CharacterState = { IDLE: 'idle', WALK: 'walk', TYPE: 'type' };

  const WANDER_INTERVAL_MIN = 2.5;   // seconds
  const WANDER_INTERVAL_MAX = 5.5;
  const FRAME_INTERVAL = 0.18;       // seconds per animation frame
  const MOVE_SPEED = 4;              // tiles per second

  function create(opts) {
    opts = opts || {};
    const cols = opts.cols || 21;
    const rows = opts.rows || 17;
    const tileMap = buildDefaultLayout(cols, rows);

    // Build 8 seats: 4 desk pairs symmetrically placed. Each "desk" is a
    // 2×1 blocked tile; the character sits on the tile in FRONT of the desk.
    const seats = [];
    const furniture = [];
    const blockedTiles = new Set();

    const deskRows = [3, 3, 8, 8, 13, 13];  // y-coords paired (2 seats per row y)
    const seatPositions = [
      // { deskCol, deskRow, seatCol, seatRow, facingDir }
      { deskCol: 5,  deskRow: 3, seatCol: 5,  seatRow: 4, facingDir: Direction.UP },
      { deskCol: 9,  deskRow: 3, seatCol: 9,  seatRow: 4, facingDir: Direction.UP },
      { deskCol: 13, deskRow: 3, seatCol: 13, seatRow: 4, facingDir: Direction.UP },
      { deskCol: 17, deskRow: 3, seatCol: 17, seatRow: 4, facingDir: Direction.UP },
      { deskCol: 5,  deskRow: 13, seatCol: 5,  seatRow: 12, facingDir: Direction.DOWN },
      { deskCol: 9,  deskRow: 13, seatCol: 9,  seatRow: 12, facingDir: Direction.DOWN },
      { deskCol: 13, deskRow: 13, seatCol: 13, seatRow: 12, facingDir: Direction.DOWN },
      { deskCol: 17, deskRow: 13, seatCol: 17, seatRow: 12, facingDir: Direction.DOWN },
    ];
    seatPositions.forEach((sp, i) => {
      seats.push({
        id: 'seat-' + i,
        deskCol: sp.deskCol,
        deskRow: sp.deskRow,
        seatCol: sp.seatCol,
        seatRow: sp.seatRow,
        facingDir: sp.facingDir,
        assigned: false,
        occupantId: null,
      });
      furniture.push({
        type: 'desk',
        col: sp.deskCol,
        row: sp.deskRow,
      });
      blockedTiles.add(sp.deskCol + ',' + sp.deskRow);
    });

    // Door at bottom center
    const doorCol = Math.floor(cols / 2);
    const doorRow = rows - 1;  // on wall tile but treated as spawn origin
    const spawnTile = { col: doorCol, row: rows - 2 };  // just inside the door

    const characters = new Map();  // charId -> Character
    const bySource = new Map();    // source -> charId
    let nextId = 1;
    let _seed = Math.random() * 10000;

    function _rng() {
      // Simple LCG so tests can be deterministic if we seed it
      _seed = (_seed * 9301 + 49297) % 233280;
      return _seed / 233280;
    }

    function _newCharacter(source, label) {
      const id = nextId++;
      const palette = getSurfacePalette(source);
      const char = {
        id,
        source,
        label: label || (palette && palette.label) || source,
        state: CharacterState.WALK,  // always spawns walking from door to seat
        dir: Direction.UP,
        x: spawnTile.col * TILE_SIZE,
        y: spawnTile.row * TILE_SIZE,
        tileCol: spawnTile.col,
        tileRow: spawnTile.row,
        path: [],
        moveProgress: 0,
        frame: 0,
        frameTimer: 0,
        wanderTimer: WANDER_INTERVAL_MIN + _rng() * (WANDER_INTERVAL_MAX - WANDER_INTERVAL_MIN),
        seatId: null,
        bubble: null,         // null | 'waiting'
        appearance: palette,
        desiredState: 'working',  // what surface-bridge last requested
      };
      return char;
    }

    function _assignSeat(char) {
      if (char.seatId) return seats.find(s => s.id === char.seatId);
      const free = seats.find(s => !s.assigned);
      if (!free) return null;
      free.assigned = true;
      free.occupantId = char.id;
      char.seatId = free.id;
      return free;
    }

    function _releaseSeat(char) {
      if (!char.seatId) return;
      const s = seats.find(s => s.id === char.seatId);
      if (s) { s.assigned = false; s.occupantId = null; }
      char.seatId = null;
    }

    function _startWalkTo(char, targetCol, targetRow) {
      const path = findPath(char.tileCol, char.tileRow, targetCol, targetRow, tileMap, blockedTiles);
      char.path = path;
      char.moveProgress = 0;
      if (path.length) char.state = CharacterState.WALK;
    }

    function _startTypingAtSeat(char, seat) {
      char.state = CharacterState.TYPE;
      char.dir = seat.facingDir;
      char.path = [];
      char.moveProgress = 0;
      char.tileCol = seat.seatCol;
      char.tileRow = seat.seatRow;
      char.x = seat.seatCol * TILE_SIZE;
      char.y = seat.seatRow * TILE_SIZE;
    }

    function _startIdleWander(char) {
      char.state = CharacterState.WALK;
      char.wanderTimer = 0;
      // Pick a random walkable tile, excluding the one we already stand on
      const candidates = getWalkableTiles(tileMap, blockedTiles).filter(
        t => !(t.col === char.tileCol && t.row === char.tileRow)
      );
      if (!candidates.length) return;
      const dst = candidates[Math.floor(_rng() * candidates.length)];
      _startWalkTo(char, dst.col, dst.row);
    }

    function addAgentBySource(source, label) {
      if (bySource.has(source)) return bySource.get(source);
      const char = _newCharacter(source, label);
      characters.set(char.id, char);
      bySource.set(source, char.id);
      const seat = _assignSeat(char);
      if (seat) _startWalkTo(char, seat.seatCol, seat.seatRow);
      return char.id;
    }

    function removeAgentBySource(source) {
      const id = bySource.get(source);
      if (id === undefined) return;
      const char = characters.get(id);
      if (char) _releaseSeat(char);
      characters.delete(id);
      bySource.delete(source);
    }

    function setAgentStateBySource(source, desiredState) {
      const id = bySource.get(source);
      if (id === undefined) return;
      const char = characters.get(id);
      if (!char) return;
      char.desiredState = desiredState;
      switch (desiredState) {
        case 'working':
          char.bubble = null;
          // Make sure they go sit if not already there
          if (char.state !== CharacterState.TYPE) {
            const seat = _assignSeat(char);
            if (seat) _startWalkTo(char, seat.seatCol, seat.seatRow);
          }
          break;
        case 'waiting':
          char.bubble = 'waiting';
          if (char.state === CharacterState.IDLE) {
            const seat = _assignSeat(char);
            if (seat) _startWalkTo(char, seat.seatCol, seat.seatRow);
          }
          break;
        case 'idle':
          char.bubble = null;
          // Give up the seat, wander around
          _releaseSeat(char);
          if (char.state === CharacterState.TYPE || char.path.length === 0) {
            _startIdleWander(char);
          }
          break;
      }
    }

    function update(dt) {
      for (const char of characters.values()) {
        _updateCharacter(char, dt);
      }
    }

    function _updateCharacter(char, dt) {
      // Animation frame advance
      char.frameTimer += dt;
      if (char.frameTimer >= FRAME_INTERVAL) {
        char.frameTimer -= FRAME_INTERVAL;
        char.frame = (char.frame + 1) % 4;
      }

      if (char.state === CharacterState.WALK) {
        if (!char.path.length) {
          // Arrived at destination
          const seat = char.seatId && seats.find(s => s.id === char.seatId);
          if (seat && char.tileCol === seat.seatCol && char.tileRow === seat.seatRow
              && char.desiredState !== 'idle') {
            _startTypingAtSeat(char, seat);
          } else {
            char.state = CharacterState.IDLE;
          }
          return;
        }
        const next = char.path[0];
        char.moveProgress += dt * MOVE_SPEED;
        if (char.moveProgress >= 1) {
          char.moveProgress = 0;
          char.tileCol = next.col;
          char.tileRow = next.row;
          char.x = next.col * TILE_SIZE;
          char.y = next.row * TILE_SIZE;
          char.path.shift();
        } else {
          const dx = next.col - char.tileCol;
          const dy = next.row - char.tileRow;
          char.dir = (dx > 0) ? Direction.RIGHT
                   : (dx < 0) ? Direction.LEFT
                   : (dy > 0) ? Direction.DOWN
                   :            Direction.UP;
          char.x = (char.tileCol + dx * char.moveProgress) * TILE_SIZE;
          char.y = (char.tileRow + dy * char.moveProgress) * TILE_SIZE;
        }
      } else if (char.state === CharacterState.IDLE) {
        char.wanderTimer -= dt;
        if (char.wanderTimer <= 0) _startIdleWander(char);
      }
      // TYPE state: nothing to animate except the frame counter (renderer bobs)
    }

    function getCharacters() { return Array.from(characters.values()); }
    function getCharacterBySource(source) {
      const id = bySource.get(source);
      return id !== undefined ? characters.get(id) : null;
    }
    function getTileMap()     { return tileMap; }
    function getBlockedTiles(){ return blockedTiles; }
    function getFurniture()   { return furniture; }
    function getSeats()       { return seats; }
    function getCols()        { return cols; }
    function getRows()        { return rows; }

    return {
      addAgentBySource,
      removeAgentBySource,
      setAgentStateBySource,
      update,
      getCharacters,
      getCharacterBySource,
      getTileMap,
      getBlockedTiles,
      getFurniture,
      getSeats,
      getCols,
      getRows,
    };
  }

  window.HermesPixel = window.HermesPixel || {};
  window.HermesPixel.OfficeState = {
    create,
    CharacterState,
    WANDER_INTERVAL_MIN,
    WANDER_INTERVAL_MAX,
    FRAME_INTERVAL,
    MOVE_SPEED,
  };
})();
