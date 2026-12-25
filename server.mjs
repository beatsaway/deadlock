#!/usr/bin/env node
/**
 * DEADLOCK — a five-peg Mastermind game with a trash-talking AI rival.
 *
 * Local Node server: serves the Three.js page, manages the local Phonon
 * speech recognizer, and proxies short Vex taunts to Poe. Answers are spoken
 * by Piper entirely inside the browser; this app has no server-side TTS.
 */
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, isAbsolute, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildVexMessages, sanitizeVexText, validateVexRequest,
} from './lib/vex-prompt.mjs';

const ROOT = fileURLToPath(new URL('.', import.meta.url)).replace(/[\\/]+$/, '');
const PUBLIC_DIR = join(ROOT, 'public');
const ENV_PATH = join(ROOT, '.env');
const APP_ID = 'deadlock-mastermind';
const POE_URL = 'https://api.poe.com/v1/chat/completions';
const AUTO_OPEN = process.argv.includes('--open');

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function loadDotEnv(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('export ')) line = line.slice(7).trim();
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv(ENV_PATH);

const PORT = Number.parseInt(process.env.PORT || '8784', 10);
const PHONON_PORT = Number.parseInt(process.env.PHONON_PORT || '8791', 10);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535 ||
    !Number.isInteger(PHONON_PORT) || PHONON_PORT < 1 || PHONON_PORT > 65535 ||
    PORT === PHONON_PORT) {
  console.error('PORT and PHONON_PORT must be distinct valid TCP ports.');
  process.exit(1);
}

const POE_API_KEY = process.env.POE_API_KEY || '';
const DEFAULT_MODEL = process.env.POE_MODEL || 'gemma-4-31b-vercel';
const PHONON_MODEL = process.env.PHONON_MODEL || 'phonon-2.5-en';
const PHONON_API_KEY = process.env.PHONON_API_KEY || '';
const PHONON_THREADS = Number.parseInt(process.env.PHONON_THREADS || '8', 10);
const PHONON_DISABLED = process.env.PHONON_DISABLED === '1';
const REQUESTED_MAX_TOKENS = Number.parseInt(process.env.POE_MAX_TOKENS || '70', 10);
const MAX_REPLY_TOKENS = Number.isFinite(REQUESTED_MAX_TOKENS)
  ? Math.min(512, Math.max(24, REQUESTED_MAX_TOKENS))
  : 70;
const MAX_BODY_BYTES = 32 * 1024;
const PHONON_START_TIMEOUT_MS = 5 * 60 * 1000;

// One fixed Piper voice for one fixed character. Other voice assets remain on
// disk from older builds but are not exposed in config or the browser.
const VOICE_CHOICES = [
  { id: 'alba', label: 'Alba', note: 'British English · female', piperModel: 'en_GB-alba-medium' },
];
const DEFAULT_VOICE = 'alba';

const MODEL_REQUEST_OPTIONS = {
  'seed-2.0-mini': { enable_thinking: false },
  'claude-haiku-5.5': { effort: 'low', thinking_display: false },
};

// ---------------------------------------------------------------------------
// Phonon process management (voice input only; playback is browser Piper)
// ---------------------------------------------------------------------------

let phononChild = null;
let phononReady = false;
let phononNote = 'not started';
let httpServer = null;
let shuttingDown = false;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getPhononHealth(timeoutMs = 1500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`http://127.0.0.1:${PHONON_PORT}/health`, { signal: controller.signal });
    if (!response.ok) return null;
    const health = await response.json();
    return health && health.kind === 'speech' ? health : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function phononExecutable() {
  return join(ROOT, '.venv', 'Scripts', process.platform === 'win32' ? 'phonon.exe' : 'phonon');
}

function forwardLines(stream, prefix) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r\n|\n|\r/);
    buffer = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').trimEnd();
      if (line.trim()) console.log(`${prefix} ${line}`);
    }
  });
  stream.on('end', () => {
    const line = buffer.trim();
    if (line) console.log(`${prefix} ${line}`);
  });
}

async function ensurePhonon() {
  if (PHONON_DISABLED) {
    phononNote = 'disabled by PHONON_DISABLED';
    console.log('  Voice input is disabled (PHONON_DISABLED=1); typed chat still works.');
    return false;
  }
  const existing = await getPhononHealth();
  if (existing) {
    phononReady = true;
    phononNote = existing.model || 'ready';
    console.log(`  Phonon already running on 127.0.0.1:${PHONON_PORT} (${phononNote}).`);
    return true;
  }
  const exe = phononExecutable();
  if (!existsSync(exe)) {
    phononNote = 'local Phonon environment missing';
    console.warn('  Voice input unavailable: .venv\\Scripts\\phonon.exe is missing. Typed chat and Piper output still work.');
    return false;
  }

  console.log('  Starting Phonon-2.5 English for the microphone (local, CPU)…');
  const args = ['serve', '--host', '127.0.0.1', '--port', String(PHONON_PORT), '--threads', String(PHONON_THREADS)];
  if (PHONON_API_KEY) args.push('--api-key', PHONON_API_KEY);
  const env = {
    ...process.env,
    FERMION_CACHE_DIR: join(ROOT, '.cache', 'fermion'),
    HF_HOME: join(ROOT, '.cache', 'huggingface'),
    HF_HUB_DISABLE_SYMLINKS_WARNING: '1',
    PYTHONUNBUFFERED: '1',
  };
  const child = spawn(exe, args, {
    cwd: ROOT,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  phononChild = child;
  if (child.stdout) forwardLines(child.stdout, '  [phonon]');
  if (child.stderr) forwardLines(child.stderr, '  [phonon]');
  child.on('error', (err) => {
    console.error(`  Phonon failed to launch: ${err.message}`);
  });
  child.on('exit', (code) => {
    if (!shuttingDown && phononReady) console.error(`  Phonon stopped unexpectedly (${code ?? 'unknown'}). Voice input is offline.`);
    phononReady = false;
    if (phononChild === child) phononChild = null;
  });

  const deadline = Date.now() + PHONON_START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const health = await getPhononHealth(1000);
    if (health) {
      phononReady = true;
      phononNote = health.model || 'ready';
      return true;
    }
    if (child.exitCode !== null) {
      phononNote = `Phonon exited during startup (${child.exitCode})`;
      break;
    }
    await delay(500);
  }
  console.warn(`  Voice input unavailable (${phononNote}). Typed chat and Piper output still work.`);
  return false;
}

function stopPhononChild() {
  const child = phononChild;
  phononChild = null;
  phononReady = false;
  if (!child || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // Nothing else to do during shutdown.
  }
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  try { httpServer?.close(); } catch { /* already closed */ }
  stopPhononChild();
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('exit', () => stopPhononChild());

// ---------------------------------------------------------------------------
// HTTP helpers and security
// ---------------------------------------------------------------------------

function commonHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "media-src 'self' blob:",
      "connect-src 'self' ws://127.0.0.1:" + PHONON_PORT + ' ws://localhost:' + PHONON_PORT + ' https://cdn.jsdelivr.net',
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
  };
}

function hostAllowed(req) {
  const host = String(req.headers.host || '').toLowerCase();
  return host === `127.0.0.1:${PORT}` || host === `localhost:${PORT}`;
}

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // local CLI / tests
  return origin === `http://127.0.0.1:${PORT}` || origin === `http://localhost:${PORT}`;
}

function sendJson(res, status, value, method = 'GET') {
  const body = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    ...commonHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
  });
  res.end(method === 'HEAD' ? undefined : body);
}

function sendText(res, status, text, extra = {}) {
  const body = Buffer.from(text);
  res.writeHead(status, {
    ...commonHeaders(),
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
    ...extra,
  });
  res.end(body);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(Object.assign(new Error('The request is too large.'), { statusCode: 413 }));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('The request body is not valid JSON.'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function shortDetail(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
}

function parseUpstreamErrorBody(text) {
  try {
    const parsed = JSON.parse(text);
    const error = parsed?.error;
    if (typeof error === 'string') return shortDetail(error);
    return shortDetail(error?.message || error?.code || parsed?.message || text);
  } catch {
    return shortDetail(text);
  }
}

function friendlyPoeError(status, detail = '') {
  const extra = detail ? ` ${detail}` : '';
  if (status === 401) return 'Poe rejected the API key. Check POE_API_KEY in .env.';
  if (status === 402) return 'Poe says the account is out of points.';
  if (status === 403) return `Poe refused this request (403).${extra}`.trim();
  if (status === 404) return 'Poe could not find that model or endpoint (404).';
  if (status === 408) return 'Poe timed out while waking the model. Try again in a moment.';
  if (status === 413) return 'That message is too long for the model.';
  if (status === 429) return 'Poe is rate-limiting requests. Give Vex a second to catch his breath.';
  if (status >= 500) return `Poe had a temporary problem (${status}). Try again shortly.`;
  return `Poe request failed (${status}).${extra}`.trim();
}

function extractMessageText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === 'string') return part;
      return typeof part?.text === 'string' ? part.text : '';
    }).join('');
  }
  return '';
}

// ---------------------------------------------------------------------------
// Vex — one short, in-character response per table event or chat message
// ---------------------------------------------------------------------------

async function handleVex(req, res, method) {
  if (method !== 'POST') {
    sendJson(res, 405, { error: 'Use POST for Vex.' }, method);
    return;
  }
  if (!originAllowed(req)) {
    sendJson(res, 403, { error: 'This origin is not allowed.' }, method);
    return;
  }
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    sendJson(res, 415, { error: 'Send JSON with Content-Type: application/json.' }, method);
    return;
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err.statusCode || 400, { error: err.message || 'Invalid request.' }, method);
    return;
  }
  const validated = validateVexRequest(body);
  if (validated.error) {
    sendJson(res, 400, { error: validated.error }, method);
    return;
  }
  if (!POE_API_KEY) {
    sendJson(res, 503, { error: 'Poe is not configured. Add POE_API_KEY to .env and restart DEADLOCK.' }, method);
    return;
  }

  const messages = buildVexMessages(validated);
  let upstream;
  try {
    upstream = await fetch(POE_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${POE_API_KEY}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'deadlock-mastermind/1.0',
      },
      body: JSON.stringify({
        ...(MODEL_REQUEST_OPTIONS[DEFAULT_MODEL] || {}),
        model: DEFAULT_MODEL,
        messages,
        stream: false,
        max_tokens: MAX_REPLY_TOKENS,
        temperature: 0.92,
      }),
      signal: AbortSignal.timeout(35000),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    sendJson(res, 502, { error: timedOut ? 'Poe took too long to answer. Try again shortly.' : 'Could not reach Poe. Check the internet connection and try again.' }, method);
    return;
  }
  if (!upstream.ok) {
    const detail = parseUpstreamErrorBody(await upstream.text().catch(() => ''));
    sendJson(res, 502, { error: friendlyPoeError(upstream.status, detail) }, method);
    return;
  }
  let data;
  try {
    data = await upstream.json();
  } catch {
    sendJson(res, 502, { error: 'Poe returned an unreadable reply. Try again.' }, method);
    return;
  }
  const raw = extractMessageText(data?.choices?.[0]?.message?.content);
  const text = sanitizeVexText(raw);
  if (!text) {
    const reason = data?.choices?.[0]?.finish_reason === 'content_filter'
      ? 'Poe’s content filter blocked the reply. Try another move.' : 'Vex had nothing to say. Try again.';
    sendJson(res, 502, { error: reason }, method);
    return;
  }
  sendJson(res, 200, { text, model: DEFAULT_MODEL }, method);
}

// ---------------------------------------------------------------------------
// Static files and routes
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.data': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.wav': 'audio/wav',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.pack': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

async function serveStatic(req, res, method) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }
  if (pathname.includes('\0')) {
    sendText(res, 400, 'Bad request');
    return;
  }
  let filePath = normalize(join(PUBLIC_DIR, pathname === '/' ? 'index.html' : pathname));
  const rel = relative(PUBLIC_DIR, filePath);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    sendText(res, 403, 'Forbidden');
    return;
  }
  try {
    let info = await stat(filePath);
    if (info.isDirectory()) {
      filePath = join(filePath, 'index.html');
      info = await stat(filePath);
    }
    const ext = extname(filePath).toLowerCase();
    // Avatar assets are large and content-stable; the JS builder itself is
    // no-store so a preset swap is picked up on the next reload.
    const isAsset = /^\/(voice|phonemize|vendor)\//.test(pathname) || /^\/avatar\/assets\//.test(pathname);
    const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    const headers = {
      ...commonHeaders(),
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Cache-Control': isAsset ? 'public, max-age=86400' : 'no-store',
      'ETag': etag,
    };
    if (isAsset && req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    const body = await readFile(filePath);
    res.writeHead(200, { ...headers, 'Content-Length': body.length });
    res.end(method === 'HEAD' ? undefined : body);
  } catch (err) {
    const missing = err.code === 'ENOENT' || err.code === 'ENOTDIR';
    sendText(res, missing ? 404 : 500, missing ? 'Not found' : 'Server error');
  }
}

function apiConfig(req) {
  const hostHeader = String(req.headers.host || '').toLowerCase();
  const wsHost = hostHeader.startsWith('localhost:') ? 'localhost' : '127.0.0.1';
  const wsUrl = `ws://${wsHost}:${PHONON_PORT}/v1/audio/stream` +
    (PHONON_API_KEY ? `?api_key=${encodeURIComponent(PHONON_API_KEY)}` : '');
  return {
    app: APP_ID,
    game: { slots: 5, colors: 8, rows: 10, repeatsAllowed: true },
    model: DEFAULT_MODEL,
    hasPoeKey: Boolean(POE_API_KEY),
    voices: VOICE_CHOICES,
    defaultVoice: DEFAULT_VOICE,
    voiceInputAvailable: Boolean(phononReady && !PHONON_DISABLED),
    phonon: phononReady && !PHONON_DISABLED
      ? { url: wsUrl, model: PHONON_MODEL, sampleRate: 16000, format: 'pcm_s16le' }
      : null,
    three: 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js',
  };
}

async function handleRequest(req, res) {
  const method = req.method || 'GET';
  if (!hostAllowed(req)) {
    sendText(res, 403, 'Forbidden host.');
    return;
  }
  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }

  if (pathname === '/api/health') {
    sendJson(res, 200, { ok: true, app: APP_ID, model: DEFAULT_MODEL, phononReady: phononReady && !PHONON_DISABLED }, method);
    return;
  }
  if (pathname === '/api/config') {
    if (!originAllowed(req)) {
      sendJson(res, 403, { error: 'This origin is not allowed.' }, method);
      return;
    }
    sendJson(res, 200, apiConfig(req), method);
    return;
  }
  if (pathname === '/api/vex') {
    await handleVex(req, res, method);
    return;
  }
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    return;
  }
  await serveStatic(req, res, method);
}

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32'
    ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // The URL is printed either way.
  }
}

async function main() {
  console.log('\n  DEADLOCK — Mastermind with teeth');
  console.log('  --------------------------------');
  if (!existsSync(ENV_PATH)) console.log('  No .env found. Copy .env.example to .env and add POE_API_KEY.');
  await ensurePhonon();

  httpServer = createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error('Request error:', err?.message || err);
      if (!res.headersSent) sendText(res, 500, 'Server error');
      else if (!res.writableEnded) res.end();
    });
  });
  httpServer.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n  Port ${PORT} is already in use. If DEADLOCK is already running, use it; otherwise set PORT in .env.\n`);
    } else {
      console.error(err);
    }
    shutdown(1);
  });
  httpServer.listen(PORT, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${PORT}`;
    console.log(`\n  DEADLOCK is ready  ->  ${url}`);
    console.log(`  Vex's brain: ${DEFAULT_MODEL} via Poe  ·  Voice: Piper (browser, local)`);
    console.log(`  Ears: ${phononReady && !PHONON_DISABLED ? PHONON_MODEL + ' on this computer' : 'typed chat only (voice input unavailable)'}`);
    console.log('  Three.js r188 via CDN. Press Ctrl+C to stop.\n');
    if (AUTO_OPEN) openBrowser(url);
  });
}

main().catch((err) => {
  console.error(`\n  Could not start DEADLOCK: ${err.message}\n`);
  shutdown(1);
});
