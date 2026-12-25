import assert from 'node:assert/strict';
import {
  COLORS, CODE_LENGTH, MAX_ROWS, MakerSolver, isValidScore, randomCode, score,
} from '../public/mastermind-core.js';

assert.equal(COLORS.length, 8);
assert.equal(CODE_LENGTH, 5);

// Exact matches.
assert.deepEqual(score([1, 1, 1, 1, 1], [1, 1, 1, 1, 1]), { black: 5, white: 0 });
// All the right colors, all in the wrong slots.
assert.deepEqual(score([0, 1, 2, 3, 4], [4, 3, 2, 1, 0]), { black: 1, white: 4 });
// Duplicates must not be counted twice.
assert.deepEqual(score([0, 0, 1, 2, 3], [0, 1, 1, 0, 4]), { black: 2, white: 1 });
assert.deepEqual(score([0, 0, 1, 2, 3], [0, 1, 1, 4, 5]), { black: 2, white: 0 });
assert.deepEqual(score([0, 0, 0, 0, 1], [0, 1, 1, 1, 1]), { black: 2, white: 0 });
assert.deepEqual(score([0, 0, 0, 1, 2], [0, 1, 0, 3, 4]), { black: 2, white: 1 });
assert.deepEqual(score([0, 0, 1, 2, 3], [4, 4, 5, 5, 6]), { black: 0, white: 0 });
assert.throws(() => score([0, 1], [0, 1, 2, 3, 4]));
assert.equal(isValidScore({ black: 4, white: 2 }), false);
assert.equal(isValidScore({ black: 4, white: 1 }), true);

// Exact slots are set aside BEFORE color-only pairing. These are the cases a
// naive "count colors across the whole guess" implementation gets wrong.
assert.deepEqual(score([0, 0, 0, 0, 0], [0, 1, 1, 1, 1]), { black: 1, white: 0 });
assert.deepEqual(score([0, 0, 0, 0, 0], [0, 0, 1, 2, 3]), { black: 2, white: 0 });
assert.deepEqual(score([0, 0, 0, 0, 1], [0, 0, 1, 0, 1]), { black: 4, white: 0 });
assert.deepEqual(score([2, 2, 2, 2, 2], [3, 3, 2, 2, 2]), { black: 3, white: 0 });
assert.deepEqual(score([0, 1, 0, 1, 2], [1, 0, 1, 0, 2]), { black: 1, white: 4 });
assert.deepEqual(score([2, 2, 2, 3, 3], [2, 3, 3, 3, 3]), { black: 3, white: 0 });
assert.deepEqual(score([0, 0, 1, 1, 2], [1, 0, 2, 1, 3]), { black: 2, white: 2 });

// Independent, literal implementation of the rule: mutate local copies,
// remove every exact pair, then pair each remaining guess peg with at most
// one remaining secret peg of the same color.
function referenceScore(secret, guess) {
  const s = [...secret];
  const g = [...guess];
  let black = 0;
  for (let slot = 0; slot < CODE_LENGTH; slot++) {
    if (s[slot] === g[slot]) {
      black += 1;
      s[slot] = null;
      g[slot] = null;
    }
  }
  let white = 0;
  for (let gi = 0; gi < CODE_LENGTH; gi++) {
    if (g[gi] === null) continue;
    for (let si = 0; si < CODE_LENGTH; si++) {
      if (s[si] !== null && s[si] === g[gi]) {
        white += 1;
        s[si] = null;
        g[gi] = null;
        break;
      }
    }
  }
  return { black, white };
}

// Literal port of mastermind-main/src/game/index.ts calculateScore(),
// adapted from its four pins to our five. Its orange pegs are our black pegs.
// This guards against drifting from the rule the user pointed us at.
function referenceProjectScore(guess, answer) {
  let black = 0;
  let white = 0;
  const guessCopy = [];
  const answerCopy = [];
  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) {
      black++;
    } else {
      guessCopy.push(guess[i]);
      answerCopy.push(answer[i]);
    }
  }
  for (let i = 0; i < guessCopy.length; i++) {
    for (let j = 0; j < answerCopy.length; j++) {
      if (guessCopy[i] === answerCopy[j]) {
        white++;
        answerCopy[j] = null;
        break;
      }
    }
  }
  return { black, white };
}

const decode = (value) => {
  const code = [];
  for (let slot = 0; slot < CODE_LENGTH; slot++) {
    code.push(value % COLORS.length);
    value = Math.floor(value / COLORS.length);
  }
  return code;
};

// Exhaustively check every one of the 32,768 possible secrets against tricky
// guesses (heavy duplicates, all-distinct, repeated pairs). The production
// scorer must agree with the independent two-pass reference everywhere.
const trickyGuesses = [
  [0, 0, 0, 0, 0],
  [0, 1, 1, 2, 3],
  [0, 1, 2, 3, 4],
  [1, 1, 1, 1, 1],
  [2, 2, 2, 2, 2],
  [2, 2, 2, 3, 3],
  [0, 1, 0, 1, 2],
  [0, 0, 1, 1, 2],
  [7, 7, 7, 7, 7],
  [0, 1, 2, 3, 2],
  [4, 4, 5, 5, 6],
];
for (let value = 0; value < 8 ** CODE_LENGTH; value++) {
  const secret = decode(value);
  for (const guess of trickyGuesses) {
    const actual = score(secret, guess);
    const expected = referenceScore(secret, guess);
    const upstream = referenceProjectScore(guess, secret);
    assert.equal(actual.black, expected.black, `black mismatch for ${secret}/${guess}`);
    assert.equal(actual.white, expected.white, `white mismatch for ${secret}/${guess}`);
    assert.equal(actual.black, upstream.black, `mastermind-main black mismatch for ${secret}/${guess}`);
    assert.equal(actual.white, upstream.white, `mastermind-main white mismatch for ${secret}/${guess}`);
    assert.ok(actual.black + actual.white <= CODE_LENGTH);
  }
}

for (let i = 0; i < 20; i++) {
  const code = randomCode();
  assert.equal(code.length, 5);
  assert.ok(code.every((color) => Number.isInteger(color) && color >= 0 && color < COLORS.length));
}

// Solver: only guesses + pegs are used, and every code below must be solved
// comfortably inside the ten-row board.
const secrets = [
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 1],
  [1, 4, 3, 7, 4],
  [7, 7, 7, 7, 7],
  [0, 1, 2, 3, 4],
  [4, 3, 2, 1, 0],
  [2, 2, 5, 5, 0],
  [6, 6, 1, 1, 7],
  [3, 5, 3, 5, 3],
  [1, 2, 3, 4, 5],
  [7, 0, 7, 0, 7],
];

let totalGuesses = 0;
for (const secret of secrets) {
  const solver = new MakerSolver();
  let guesses = 1;
  let guess = solver.currentGuess;
  for (;;) {
    const feedback = score(secret, guess);
    const next = solver.applyFeedback(feedback);
    if (feedback.black === 5) {
      assert.equal(solver.solved, true);
      assert.equal(next, null);
      break;
    }
    assert.ok(next, 'an unsolved response should produce another guess');
    assert.equal(next.length, 5);
    assert.ok(next.every((value) => Number.isInteger(value) && value >= 0 && value < COLORS.length));
    guesses += 1;
    assert.ok(guesses <= MAX_ROWS, `solver took too long for ${secret.join('')}`);
    guess = next;
  }
  totalGuesses += guesses;
  assert.ok(solver.remainingCandidates >= 1);
}

console.log(`core tests passed — ${secrets.length} fixed codes solved in ${totalGuesses} guesses total`);
