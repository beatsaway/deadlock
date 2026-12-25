/**
 * DEADLOCK's pure Mastermind rules. This module has no DOM or Three.js
 * dependencies, so the browser and `node tests/core.test.mjs` share one truth.
 *
 * Five slots, eight colors, repeats allowed. Black = right color in the right
 * slot. White = right color in the wrong slot.
 */

export const COLORS = [
  { id: 'red', name: 'Red', hex: '#e64942' },
  { id: 'yellow', name: 'Yellow', hex: '#f4cc3d' },
  { id: 'green', name: 'Green', hex: '#2eb56d' },
  { id: 'blue', name: 'Blue', hex: '#3f83e6' },
  { id: 'orange', name: 'Orange', hex: '#f18a2a' },
  { id: 'brown', name: 'Brown', hex: '#94552d' },
  { id: 'black', name: 'Black', hex: '#17181b' },
  { id: 'white', name: 'White', hex: '#f1ebdd' },
];

export const CODE_LENGTH = 5;
export const MAX_ROWS = 10;
export const COLOR_COUNT = COLORS.length;
export const TOTAL_CODES = COLOR_COUNT ** CODE_LENGTH;

/** Human-readable color names for prompts and speech. */
export function colorNames(code) {
  return code.map((index) => COLORS[index]?.name || 'Unknown');
}

export function isValidCode(code) {
  return Array.isArray(code) && code.length === CODE_LENGTH &&
    code.every((value) => Number.isInteger(value) && value >= 0 && value < COLOR_COUNT);
}

/**
 * Exact Mastermind score, matching the two-pass rule used by mastermind-main's
 * calculateScore(). Duplicates are counted one-to-one and never twice:
 *
 *   Pass 1 — award black pegs for every slot that matches in color AND place,
 *            then set those pairs aside.
 *   Pass 2 — from only the peg pairs left over, award a white peg for each
 *            color that occurs in both sets, removing one from each set per
 *            match. Extra copies in either set cannot earn extra pegs.
 */
export function score(secret, guess) {
  if (!isValidCode(secret) || !isValidCode(guess)) {
    throw new Error('Both the secret and the guess must contain five valid colors.');
  }

  // Pass 1: exact matches. Only non-exact pegs go into the leftover pools.
  let black = 0;
  const leftoverSecret = [];
  const leftoverGuess = [];
  for (let slot = 0; slot < CODE_LENGTH; slot++) {
    if (secret[slot] === guess[slot]) {
      black += 1;
    } else {
      leftoverSecret.push(secret[slot]);
      leftoverGuess.push(guess[slot]);
    }
  }

  // Pass 2: pair only the leftovers, one secret peg per guess peg, by color.
  // Exact-match pegs are already absent from these pools, so they cannot
  // contribute a second white peg.
  const available = new Array(COLOR_COUNT).fill(0);
  for (const color of leftoverSecret) available[color] += 1;
  let white = 0;
  for (const color of leftoverGuess) {
    if (available[color] > 0) {
      white += 1;
      available[color] -= 1;
    }
  }

  return { black, white };
}

export function isValidScore(value) {
  return Boolean(value) && Number.isInteger(value.black) && Number.isInteger(value.white) &&
    value.black >= 0 && value.white >= 0 &&
    value.black + value.white <= CODE_LENGTH;
}

export function sameScore(a, b) {
  return Boolean(a && b) && a.black === b.black && a.white === b.white;
}

export function randomCode() {
  const values = [];
  if (globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(CODE_LENGTH);
    globalThis.crypto.getRandomValues(buf);
    for (const value of buf) values.push(value % COLOR_COUNT);
  } else {
    for (let i = 0; i < CODE_LENGTH; i++) values.push(Math.floor(Math.random() * COLOR_COUNT));
  }
  return values;
}

// ---------------------------------------------------------------------------
// Feedback-consistent solver used when the human is the codemaker.
// The solver NEVER reads the human's secret. It only uses guesses and pegs.
// ---------------------------------------------------------------------------

const DIGITS = new Uint8Array(TOTAL_CODES * CODE_LENGTH);
for (let code = 0; code < TOTAL_CODES; code++) {
  let value = code;
  for (let position = 0; position < CODE_LENGTH; position++) {
    DIGITS[code * CODE_LENGTH + position] = value % COLOR_COUNT;
    value = Math.floor(value / COLOR_COUNT);
  }
}

const scratchSecret = new Uint8Array(COLOR_COUNT);
const scratchGuess = new Uint8Array(COLOR_COUNT);

function encodeCode(code) {
  let value = 0;
  let place = 1;
  for (let i = 0; i < CODE_LENGTH; i++) {
    value += code[i] * place;
    place *= COLOR_COUNT;
  }
  return value;
}

function decodeCode(value) {
  return Array.from(DIGITS.subarray(value * CODE_LENGTH, value * CODE_LENGTH + CODE_LENGTH));
}

/** Compact feedback code: unique for every reachable (black, white) pair. */
function feedbackCode(feedback) {
  return feedback.black * 6 + feedback.white;
}

/**
 * Score two packed codes. The scorer works on only the pegs that are not
 * exact matches, then adds the per-color overlap. This is the same two-pass
 * rule as score(): exact pairs are set aside before any white pegs are counted.
 */
function scorePacked(secretCode, guessCode) {
  let black = 0;
  scratchSecret.fill(0);
  scratchGuess.fill(0);
  const secretAt = secretCode * CODE_LENGTH;
  const guessAt = guessCode * CODE_LENGTH;
  for (let i = 0; i < CODE_LENGTH; i++) {
    const s = DIGITS[secretAt + i];
    const g = DIGITS[guessAt + i];
    if (s === g) black += 1;
    else {
      scratchSecret[s] += 1;
      scratchGuess[g] += 1;
    }
  }
  let white = 0;
  for (let c = 0; c < COLOR_COUNT; c++) {
    white += Math.min(scratchSecret[c], scratchGuess[c]);
  }
  return black * 6 + white;
}

const OPENING = encodeCode([0, 1, 2, 3, 4]);
const GUESS_POOL_LIMIT = 1400;

function chooseGuess(candidates) {
  if (candidates.length <= 2) return candidates[0];
  let pool = candidates;
  if (candidates.length > GUESS_POOL_LIMIT) {
    pool = [];
    const step = candidates.length / GUESS_POOL_LIMIT;
    for (let i = 0; i < GUESS_POOL_LIMIT; i++) {
      pool.push(candidates[Math.floor(i * step)]);
    }
  }

  let best = pool[0];
  let bestWorst = Infinity;
  let bestSquareSum = Infinity;
  const buckets = new Int32Array(41);
  for (const guess of pool) {
    buckets.fill(0);
    let worst = 0;
    for (const candidate of candidates) {
      const bucket = scorePacked(candidate, guess);
      const count = ++buckets[bucket];
      if (count > worst) worst = count;
    }
    let squareSum = 0;
    for (const count of buckets) squareSum += count * count;
    if (worst < bestWorst || (worst === bestWorst && squareSum < bestSquareSum)) {
      best = guess;
      bestWorst = worst;
      bestSquareSum = squareSum;
    }
  }
  return best;
}

export class MakerSolver {
  constructor() {
    this._candidates = Array.from({ length: TOTAL_CODES }, (_, index) => index);
    // All five different colors is a strong, easy-to-read opening.
    this._current = OPENING;
    this._solved = false;
  }

  get remainingCandidates() {
    return this._candidates.length;
  }

  get solved() {
    return this._solved;
  }

  get currentGuess() {
    return decodeCode(this._current);
  }

  /**
   * Feed back the score for `currentGuess`. Returns the next guess, or null
   * when the feedback was five black (solved).
   */
  applyFeedback(feedback) {
    if (this._solved) throw new Error('This code is already solved.');
    if (!isValidScore(feedback)) throw new Error('Invalid feedback.');
    const wanted = feedbackCode(feedback);
    const next = [];
    for (const candidate of this._candidates) {
      if (scorePacked(candidate, this._current) === wanted) next.push(candidate);
    }
    if (!next.length) {
      throw new Error('That feedback does not match any possible code.');
    }
    this._candidates = next;
    if (feedback.black === CODE_LENGTH) {
      this._solved = true;
      return null;
    }
    this._current = next.length === 1 ? next[0] : chooseGuess(next);
    return this.currentGuess;
  }
}
