/**
 * Piper — the only text-to-speech engine in DEADLOCK.
 *
 * Voices are small ONNX networks run by ONNX Runtime WebAssembly inside this
 * browser tab. Nothing is sent to a TTS server. This is deliberately separate
 * from the upstream Alba voice room: no Qwen, no GPT-SoVITS, no GPU worker.
 */

const DEFAULT_MODEL = 'en_GB-alba-medium';

export class PiperEngine {
  constructor(voices, { onProgress } = {}) {
    this.voices = new Map((voices || []).map((voice) => [voice.id, voice]));
    this.onProgress = onProgress;
    this.phonemizer = null;
    this.phonemizerPromise = null;
    this.phonemeLines = [];
    this.loads = new Map();
  }

  async loadPhonemizer() {
    if (this.phonemizer) return this.phonemizer;
    if (!this.phonemizerPromise) {
      if (typeof globalThis.createPiperPhonemize !== 'function') {
        throw new Error('Piper phonemizer script did not load.');
      }
      this.phonemizerPromise = globalThis.createPiperPhonemize({
        locateFile: (path) => new URL(`./phonemize/${path}`, import.meta.url).href,
        print: (data) => this.phonemeLines.push(String(data)),
        printErr: (line) => console.warn('[piper]', line),
      }).then((module) => {
        this.phonemizer = module;
        return module;
      }).catch((err) => {
        this.phonemizerPromise = null;
        throw err;
      });
    }
    return this.phonemizerPromise;
  }

  listVoices() {
    return Array.from(this.voices.values());
  }

  async loadVoice(voiceId) {
    const info = this.voices.get(voiceId) || this.voices.values().next().value;
    if (!info) throw new Error('No Piper voices are configured.');
    const modelId = info.piperModel || DEFAULT_MODEL;
    const cached = this.loads.get(modelId);
    if (cached) return cached;

    const load = (async () => {
      const ort = globalThis.ort;
      if (!ort) throw new Error('ONNX Runtime did not load.');
      const base = new URL(`./voice/${modelId}.onnx`, import.meta.url).href;
      const metaResponse = await fetch(`${base}.json`, { cache: 'no-store' });
      if (!metaResponse.ok) throw new Error(`The Piper voice config could not be loaded (${metaResponse.status}).`);
      const meta = await metaResponse.json();

      const response = await fetch(base);
      if (!response.ok) throw new Error(`The local Piper voice could not be loaded (${response.status}).`);
      const total = Number(response.headers.get('Content-Length')) || 0;
      const reader = response.body.getReader();
      const parts = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        loaded += value.byteLength;
        this.onProgress?.({ voiceId, label: info.label || voiceId, loaded, total });
      }

      const model = new Uint8Array(loaded);
      let offset = 0;
      for (const part of parts) {
        model.set(part, offset);
        offset += part.byteLength;
      }

      ort.env.wasm.wasmPaths = new URL('./vendor/piper/118/', import.meta.url).href;
      // Single-threaded WASM is the reliable configuration in Chrome here; the
      // voice still sounds natural while each sentence is built in milliseconds.
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.simd = true;
      const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
      return {
        session,
        sampleRate: meta.audio.sample_rate,
        noiseScale: meta.inference.noise_scale,
        noiseW: meta.inference.noise_w,
        espeakVoice: meta.espeak.voice || 'en-gb-x-rp',
      };
    })();

    this.loads.set(modelId, load);
    load.catch(() => {
      if (this.loads.get(modelId) === load) this.loads.delete(modelId);
    });
    return load;
  }

  phonemeIds(text, espeakVoice) {
    this.phonemeLines.length = 0;
    this.phonemizer.callMain([
      '-l', espeakVoice,
      '--input', JSON.stringify([{ text }]),
      '--espeak_data', '/espeak-ng-data',
    ]);
    const sentences = [];
    for (const raw of this.phonemeLines) {
      const line = raw.trim();
      if (!line.startsWith('{')) continue;
      try {
        const parsed = JSON.parse(line);
        if (parsed.phoneme_ids?.length) sentences.push(parsed);
      } catch {
        // Emscripten occasionally writes non-JSON diagnostics on stdout.
      }
    }
    return sentences;
  }

  /**
   * Returns a complete 16-bit mono WAV as an ArrayBuffer. Sentence-by-sentence
   * synthesis inside one call mirrors Piper's normal batching and keeps pauses
   * natural.
   */
  async synthesize(text, voiceId = this.defaultVoiceId) {
    const ort = globalThis.ort;
    if (!ort) throw new Error('ONNX Runtime did not load.');
    const voice = await this.loadVoice(voiceId);
    if (!this.phonemizer) await this.loadPhonemizer();
    const sentences = this.phonemeIds(String(text), voice.espeakVoice);
    if (!sentences.length) throw new Error('Piper could not turn that sentence into speech.');
    const chunks = [];
    const gap = new Float32Array(Math.round(voice.sampleRate * 0.09));
    for (let s = 0; s < sentences.length; s++) {
      const ids = sentences[s].phoneme_ids;
      const result = await voice.session.run({
        input: new ort.Tensor(
          'int64',
          BigInt64Array.from(ids, (id) => BigInt(id)),
          [1, ids.length],
        ),
        input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
        scales: new ort.Tensor('float32', Float32Array.from([voice.noiseScale, 1, voice.noiseW]), [3]),
      });
      chunks.push(result.output.data);
      if (s < sentences.length - 1) chunks.push(gap);
    }
    return floatToWavBuffer(chunks, voice.sampleRate);
  }

  get defaultVoiceId() {
    return this.voices.keys().next().value || 'alba';
  }
}

export function hasWasmSimd() {
  try {
    return WebAssembly.validate(new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123,
      3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
    ]));
  } catch {
    return false;
  }
}

function floatToWavBuffer(chunks, rate) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const pcm = new Int16Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const sample = Math.max(-1, Math.min(1, chunk[i]));
      pcm[offset++] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }
  }
  const buffer = new ArrayBuffer(44 + pcm.byteLength);
  const view = new DataView(buffer);
  const write = (at, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + pcm.byteLength, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, pcm.byteLength, true);
  new Int16Array(buffer, 44).set(pcm);
  return buffer;
}

const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'e.g', 'i.e', 'approx',
]);

export function findSentenceEnd(text) {
  const boundary = /[.!?…]+["')\]]*\s+/g;
  let match;
  while ((match = boundary.exec(text))) {
    const punctuation = match[0].match(/^[.!?…]+/)?.[0] || '';
    if (punctuation === '.') {
      const before = text.slice(0, match.index);
      const word = before.match(/([A-Za-z][A-Za-z.]*)$/)?.[1]?.toLowerCase();
      if (word && ABBREVIATIONS.has(word)) continue;
    }
    return match.index + match[0].length;
  }
  return -1;
}

/** Split a complete line into speakable sentences. */
export function splitSentences(text) {
  const result = [];
  let rest = String(text || '').trim();
  while (rest) {
    const end = findSentenceEnd(rest);
    if (end < 0) {
      if (rest.trim()) result.push(rest.trim());
      break;
    }
    const piece = rest.slice(0, end).trim();
    rest = rest.slice(end).trimStart();
    if (piece) result.push(piece);
    if (result.length >= 12) {
      if (rest.trim()) result.push(rest.trim());
      break;
    }
  }
  return result;
}

/** Strip formatting that TTS should never pronounce. */
export function cleanForSpeech(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*[-*•][ \t]+/gm, '')
    .replace(/[*_~#>|]+/g, ' ')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
