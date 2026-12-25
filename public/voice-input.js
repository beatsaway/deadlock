/**
 * Hold-to-talk microphone input backed by the local Phonon stream.
 *
 * Each press opens a short-lived WebSocket. On release we send
 * {"type":"end"}; Phonon replies with its final transcript and closes.
 * A tiny energy gate stops a silent tap from becoming a phantom sentence.
 */

const CAPTURE_WORKLET_SOURCE = `
class DeadlockCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input.length && input[0]) {
      const frames = input[0].length;
      const out = new Float32Array(frames);
      for (let c = 0; c < input.length; c++) {
        const channel = input[c];
        for (let i = 0; i < frames; i++) out[i] += channel[i];
      }
      for (let i = 0; i < frames; i++) out[i] /= input.length;
      this.port.postMessage(out, [out.buffer]);
    }
    return true;
  }
}
registerProcessor('deadlock-capture', DeadlockCaptureProcessor);
`;

const VOICE_THRESHOLD = 0.10;
const MIN_VOICED_MS = 100;
const MIN_PEAK_LEVEL = 0.16;
const MAX_EVIDENCE_GAP_MS = 900;

function resampleBlock(input, inputRate) {
  if (inputRate === 16000) return input;
  const ratio = inputRate / 16000;
  const length = Math.floor(input.length / ratio);
  const output = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const position = i * ratio;
    const index = Math.floor(position);
    const frac = position - index;
    const a = input[index] ?? 0;
    const b = input[index + 1] ?? a;
    output[i] = a + (b - a) * frac;
  }
  return output;
}

function floatToPcm16(input) {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    output[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return output;
}

function microphoneError(error) {
  const name = error?.name || '';
  if (/speech|recognizer|transcrib/i.test(error?.message || '')) return error.message;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Microphone permission was blocked. Allow it for this page, or type your message instead.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found. Type your message instead.';
  }
  if (name === 'NotReadableError') {
    return 'The microphone is busy in another app. Close it, or type your message.';
  }
  return `Could not open the microphone: ${error?.message || 'unknown error'}`;
}

export class PushToTalk {
  constructor({ url, onPartial, onLevel, onStatus, onResult, onNotice }) {
    this.url = url;
    this.onPartial = onPartial;
    this.onLevel = onLevel;
    this.onStatus = onStatus;
    this.onResult = onResult;
    this.onNotice = onNotice;
    this.session = null;
  }

  get available() {
    return Boolean(this.url) &&
      typeof AudioContext !== 'undefined' &&
      typeof AudioWorkletNode !== 'undefined' &&
      typeof WebSocket !== 'undefined';
  }

  get active() {
    return Boolean(this.session?.active);
  }

  get ending() {
    return Boolean(this.session?.ending);
  }

  /** Called on pointerdown / key-down. Safe to call if already open. */
  begin() {
    if (this.session) return;
    if (!this.available) {
      this.onNotice?.('Voice input is unavailable. Type your message below instead.');
      return;
    }
    const s = {
      ctx: null,
      stream: null,
      source: null,
      node: null,
      gain: null,
      socket: null,
      open: false,
      active: false,
      ending: false,
      releasePending: false,
      done: false,
      evidence: { voicedMs: 0, peak: 0, lastAt: 0, lastVoicedAt: 0 },
      lastLevelAt: 0,
      finishTimer: null,
      startedAt: performance.now(),
    };
    this.session = s;
    this.onStatus?.('opening');
    this._start(s).catch((err) => this._fail(s, microphoneError(err)));
  }

  async _start(s) {
    try {
      s.ctx = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' });
    } catch {
      s.ctx = new AudioContext();
    }
    if (s.ctx.state === 'suspended') await s.ctx.resume();
    s.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (this.session !== s) {
      this._cleanup(s);
      return;
    }

    s.source = s.ctx.createMediaStreamSource(s.stream);
    const blob = new Blob([CAPTURE_WORKLET_SOURCE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    try {
      await s.ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (this.session !== s) {
      this._cleanup(s);
      return;
    }
    s.node = new AudioWorkletNode(s.ctx, 'deadlock-capture');
    s.node.port.onmessage = (event) => this._onChunk(s, event.data);
    s.gain = s.ctx.createGain();
    s.gain.gain.value = 0;
    s.source.connect(s.node);
    s.node.connect(s.gain);
    s.gain.connect(s.ctx.destination);

    s.socket = new WebSocket(this.url);
    s.socket.binaryType = 'arraybuffer';
    s.socket.onmessage = (event) => {
      if (this.session !== s || typeof event.data !== 'string') return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.type === 'partial') {
        if (!s.ending) this.onPartial?.(String(message.text || '').trim());
      } else if (message.type === 'final') {
        if (!s.ending) this.onPartial?.(String(message.text || '').trim());
      } else if (message.type === 'done') {
        this._complete(s, String(message.text || ''));
      } else if (message.type === 'error') {
        this._fail(s, message.message || 'The local speech recognizer reported an error.');
      }
    };
    s.socket.onerror = () => {
      if (!s.done && !s.open) this._fail(s, 'Could not reach the local Phonon speech service.');
    };
    s.socket.onclose = () => {
      if (!s.done && s.open && this.session === s) {
        this._fail(s, 'The local speech recognizer closed before returning a transcript.');
      }
    };
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The local speech recognizer did not answer.')), 12000);
      s.socket.addEventListener('open', () => {
        clearTimeout(timer);
        try {
          s.socket.send(JSON.stringify({ sample_rate: 16000, format: 'pcm_s16le' }));
        } catch (err) {
          reject(err);
          return;
        }
        resolve();
      }, { once: true });
      s.socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Could not open the local speech stream.'));
      }, { once: true });
    });
    if (this.session !== s) {
      this._cleanup(s);
      return;
    }
    s.open = true;
    s.active = true;
    s.evidence.lastAt = performance.now();
    this.onStatus?.('listening');
    if (s.releasePending) this._finish(s);
  }

  _onChunk(s, channels) {
    if (this.session !== s || !s.active || !channels?.length) return;
    let mono = channels;
    if (s.ctx.sampleRate !== 16000) mono = resampleBlock(channels, s.ctx.sampleRate);
    if (s.socket?.readyState === WebSocket.OPEN) {
      try {
        s.socket.send(floatToPcm16(mono).buffer);
      } catch {
        // The close handler reports the failure.
      }
    }

    const now = performance.now();
    if (now - s.lastLevelAt >= 70) {
      s.lastLevelAt = now;
      let sum = 0;
      for (let i = 0; i < mono.length; i++) sum += mono[i] * mono[i];
      const level = Math.min(1, Math.sqrt(sum / Math.max(1, mono.length)) * 6.5);
      this.onLevel?.(level);
      const elapsed = Math.min(150, Math.max(0, now - (s.evidence.lastAt || now)));
      s.evidence.lastAt = now;
      if (level >= VOICE_THRESHOLD) {
        if (now - s.evidence.lastVoicedAt > MAX_EVIDENCE_GAP_MS) {
          s.evidence.voicedMs = 0;
          s.evidence.peak = 0;
        }
        s.evidence.voicedMs += elapsed;
        s.evidence.lastVoicedAt = now;
        s.evidence.peak = Math.max(s.evidence.peak, level);
      }
    }
  }

  /** Called on pointerup / key-up / pointercancel. */
  release() {
    const s = this.session;
    if (!s) return;
    s.releasePending = true;
    if (s.active && s.open) this._finish(s);
    else if (!s.open) {
      // Still opening: _start() will send the end frame as soon as it is ready.
      this.onStatus?.('finishing');
    }
  }

  _finish(s) {
    if (this.session !== s || s.ending || s.done) return;
    s.ending = true;
    s.active = false;
    s.releasePending = false;
    this.onStatus?.('finishing');
    try {
      if (s.socket?.readyState === WebSocket.OPEN) {
        s.socket.send(JSON.stringify({ type: 'end' }));
      } else {
        this._fail(s, 'The local speech recognizer disconnected.');
        return;
      }
    } catch {
      this._fail(s, 'Could not finish the voice message.');
      return;
    }
    s.finishTimer = setTimeout(() => {
      if (this.session === s && !s.done) this._fail(s, 'That took too long to transcribe. Try again or type it.');
    }, 15000);
  }

  _sawSpeech(s) {
    const evidence = s.evidence;
    return evidence.voicedMs >= MIN_VOICED_MS && evidence.peak >= MIN_PEAK_LEVEL;
  }

  _complete(s, transcript) {
    if (this.session !== s || s.done) return;
    s.done = true;
    clearTimeout(s.finishTimer);
    const text = String(transcript || '').replace(/\s+/g, ' ').trim();
    const sawSpeech = this._sawSpeech(s);
    this._endSession(s);
    if (text && sawSpeech) this.onResult?.(text);
    else this.onNotice?.('I didn’t catch any words. Press the mic and speak up.');
  }

  _fail(s, message) {
    if (this.session !== s || s.done) return;
    s.done = true;
    clearTimeout(s.finishTimer);
    this._endSession(s);
    this.onNotice?.(message);
  }

  /** Abandon an in-progress press (new game, tab hidden, etc.). */
  cancel() {
    const s = this.session;
    if (!s) return;
    s.done = true;
    clearTimeout(s.finishTimer);
    this._endSession(s);
    this.onStatus?.('idle');
  }

  _endSession(s) {
    if (this.session === s) this.session = null;
    this.onStatus?.('idle');
    this._cleanup(s);
  }

  _cleanup(s) {
    clearTimeout(s.finishTimer);
    try { s.node?.port?.close?.(); } catch { /* already closed */ }
    try { s.node?.disconnect(); } catch { /* already disconnected */ }
    try { s.source?.disconnect(); } catch { /* already disconnected */ }
    try { s.gain?.disconnect(); } catch { /* already disconnected */ }
    try { s.stream?.getTracks().forEach((track) => track.stop()); } catch { /* already stopped */ }
    try { s.socket?.close(1000, 'ptt finished'); } catch { /* already closed */ }
    try { s.ctx?.close(); } catch { /* already closed */ }
    s.node = null;
    s.source = null;
    s.gain = null;
    s.stream = null;
    s.socket = null;
    s.ctx = null;
  }
}
