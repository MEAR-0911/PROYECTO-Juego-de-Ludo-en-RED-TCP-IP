/**
 * Shared Ludo 15x15 board coordinate mapper & renderer.
 * Matches backend/src/engine/ludoConstants.js:
 *   red:    bottom-left,  start = 0
 *   blue:   top-left,     start = 13
 *   yellow: top-right,    start = 26
 *   green:  bottom-right, start = 39
 */
window.LudoBoard = (() => {
  // 52 clockwise track squares [row, col] (0..14)
  const TRACK_COORDS = [
    [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
    [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
    [7, 0], [6, 0],
    [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
    [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
    [0, 7], [0, 8],
    [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
    [7, 14], [8, 14],
    [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
    [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
    [14, 7], [14, 6]
  ];

  const HOME_COORDS = {
    red: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
    blue: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
    yellow: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
    green: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]]
  };

  const BASE_SLOTS = {
    red: [[10, 1], [10, 4], [13, 1], [13, 4]],
    blue: [[1, 1], [1, 4], [4, 1], [4, 4]],
    yellow: [[1, 10], [1, 13], [4, 10], [4, 13]],
    green: [[10, 10], [10, 13], [13, 10], [13, 13]]
  };

  const FINISH_COORD = {
    red: [8, 7],
    blue: [7, 6],
    yellow: [6, 7],
    green: [7, 8]
  };

  const START_COLOR_BY_IDX = { 0: 'red', 13: 'blue', 26: 'yellow', 39: 'green' };
  const SAFE_SET = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

  function key(r, c) {
    return `${r},${c}`;
  }

  function getBaseColor(r, c) {
    if (r >= 9 && c <= 5) return 'red';
    if (r <= 5 && c <= 5) return 'blue';
    if (r <= 5 && c >= 9) return 'yellow';
    if (r >= 9 && c >= 9) return 'green';
    return null;
  }

  const trackMap = new Map(TRACK_COORDS.map(([r, c], idx) => [key(r, c), idx]));
  const homeMap = new Map();
  for (const [color, coords] of Object.entries(HOME_COORDS)) {
    coords.forEach(([r, c], idx) => homeMap.set(key(r, c), { color, idx }));
  }
  const baseSlotSet = new Set(
    Object.values(BASE_SLOTS).flat().map(([r, c]) => key(r, c))
  );
  const finishMap = new Map(
    Object.entries(FINISH_COORD).map(([color, [r, c]]) => [key(r, c), color])
  );

  /**
   * Renders the 15x15 Ludo board into `containerEl`.
   * @param {HTMLElement} containerEl
   * @param {object|null} gameState
   * @param {{ myUserId?: string, validTokenIds?: Set<number>, onTokenClick?: (tokenId: number) => void }} [opts]
   */
  function render(containerEl, gameState, opts = {}) {
    const { myUserId = null, validTokenIds = new Set(), onTokenClick = null } = opts;

    // Collect tokens grouped by cell key
    const tokensByCell = new Map();
    const pushToken = (r, c, item) => {
      const k = key(r, c);
      if (!tokensByCell.has(k)) tokensByCell.set(k, []);
      tokensByCell.get(k).push(item);
    };

    if (gameState && Array.isArray(gameState.players)) {
      for (const player of gameState.players) {
        const isMine = myUserId && player.userId === myUserId;
        for (const t of player.tokens || []) {
          let coord = null;
          if (t.zone === 'base') {
            coord = BASE_SLOTS[player.color]?.[t.tokenId];
          } else if (t.zone === 'track' && t.boardIndex !== null) {
            coord = TRACK_COORDS[t.boardIndex];
          } else if (t.zone === 'home_stretch' && t.homeIndex !== null) {
            coord = HOME_COORDS[player.color]?.[t.homeIndex];
          } else if (t.zone === 'finished') {
            coord = FINISH_COORD[player.color];
          }
          if (coord) {
            pushToken(coord[0], coord[1], {
              color: player.color,
              tokenId: t.tokenId,
              login: player.login,
              movable: Boolean(isMine && validTokenIds.has(t.tokenId))
            });
          }
        }
      }
    }

    containerEl.innerHTML = '';
    const frag = document.createDocumentFragment();

    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const k = key(r, c);
        const cell = document.createElement('div');
        cell.className = 'cell';

        if (trackMap.has(k)) {
          const idx = trackMap.get(k);
          cell.classList.add('track');
          if (SAFE_SET.has(idx)) cell.classList.add('safe');
          if (START_COLOR_BY_IDX[idx]) cell.classList.add(`start-${START_COLOR_BY_IDX[idx]}`);
          const idxSpan = document.createElement('span');
          idxSpan.className = 'cell-idx';
          idxSpan.textContent = idx;
          cell.appendChild(idxSpan);
        } else if (homeMap.has(k)) {
          const { color } = homeMap.get(k);
          cell.classList.add(`home-${color}`);
        } else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) {
          cell.classList.add('center');
          if (finishMap.has(k)) {
            cell.classList.add(`finish-${finishMap.get(k)}`);
          } else if (r === 7 && c === 7) {
            cell.textContent = 'META';
          }
        } else {
          const baseColor = getBaseColor(r, c);
          if (baseColor) {
            cell.classList.add(`base-${baseColor}`);
            if (baseSlotSet.has(k)) cell.classList.add('base-slot');
          }
        }

        const tokens = tokensByCell.get(k);
        if (tokens) {
          for (const tk of tokens) {
            const dot = document.createElement('span');
            dot.className = `token-dot ${tk.color}${tk.movable ? ' movable' : ''}`;
            dot.textContent = tk.tokenId;
            dot.title = `${tk.login} (${tk.color}) #${tk.tokenId}`;
            if (tk.movable && typeof onTokenClick === 'function') {
              dot.onclick = () => onTokenClick(tk.tokenId);
            }
            cell.appendChild(dot);
          }
        }

        frag.appendChild(cell);
      }
    }

    containerEl.appendChild(frag);
  }

  return { render };
})();
