/**
 * Shared Ludo 15x15 board coordinate mapper & classic renderer.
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

  // Flechas de entrada a pasillo de meta en casillas exteriores previas
  const ENTRY_ARROW_BY_IDX = {
    50: { color: 'red', dir: 'up' },
    11: { color: 'blue', dir: 'right' },
    24: { color: 'yellow', dir: 'down' },
    37: { color: 'green', dir: 'left' }
  };

  const STAR_SVG = `
    <svg class="safe-star-icon" viewBox="0 0 24 24" aria-hidden="true">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>`;

  function createArrowSvg(color, dir) {
    const rotations = { up: 0, right: 90, down: 180, left: 270 };
    const deg = rotations[dir] || 0;
    return `
      <svg class="entry-arrow-icon arrow-${color}" style="transform: rotate(${deg}deg)" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
  }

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
  const baseSlotMap = new Map();
  for (const [color, coords] of Object.entries(BASE_SLOTS)) {
    coords.forEach(([r, c]) => baseSlotMap.set(key(r, c), color));
  }
  const finishMap = new Map(
    Object.entries(FINISH_COORD).map(([color, [r, c]]) => [key(r, c), color])
  );

  /**
   * Renders the 15x15 Ludo board into `containerEl`.
   */
  function render(containerEl, gameState, opts = {}) {
    const { myUserId = null, validTokenIds = new Set(), onTokenClick = null } = opts;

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
              login: player.nombre || player.login,
              movable: Boolean(isMine && validTokenIds.has(t.tokenId))
            });
          }
        }
      }
    }

    containerEl.innerHTML = '';
    const frag = document.createDocumentFragment();

    // 1. Decoración de los 4 cuadrantes base (tarjeta blanca redondeada interior)
    ['blue', 'yellow', 'red', 'green'].forEach((color) => {
      const yard = document.createElement('div');
      yard.className = `base-yard yard-${color}`;
      const innerCard = document.createElement('div');
      innerCard.className = 'base-yard-inner';
      yard.appendChild(innerCard);
      frag.appendChild(yard);
    });

    // 2. Decoración central META de 4 triángulos de colores
    const goalDecor = document.createElement('div');
    goalDecor.className = 'center-goal-triangles';
    frag.appendChild(goalDecor);

    // 3. Celdas de la cuadrícula 15x15
    for (let r = 0; r < 15; r++) {
      for (let c = 0; c < 15; c++) {
        const k = key(r, c);
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.style.gridRow = String(r + 1);
        cell.style.gridColumn = String(c + 1);

        if (trackMap.has(k)) {
          const idx = trackMap.get(k);
          cell.classList.add('track');

          if (START_COLOR_BY_IDX[idx]) {
            cell.classList.add(`start-${START_COLOR_BY_IDX[idx]}`);
          }

          if (SAFE_SET.has(idx)) {
            cell.classList.add('safe');
            const starWrap = document.createElement('span');
            starWrap.className = 'cell-decor';
            starWrap.innerHTML = STAR_SVG;
            cell.appendChild(starWrap);
          } else if (ENTRY_ARROW_BY_IDX[idx]) {
            const { color, dir } = ENTRY_ARROW_BY_IDX[idx];
            const arrowWrap = document.createElement('span');
            arrowWrap.className = 'cell-decor';
            arrowWrap.innerHTML = createArrowSvg(color, dir);
            cell.appendChild(arrowWrap);
          }
        } else if (homeMap.has(k)) {
          const { color } = homeMap.get(k);
          cell.classList.add(`home-${color}`);
        } else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) {
          cell.classList.add('center');
          if (finishMap.has(k)) {
            cell.classList.add(`finish-${finishMap.get(k)}`);
          }
        } else {
          const baseColor = getBaseColor(r, c);
          if (baseColor) {
            cell.classList.add(`base-${baseColor}`);
            if (baseSlotMap.has(k)) {
              cell.classList.add('base-slot', `slot-${baseSlotMap.get(k)}`);
            }
          }
        }

        const tokens = tokensByCell.get(k);
        if (tokens) {
          if (tokens.length > 1) cell.classList.add('multi-token');
          for (const tk of tokens) {
            const dot = document.createElement('span');
            dot.className = `token-dot ${tk.color}${tk.movable ? ' movable' : ''}`;
            dot.textContent = tk.tokenId;
            dot.title = `${tk.login} • Ficha #${tk.tokenId}`;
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