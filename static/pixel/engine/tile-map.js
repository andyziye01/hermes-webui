// hermes pixel office -- tile map + BFS pathfinding.
// Ported (by rewrite) from OpenClaw-bot-review lib/pixel-office/layout/tileMap.ts (MIT).

(function(){
  'use strict';

  // TileType enum — must match renderer expectations
  const TileType = {
    WALL:    0,
    FLOOR_1: 1,
    FLOOR_2: 2,
    VOID:    8,
  };

  const Direction = { DOWN: 0, LEFT: 1, RIGHT: 2, UP: 3 };

  function isWalkable(col, row, tileMap, blockedTiles) {
    const rows = tileMap.length;
    const cols = rows > 0 ? tileMap[0].length : 0;
    if (row < 0 || row >= rows || col < 0 || col >= cols) return false;
    const t = tileMap[row][col];
    if (t === TileType.WALL || t === TileType.VOID) return false;
    if (blockedTiles && blockedTiles.has(col + ',' + row)) return false;
    return true;
  }

  function getWalkableTiles(tileMap, blockedTiles) {
    const rows = tileMap.length;
    const cols = rows > 0 ? tileMap[0].length : 0;
    const tiles = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (isWalkable(c, r, tileMap, blockedTiles)) tiles.push({ col: c, row: r });
      }
    }
    return tiles;
  }

  function findPath(startCol, startRow, endCol, endRow, tileMap, blockedTiles) {
    if (startCol === endCol && startRow === endRow) return [];
    const key = (c, r) => c + ',' + r;
    const startKey = key(startCol, startRow);
    const endKey = key(endCol, endRow);
    if (!isWalkable(endCol, endRow, tileMap, blockedTiles)) return [];
    const visited = new Set([startKey]);
    const parent = new Map();
    const queue = [{ col: startCol, row: startRow }];
    const DIRS = [
      { dc:  0, dr: -1 },
      { dc:  0, dr:  1 },
      { dc: -1, dr:  0 },
      { dc:  1, dr:  0 },
    ];
    while (queue.length) {
      const curr = queue.shift();
      const currKey = key(curr.col, curr.row);
      if (currKey === endKey) {
        const path = [];
        let k = endKey;
        while (k !== startKey) {
          const [c, r] = k.split(',').map(Number);
          path.unshift({ col: c, row: r });
          k = parent.get(k);
        }
        return path;
      }
      for (const d of DIRS) {
        const nc = curr.col + d.dc, nr = curr.row + d.dr;
        const nk = key(nc, nr);
        if (visited.has(nk)) continue;
        if (!isWalkable(nc, nr, tileMap, blockedTiles)) continue;
        visited.add(nk);
        parent.set(nk, currKey);
        queue.push({ col: nc, row: nr });
      }
    }
    return [];
  }

  // Build the default 21×17 office layout (simple box with walls + interior floor).
  // Matches OpenClaw DEFAULT_COLS / DEFAULT_ROWS but uses a minimal layout for MVP.
  function buildDefaultLayout(cols, rows) {
    cols = cols || 21;
    rows = rows || 17;
    const tiles = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        // Outer walls + a single door tile at the bottom center (door = floor).
        if (r === 0 || r === rows - 1 || c === 0 || c === cols - 1) {
          row.push(TileType.WALL);
        } else {
          row.push(TileType.FLOOR_1);
        }
      }
      tiles.push(row);
    }
    // Door in bottom wall
    tiles[rows - 1][Math.floor(cols / 2)] = TileType.FLOOR_1;
    return tiles;
  }

  /** Pick a random walkable tile, optionally excluding a set. */
  function randomWalkableTile(tileMap, blockedTiles) {
    const tiles = getWalkableTiles(tileMap, blockedTiles);
    if (!tiles.length) return null;
    return tiles[Math.floor(Math.random() * tiles.length)];
  }

  // Expose to pixel namespace
  window.HermesPixel = window.HermesPixel || {};
  window.HermesPixel.TileMap = {
    TileType,
    Direction,
    isWalkable,
    getWalkableTiles,
    findPath,
    buildDefaultLayout,
    randomWalkableTile,
  };
})();
