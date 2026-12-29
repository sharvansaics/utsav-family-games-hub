'use strict';

/**
 * Housie Royale (90-Ball Tambola) Engine
 * Generates mathematically valid 3x9 tickets and authoritatively validates claims.
 */

const PRIZE_DEFINITIONS = {
  early5: {
    id: 'early5',
    label: 'Early Five',
    shortLabel: 'Early 5',
    icon: '⚡',
    defaultPoints: 200,
    description: 'First player to pop any 5 numbers on a ticket',
  },
  topLine: {
    id: 'topLine',
    label: 'Top Line',
    shortLabel: 'Top Line',
    icon: '⬆️',
    defaultPoints: 300,
    description: 'All 5 numbers in the top row',
  },
  middleLine: {
    id: 'middleLine',
    label: 'Middle Line',
    shortLabel: 'Mid Line',
    icon: '↔️',
    defaultPoints: 300,
    description: 'All 5 numbers in the middle row',
  },
  bottomLine: {
    id: 'bottomLine',
    label: 'Bottom Line',
    shortLabel: 'Bot Line',
    icon: '⬇️',
    defaultPoints: 300,
    description: 'All 5 numbers in the bottom row',
  },
  diagonal: {
    id: 'diagonal',
    label: 'Diagonal',
    shortLabel: 'Diagonal',
    icon: '✨',
    defaultPoints: 350,
    description: 'Main diagonal (1st top, 3rd middle, 5th bottom) or anti-diagonal (5th top, 3rd middle, 1st bottom)',
  },
  corners: {
    id: 'corners',
    label: 'Four Corners',
    shortLabel: 'Corners',
    icon: '◆',
    defaultPoints: 250,
    description: 'First and last numbers of both top and bottom rows',
  },
  fullHouse: {
    id: 'fullHouse',
    label: 'Full House',
    shortLabel: 'Full House',
    icon: '👑',
    defaultPoints: 1000,
    description: 'All 15 numbers on a single ticket',
  },
  fullHouse2: {
    id: 'fullHouse2',
    label: '2nd Full House',
    shortLabel: '2nd House',
    icon: '🏆',
    defaultPoints: 600,
    description: 'Runner-up to complete all 15 numbers on a ticket',
  },
};

const COLUMN_RANGES = [
  [1, 9],
  [10, 19],
  [20, 29],
  [30, 39],
  [40, 49],
  [50, 59],
  [60, 69],
  [70, 79],
  [80, 90],
];

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Generates a single valid 3x9 Housie ticket:
 * - Exactly 15 numbers total
 * - Exactly 5 numbers per row
 * - 1 to 3 numbers per column (never empty)
 * - Numbers in each column strictly sorted ascending
 */
function generateTicket(id = 'T1') {
  // Step 1: Decide count of numbers per column (sum = 15, each 1..3)
  const colCounts = new Array(9).fill(1);
  let remaining = 6;
  while (remaining > 0) {
    const col = randomInt(0, 8);
    if (colCounts[col] < 3) {
      colCounts[col]++;
      remaining--;
    }
  }

  // Step 2: Assign column slots to the 3 rows so each row gets exactly 5
  const grid = [
    new Array(9).fill(null),
    new Array(9).fill(null),
    new Array(9).fill(null),
  ];

  let placed = false;
  let attempts = 0;
  while (!placed && attempts < 200) {
    attempts++;
    const rowRemaining = [5, 5, 5];
    const mask = [
      new Array(9).fill(false),
      new Array(9).fill(false),
      new Array(9).fill(false),
    ];

    // Place columns with 3 first, then 2, then 1 (randomized within each group)
    const order = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort((a, b) => {
      if (colCounts[b] !== colCounts[a]) return colCounts[b] - colCounts[a];
      return Math.random() - 0.5;
    });

    let ok = true;
    for (const col of order) {
      const need = colCounts[col];
      if (need === 3) {
        if (rowRemaining[0] < 1 || rowRemaining[1] < 1 || rowRemaining[2] < 1) {
          ok = false;
          break;
        }
        mask[0][col] = mask[1][col] = mask[2][col] = true;
        rowRemaining[0]--;
        rowRemaining[1]--;
        rowRemaining[2]--;
      } else {
        const availableRows = shuffle([0, 1, 2].filter((r) => rowRemaining[r] > 0));
        if (availableRows.length < need) {
          ok = false;
          break;
        }
        // Prefer rows with more remaining slots
        availableRows.sort((a, b) => rowRemaining[b] - rowRemaining[a] || Math.random() - 0.5);
        for (let k = 0; k < need; k++) {
          const r = availableRows[k];
          mask[r][col] = true;
          rowRemaining[r]--;
        }
      }
    }

    if (ok && rowRemaining[0] === 0 && rowRemaining[1] === 0 && rowRemaining[2] === 0) {
      for (let col = 0; col < 9; col++) {
        const [min, max] = COLUMN_RANGES[col];
        const pool = [];
        for (let n = min; n <= max; n++) pool.push(n);
        const picked = shuffle(pool).slice(0, colCounts[col]).sort((a, b) => a - b);
        let idx = 0;
        for (let r = 0; r < 3; r++) {
          if (mask[r][col]) {
            grid[r][col] = picked[idx++];
          }
        }
      }
      placed = true;
    }
  }

  // Fallback guaranteed valid layout if ever needed (extremely rare)
  if (!placed) {
    const template = [
      [1, 1, 1, 1, 1, 0, 0, 0, 0],
      [0, 1, 0, 1, 0, 1, 1, 1, 0],
      [0, 0, 1, 0, 1, 1, 0, 1, 1],
    ];
    for (let col = 0; col < 9; col++) {
      const count = template[0][col] + template[1][col] + template[2][col];
      const [min, max] = COLUMN_RANGES[col];
      const pool = [];
      for (let n = min; n <= max; n++) pool.push(n);
      const picked = shuffle(pool).slice(0, count).sort((a, b) => a - b);
      let idx = 0;
      for (let r = 0; r < 3; r++) {
        if (template[r][col]) grid[r][col] = picked[idx++];
      }
    }
  }

  const numbers = grid.flat().filter((n) => n !== null);
  const diagMeta = getDiagonalMeta(grid);

  return {
    id,
    grid,
    numbers,
    diagonals: diagMeta,
  };
}

function getRowNumbers(grid, rowIndex) {
  return grid[rowIndex].filter((n) => n !== null);
}

/**
 * Returns the two exact diagonal triples (ordered position across each row):
 * - main: [row0[0], row1[2], row2[4]]
 * - anti: [row0[4], row1[2], row2[0]]
 * Works deterministically on 100% of valid 3x9 Housie tickets.
 */
function getDiagonalMeta(grid) {
  const r0 = getRowNumbers(grid, 0);
  const r1 = getRowNumbers(grid, 1);
  const r2 = getRowNumbers(grid, 2);
  return {
    main: [r0[0], r1[2], r2[4]],
    anti: [r0[4], r1[2], r2[0]],
  };
}

function getCornerNumbers(grid) {
  const r0 = getRowNumbers(grid, 0);
  const r2 = getRowNumbers(grid, 2);
  return [r0[0], r0[r0.length - 1], r2[0], r2[r2.length - 1]];
}

/**
 * Returns the set of matched numbers on a ticket given calledSet.
 */
function getMatchedNumbers(ticket, calledSet) {
  return ticket.numbers.filter((n) => calledSet.has(n));
}

/**
 * Authoritatively checks if a ticket satisfies a given prize pattern.
 * Returns { valid: boolean, matchedNumbers: number[] }
 */
function checkPrizePattern(ticket, prizeId, calledSet) {
  const { grid } = ticket;
  const allCalled = (nums) => nums.length > 0 && nums.every((n) => calledSet.has(n));

  switch (prizeId) {
    case 'early5': {
      const hits = getMatchedNumbers(ticket, calledSet);
      return { valid: hits.length >= 5, matchedNumbers: hits.slice(0, 5) };
    }
    case 'topLine': {
      const row = getRowNumbers(grid, 0);
      return { valid: allCalled(row), matchedNumbers: row };
    }
    case 'middleLine': {
      const row = getRowNumbers(grid, 1);
      return { valid: allCalled(row), matchedNumbers: row };
    }
    case 'bottomLine': {
      const row = getRowNumbers(grid, 2);
      return { valid: allCalled(row), matchedNumbers: row };
    }
    case 'diagonal': {
      const diag = ticket.diagonals || getDiagonalMeta(grid);
      if (allCalled(diag.main)) return { valid: true, matchedNumbers: diag.main };
      if (allCalled(diag.anti)) return { valid: true, matchedNumbers: diag.anti };
      return { valid: false, matchedNumbers: [] };
    }
    case 'corners': {
      const corners = getCornerNumbers(grid);
      return { valid: allCalled(corners), matchedNumbers: corners };
    }
    case 'fullHouse':
    case 'fullHouse2': {
      return { valid: allCalled(ticket.numbers), matchedNumbers: ticket.numbers };
    }
    default:
      return { valid: false, matchedNumbers: [] };
  }
}

/**
 * Builds a clean, shuffled deck of 1..90 for a Housie round.
 */
function createNumberDeck() {
  const deck = [];
  for (let i = 1; i <= 90; i++) deck.push(i);
  return shuffle(deck);
}

/**
 * Traditional fun call phrases for Housie numbers (optional UI flavor).
 */
const NUMBER_NICKNAMES = {
  1: "Kelly's Eye",
  2: 'One Little Duck',
  3: 'Cup of Tea',
  7: 'Lucky Seven',
  9: "Doctor's Orders",
  11: 'Legs Eleven',
  13: 'Unlucky for Some',
  16: 'Sweet Sixteen',
  18: 'Coming of Age',
  21: 'Key of the Door',
  22: 'Two Little Ducks',
  25: 'Duck and Dive',
  33: 'All the Threes',
  44: 'Droopy Drawers',
  45: 'Halfway There',
  50: 'Half a Century',
  55: 'Snakes Alive',
  66: 'Clickety Click',
  69: 'Either Way Up',
  77: 'Sunset Strip',
  88: 'Two Fat Ladies',
  90: 'Top of the Shop',
};

function sanitizeHousieRules(input = {}) {
  const ticketsPerPlayer = Math.min(3, Math.max(1, Number(input.ticketsPerPlayer) || 1));
  const autoCallSeconds = [0, 4, 6, 8, 12].includes(Number(input.autoCallSeconds))
    ? Number(input.autoCallSeconds)
    : 0;
  const allowAutoDaub = input.allowAutoDaub !== false;
  const bogeyPenalty = Math.min(200, Math.max(0, Number(input.bogeyPenalty) || 0));

  const enabledPrizes = [];
  const requested = Array.isArray(input.enabledPrizes)
    ? input.enabledPrizes
    : ['early5', 'topLine', 'middleLine', 'bottomLine', 'diagonal', 'corners', 'fullHouse'];

  for (const id of Object.keys(PRIZE_DEFINITIONS)) {
    if (requested.includes(id)) {
      enabledPrizes.push(id);
    }
  }
  if (!enabledPrizes.includes('fullHouse')) {
    enabledPrizes.push('fullHouse');
  }

  const prizePoints = {};
  for (const id of Object.keys(PRIZE_DEFINITIONS)) {
    const raw = input.prizePoints && Number(input.prizePoints[id]);
    prizePoints[id] =
      Number.isFinite(raw) && raw >= 50 && raw <= 5000
        ? Math.round(raw / 10) * 10
        : PRIZE_DEFINITIONS[id].defaultPoints;
  }

  return {
    ticketsPerPlayer,
    autoCallSeconds,
    allowAutoDaub,
    bogeyPenalty,
    enabledPrizes,
    prizePoints,
  };
}

module.exports = {
  PRIZE_DEFINITIONS,
  NUMBER_NICKNAMES,
  generateTicket,
  getDiagonalMeta,
  getCornerNumbers,
  checkPrizePattern,
  createNumberDeck,
  sanitizeHousieRules,
};
