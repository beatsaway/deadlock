/**
 * DEADLOCK — Mastermind with teeth.
 *
 * Game rules live in mastermind-core.js, the 3D table in scene.js, Piper in
 * piper.js, and push-to-talk in voice-input.js. This file plays the host:
 * table state, controls, Vex's queue and the HTML overlay.
 */
import { BoardScene } from './scene.js';
import {
  COLORS, CODE_LENGTH, MAX_ROWS, COLOR_COUNT, MakerSolver,
  colorNames, randomCode, sameScore, score,
} from './mastermind-core.js';
import { PiperEngine, cleanForSpeech, hasWasmSimd, splitSentences } from './piper.js';
import { PushToTalk } from './voice-input.js';

const $ = (id) => document.getElementById(id);
const els = {
  app: $('app'),
  stage: $('stage'),
  canvas: $('scene'),
  bootOverlay: $('bootOverlay'),
  bootText: $('bootText'),
  voiceSelect: $('voiceSelect'),
  roleModal: $('roleModal'),
  chooseBreaker: $('chooseBreaker'),
  chooseMaker: $('chooseMaker'),
  roleHelpButton: $('roleHelpButton'),
  helpModal: $('helpModal'),
  closeHelp: $('closeHelp'),
  helpDone: $('helpDone'),
  roleEyebrow: $('roleEyebrow'),
  roleTitle: $('roleTitle'),
  roundChip: $('roundChip'),
  gameStatus: $('gameStatus'),
  palette: $('palette'),
  paletteDock: $('paletteDock'),
  pinGhost: $('pinGhost'),
  feedbackTip: $('feedbackTip'),
  submitGuess: $('submitGuess'),
  scorePanel: $('scorePanel'),
  blackMinus: $('blackMinus'),
  blackPlus: $('blackPlus'),
  blackCount: $('blackCount'),
  whiteMinus: $('whiteMinus'),
  whitePlus: $('whitePlus'),
  whiteCount: $('whiteCount'),
  scoreError: $('scoreError'),
  submitScore: $('submitScore'),
  resultOverlay: $('resultOverlay'),
  resultKicker: $('resultKicker'),
  resultTitle: $('resultTitle'),
  resultText: $('resultText'),
  rematchButton: $('rematchButton'),
  switchRoleButton: $('switchRoleButton'),
  vexPanel: $('vexPanel'),
  banterText: $('banterText'),
  vexStateText: $('vexStateText'),
  vexDot: $('vexDot'),
  playerEcho: $('playerEcho'),
  playerEchoText: $('playerEchoText'),
  talkZone: $('talkZone'),
  typeToggle: $('typeToggle'),
  talkButton: $('talkButton'),
  talkLabel: $('talkLabel'),
  pttPreview: $('pttPreview'),
  sayForm: $('sayForm'),
  sayInput: $('sayInput'),
  saySend: $('saySend'),
  voiceNote: $('voiceNote'),
};

const STORAGE_SOUND = 'deadlock.sound.v1';
const STORAGE_VOICE = 'deadlock.voice.v1';
const DEFAULT_VOICE_NOTE = 'Vex speaks through local Piper. Your voice is read by local Phonon.';
const WELCOME_LINE = '';
const FALLBACK_NOTE = 'Poe is unreachable — Vex is ad-libbing from local stock lines.';

const readStorage = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeStorage = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };
const waitFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

let config = null;
let board = null;
let piper = null;
let piperReady = false;
let piperError = '';
let selectedVoice = 'alba';
let soundOn = readStorage(STORAGE_SOUND) !== 'off';
let sfx = null;
let voicePlayer = null;
let commentator = null;
let ptt = null;
let pttStatus = 'idle';
let commentaryState = 'idle';
let avatar = null;
let typingOpen = false;
let selectedTarget = null;
let selectedColour = null;
let selectionRow = null;
let paletteDrag = null;
let paletteDragSuppressClick = false;
let shot = 'intro'; // 'intro' | 'play' | 'score'
let activeCutsceneEvent = null;
let shotTimer = null;
let pttNoticeTimer = null;
let overlayTimer = null;
let voiceSwitchToken = 0;
const IDLE_REMINDER_MS = 20000;
let idleReminderTimer = null;
let idleReminded = false;

const G = {
  mode: null,              // 'breaker' | 'maker' | null
  phase: 'boot',           // boot | choosing | setting | playing | over
  rows: [],                // { actor, guess: number[5], score: {black,white}|null }
  secret: null,            // number[5] once set; never sent to Poe
  draft: Array(CODE_LENGTH).fill(null),
  scoreDraft: { black: 0, white: 0 },
  solver: null,            // MakerSolver when Vex is the guesser
  winner: null,            // 'player' | 'vex'
  reason: null,            // 'solved' | 'out_of_rows'
  over: false,
  gameId: 0,
};

function editableRowIndex() {
  if (G.phase === 'setting') return 0;
  if (G.mode === 'breaker' && G.phase === 'playing') return G.rows.length;
  return -1;
}

function draftComplete() {
  return G.draft.every((value) => Number.isInteger(value));
}

function currentAiGuess() {
  if (G.mode !== 'maker' || !G.rows.length) return null;
  return G.rows[G.rows.length - 1];
}

// ---------------------------------------------------------------------------
// Sound effects (tiny procedural WebAudio blips; speech itself is Piper)
// ---------------------------------------------------------------------------

class Sfx {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  ensure() {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      try { this.ctx = new AudioCtor(); } catch { return null; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  ping(frequency, at = 0, duration = 0.07, type = 'sine', gain = 0.03) {
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (!ctx) return;
    try {
      const t = ctx.currentTime + at;
      const osc = ctx.createOscillator();
      const vol = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, t);
      vol.gain.setValueAtTime(0.0001, t);
      vol.gain.exponentialRampToValueAtTime(gain, t + 0.012);
      vol.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(vol);
      vol.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duration + 0.03);
    } catch {
      // Sound effects are garnish.
    }
  }

  tick() { this.ping(720, 0, 0.045, 'triangle', 0.018); }
  lock() { [523.25, 659.25, 783.99].forEach((frequency, i) => this.ping(frequency, i * 0.045, 0.14, 'triangle', 0.028)); }
  enter() { this.lock(); }
  buzz() { this.ping(165, 0, 0.14, 'sawtooth', 0.018); this.ping(132, 0.09, 0.18, 'sawtooth', 0.015); }
  gameOver(winner) {
    if (winner === 'player') {
      [523.25, 659.25, 783.99, 1046.5].forEach((frequency, i) => this.ping(frequency, i * 0.085, 0.36, 'sine', 0.034));
    } else {
      [392, 329.63, 261.63].forEach((frequency, i) => this.ping(frequency, i * 0.1, 0.34, 'triangle', 0.03));
    }
  }
}

// ---------------------------------------------------------------------------
// Piper playback: sentence-by-sentence, interruptible
// ---------------------------------------------------------------------------

class VoicePlayer {
  constructor() {
    this.ctx = null;
    this.source = null;
    this.token = 0;
    this.currentEnd = null;
    this.onSpeakStart = null;
    this.onLevel = null;
    this.onSpeakEnd = null;
  }

  async ensureContext() {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) throw new Error('Web Audio is unavailable.');
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    return this.ctx;
  }

  stop() {
    this.token += 1;
    const source = this.source;
    this.source = null;
    if (source) {
      try { source.onended = null; } catch { /* already detached */ }
      try { source.stop(); } catch { /* already ended */ }
      try { source.disconnect(); } catch { /* already detached */ }
    }
    if (this.currentEnd) {
      const finish = this.currentEnd;
      this.currentEnd = null;
      finish();
    }
  }

  async speakText(text) {
    const token = ++this.token;
    if (!soundOn || !piperReady || !piper) return false;
    let ctx;
    try { ctx = await this.ensureContext(); } catch { return false; }
    const sentences = splitSentences(cleanForSpeech(text));
    for (const sentence of sentences) {
      if (token !== this.token || !soundOn) return false;
      let wav;
      try {
        wav = await piper.synthesize(sentence, selectedVoice);
      } catch (err) {
        console.warn('[piper] synthesis failed', err);
        setVoiceNote('Piper could not speak that line. Vex will keep it in text.');
        return false;
      }
      if (token !== this.token || !soundOn) return false;
      let audio;
      try { audio = await ctx.decodeAudioData(wav); } catch (err) {
        console.warn('[piper] audio decode failed', err);
        return false;
      }
      if (token !== this.token || !soundOn) return false;
      await this._play(audio, token);
    }
    return token === this.token;
  }

  _play(audio, token) {
    return new Promise((resolve) => {
      if (token !== this.token || !soundOn) { resolve(); return; }
      const source = this.ctx.createBufferSource();
      source.buffer = audio;
      source.connect(this.ctx.destination);
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const meterData = new Uint8Array(analyser.fftSize);
      this.source = source;
      let settled = false;
      let spoke = false;
      let meterFrame = 0;
      const stopMeter = () => {
        if (meterFrame) cancelAnimationFrame(meterFrame);
        meterFrame = 0;
      };
      const finish = () => {
        if (settled) return;
        settled = true;
        stopMeter();
        if (this.source === source) this.source = null;
        if (this.currentEnd === finish) this.currentEnd = null;
        if (spoke) {
          spoke = false;
          this.onSpeakEnd?.();
        }
        try { analyser.disconnect(); } catch { /* already detached */ }
        resolve();
      };
      this.currentEnd = finish;
      source.onended = finish;
      try {
        source.start(0);
        spoke = true;
        this.onSpeakStart?.();
        const tickMeter = () => {
          if (settled || this.source !== source) return;
          analyser.getByteTimeDomainData(meterData);
          let sum = 0;
          for (let i = 0; i < meterData.length; i += 1) {
            const value = (meterData[i] - 128) / 128;
            sum += value * value;
          }
          const level = Math.min(1, Math.sqrt(sum / meterData.length) * 3.4);
          this.onLevel?.(level);
          meterFrame = requestAnimationFrame(tickMeter);
        };
        tickMeter();
      } catch { finish(); }
    });
  }
}

// ---------------------------------------------------------------------------
// Local stock lines used if Poe is unavailable. Same voice, same attitude.
// ---------------------------------------------------------------------------

const FALLBACK = {
  startBreaker: [
    'I have chosen five pins. You have ten rows. Do try to make it interesting.',
    'Ten rows to crack my code. Take your time; I am enjoying this already.',
    'Five secret pins, ten guesses. I have already picked a victory pose.',
  ],
  startMaker: [
    'Choose your little secret. I will pull it apart before you can look smug.',
    'Hide five pins from me. Make it interesting; I hate a boring victory.',
    'Go on, set your code. I do love a puzzle with a built-in excuse to gloat.',
  ],
  playerGuessWeak: [
    'Not a single peg. I would offer advice, but I am having too much fun.',
    'A bold attempt at guessing absolutely nothing. Keep that energy.',
    'The board is saying no, and for once I agree.',
  ],
  playerGuessWarm: [
    'A couple of pegs. Careful, or I might start taking you seriously.',
    'Somewhere in that guess is a clue. Shame you have to find the rest.',
    'Not bad. Not good either, but I can see why you are pleased.',
  ],
  playerGuessHot: [
    'Oh, close enough to make me sit up. Do not let it go to your head.',
    'Fine, that was a decent guess. I shall pretend it was luck.',
    'Careful, genius. Another row like that and I might have to frown.',
  ],
  aiGuessOpening: [
    'Row one: a little opening statement. Try to score it without weeping.',
    'Let us begin with five pins and high expectations. Mine, obviously.',
    'First guess. I can already hear your secret code sweating.',
  ],
  aiGuessContinueWeak: [
    'That score was practically a gift. Let me show you how a real guess looks.',
    'Only a few pegs? Perfectly fine. I am just warming up.',
    'A small clue for me is a large problem for you. Watch this row.',
  ],
  aiGuessContinueGood: [
    'Now that is more like it. Your secret is running out of places to hide.',
    'I can feel the code crumbling. Another row, if you please.',
    'Two steps from the truth. You may start preparing your excuses.',
  ],
  chat: [
    'Even the static is funnier than that, and I am being generous.',
    'I would love to trade wits with you, but I see you came unarmed.',
    'Keep talking. Every word makes my eventual victory feel richer.',
    'Your little comments are amusing. Do carry on while I solve the board.',
  ],
  winVex: [
    'And that is how it is done. Frame this board and weep softly.',
    'I win. The good news is you were a perfectly adequate warm-up act.',
    'Five pins, one spotless victory. Thank you for playing; do try again.',
  ],
  winPlayer: [
    'Fine. You got me. I want it noted that I spotted the answer ages before you did.',
    'A win is a win. Enjoy it quietly; my revenge is already loading.',
    'You cracked it. I am not sulking, I am dramatically regrouping.',
  ],
};

const fallbackCursor = {};
function fallbackPick(category) {
  const lines = FALLBACK[category] || FALLBACK.chat;
  const next = (fallbackCursor[category] || 0) % lines.length;
  fallbackCursor[category] = next + 1;
  return lines[next];
}

function fallbackFor(job) {
  const { mode, event, facts = {} } = job.body;
  if (event === 'start') return fallbackPick(mode === 'breaker' ? 'startBreaker' : 'startMaker');
  if (event === 'game_over') return fallbackPick(facts.winner === 'player' ? 'winPlayer' : 'winVex');
  if (event === 'player_guess') {
    const total = (facts.score?.black || 0) + (facts.score?.white || 0);
    if ((facts.score?.black || 0) >= 3 || total >= 4) return fallbackPick('playerGuessHot');
    if (total >= 2) return fallbackPick('playerGuessWarm');
    return fallbackPick('playerGuessWeak');
  }
  if (event === 'ai_guess') {
    if (!facts.previousScore) return fallbackPick('aiGuessOpening');
    const previousTotal = facts.previousScore.black + facts.previousScore.white;
    return fallbackPick(previousTotal >= 3 ? 'aiGuessContinueGood' : 'aiGuessContinueWeak');
  }
  return fallbackPick('chat');
}

// ---------------------------------------------------------------------------
// Vex's queue — one line at a time, latest verdict can pre-empt old banter
// ---------------------------------------------------------------------------

class Commentator {
  constructor() {
    this.epoch = 0;
    this.queue = [];
    this.working = false;
    this.abort = null;
    this.chatHistory = [];
    this.currentEvent = null;
  }

  onState(state) { setCommentaryState(state); }
  onLine(text) {
    els.banterText.textContent = text;
    setVoiceNote(defaultVoiceNote());
  }
  onNotice(message) { setVoiceNote(message); }

  reset() {
    this.epoch += 1;
    this.queue = [];
    this.abort?.abort();
    this.abort = null;
    this.chatHistory = [];
    this.currentEvent = null;
    voicePlayer?.stop();
    this.onState('idle');
  }

  preempt() {
    this.queue = [];
    this.abort?.abort();
    this.abort = null;
    this.currentEvent = null;
    voicePlayer?.stop();
    this.onState('idle');
  }

  enqueue(body, { preempt = false } = {}) {
    if (preempt) this.preempt();
    this.queue.push({ epoch: this.epoch, body });
    void this._drain();
  }

  async _drain() {
    if (this.working) return;
    this.working = true;
    try {
      while (this.queue.length) {
        const job = this.queue.shift();
        if (job.epoch !== this.epoch) continue;
        this.currentEvent = job.body.event;
        try {
          await this._perform(job);
        } finally {
          this.currentEvent = null;
        }
      }
    } finally {
      this.working = false;
      if (this.queue.length) void this._drain();
    }
  }

  async _perform(job) {
    if (job.epoch !== this.epoch) return;
    const body = job.body;
    this.onState('thinking');
    let text = '';
    let fromFallback = false;
    const controller = new AbortController();
    this.abort = controller;
    let fallbackMessage = '';
    if (typeof body.localText === 'string') {
      // Local reminders (for example the idle prompt) do not need Poe.
      text = body.localText.trim();
      this.abort = null;
    } else if (config?.static) {
      // GitHub Pages has no Node/Poe proxy. Vex still talks in character
      // using the curated local stock lines and Piper speaks them in-browser.
      text = fallbackFor(job);
      this.abort = null;
    } else {
      try {
        const payload = { ...body };
        if (body.event === 'chat' && this.chatHistory.length) payload.history = this.chatHistory.slice(-6);
        let response;
        try {
          response = await fetch('/api/vex', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal,
          });
        } catch (err) {
          if (err?.name === 'AbortError') return;
          throw new Error('Could not reach the local server. Is DEADLOCK still running?');
        }
        let data = null;
        try { data = await response.json(); } catch { /* handled below */ }
        if (!response.ok || !data?.text) {
          const message = data?.error || `The local proxy returned ${response.status}.`;
          throw Object.assign(new Error(message), { userMessage: message });
        }
        text = String(data.text).trim();
        if (!text) throw new Error('Vex had nothing to say.');
        if (controller.signal.aborted) return;
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        if (job.epoch !== this.epoch) return;
        fromFallback = true;
        text = fallbackFor(job);
        fallbackMessage = err?.userMessage || 'Poe is unreachable. Vex is ad-libbing locally.';
      } finally {
        if (this.abort === controller) this.abort = null;
      }
    }
    if (job.epoch !== this.epoch) return;
    this.onLine(text);
    if (fromFallback) this.onNotice(fallbackMessage);
    if (body.event === 'chat') {
      this.chatHistory.push({ role: 'user', content: body.facts.message });
      this.chatHistory.push({ role: 'assistant', content: text });
      this.chatHistory = this.chatHistory.slice(-6);
    }
    this.onState('speaking');
    try {
      await voicePlayer?.speakText(text);
    } finally {
      if (job.epoch === this.epoch) this.onState('idle');
    }
  }
}

function setVoiceNote(message) {
  const text = message || DEFAULT_VOICE_NOTE;
  els.voiceNote.textContent = text;
  els.voiceNote.classList.toggle('is-visible', text !== DEFAULT_VOICE_NOTE);
}

function defaultVoiceNote() {
  if (!piperReady) return piperError ? `Piper unavailable: ${piperError}` : 'Piper unavailable — Vex will speak in text only.';
  if (config?.static) return 'Shared page: typed chat uses Vex’s local stock lines; Piper speaks in your browser.';
  if (!ptt?.available) return 'Voice input is offline — type below instead. Vex still speaks through local Piper.';
  if (!config?.hasPoeKey) return 'Poe key missing — Vex is using local stock lines. Add a key to .env.';
  return DEFAULT_VOICE_NOTE;
}

// ---------------------------------------------------------------------------
// Vex activity indicator
// ---------------------------------------------------------------------------

function clearShotTimer() {
  clearTimeout(shotTimer);
  shotTimer = null;
}

function applyShot(next, { immediate = false } = {}) {
  // There are no camera cutscenes: Vex lives in the board scene permanently.
  shot = 'play';
  els.app.dataset.shot = 'play';
  board?.setShot('play', { immediate: true });
}

function schedulePlayReturn(delay = 520) {
  clearShotTimer();
  shotTimer = setTimeout(() => {
    shotTimer = null;
    if (G.phase === 'choosing' || G.phase === 'boot' || G.phase === 'over') return;
    applyShot('play');
  }, delay);
}

function idleReminderLine() {
  if (!G.mode) return '';
  if (G.mode === 'maker' && G.phase === 'playing') {
    if (G.scoreDraft.black > 0 || G.scoreDraft.white > 0) return 'Tap Lock score when the pegs match.';
    return 'Score my guess. Count the exact pegs and the wrong-spot pegs, then tap Lock score.';
  }
  if (draftComplete()) return G.phase === 'setting' ? 'Your secret is ready. Tap Confirm.' : 'Your pins are ready. Tap Confirm.';
  if (selectedTarget !== null && selectedColour === null) return 'You have a pin selected. Pick a colour from the top.';
  if (selectedTarget === null && selectedColour !== null) {
    return 'You have a colour selected. Tap any empty pin, or click that colour again to fill the next empty pin.';
  }
  if (G.phase === 'setting') return 'Choose five colours for your secret. Tap a pin, then pick a colour.';
  return 'Your turn. Tap a pin, then pick a colour. If you want the same colour again, click it again to fill the next empty pin.';
}

function clearIdleReminder() {
  clearTimeout(idleReminderTimer);
  idleReminderTimer = null;
}

function scheduleIdleReminder(delay = IDLE_REMINDER_MS) {
  clearIdleReminder();
  if (!G.mode || (G.phase !== 'setting' && G.phase !== 'playing')) return;
  idleReminderTimer = setTimeout(() => {
    idleReminderTimer = null;
    maybeIdleReminder();
  }, delay);
}

function noteUserActivity() {
  idleReminded = false;
  scheduleIdleReminder();
}

function maybeIdleReminder() {
  if (idleReminded || !G.mode || (G.phase !== 'setting' && G.phase !== 'playing')) return;
  if (!els.roleModal.hidden || !els.helpModal.hidden || !els.resultOverlay.hidden) {
    idleReminderTimer = setTimeout(() => { idleReminderTimer = null; maybeIdleReminder(); }, 3000);
    return;
  }
  const busy = commentaryState === 'thinking' || commentaryState === 'speaking'
    || ['opening', 'listening', 'finishing'].includes(pttStatus)
    || typingOpen || document.hidden;
  if (busy) {
    idleReminderTimer = setTimeout(() => { idleReminderTimer = null; maybeIdleReminder(); }, 4000);
    return;
  }
  const line = idleReminderLine();
  if (!line) return;
  idleReminded = true;
  commentator?.enqueue({ event: 'idle_reminder', localText: line });
}

function setCommentaryState(state) {
  commentaryState = state;
  renderVexActivity();
}

function renderVexActivity() {
  let effective = commentaryState;
  if (pttStatus === 'opening') effective = 'opening';
  else if (pttStatus === 'listening') effective = 'listening';
  else if (pttStatus === 'finishing') effective = 'transcribing';
  els.vexPanel.classList.toggle('is-thinking', effective === 'thinking');
  els.vexPanel.classList.toggle('is-speaking', effective === 'speaking');
  els.vexPanel.classList.toggle('is-listening', effective === 'listening' || effective === 'opening');
  els.vexPanel.classList.toggle('is-transcribing', effective === 'transcribing');
  const labels = {
    thinking: 'Thinking',
    speaking: 'Speaking',
    listening: 'Listening',
    opening: 'Opening mic',
    transcribing: 'Reading you',
    idle: G.mode ? 'Standing by' : 'Unplugged',
  };
  els.vexStateText.textContent = labels[effective] || 'Unplugged';
}

// ---------------------------------------------------------------------------
// Status and role copy
// ---------------------------------------------------------------------------

function setStatus(message, isError = false) {
  els.gameStatus.textContent = message;
  els.gameStatus.classList.toggle('is-error', Boolean(isError));
}

function roleLabelCopy() {
  if (!G.mode || G.phase === 'choosing' || G.phase === 'boot') return '';
  return G.mode === 'breaker' ? 'CODEBREAKER' : 'CODEMAKER';
}

// One short instruction, switched at the exact moment the primary action changes.
function cueCopy() {
  if (!G.mode || G.phase === 'choosing' || G.phase === 'boot') return '';
  if (G.phase === 'over') return G.winner === 'player' ? 'You win' : 'Vex wins';
  if (G.phase === 'setting') return draftComplete() ? 'Confirm' : 'Select a pin';
  if (G.mode === 'maker') return 'Score Vex';
  return draftComplete() ? 'Confirm' : 'Select a pin';
}

function roundChipCopy() {
  if (!G.mode || G.phase === 'choosing' || G.phase === 'boot') return '';
  if (G.phase === 'setting') return `0 / ${MAX_ROWS}`;
  if (G.over) return `${G.rows.length} / ${MAX_ROWS}`;
  if (G.mode === 'breaker') return `${Math.min(G.rows.length + 1, MAX_ROWS)} / ${MAX_ROWS}`;
  return `${G.rows.length} / ${MAX_ROWS}`;
}

// ---------------------------------------------------------------------------
// Voice picker and sound preference
// ---------------------------------------------------------------------------

function populateVoiceSelect() {
  const voices = Array.isArray(config?.voices) ? config.voices : [];
  els.voiceSelect.replaceChildren();
  for (const voice of voices) {
    const option = document.createElement('option');
    option.value = voice.id;
    option.textContent = voice.note ? `${voice.label} · ${voice.note}` : voice.label;
    els.voiceSelect.append(option);
  }
  const saved = readStorage(STORAGE_VOICE);
  const valid = new Set(voices.map((voice) => voice.id));
  selectedVoice = valid.has(saved)
    ? saved
    : (valid.has(config?.defaultVoice) ? config.defaultVoice : (voices[0]?.id || 'alan'));
  if (voices.length) els.voiceSelect.value = selectedVoice;
  els.voiceSelect.disabled = voices.length === 0;
}

async function onVoiceChange() {
  const next = els.voiceSelect.value;
  if (!config?.voices?.some((voice) => voice.id === next)) return;
  selectedVoice = next;
  writeStorage(STORAGE_VOICE, selectedVoice);
  if (!piper || !piperReady) return;
  const info = config.voices.find((voice) => voice.id === selectedVoice);
  const token = ++voiceSwitchToken;
  setVoiceNote(`Loading ${info?.label || 'Piper'}’s voice…`);
  try {
    await piper.loadVoice(selectedVoice);
    if (token !== voiceSwitchToken) return;
    await piper.synthesize('Voice ready.', selectedVoice);
    if (token !== voiceSwitchToken) return;
    setVoiceNote(defaultVoiceNote());
  } catch (err) {
    if (token !== voiceSwitchToken) return;
    console.warn('[piper] voice change failed', err);
    setVoiceNote(`Could not load that Piper voice: ${err.message}`);
  }
}

function updateSoundUi() {
  // The header (and its sound toggle) is gone; audio stays on by default and
  // the state is still honoured by the voice player and sound effects.
  if (sfx) sfx.enabled = soundOn;
}

function setSoundOn(value) {
  soundOn = Boolean(value);
  writeStorage(STORAGE_SOUND, soundOn ? 'on' : 'off');
  updateSoundUi();
  if (!soundOn) {
    voicePlayer?.stop();
    setVoiceNote('Sound is muted. Vex will keep talking in the quote card.');
  } else {
    setVoiceNote(defaultVoiceNote());
    sfx?.tick();
  }
}

// ---------------------------------------------------------------------------
// Palette and controls
// ---------------------------------------------------------------------------

function buildPalette() {
  els.palette.replaceChildren();
  COLORS.forEach((color, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pal-button';
    button.dataset.color = String(index);
    button.setAttribute('aria-label', `${color.name} pin`);
    button.title = color.name;
    button.setAttribute('aria-pressed', 'false');
    button.style.setProperty('--swatch', color.hex);
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.setAttribute('aria-hidden', 'true');
    button.append(swatch);
    els.palette.append(button);
  });
}

function clearScoreError() {
  els.scoreError.textContent = '';
}

function updateScoreUi() {
  const active = G.mode === 'maker' && G.phase === 'playing';
  els.scorePanel.hidden = !active;
  const { black, white } = G.scoreDraft;
  els.blackCount.textContent = String(black);
  els.whiteCount.textContent = String(white);
  els.blackMinus.disabled = !active || black <= 0;
  els.whiteMinus.disabled = !active || white <= 0;
  const full = black + white >= CODE_LENGTH;
  els.blackPlus.disabled = !active || full;
  els.whitePlus.disabled = !active || full;
  els.submitScore.disabled = !active;
}

function updateControls() {
  const activeEditRow = editableRowIndex();
  const editable = activeEditRow >= 0;
  if (selectionRow !== activeEditRow) {
    selectedTarget = null;
    selectionRow = activeEditRow;
  }
  const complete = draftComplete();
  els.paletteDock.hidden = !editable;
  for (const button of els.palette.querySelectorAll('.pal-button')) {
    const index = Number(button.dataset.color);
    const selected = selectedColour === index;
    button.classList.toggle('is-active', selected);
    button.setAttribute('aria-pressed', String(selected));
  }
  board?.setSelectedTarget?.(editable && selectedTarget !== null ? activeEditRow : -1, selectedTarget ?? -1);
  // Confirm lives on the active row itself; it appears only with all five pins.
  els.submitGuess.hidden = !(editable && complete);
  els.submitGuess.disabled = !(editable && complete);
  positionBoardConfirm();
  updateScoreUi();
  updateTalkControls();
}

/** Keep the Confirm button anchored to the right side of the active 3D row. */
function positionBoardConfirm() {
  const button = els.submitGuess;
  if (!button || button.hidden || button.disabled) return;
  const row = editableRowIndex();
  if (row < 0 || !board?.getRowScreenPoint) return;
  const anchor = board.getRowScreenPoint(row, 1.55);
  if (!anchor) return;
  const rect = els.stage.getBoundingClientRect();
  const halfWidth = button.offsetWidth / 2;
  const halfHeight = button.offsetHeight / 2;
  const margin = halfWidth + 6;
  const bottomMargin = halfHeight + 6;
  const x = Math.max(margin, Math.min(rect.width - margin, anchor.x - rect.left));
  const y = Math.max(bottomMargin, Math.min(rect.height - bottomMargin, anchor.y - rect.top));
  button.style.left = `${Math.round(x)}px`;
  button.style.top = `${Math.round(y)}px`;
}

function updateTalkControls() {
  const inTable = Boolean(G.mode) && G.phase !== 'choosing' && G.phase !== 'boot';
  const hasVoiceInput = Boolean(ptt?.available) && Boolean(config?.voiceInputAvailable);
  const typing = typingOpen || !hasVoiceInput;
  els.talkZone.hidden = !inTable;
  els.talkButton.hidden = !hasVoiceInput;
  els.typeToggle.hidden = !hasVoiceInput;
  els.sayForm.hidden = !typing;
  els.typeToggle.setAttribute('aria-pressed', String(typingOpen && hasVoiceInput));
  els.talkButton.disabled = !inTable || !hasVoiceInput;
  els.talkButton.classList.toggle('is-listening', pttStatus === 'listening' || pttStatus === 'opening');
  els.talkButton.classList.toggle('is-finishing', pttStatus === 'finishing');
  const talkLabel = pttStatus === 'opening'
    ? 'Opening microphone…'
    : pttStatus === 'listening'
      ? 'Listening. Press to stop and send.'
      : pttStatus === 'finishing'
        ? 'Reading speech…'
        : 'Start listening';
  els.talkLabel.textContent = talkLabel;
  els.talkButton.setAttribute('aria-label', talkLabel);
  els.talkButton.title = talkLabel;
  els.sayInput.disabled = !inTable || !typing;
  els.saySend.disabled = !inTable || !typing || !els.sayInput.value.trim();
  els.sayInput.placeholder = 'Type it…';
}

function updateBoard() {
  if (!board) return;
  const editable = editableRowIndex();
  const activeRow = G.phase === 'setting' ? 0
    : (G.mode === 'breaker' && G.phase === 'playing') ? G.rows.length
      : (G.mode === 'maker' && G.phase === 'playing') ? G.rows.length - 1
        : -1;
  let vaultColors = null;
  if (G.mode === 'breaker') {
    if (G.over && G.secret) {
      vaultColors = G.secret;
    }
  } else if (G.mode === 'maker') {
    if (G.over && G.secret) {
      vaultColors = G.secret;
    }
  }
  board.applyState({
    rows: G.rows.map((row) => ({ guess: row.guess, score: row.score })),
    draft: G.draft,
    draftRow: editable,
    activeRow,
    vaultColors,
  });
}

function syncUi() {
  els.roleEyebrow.textContent = roleLabelCopy();
  els.roleTitle.textContent = cueCopy();
  els.roundChip.textContent = roundChipCopy();
  els.app.dataset.phase = G.phase;
  els.app.dataset.mode = G.mode || '';
  updateControls();
  updateBoard();
  renderVexActivity();
}

// ---------------------------------------------------------------------------
// Player input — one target pin + one header colour, by click or drag-and-drop
// ---------------------------------------------------------------------------

function clearPaletteSelection() {
  selectedTarget = null;
  selectedColour = null;
  selectionRow = editableRowIndex();
  board?.setSelectedTarget?.(-1, -1);
}

function selectPinTarget(colIndex) {
  if (shot !== 'play' || editableRowIndex() < 0 || !Number.isInteger(colIndex)) return;
  selectionRow = editableRowIndex();
  if (selectedTarget === colIndex) {
    if (G.draft[colIndex] !== null) {
      G.draft[colIndex] = null;
      selectedTarget = null;
      sfx?.tick();
      syncUi();
      return;
    }
    selectedTarget = null;
    syncUi();
    return;
  }
  // A filled pin in the active colour also acts as a toggle: tap it to clear.
  // This keeps touch clearing available without a deselecting colour click.
  if (selectedColour !== null && G.draft[colIndex] === selectedColour) {
    G.draft[colIndex] = null;
    selectedTarget = null;
    sfx?.tick();
    syncUi();
    return;
  }
  selectedTarget = colIndex;
  if (selectedColour !== null) {
    G.draft[colIndex] = selectedColour;
    selectedTarget = null;
  }
  sfx?.tick();
  syncUi();
}

function choosePaletteColour(index) {
  if (shot !== 'play' || editableRowIndex() < 0) return;
  if (selectedColour === index) {
    // Clicking the already-selected colour again paints the next empty pin.
    // Once the row is full there is nothing left to fill, so it deselects.
    const nextEmpty = G.draft.findIndex((value) => value === null);
    if (nextEmpty < 0) {
      selectedColour = null;
      sfx?.tick();
      syncUi();
      return;
    }
    G.draft[nextEmpty] = index;
    selectedTarget = null;
    selectionRow = editableRowIndex();
    sfx?.tick();
    syncUi();
    return;
  }
  selectedColour = index;
  if (selectedColour !== null && selectedTarget !== null) {
    G.draft[selectedTarget] = selectedColour;
    selectedTarget = null;
  }
  sfx?.tick();
  syncUi();
}

function onPalettePointerDown(event) {
  const button = event.target.closest('.pal-button');
  if (!button || button.disabled || shot !== 'play' || editableRowIndex() < 0) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  paletteDrag = {
    pointerId: event.pointerId,
    colour: Number(button.dataset.color),
    button,
    startX: event.clientX,
    startY: event.clientY,
    dragging: false,
  };
  try { button.setPointerCapture(event.pointerId); } catch { /* pointer may already be captured */ }
}

function handleFeedbackHover(info) {
  if (!info) {
    els.feedbackTip.hidden = true;
    return;
  }
  const rowScore = G.rows?.[info.row]?.score;
  if (rowScore) {
    const black = rowScore.black || 0;
    const white = rowScore.white || 0;
    const blackLine = black === 0
      ? '0 black pins mean no exact matches.'
      : `${black} black ${black === 1 ? 'pin means' : 'pins mean'} right colour, right place.`;
    const whiteLine = white === 0
      ? '0 white pins mean no wrong-spot colours.'
      : `${white} white ${white === 1 ? 'pin means' : 'pins mean'} right colour, wrong place.`;
    els.feedbackTip.textContent = `${blackLine}\n${whiteLine}`;
  } else {
    els.feedbackTip.textContent = info.color === 0
      ? 'Exact — right colour, right place.'
      : 'Wrong spot — right colour, wrong place.';
  }
  els.feedbackTip.hidden = false;
  const margin = 10;
  const width = els.feedbackTip.offsetWidth;
  const height = els.feedbackTip.offsetHeight;
  const x = Math.max(margin, Math.min(window.innerWidth - width - margin, info.clientX + 16));
  const y = Math.max(margin, Math.min(window.innerHeight - height - margin, info.clientY + 16));
  els.feedbackTip.style.left = `${x}px`;
  els.feedbackTip.style.top = `${y}px`;
}

function onPalettePointerMove(event) {
  if (!paletteDrag || event.pointerId !== paletteDrag.pointerId) return;
  if (!paletteDrag.dragging) {
    if (Math.hypot(event.clientX - paletteDrag.startX, event.clientY - paletteDrag.startY) < 7) return;
    paletteDrag.dragging = true;
    els.pinGhost.style.setProperty('--swatch', paletteDrag.button.style.getPropertyValue('--swatch') || '#ffffff');
    els.pinGhost.hidden = false;
    els.app.classList.add('is-pin-dragging');
  }
  if (event.cancelable) event.preventDefault();
  els.pinGhost.style.left = `${event.clientX}px`;
  els.pinGhost.style.top = `${event.clientY}px`;
  const target = shot === 'play' ? board?.pickSlotAtClient(event.clientX, event.clientY) : null;
  if (target && target.row === editableRowIndex()) {
    board.showHoverTarget(target.row, target.col);
    els.pinGhost.classList.add('is-over');
  } else {
    board?.clearHoverTarget?.();
    els.pinGhost.classList.remove('is-over');
  }
}

function onPalettePointerUp(event) {
  if (!paletteDrag || event.pointerId !== paletteDrag.pointerId) return;
  const drag = paletteDrag;
  if (!drag.dragging) {
    paletteDrag = null;
    return;
  }
  paletteDrag = null;
  paletteDragSuppressClick = true;
  setTimeout(() => { paletteDragSuppressClick = false; }, 120);
  const cancelled = event.type === 'pointercancel';
  const target = !cancelled && shot === 'play' ? board?.pickSlotAtClient(event.clientX, event.clientY) : null;
  if (target && target.row === editableRowIndex()) {
    G.draft[target.col] = drag.colour;
    selectedColour = drag.colour;
    selectedTarget = null;
    selectionRow = editableRowIndex();
    sfx?.tick();
  }
  try { drag.button.releasePointerCapture(event.pointerId); } catch { /* already released */ }
  els.pinGhost.hidden = true;
  els.pinGhost.classList.remove('is-over');
  els.app.classList.remove('is-pin-dragging');
  board?.clearHoverTarget?.();
  syncUi();
}

function handleSlotClick(rowIndex, colIndex, { clear = false } = {}) {
  if (shot !== 'play') return;
  if (editableRowIndex() !== rowIndex) return;
  if (!Number.isInteger(colIndex)) return;
  if (clear) {
    if (G.draft[colIndex] === null) return;
    G.draft[colIndex] = null;
    if (selectedTarget === colIndex) selectedTarget = null;
    sfx?.tick();
    syncUi();
    return;
  }
  selectPinTarget(colIndex);
}

// ---------------------------------------------------------------------------
// Game flow
// ---------------------------------------------------------------------------

function closeOpenModals() {
  els.roleModal.hidden = true;
  els.helpModal.hidden = true;
  els.resultOverlay.hidden = true;
  clearTimeout(overlayTimer);
  overlayTimer = null;
}

function openRolePicker() {
  clearPaletteSelection();
  clearShotTimer();
  clearIdleReminder();
  idleReminded = false;
  activeCutsceneEvent = null;
  G.gameId += 1;
  G.mode = null;
  G.phase = 'choosing';
  G.rows = [];
  G.secret = null;
  G.draft = Array(CODE_LENGTH).fill(null);
  G.scoreDraft = { black: 0, white: 0 };
  G.solver = null;
  G.winner = null;
  G.reason = null;
  G.over = false;
  clearTimeout(overlayTimer);
  overlayTimer = null;
  ptt?.cancel();
  pttStatus = 'idle';
  typingOpen = false;
  commentator?.reset();
  voicePlayer?.stop();
  board?.clearConfetti();
  applyShot('intro', { immediate: true });
  els.resultOverlay.hidden = true;
  els.helpModal.hidden = true;
  els.banterText.textContent = WELCOME_LINE;
  els.playerEcho.hidden = true;
  els.playerEchoText.textContent = '';
  els.scoreError.textContent = '';
  setStatus('Pick a seat. Vex is already warming up her best material.');
  els.pttPreview.textContent = '';
  els.pttPreview.classList.remove('is-notice');
  clearTimeout(pttNoticeTimer);
  setVoiceNote(defaultVoiceNote());
  updateSoundUi();
  syncUi();
  els.roleModal.hidden = false;
  requestAnimationFrame(() => { if (!els.roleModal.hidden) els.chooseBreaker.focus({ preventScroll: true }); });
}

async function startGame(mode) {
  if (mode !== 'breaker' && mode !== 'maker') return;
  if (els.app.dataset.boot !== 'ready') return;
  closeOpenModals();
  clearPaletteSelection();
  clearShotTimer();
  activeCutsceneEvent = null;
  G.gameId += 1;
  G.mode = mode;
  G.phase = mode === 'breaker' ? 'playing' : 'setting';
  G.rows = [];
  G.secret = mode === 'breaker' ? randomCode() : null;
  G.draft = Array(CODE_LENGTH).fill(null);
  G.scoreDraft = { black: 0, white: 0 };
  G.solver = null;
  G.winner = null;
  G.reason = null;
  G.over = false;
  ptt?.cancel();
  pttStatus = 'idle';
  typingOpen = false;
  voicePlayer?.stop();
  commentator?.reset();
  board?.clearConfetti();
  applyShot('intro', { immediate: true });
  els.playerEcho.hidden = true;
  els.playerEchoText.textContent = '';
  els.scoreError.textContent = '';
  els.pttPreview.textContent = '';
  els.pttPreview.classList.remove('is-notice');
  clearTimeout(pttNoticeTimer);
  setVoiceNote(defaultVoiceNote());
  sfx?.enter();
  if (mode === 'breaker') {
    setStatus('Your turn. Five pins, ten rows — make them count.');
  } else {
    setStatus('Pick five pins for your secret, repeats welcome. Lock it when you’re sure.');
  }
  syncUi();
  requestAnimationFrame(() => els.canvas.focus({ preventScroll: true }));
  commentator.enqueue({ mode: G.mode, event: 'start', facts: {} });
  idleReminded = false;
  scheduleIdleReminder();
}

function lockSecret() {
  if (G.mode !== 'maker' || G.phase !== 'setting' || !draftComplete()) return;
  G.secret = [...G.draft];
  G.draft = Array(CODE_LENGTH).fill(null);
  G.phase = 'playing';
  G.solver = new MakerSolver();
  G.rows = [{ actor: 'vex', guess: G.solver.currentGuess, score: null }];
  G.scoreDraft = { black: 0, white: 0 };
  clearScoreError();
  sfx?.lock();
  setStatus('Vex’s opening guess is on the board. Score it honestly with the pegs on the right.');
  syncUi();
  board.flashRow(0, 0x4de3c0);
  commentator.enqueue({
    mode: G.mode,
    event: 'ai_guess',
    facts: { round: 1, guess: G.rows[0].guess },
  }, { preempt: true });
}

function submitBreakerGuess() {
  if (G.mode !== 'breaker' || G.phase !== 'playing' || !draftComplete()) return;
  const guess = [...G.draft];
  const result = score(G.secret, guess);
  const rowIndex = G.rows.length;
  G.rows.push({ actor: 'player', guess, score: result });
  G.draft = Array(CODE_LENGTH).fill(null);
  sfx?.lock();
  const rowCount = G.rows.length;
  if (result.black === CODE_LENGTH) {
    syncUi();
    board.flashRow(rowIndex, 0xffc15c);
    finishGame('player', 'solved');
    return;
  }
  if (rowCount >= MAX_ROWS) {
    syncUi();
    board.flashRow(rowIndex, 0xffc15c);
    finishGame('vex', 'out_of_rows');
    return;
  }
  setStatus(`Black ${result.black} · White ${result.white} — ${MAX_ROWS - rowCount} row${MAX_ROWS - rowCount === 1 ? '' : 's'} left. What’s next?`);
  syncUi();
  board.flashRow(rowIndex, 0xffc15c);
  commentator.enqueue({
    mode: G.mode,
    event: 'player_guess',
    facts: { round: rowCount, guess, score: result },
  }, { preempt: true });
}

function handleDraftSubmit() {
  if (G.phase === 'setting') lockSecret();
  else if (G.mode === 'breaker' && G.phase === 'playing') submitBreakerGuess();
}

function adjustScore(kind, delta) {
  if (G.mode !== 'maker' || G.phase !== 'playing') return;
  const next = { ...G.scoreDraft };
  next[kind] = (next[kind] || 0) + delta;
  if (next[kind] < 0 || next[kind] > CODE_LENGTH) return;
  if (next.black + next.white > CODE_LENGTH) return;
  G.scoreDraft = next;
  clearScoreError();
  sfx?.tick();
  updateControls();
}

async function submitMakerScore() {
  if (G.mode !== 'maker' || G.phase !== 'playing') return;
  const turnGameId = G.gameId;
  const rowIndex = G.rows.length - 1;
  const row = G.rows[rowIndex];
  if (!row || row.actor !== 'vex' || row.score !== null) return;
  const actual = score(G.secret, row.guess);
  if (!sameScore(actual, G.scoreDraft)) {
    els.scoreError.textContent = 'Wrong pegs — recount.';
    board.shakeRow(rowIndex);
    sfx?.buzz();
    return;
  }
  const claimed = G.scoreDraft;
  row.score = { ...actual };
  G.scoreDraft = { black: 0, white: 0 };
  clearScoreError();
  sfx?.lock();
  syncUi();
  board.flashRow(rowIndex, actual.black === CODE_LENGTH ? 0xffc15c : 0x4de3c0);
  if (actual.black === CODE_LENGTH) {
    finishGame('vex', 'solved');
    return;
  }
  if (G.rows.length >= MAX_ROWS) {
    finishGame('player', 'out_of_rows');
    return;
  }
  setStatus('Vex is reading the pegs…');
  await waitFrame();
  if (turnGameId !== G.gameId || G.phase !== 'playing') return;
  let nextGuess;
  try {
    nextGuess = G.solver.applyFeedback(actual);
  } catch (err) {
    console.error('[deadlock] solver error', err);
    setStatus('The deduction hit a snag. Start a new game if this repeats.', true);
    return;
  }
  if (!nextGuess) {
    finishGame('vex', 'solved');
    return;
  }
  G.rows.push({ actor: 'vex', guess: nextGuess, score: null });
  setStatus(`Score locked. Vex’s row ${G.rows.length} is waiting for your pegs.`);
  syncUi();
  board.flashRow(G.rows.length - 1, 0xffc15c);
  commentator.enqueue({
    mode: G.mode,
    event: 'ai_guess',
    facts: {
      round: G.rows.length,
      guess: nextGuess,
      previousGuess: row.guess,
      previousScore: claimed,
    },
  }, { preempt: true });
}

function resultCopy(winner, reason) {
  const code = colorNames(G.secret || []).join(' · ');
  const secret = `Secret · ${code}`;
  if (G.mode === 'breaker') {
    return winner === 'player'
      ? { kicker: 'You win', title: 'Cracked it.', text: secret }
      : { kicker: 'Vex wins', title: 'Vex wins.', text: secret };
  }
  return winner === 'player'
    ? { kicker: 'You win', title: 'Code held.', text: secret }
    : { kicker: 'Vex wins', title: 'Vex cracked it.', text: secret };
}

function finishGame(winner, reason) {
  if (G.over) return;
  G.over = true;
  G.phase = 'over';
  G.winner = winner;
  G.reason = reason;
  G.scoreDraft = { black: 0, white: 0 };
  clearScoreError();
  commentaryState = 'idle';
  commentator.preempt();
  clearShotTimer();
  clearIdleReminder();
  activeCutsceneEvent = null;
  if (shot !== 'play') applyShot('play', { immediate: true });
  sfx?.gameOver(winner);
  syncUi();
  if (shot === 'play') board.setShot('play', { immediate: true });
  board.celebrate(winner);
  setStatus(winner === 'player' ? 'Case closed — you win.' : 'Case closed — Vex wins.');
  const copy = resultCopy(winner, reason);
  els.resultKicker.textContent = copy.kicker;
  els.resultTitle.textContent = copy.title;
  els.resultText.textContent = copy.text;
  const token = G.gameId;
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(() => {
    if (G.gameId === token && G.phase === 'over') {
      els.resultOverlay.hidden = false;
      requestAnimationFrame(() => els.rematchButton.focus({ preventScroll: true }));
    }
  }, 800);
  commentator.enqueue({
    mode: G.mode,
    event: 'game_over',
    facts: { round: G.rows.length, winner, reason, code: [...G.secret] },
  });
}

// ---------------------------------------------------------------------------
// Table talk: typed or spoken
// ---------------------------------------------------------------------------

function showPttPreview(text, { notice = false, clearAfter = 0 } = {}) {
  clearTimeout(pttNoticeTimer);
  pttNoticeTimer = null;
  els.pttPreview.textContent = text;
  els.pttPreview.classList.toggle('is-notice', notice);
  if (clearAfter > 0) {
    pttNoticeTimer = setTimeout(() => {
      if (els.pttPreview.textContent === text) {
        els.pttPreview.textContent = '';
        els.pttPreview.classList.remove('is-notice');
      }
    }, clearAfter);
  }
}

function sendChat(message) {
  const text = String(message || '').replace(/\s+/g, ' ').trim();
  if (!text) return;
  if (!G.mode || G.phase === 'choosing' || G.phase === 'boot') {
    showPttPreview('Start a game first.', { notice: true, clearAfter: 3500 });
    return;
  }
  els.playerEcho.hidden = false;
  els.playerEchoText.textContent = text;
  commentator.preempt();
  commentaryState = 'idle';
  renderVexActivity();
  commentator.enqueue({
    mode: G.mode,
    event: 'chat',
    facts: { message: text },
  });
}

function sendTypedChat() {
  if (!els.sayInput.value.trim()) return;
  const text = els.sayInput.value;
  els.sayInput.value = '';
  updateTalkControls();
  sendChat(text);
}

function onTalkClick() {
  if (!ptt || !ptt.available || els.talkButton.disabled) return;
  if (!G.mode || G.phase === 'boot' || G.phase === 'choosing') return;
  if (ptt.session) {
    if (pttStatus === 'opening' || pttStatus === 'listening') ptt.release();
    return;
  }
  if (pttStatus === 'finishing') return;
  clearTimeout(pttNoticeTimer);
  pttNoticeTimer = null;
  els.pttPreview.textContent = '';
  els.pttPreview.classList.remove('is-notice');
  voicePlayer?.stop();
  commentator.preempt();
  commentaryState = 'idle';
  renderVexActivity();
  sfx?.tick();
  ptt.begin();
}

function onPttStatus(status) {
  pttStatus = status;
  updateTalkControls();
  renderVexActivity();
}

function onPttPartial(text) {
  if (!text) return;
  showPttPreview(`“${text}”`);
}

function onPttResult(text) {
  const transcript = String(text || '').trim();
  if (!transcript) return;
  showPttPreview('');
  sendChat(transcript);
}

function onPttNotice(message) {
  showPttPreview(message, { notice: true, clearAfter: 7000 });
}

// ---------------------------------------------------------------------------
// Helpers and startup
// ---------------------------------------------------------------------------

function showHelp() {
  els.helpModal.hidden = false;
  requestAnimationFrame(() => els.closeHelp.focus({ preventScroll: true }));
}

function closeHelp() {
  els.helpModal.hidden = true;
  const target = els.roleModal.hidden ? els.canvas : els.chooseBreaker;
  target?.focus({ preventScroll: true });
}

function showBootError(error) {
  console.error('[deadlock] startup failed', error);
  els.app.dataset.boot = 'error';
  els.bootOverlay.hidden = false;
  els.bootOverlay.classList.add('is-error');
  els.bootText.textContent = `The table could not be set: ${error?.message || error}. Check the console, make sure this page has WebGL and internet access to jsDelivr, then reload.`;
  els.bootText.setAttribute('role', 'alert');
}

function wireEvents() {
  els.roleHelpButton.addEventListener('click', showHelp);
  els.closeHelp.addEventListener('click', closeHelp);
  els.helpDone.addEventListener('click', closeHelp);
  els.helpModal.addEventListener('click', (event) => {
    if (event.target === els.helpModal) closeHelp();
  });
  els.chooseBreaker.addEventListener('click', () => { void startGame('breaker'); });
  els.chooseMaker.addEventListener('click', () => { void startGame('maker'); });
  els.submitGuess.addEventListener('click', handleDraftSubmit);
  els.palette.addEventListener('click', (event) => {
    if (paletteDragSuppressClick) {
      paletteDragSuppressClick = false;
      return;
    }
    const button = event.target.closest('.pal-button');
    if (!button || button.disabled) return;
    choosePaletteColour(Number(button.dataset.color));
  });
  els.palette.addEventListener('pointerdown', onPalettePointerDown);
  window.addEventListener('pointermove', onPalettePointerMove, { passive: false });
  window.addEventListener('pointerup', onPalettePointerUp);
  window.addEventListener('pointercancel', onPalettePointerUp);
  els.canvas.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && shot === 'play' && editableRowIndex() >= 0) {
      event.preventDefault();
      const col = selectedTarget !== null ? selectedTarget : G.draft.findIndex((value) => value === null);
      if (col >= 0) selectPinTarget(col);
    }
  });
  els.blackMinus.addEventListener('click', () => adjustScore('black', -1));
  els.blackPlus.addEventListener('click', () => adjustScore('black', 1));
  els.whiteMinus.addEventListener('click', () => adjustScore('white', -1));
  els.whitePlus.addEventListener('click', () => adjustScore('white', 1));
  els.submitScore.addEventListener('click', () => { void submitMakerScore(); });
  els.rematchButton.addEventListener('click', () => { if (G.mode) void startGame(G.mode); });
  els.switchRoleButton.addEventListener('click', openRolePicker);
  els.voiceSelect.addEventListener('change', () => { void onVoiceChange(); });
  els.sayForm.addEventListener('submit', (event) => {
    event.preventDefault();
    sendTypedChat();
  });
  els.sayInput.addEventListener('input', updateTalkControls);
  els.typeToggle.addEventListener('click', () => {
    typingOpen = !typingOpen;
    updateTalkControls();
    if (typingOpen) els.sayInput.focus({ preventScroll: true });
  });
  els.talkButton.addEventListener('click', onTalkClick);
  window.addEventListener('blur', () => { if (ptt?.session) ptt.release(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ptt?.session) ptt.release();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!els.helpModal.hidden) closeHelp();
  });
  document.addEventListener('pointerdown', noteUserActivity, { passive: true });
  document.addEventListener('wheel', noteUserActivity, { passive: true });
  document.addEventListener('keydown', noteUserActivity);
}

async function loadRuntimeConfig() {
  const localApp = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (localApp) {
    try {
      const response = await fetch(new URL('./api/config', import.meta.url), { cache: 'no-store' });
      if (response.ok) return response.json();
    } catch { /* fall through to the static build config */ }
  }
  const response = await fetch(new URL('./static-config.json', import.meta.url), { cache: 'no-store' });
  if (!response.ok) throw new Error(`Could not read the shared configuration (${response.status}).`);
  const shared = await response.json();
  shared.static = true;
  return shared;
}

async function boot() {
  updateSoundUi();
  buildPalette();
  wireEvents();
  try {
    config = await loadRuntimeConfig();
    populateVoiceSelect();
    setVoiceNote(DEFAULT_VOICE_NOTE);

    if (hasWasmSimd() && Array.isArray(config.voices) && config.voices.length) {
      try {
        piper = new PiperEngine(config.voices, {
          onProgress: ({ label, loaded, total }) => {
            if (total) els.bootText.textContent = `Loading ${label}’s Piper voice… ${Math.round((loaded / total) * 100)}%`;
          },
        });
        els.bootText.textContent = 'Waking Piper’s phonemizer…';
        await piper.loadPhonemizer();
        els.bootText.textContent = 'Loading Piper’s voice…';
        await piper.loadVoice(selectedVoice);
        await piper.synthesize('Hmm.', selectedVoice);
        piperReady = true;
      } catch (err) {
        piperError = err?.message || 'Piper could not start.';
        piperReady = false;
        console.warn('[deadlock] Piper unavailable:', err);
      }
    } else {
      piperError = 'WebAssembly SIMD is required for Piper voices.';
    }

    els.bootText.textContent = 'Lighting the table…';
    board = new BoardScene(els.canvas, {
      onSlotClick: handleSlotClick,
      onFeedbackHover: handleFeedbackHover,
    });
    board.onFrame = positionBoardConfirm;
    board.slotEditable = (rowIndex) => rowIndex === editableRowIndex();
    board.hoverTargetFor = (rowIndex, colIndex) => (
      rowIndex === editableRowIndex() && Number.isInteger(colIndex) ? colIndex : -1
    );
    els.bootText.textContent = 'Casting Vex…';
    try {
      // Versioned URL bypasses an older cached actor build after the preset swap.
      const { createVexAvatar } = await import(new URL('./avatar/runtime/vex-avatar.js?v=lab-scientist-1', import.meta.url).href);
      avatar = await createVexAvatar({
        assetsUrl: new URL('./avatar/assets/', import.meta.url).href,
        onProgress: (label, fraction) => {
          els.bootText.textContent = fraction === undefined
            ? (label || 'Casting Vex…')
            : `Casting Vex… ${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
        },
      });
      board.attachAvatar(avatar.actor);
      els.app.classList.add('has-avatar');
    } catch (err) {
      avatar = null;
      console.warn('[deadlock] Vex avatar unavailable:', err);
    }
    voicePlayer = new VoicePlayer();
    voicePlayer.onSpeakStart = () => { avatar?.actor?.beginSpeech('smug'); };
    voicePlayer.onLevel = (level) => { avatar?.actor?.setSpeechLevel(level); };
    voicePlayer.onSpeakEnd = () => { avatar?.actor?.endSpeech(); };
    sfx = new Sfx();
    sfx.enabled = soundOn;
    commentator = new Commentator();
    ptt = new PushToTalk({
      url: config.phonon?.url || '',
      onPartial: onPttPartial,
      onLevel: () => {},
      onStatus: onPttStatus,
      onResult: onPttResult,
      onNotice: onPttNotice,
    });
    sfx.enabled = soundOn;
    updateSoundUi();
    els.voiceSelect.disabled = !(config.voices?.length);
    els.bootOverlay.hidden = true;
    els.app.dataset.boot = 'ready';
    setVoiceNote(defaultVoiceNote());
    if (!ptt.available) {
      els.talkButton.title = 'Local Phonon voice input is unavailable. Type your message below.';
    } else {
      els.talkButton.title = 'Press to listen. Press again to send to Vex.';
    }
    window.__deadlock = {
      state: G,
      board,
      piper,
      get avatar() { return avatar; },
      get commentator() { return commentator; },
      get ptt() { return ptt; },
      startGame,
      openRolePicker,
      sendChat,
    };
    openRolePicker();
  } catch (err) {
    showBootError(err);
  }
}

void boot();
