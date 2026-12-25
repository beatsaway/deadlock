# DEADLOCK — Mastermind with teeth

A standalone game in `kitchen/mastermind-vex`: classic five-pin Mastermind on a live Three.js board, against **Vex**, a trash-talking Poe rival whose lines are spoken with **Piper only**.

![DEADLOCK gameplay](docs/deadlock-gameplay.png)

## Play online

**<https://beatsaway.github.io/deadlock/>** — the full game is published as a static GitHub Pages build from the `gh-pages` branch of [beatsaway/deadlock](https://github.com/beatsaway/deadlock).

The shared page needs no server: board, Vex, scoring, Piper voice playback and the complete game loop run in the browser. Because a public page cannot hold a Poe key, Vex’s spoken lines there come from the same in-character **local stock lines** used as the offline fallback; typed chat still works, and the microphone is hidden (Phonon is local-only). Run `run.bat` on your PC for the full Poe chat + microphone experience.

## What you get

- **Five pins, eight colours, ten rows, repeats allowed.** The palette is exactly **red, yellow, green, blue, orange, brown, black, white**. Scoring is exact Mastermind scoring with duplicate-colour handling: **black** = right colour in the right slot; **white** = right colour in the wrong slot.
- **Play either side:**
  - **Codebreaker** — Vex sets a random five-pin secret. You guess; the board scores every row. Vex also gets ten rows, but she is doing the talking.
  - **Codemaker** — you choose and lock your own secret. Vex guesses; you enter the true exact/wrong-spot pegs (black/white score beads) with the steppers. The solver only sees guesses and pegs, never your secret.
- **One persistent, fullscreen board scene with Vex always in it.** The matte-white board stands upright on the left; Vex stands **large and close on the right**, facing the camera, in the **same front-facing Three.js scene**. She is framed from her head to roughly her knees, with her lower legs falling below the viewport instead of shrinking her whole body into the shot. Behind them is a simple dark steel bay: brushed panel wall, deck plates, a cool cyan practical, a warm amber light and soft pools of bounce — enough to feel like a room, with no table, lamp, cup, wood texture or extra props. No cutaway room and no camera cutscenes: Vex is visible from the first frame, stays beside the board while you play, and delivers every greeting and reaction in place. Built with Three.js r188 from jsDelivr and rendered through a restrained bloom pass plus a soft vignette.
- **One character, one voice.** Vex is one fixed, fully rigged, light-skinned RGNM avatar with a blonde bob (the *Lab Scientist* preset, from the same MIT-licensed runtime used in AI_WORDIMPOSTER). There is no cast picker and no animation picker: she stays in the subtle `idle` clip and her mouth follows the real Piper audio envelope. **Alba** is the only voice in use; the voice picker is gone. Nothing is selected or stored per character.
- **Conversation while playing.** **Press the mic icon once to listen; press it again to send.** The button is icon-only — no “Hold to talk” text. A small keyboard icon sits beside it for typing. Vex stays on the board stage while she speaks; her line appears as a quiet caption in the bottom-centre dock and is spoken aloud. Her jaw moves only while the synthesised audio actually plays. The caption and talk icons are always available in play; nothing switches to a cutscene room.
- **Only Piper speaks.** All synthesis is local Piper ONNX running in ONNX Runtime WebAssembly inside your browser. There is no Qwen3-TTS, GPT-SoVITS, cloud TTS or GPU worker in this project.
- **Same Poe API, new project.** It reads its own `.env`; the Poe key was copied from the Alba voice-chat project. Vex's chat model is `gemma-4-31b-vercel` via Poe (cheap, quick, and noticeably deadpan). Poe only ever supplies short text — speech never leaves the browser.
- **Standalone.** Its own `run.bat`, Node server, `.env`, public folder, Piper assets, and its own copied Phonon `.venv` + cached English model. It uses different ports from Alba, so both can be open.

## Quiet interface, one action at a time

The screen shows only the next useful move; everything else waits behind a tap.

- **No instruction text over the board.** The old left-side **Tap the row / Pick a colour / Score Vex** cue, role badge and round chip are visually hidden (kept for screen-reader announcements only). The bottom-left action HUD is gone for guesses: confirmation now lives on the active row. The HUD only appears for the Codemaker score steppers (or an error). There is **no clear-row × button**.
- **Header palette, two selections.** A header bar of eight glossy colour pins sits above the white board: red, yellow, green, blue, orange, brown, black, white. Click/tap one target pin on the active row — it gets a burnt-amber ring. Click a colour pin — it gets a gold halo. **When both are selected, the target pin takes that colour.** You can also **drag a colour pin from the header straight onto a target hole** and drop it; a coloured pin ghost follows the pointer, and the destination hole rings as a valid drop. Only one target pin and one colour can be selected at a time; picking another replaces the selection. The colour stays selected after applying, so further target pins can be painted with it. **Click the highlighted colour again and it fills the next empty pin automatically.** If the row is full there is no empty pin, so that extra click deselects the colour. A filled pin in the active colour can be tapped to clear it; with no active colour, tap the filled pin twice. Right-click clears any filled pin. Hovering still draws a soft ring as pointer feedback, and Enter selects the next empty pin for keyboard use.
- **Rows and the answer stay hidden until earned.** Only the active guessing row and already-scored guessing rows are on the board; future rows and the secret answer row are hidden during play. The answer row (the five vault pins) is revealed only when the game ends. The matte-white slab fits the visible guessing rows alone — row 1 at the start, growing one row each time the current row is completed and scored.
- **Row-summary peg explanations on hover.** Hover any earned black or white scoring peg in a row and a larger two-line tooltip summarizes the whole row — for example: “1 black pin means right colour, right place.” and “1 white pin means right colour, wrong place.” Both counts are always shown; zero gives “0 black pins mean no exact matches.” / “0 white pins mean no wrong-spot colours.” The tooltip follows the cursor, stays inside the window and disappears when you leave the peg. Unearned positions have no hit areas.
- **Confirm lives on the active row.** The old bottom-left **Lock it in** button is gone. When five pins are in place, a chamfered amber **Confirm** button appears on the right side of the active row itself, beside the pins. It tracks the row through limited orbit, stays inside the viewport, and **disappears the moment you click it and the guess is sent to scoring**. Its hover glow does **not** nudge or move it: it stays fixed under the pointer. There is no clear-row × button.
- **Codemaker takes over cleanly.** Lock your secret and scoring is all that remains: two `− count +` steppers labelled **Exact** (black bead) and **Wrong spot** (white bead), plus **Lock score**. A wrong count only says **Wrong pegs — recount.**
- **No header or brand bar.** The whole top bar is gone: no brand, sound toggle, `?` button or restart icon. The board, Vex and the simple paneled room fill the entire viewport edge to edge. Rematch and Switch sides live on the result screen; the rules link in the role dialog still opens the rules before a game starts. There is no voice picker.
- **Vex is always standing beside the board, not a card.** No static avatar badge, tagline, engine badge, wave icon or model label. She has a subtle idle loop and audio-driven mouth movement. She is in frame from the first frame of the page and remains beside the board through the intro, every guess, every reply and the result. There is no cutscene, camera cut or on/off-stage toggle.
- **Voice first, typing on demand.** The round microphone control is a single icon: press once to listen (it pulses softly), press again to send. The keyboard icon beside it reveals the text field; if local voice input is unavailable, that field appears automatically.
- **A plain intro instead of card art:** the opening dialog is borderless text over the dimmed board-and-Vex scene — three quick steps, then two simple text choices, **Crack her code** (you guess) or **Hide your code** (she guesses). Vex stays visible to the right behind the dialog. The full rules remain behind `?` once you are playing.
- **Results stop talking.** You get a short title (**Cracked it.**, **Code held.**, **Vex cracked it.**, **Vex wins.**), the revealed `Secret · …`, and two buttons.
- **Front-facing board camera, limited orbit.** One camera frames the upright white board and Vex together from the front, with a slight top-down angle, and automatically re-fits as the board grows. Drag to tilt/turn only a small amount (polar about 1.27–1.75 rad, azimuth ±0.36 rad); scroll/pinch gives a small zoom range around the current fit. Panning is disabled. There are no cutscene cameras or shot switches.

## One stage: board + Vex, always

There is no camera or animation picker, and there are no shot changes. The view is the same from the opening dialogue to the result overlay.

- **Board, left.** The matte-white game board stands upright facing the player, with the eight-pin colour palette in a header above it. It shows only the active row and already-scored guessing rows; future rows and the answer row stay hidden until they are earned. It re-fits the shared camera as rows unlock. Behind it is only the simple dark paneled wall and floor — no wood, table, lamp or cup.
- **Vex, right.** Vex stands much closer to camera beside the board, facing forward in the same scene. Her head sits near the top of the view and the frame crops her around the knees, so her lower legs are normally out of sight; as more rows unlock the camera re-fits and she remains portrait-scale with her feet still below the frame. An idle loop keeps her alive; while Piper audio plays her jaw and visemes move from the real audio envelope. A compact talk dock sits at the bottom centre with her caption and the icon-only mic/keyboard buttons below. The caption replaces nothing on the board: you can keep seeing your pins while she talks.
- **Intro.** The borderless how-to dialogue is a dimmed overlay on this same board-and-Vex scene. After you pick a side, the dialogue clears and Vex gives the opening greeting in place. There is no cut to a separate portrait or room.
- **While she speaks.** No camera move, no room change, no Vex on/off toggle. Her caption appears in the dock, her mouth moves, and the board remains the same front-facing scene. The ever-present tiny hint text is gone: instead, after **20 seconds without input** Vex speaks one plain reminder for the actual next step (for example, “Your turn. Tap a pin, then pick a colour. If you want the same colour again, click it again to fill the next empty pin.”). She says it **once** per idle stretch and stays quiet until you click, type or scroll again; that engagement re-arms the timer for a fresh idle stretch. She waits while she is already thinking/speaking or the mic/typing box is in use.
- **End of game.** The answer row appears at the top of the board, the result overlay opens, and Vex is still part of the same scene.

The finish mixes two local references. **Zangeki Tofu** supplies the warm practical-light mood, soft shadow and restrained vignette; **Breakyard VR** supplies the cold-steel against warm-amber contrast, layered depth, compact glass HUD chips and chamfered amber buttons. Only the visual direction was borrowed — no assets or code from either mirror are copied into DEADLOCK.

Everything new is tiny procedural work instead of image files: canvas-painted brushed steel wall and deck plate textures (seams, rivets, tread and patina), additive light pools and two small steel-housed practical bars, floating dust, a subtle inline-SVG grain layer, cooler vignette grading, the glass palette capsule, clipped amber buttons and the clearcoated white board and pins. The upgrade lives in `scene.js` and `styles.css` only; zero new asset files were added. The stage renders through `EffectComposer` → `UnrealBloomPass` → `OutputPass` (bloom 0.065 / radius 0.4 / threshold 1.32, exposure 0.94), still deliberately low so the face and coat keep detail.

![Vex stays beside the board and gives one spoken idle reminder after the persistent hint text was removed](docs/deadlock-vex-always.png)

## One character, one voice

The only character is Vex. AI_WORDIMPOSTER’s RGNM actor adapter was used as the model: the **Lab Scientist** preset builds a light-skinned woman with a blonde bob and lab coat, a fully rigged human mesh with an `idle` loop, built offline into `public/avatar/runtime/vex-avatar.js` and assembled on first load by a Web Worker. She stands on the right of the upright board in the same front-facing camera, with no table, props or cutscene room around her. The board, Vex and the whole stage live in the page’s main Three.js r188 scene.

- **Fixed identity:** one RGNM preset, one look, one name. There is no cast grid, face picker or variant selector.
- **Subtle motion only:** the `idle` clip supplies breathing, weight shifts and blinks. No dance, laugh, wave or other action choices exist in the UI.
- **Real speech, real mouth:** Piper’s played output is routed through a Web Audio `AnalyserNode`. Its RMS envelope drives `jawOpen` and light visemes. While synthesising the mouth stays closed; when audio ends it closes and the idle loop continues. This is amplitude-driven lip-sync, not phoneme-perfect lip-reading.
- **One voice:** Alba only. The old help-dialog voice selector is hidden, so the player cannot pick another speaker.
- **Graceful failure:** if the avatar worker cannot build, the board, text, microphone and Piper audio still work; only the character is absent. The RGNM runtime and assets are MIT-licensed; see `public/avatar/RGNM-LICENSE.txt`.

![A blue pin ghost dragged from the header palette onto a target hole, with the hole ringed as a valid drop](docs/deadlock-palette-selection.png)

![Hovering a scoring peg shows the whole-row summary: 1 black pin means right colour, right place; 1 white pin means right colour, wrong place](docs/deadlock-peg-tooltip.png)

## Start it

Double-click **`run.bat`** in this folder. It opens `http://127.0.0.1:8784/` when the board is ready.

![Pick a seat: Codebreaker or Codemaker](docs/deadlock-roles.png)

Keep the console window open while you play. Stop with `Ctrl+C` or close the window. Leave the page open for a moment on first load: it fetches Three.js r188 from jsDelivr, warms Piper, builds Vex’s RGNM mesh in a local Web Worker, and starts Phonon from the cached model. This takes a few seconds on first load.

On a fresh copy:

1. Copy `.env.example` to `.env` and add `POE_API_KEY` (or reuse the key from `../voice-chat/.env`). The poe key is required; without it Vex falls back to local stock taunts.
2. `run.bat` will run `setup.ps1` if `.venv\Scripts\phonon.exe` is missing. That installs Phonon into this project's own `.venv` using Python 3.10+.
3. If the microphone side fails, DEADLOCK still starts. You can type to Vex and hear her through local Piper.

Current ports: game `8784`, Phonon `8791`. Change `PORT` / `PHONON_PORT` in `.env` if needed.

## How to play

### Seat 1: Codebreaker

1. Tap **Crack her code**. Vex sets a secret five-pin code.
2. Select a pin on the active row (it gets a burnt-amber ring). Then pick one of the eight glossy colour pins in the header above the board (it gets a gold halo). With both selected, that pin takes the colour. Or drag a header colour pin directly onto a hole and drop it there. The colour stays active; **click that highlighted colour again to fill the next empty pin**. When the row is full, that extra click just deselects the colour. Filled pins can be repainted; tap a filled pin in the active colour to clear it, tap a filled pin twice with no active colour, or right-click any filled pin. There is no clear-row × button. Future rows and the answer row stay hidden until they are earned. There is no persistent hint line: after 20 idle seconds Vex gives one spoken reminder for the current step, then waits until you engage again before re-arming.
3. When all five pins are in, the **Confirm** button appears on the right side of the active row itself. Click it — it disappears and the guess is sent to scoring. Only the **earned** feedback pegs appear at the right: up to five beads, black first then white. No peg means zero. Hover any peg for a large whole-row summary (for example, “1 black pin means right colour, right place. 1 white pin means right colour, wrong place.”). Vex's reply plays in place beside the board — no camera cuts away — and the next row is already unlocked for your next guess.
4. You win by scoring five black within ten rows. If the rows run out, Vex wins and reveals the secret.

Vex receives the colours you guessed and the true score, never the secret. She will be smug after a miss and grudgingly rattled when you get close.

### Seat 2: Codemaker

1. Tap **Hide your code**. Select each pin of the active row and give it a colour from the header palette to choose your own secret (repeats welcome), then tap **Confirm** on the row.
2. Vex's opening guess appears on row 1. Count the pegs against your locked secret and enter **Black** and **White** with the − / + steppers.
3. Click **Lock score**. If the numbers do not match your actual secret, the board shakes and the short message **Wrong pegs — recount.** appears; nothing advances until the pegs are right.
4. Vex's feedback-consistent solver chooses the next row. It uses only previous guesses and pegs — it never reads `G.secret`.
5. You win if Vex runs out of ten rows without five black. Vex wins if she cracks your code.

### Scoring duplicates cleanly

Both the Codebreaker board and the Codemaker score check use the same two-pass rule:

1. **Exact matches first.** For every slot where the guess and secret have the same colour in the same position, award one **black** peg and set that pair aside. Exact-match pins leave the pool entirely — they can never also earn a white peg.
2. **Pair only the leftovers.** Take the pins still unmatched on both sides. For each colour, match guess pins to secret pins at most one-to-one; each pairing earns one **white** peg. Extra copies of a colour cannot earn extra pegs.

“Black peg” and “white peg” here mean the small score beads. The guess palette also contains black and white pins, so the score steppers call the beads **Exact** and **Wrong spot** to keep them unambiguous.

Examples:

| Secret | Guess | Result |
|---|---|---|
| `Red, Red, Red, Red, Red` | `Red, Yellow, Yellow, Yellow, Yellow` | **1 black, 0 white** — the exact Red is set aside; the remaining guess pins are Yellow and there are no unmatched Reds left to pair with them. |
| `Red, Red, Yellow, Yellow, Green` | `Yellow, Red, Green, Yellow, Blue` | **2 black, 2 white** — Red in slot 2 and Yellow in slot 4 are exact; the leftover Yellow and Green find one match each. |
| `Red, Red, Yellow, Yellow, Green` | `Red, Yellow, Yellow, Blue, Yellow` | **2 black, 1 white** — Red slot 1 and Yellow slot 3 are exact; the two remaining Yellow guess pins share only one leftover Yellow from the secret. |

White pegs are counted as a pool: the board puts black first and white after, but does not claim that white peg #1 belongs to a particular visible slot. The same rule is mirrored in the feedback-consistent solver, which counts only non-exact pins before pairing leftovers.

`mastermind-main`’s `calculateScore` uses the same contract (remove exact matches, then pair only leftovers), adapted there to four pins. DEADLOCK’s production `score()` is checked against an independent literal implementation of that two-pass rule for **all 32,768 possible secrets against 11 tricky guesses** (heavy duplicates, repeated pairs, all-distinct and all-one-colour patterns).

One visible scoring bug was fixed on the board too: empty feedback wells used to be dark glossy discs that looked like black pegs. They are now removed; a row renders exactly `black + white` raised pegs and nothing else.

### Talk to Vex

- **Press the mic once to listen; press it again to send.** It is a toggle, not a hold control, and shows only the microphone icon. While it listens, your microphone is read by local Phonon; partials appear below the icons. Pressing again tells Phonon to finalise the transcript; it is sent to Vex as table talk, then her answer is voiced with Piper.
- Those two icon controls live in the bottom-centre dock throughout play, with her caption above them. Vex stays on stage the whole time; no camera cut or room change happens while she talks. If you go idle she will speak one reminder for the next step, then stay quiet until you engage again.
- **Or type:** tap the keyboard icon beside the mic, then press Enter or ↑.
- Game events also trigger taunts: opening, every guess, every score, and the final win/loss. A new event pre-empts an older half-finished spoken line so the board doesn't fall behind.
- Vex will never reveal the secret or give a useful hint, even if asked directly. Prompt guardrails keep the secret out of the LLM request; the breaker's secret is never sent to Poe at all.
- A tiny energy gate requires real voiced audio before a push-to-talk transcript is accepted, so a silent tap or room click does not become a message.

## Voice: one fixed Alba (Piper only)

| Voice | Style | File |
|---|---|---|
| **Alba** — fixed Vex voice | British English · female | `public/voice/en_GB-alba-medium.onnx` |

Vex is fixed to Alba; there is no voice picker and no other voice is used. Piper’s Alba model is warmed during boot. Synthesis uses the vendored ONNX Runtime Web build in `public/vendor/piper/`, the Piper phonemizer WASM in `public/phonemize/`, and the voice config beside the ONNX model. Earlier builds also carried Alan, Amy and Northern assets; their files remain in `public/voice/` but are not selectable.

Speech recognition for the optional microphone is **Phonon-2.5 English** (`phonon-2.5-en`), local and CPU-only. It is only the ears; Piper is the only TTS. If you don't want the mic, set `PHONON_DISABLED=1` in `.env` and DEADLOCK serves the game with typed chat and voice output working.

### What is not in this project

- No Qwen3-TTS code, server, model, cache, virtualenv or worker.
- No GPT-SoVITS code or GPU environment.
- No TTS HTTP route. The browser synthesizes audio itself and plays it through Web Audio.
- No cloud speech or cloud TTS calls. Only text goes to Poe.

Vex's **text** generation runs on `gemma-4-31b-vercel` via Poe. That is a language model, not a speech engine: every voice in DEADLOCK is Piper. The shipped `.env` and `.env.example` both use Gemma.

## Vex

The server builds two messages for Poe on every line: a Vex persona/guardrail system prompt and a compact event fact block. Events are `start`, `player_guess`, `ai_guess`, `game_over` and `chat`. Chat keeps the last six user/assistant chat lines as context.

Persona constraints:

- witty, theatrical game-show villain; tease the move, never the person;
- one or two short spoken sentences, at most 26 words (hard cap `POE_MAX_TOKENS=70`);
- plain text, no markdown/emojis/stage directions, no "As an AI…";
- never state, confirm or hint at hidden secret colors or positions; hint requests get a joke that reveals nothing.

`lib/vex-prompt.mjs` validates the event schema and strips unknown fields before prompting. The browser does not send the secret for guesses; the codemaker's secret is included only in the final `game_over` fact so Vex can comment on the revealed code. Model output is sanitized (prefixes, quotes, markdown, brackets, emoji, length) before it reaches the page or Piper.

If Poe is unavailable, out of points or the key is missing, DEADLOCK picks a short category-appropriate stock line locally with the same voice. A small voice-note appears under the chat only when something needs attention (Poe unavailable, browser sound blocked, or voice setup failure). Trash talk is meant to be playful, PG-13 and about the board — not about the person.

## Settings

`.env` in this folder (gitignored):

| Variable | Current / default | Meaning |
|---|---|---|
| `POE_API_KEY` | copied from Alba | Required for Vex's Poe text. Never exposed in `/api/config` or the browser. |
| `POE_MODEL` | `gemma-4-31b-vercel` | Poe chat model ID. Any public Poe chat model ID can be used. |
| `POE_MAX_TOKENS` | `70` | Hard output cap, clamped 24–512. |
| `PORT` | `8784` | Game server on `127.0.0.1`. |
| `PHONON_PORT` | `8791` | Local speech WebSocket / health port. |
| `PHONON_MODEL` | `phonon-2.5-en` | Local English recognizer. |
| `PHONON_THREADS` | `8` | CPU threads for Phonon. |
| `PHONON_API_KEY` | random hex, stored in `.env` | Local WebSocket shared secret passed to the page in the same-origin config. |
| `PHONON_DISABLED` | unset | Set `1` to skip Phonon and use typed chat only. |

Restart the server after changing `.env`.

## Files

```text
mastermind-vex/
  run.bat                  double-click launcher (opens the browser)
  setup.ps1                fresh-install setup for the local Phonon ears
  server.mjs               Node static server + Phonon manager + /api/vex Poe proxy
  lib/vex-prompt.mjs       request validation, Vex prompt, output sanitizer
  package.json              npm start / npm test metadata
  .env / .env.example      private settings and template
  tests/
    core.test.mjs           scoring, duplicates, solver
    prompt.test.mjs         prompt guardrails, secret stripping, sanitizer
  docs/                     README screenshots
  public/
    index.html              import map, Three.js r188 via jsDelivr, semantic overlay
    styles.css              persistent board+Vex stage, talk dock and responsive mobile layout
    game.js                 game state, palette/drag selection, Vex queue, Piper playback, lip-sync meter
    scene.js                one upright board + close cropped Vex portrait composition, adaptive front camera, limited orbit, lights, post, avatar attach
    mastermind-core.js      pure rules and feedback-consistent solver
    piper.js                Piper ONNX/WASM loader, phonemizer, WAV synthesis
    voice-input.js          push-to-talk microphone capture + Phonon WebSocket
    favicon.svg
    avatar/runtime/         bundled RGNM single-avatar builder + Web Worker
    avatar/assets/          RGNM base, targets, proxies and textures (88 MB)
    avatar/RGNM-LICENSE.txt MIT licence for the copied RGNM runtime and assets
    voice/                  Piper voices (Alba used; older voice files unused)
    vendor/piper/           ONNX Runtime Web 1.18 + WASM SIMD binary
    phonemize/              Piper phonemizer WASM + bundled espeak data
  .venv/                    copied app-local CPU Phonon environment (large)
  .cache/fermion/           copied Phonon-2.5 English weights
```

`.env`, `.venv`, `.cache` and any future `node_modules` are gitignored. The copied Phonon environment and voice assets make the folder self-contained on this Windows PC, including after a reboot. The original `piperalbaweb-main` and `moonshineTiny-main` folders are untouched.

## Architecture and security

- The Node server binds `127.0.0.1:8784` only. It refuses non-loopback `Host` headers, foreign `Origin` headers on API calls, non-JSON POSTs and oversized bodies.
- Static files are served only from `public/`; `.env`, `.venv`, `.cache`, the server and tests are not in the web root.
- `/api/config` publishes voice metadata, whether Poe is configured, and (when enabled) the local Phonon WebSocket URL. The Poe key never appears.
- `/api/vex` is the only route that talks to Poe. It builds the system prompt server-side; the browser cannot pass a system message, arbitrary model or raw message array. Unknown fields in facts are dropped.
- CSP allows self plus the specific jsDelivr origin for Three.js r188 and only the loopback Phonon WebSocket for connections. Inline script permission is needed for the import map and the small boot watchdog.
- Piper runs entirely in the browser via ONNX Runtime WebAssembly. The generated audio goes to Web Audio, never to a server. No analytics, accounts, cookies or database.
- Conversation history lives in page memory. **Rematch** or **Switch sides** on the result screen clears game talk history; reload clears everything.

## Tested here

`npm test` runs the pure suites:

- **core:** exact-match scoring, all-wrong scoring, duplicate-color cases, invalid feedback rejected, and **eleven fixed secrets solved in 53 guesses total** with every guess valid and within ten rows. Duplicate scoring is checked against an independent two-pass reference for **all 32,768 secrets against 11 tricky guesses**. The larger randomized solver check used 250 random codes and solved all of them within eight guesses.
- **prompt:** wrong-seat events and malformed scores rejected; `facts.message` accepted for chat; unapproved fields including attempted secret/code injection are stripped; history only keeps valid user/assistant lines; Vex's persona and never-reveal guardrail present; sanitizer strips prefixes, markdown, bracket directions and emoji; win prompt explicitly asks for a gloat.

Real browser passes used Chrome (headless Playwright) against this server with Three.js r188 loaded from jsDelivr:

- **Static GitHub Pages build (latest):** the site was served from a `/deadlock/` subpath on a plain static server (all app/asset URLs relative, no Node API). Boot reached `ready` with Piper loaded, Vex avatar loaded/visible, typing form open and mic hidden; `config.static` selected the local stock-line path so no `/api/vex` request was made. Choosing Codebreaker produced the stock opening line, typed chat produced a local in-character answer, five repeated colour clicks filled the row, Confirm submitted it and revealed row 2. Piper’s phonemizer, voice model, WASM and avatar worker all loaded successfully from `/deadlock/…`; no asset request failed. (A static local preview on localhost probes `/api/config` once before falling back; on `github.io` it reads `static-config.json` directly.)
- **Stable Confirm / close Vex portrait pass (prior):** at 1440×960, with a full Blue row, Confirm sat at x 668.17, y 330, width 105.66, height 44 (centre 721,352; row anchor 720.72,352.10). Moving the mouse directly over it left the rect and computed transform byte-for-byte identical — the shared 1px button hover lift is now overridden — and clicking it still hid the button and recorded one row. Vex’s render scale became 4.297 with feet at world y −8.522: her projected feet sat at screen y≈1302 while her head was at y≈92, so the whole lower legs were below the 960px stage. After scoring, and in a synthetic run through every row count 1–10, projected feet stayed at y 1305→1133 (> 960) while head stayed at y 94→310; she remains a close portrait as the board grows. At 390×844 Confirm measured x 178–258, y 364–398, did not move on hover, stayed inside the viewport and hid after clicking. No console errors or warnings.
- **Mobile close-Vex check:** at 390×844 the Vex render factor rose from 0.56 to 1.0 and the fullscreen stage stayed scroll-free; Confirm remained on the active row and submitted correctly.
- **On-row Confirm / row-summary pass (prior):** at 1440×960, before a row was complete `#submitGuess` was hidden, its text was **Confirm**, the bottom-left HUD was `display:none`, and `#draftActions` no longer existed. With a partial draft Confirm stayed hidden. With five Blue pins Confirm became visible at 105.7×44 px, its centre at (778,278) matching the active-row anchor (778.39,277.76) to sub-pixel accuracy. After an orbit drag the button centre tracked to (787,282) against the new anchor (787.44,282.07), staying visible. Clicking Confirm hid the button immediately, recorded one scored row and revealed `visibleRows=2`; the HUD remained hidden. A second guess scoring `{black:1, white:1}` showed a hover tooltip reading “1 black pin means right colour, right place.” and “1 white pin means right colour, wrong place.” at 14 px in a 316.9×66 px box, hidden again after leaving. In Codemaker, Confirm appeared for the secret row, disappeared on click, and the score panel/HUD took over. At 390×844 Confirm appeared at 79.9×34 px inside the viewport, its centre (235,336) matching the row anchor (234.7,336.34), and hid after submitting with no scroll overflow. No console errors or warnings.
- **Repeat-fill / peg-tooltips / idle-reminder pass (prior):** at 1440×960 `#playHint` no longer exists and `#feedbackTip` starts hidden. Clicking Blue once selected it with an empty draft; clicking the already-highlighted Blue four more times filled `[3,3,3,3,3]` in order; one more click with the row full deselected the colour without changing pins. A mixed guess scoring `{black:1, white:1}` then showed a black and a white peg; hovering the black hit target showed `Exact — right colour, right place.` inside the window, hovering the white one showed `Wrong spot — right colour, wrong place.`, and moving away hid the tip. In a separate idle page, Vex’s first local reminder appeared 21.5 s after choosing a side: “Your turn. Tap a pin, then pick a colour. If you want the same colour again, click it again to fill the next empty pin.” After another 24 s of no input the caption was unchanged and that reminder had occurred exactly once. Clicking a pin re-engaged the game; 20.7 s later she gave the second one-time reminder “You have a pin selected. Pick a colour from the top.” Tapping a filled pin in the active colour cleared it, and clicking the still-active colour then refilled that empty slot. No console errors or warnings.
- **Mobile no-hint pass:** at 390×844 the fullscreen stage is still exactly 390×844 with no scroll. `#playHint` is absent; selecting Blue then clicking the highlighted Blue again auto-filled `draft[0]=3` while Blue stayed active. The Vex/talk dock ended inside the viewport (bottom 836) with no overflow or console errors.
- **Breakyard-inspired visual-quality pass (prior):** at 1440×960 the headerless fullscreen scene still filled 1440×960 with no header, no scroll and no console errors or warnings. Renderer exposure was 0.94 and bloom `[0.065, 0.4, 1.32]`; the new canvas steel wall/deck maps, cyan and amber practicals, glow pools and dust all rendered, and the stage grain pseudo-element resolved to its inline SVG noise. Orbit drag still moved within limits (distance 7.346–9.619), dragging Blue onto pin 0 gave `draft[0]=3`, click-filling finished `[3,3,0,0,4]` with **Lock it in** visible, and submit kept `shot=play`, Vex and the room visible with `visibleRows=2`, `vault=false`. All screenshot docs were refreshed from this pass.
- **Mobile visual pass:** at 390×844 the scene still filled 390×844 with no overflow. The glass palette capsule measured 341×44 at x 25–366, the Vex/talk dock ended inside the viewport (bottom 836), the uppercase hint wrapped cleanly inside the dock, Vex and the steel room stayed visible, and dragging Blue onto pin 2 gave `draft[2]=3`; no console errors.
- **Fullscreen / headerless pass (prior):** at 1440×960 there was no `<header>` and no `.topbar`, `#soundToggle`, `#helpButton` or `#newGameButton` in the DOM. The app, layout, stage and canvas all measured exactly 1440×960 from (0,0) with no page scroll, app padding 0px and a 0-radius stage. The simple room backdrop was visible (`cutsceneRoom.visible=true`, 20 backdrop children, including the paneled wall and floor), the old table set stayed hidden, and Vex was visible with `visibleRows=0` during role selection. After choosing Codebreaker, Vex stayed visible and the camera fitted board+Vex at distance 8.745; the hint and caption dock were inside the viewport. Dragging Blue onto pin 0 gave `draft[0]=3` with Vex still visible and `shot=play`. No console errors or warnings.
- **Mobile fullscreen pass:** at 390×844 the app/layout/stage/canvas again filled the whole 390×844 viewport with no scroll overflow. The palette sat at y 8–42, the talk dock at x 12–378 and bottom 836 (inside the screen), the mic button ended at y 828, and Vex plus the paneled room were visible. The shared camera framed both at distance 20.299; dragging Blue onto pin 2 gave `draft[2]=3` and Vex stayed visible. No console errors.
- **Persistent board + Vex pass (prior):** at 1440×960 `data-shot` was `play` from boot, Vex was visible from the first frame, and there were no shot changes at any point. After choosing Codebreaker, the upright board (`world.rotation.x=0`, scale 0.8) and full-body Vex shared one front-facing camera at target `(-0.303, -3.794, -6.05)`, distance 8.745, polar 1.5108; Vex was at `(1.98, -5.8, -6.3)` with the character scale ×0.80. Orbit was enabled with polar 1.271–1.751 and azimuth limits; a drag moved the camera to polar 1.383 while the target stayed fixed and the distance stayed inside its bounds. Dragging Blue onto pin 0 set `draft[0]=3`; click-filling the rest completed `[3,3,0,0,3]` with `visibleRows=1` and **Lock it in** visible. After submit, `shot` stayed `play`, Vex stayed visible, `visibleRows=2`, vault stayed hidden, the camera simply re-fitted (distance 8.841), and Vex’s spoken reaction stayed in the same board scene; after 9 s it was still `play` with Vex visible. Winning with the exact secret revealed all five vault pins at game over with Vex still visible. In Codemaker, locking the secret kept the vault hidden (`vault=false`, `avatar=true`, `visibleRows=1`, `shot=play`) while Vex’s opening line played in place. No console errors or warnings.
- **Mobile persistent pass:** at 390×844 the stage was 368×557 with the Vex panel below it (`scrollWidth=390`, `scrollHeight=844`, no overflow). Vex was visible in the stage to the right of the board and the camera framed both (distance 14.197, target `(0.027, -3.936, -6.05)`); the hint sat above the caption dock and talk icons below it fit the viewport. Dragging Blue onto pin 2 gave `draft[2]=3`; no console errors.
- **Front-camera / hidden-answer / drag-orbit pass (prior):** at 1440×960 both intro and score used a straight-on front view (`camera.x = target.x`, `up=(0,1,0)`, Vex rotation 0); score camera was centred at her x with the camera at normal eye level. Play opened at `visibleRows=1`, `vaultGroup.visible=false`, slab height 1.8, with no `#clearRow` element. The camera opened near-vertical (polar 0.06, distance 6.246) with OrbitControls enabled and bounded; a pointer drag changed the camera and clamped within the polar/zoom limits without moving the target. Dragging Blue from the header onto target hole 0 showed the ghost/valid-drop ring and filled `draft[0]=3`, leaving Blue active. Clicking pin 1 then filled it; a complete row `[3,3,0,0,3]` showed **Lock it in** with hint “Five pins set. Tap Lock it in.” while still `visibleRows=1`. After deselecting Blue, two clicks on the filled pin cleared it (no × button). After scoring, `visibleRows=2`, vault still hidden, and the score cutscene was the front view. Winning with the exact secret then set `vaultGroup.visible=true` and all five vault pins visible at game over. Codemaker kept the vault hidden while setting a secret and after locking it into play. No console errors or warnings.
- **Mobile adaptive play pass:** at 390×844 the play stage was 368×658 (aspect 0.559) and the camera refitted during the resize to distance 12.335, polar 0.06, with the palette and bottom hint entirely inside the viewport and no horizontal overflow. Dragging Blue onto pin 2 gave `draft[2]=3`; the white board was the only scene content (Vex hidden, vault hidden, `visibleRows=1`).
- **Header-palette / progressive-board pass (prior):** at 1440×960 the first play frame showed only row 1 (`visibleRows=[1]`), a 2.15-unit-tall matte-white slab and the eight-pin header palette. Clicking target pin 2 selected it (amber ring visible, draft empty); clicking the Blue palette pin filled `draft[2]=3`, cleared the target ring and left Blue selected. With Blue still selected, clicking pin 1 filled it immediately. Selecting Red with no target only highlighted Red, then clicking pin 0 gave it Red. Target selection moved between pins and toggled off on a second click. A full row showed **Lock it in** while future rows stayed hidden (`visibleRows=[1]`). After submit, the score cutscene ran and the board revealed exactly rows 1–2 (`visibleRows=[1,2]`); returning to play kept those two rows. No console errors or warnings.
- **Mobile palette pass:** at 390×844 the play stage was 368×658, the header palette fit within x=35–356 with eight 34 px buttons, and no horizontal overflow appeared. The white board was the only scene content (Vex hidden, slab height 2.15). Selecting target pin 2 then Blue gave `draft[2]=3` and left only Blue highlighted. The intro is now a visual-novel portrait of Vex against the plain paneled wall with no table, lamp, cup or board; the score cutscene uses the same Vex-only room.
- **White-board / fixed-camera pass (prior):** at 1440×960 the post-greeting `play` shot had `avatarVisible=false`, `setGroup.visible=false`, `world.visible=true`, no map on the slab (colour `f4f4f1`), Vex panel hidden and HUD hidden. The camera was exactly vertical: position `(-0.35, 8.95, -1.506)` over the same x/z target, `up = (0, 0, -1)`, and no OrbitControls object. Hover-filling `[Red, Yellow, Green, Blue, Orange]` and locking cut to the score shot with the warm Vex room visible and the white board hidden (`avatar=true`, `set=true`, `world=false`); after the line ended it returned to the play shot with no console errors.
- **Mobile white-board pass:** at 390×844 the play shot is a 368×658 stage containing only the white board (no Vex/table) with no horizontal overflow; tapping a pin opens the 258×155 colour list entirely inside the stage, and picking a colour updates the draft.
- **Cutscene camera pass (prior, shared room):** headless Chrome at 1440×960 booted the Lab Scientist avatar with no console errors or warnings. After choosing a side, the app stayed on the wide `intro` shot while Vex greeted, then eased into a clean `play` shot: camera ≈ (−0.35, 7.32, 4.00) aimed at the board (−0.35, −3.15, −1.45), with Vex hidden, caption/HUD hidden and OrbitControls enabled. After hover-filling `[Red, Yellow, Green, Blue, Orange]` and locking it, the view cut to the off-centre warm `score` close-up while Vex’s reaction was actually speaking (avatar, caption and mic visible; HUD hidden). After the spoken line ended it returned to `play`, hid Vex again and restored the board controls. The `EffectComposer → UnrealBloomPass → OutputPass` render path loaded and rendered without errors.
- **Codemaker / mobile cutscenes:** after choosing Hide your code, the greeting stayed on intro and then returned to play. Hover-filling `[Red, Red, Yellow, Yellow, Green]` and locking put Vex’s opening guess on the board; when her spoken line began, the view cut to `score`, then returned to `play` with the **Exact / Wrong spot** controls available. On the mobile pass at 390×844 there was no horizontal overflow; the play shot was the full 368×523 stage with Vex/HUD hidden, the score shot showed Vex with the HUD hidden, and it returned to play.
- **Hover-first / quiet-HUD pass (prior):** headless Chrome at 1440×960 booted the Lab Scientist RGNM avatar with no console errors or warnings. The top bar is 50 px high. The intro showed three short steps and two plain text choices, with zero old role cards; the old left cue is clipped to a 1 px screen-reader element. Hovering the first pin at (598, 447) showed the warm halo ring and opened the colour list at (611, 460), 302×179; moving into the list kept it open, and choosing Red set `draft[0] = 0` and hid both ring and list. Moving away later hid it after the courtesy delay. Hover-filling Yellow, Green, Blue and Orange reached `[0, 1, 2, 3, 4]`; only the small clear × and **Lock it in** appeared at the lower left — no cue text.
- **Scoring and Codemaker:** that guess against the random secret produced `{black: 0, white: 2}` and exactly two feedback pegs were visible (`[true, true, false, false, false]`) — no empty dark wells. In Codemaker, hover-filling `[Red, Red, Yellow, Yellow, Green]` reached **Lock it in**; after locking, the **Exact / Wrong spot** score steppers were visible and the controller read **Score Vex** with the cue element still clipped to 1 px. `mastermind-main`’s `calculateScore` contract is also checked directly against `score()` by the unit suite. No console errors or warnings remained.
- **Mic toggle with fake audio:** the microphone button is a 44×44 icon-only circle. Pressing once changed its accessible label to **Listening. Press to stop and send.** and showed a partial (“Hello.”); pressing it a second time returned it to **Start listening**, produced the player echo (“Hello Vec.” in the fake-mic run) and sent the table-talk request. No pointer hold is needed.
- **Mobile pass (earlier hover/mic):** at 390×844 there is no horizontal overflow (`scrollWidth` 390), the header is 46 px, the stage is 368×523, and the left HUD is `display:none` until a control exists. Tapping the first pin at (129, 282) opened the 239×144 colour list at (30, 309), entirely inside the stage; after picking, the clear × HUD appeared and the draft updated. Current screenshots: `docs/deadlock-roles.png`, `docs/deadlock-gameplay.png`, `docs/deadlock-palette-selection.png` and `docs/deadlock-vex-always.png`.
- **Earlier full-logic pass (before the palette/character swap):** with Three.js r188 and fake-microphone audio, the Codebreaker flow painted pins, clicked a 3D pin slot, right-click cleared a slot, scored a guess, played Piper taunts and won on row two with the secret revealed. The Codemaker flow locked a five-pin secret, rejected a wrong score, entered the true pegs each round, and Vex's valid guesses `[0,1,2,3,4] → [5,3,2,1,0] → [4,5,0,3,2] → [0,6,3,2,1] → [0,0,1,2,3]` solved it on row five. Hold-to-talk via copied Phonon transcribed *“Hello, Vex. You are all talk and no code.”*, sent it as table talk and queued Piper audio for Vex's reply. No console errors or unexpected HTTP failures.

The original voice-chat app on port 8780 and Phonon on 8790 were not modified by these tests; DEADLOCK uses 8784/8791 and its own copied Phonon environment. Vex's Poe requests in the direct model comparison succeeded with the same key from Alba; no Poe key is printed here or logged by the app.

## Troubleshooting

- **Stuck on “Setting the table…” / Three.js fails to load:** this app needs internet access to `https://cdn.jsdelivr.net/npm/three@0.188.0/`. Check the connection or a content blocker; reload. The overlay should show a waiting message after 20 seconds if the module never arrives.
- **Black screen or a WebGL error:** use a current Chrome or Edge with WebGL enabled. Hardware acceleration helps; the board falls back to software WebGL if needed.
- **Poe 401/402/429:** check `POE_API_KEY` and points at <https://poe.com/api/keys>. `POE_MODEL=gemma-4-31b-vercel` is a paid route; switch to another model in `.env` if your Poe account does not have it. Until Poe succeeds, Vex uses stock taunts and tells you in the voice note.
- **No Hold-to-talk microphone:** allow microphone permission for `127.0.0.1:8784`. If `.venv` / Phonon failed to start, set `PHONON_DISABLED=1` temporarily and type instead; watch `[phonon]` lines in the console. The 16 kHz fake-mic test requires a valid local audio device/selectable device; real headphones are recommended for echo.
- **Port already in use:** change `PORT` or `PHONON_PORT` in `.env`; don't run two copies on the same port. DEADLOCK's ports differ from Alba's.
- **Voice output missing:** check the browser tab/system volume and autoplay permission; pick a side in the intro first (a user gesture unlocks Web Audio). Sound is on by default — the old top-bar mute button was removed with the header, so there is no in-page mute control now. The first Piper voice load needs a moment in the console/boot overlay. Text banter still works.
- **Vex's replies are slow for one moment:** Poe is generating; she keeps breathing and blinking in her idle loop. A new guess/score aborts older talk so the relevant line comes first.
- **Vex takes a few seconds to appear:** the first load builds her RGNM mesh in a Web Worker from `/avatar/assets/`. The board becomes playable as soon as that finishes. A missing character does not break the board, text, microphone or Piper output.
- **An older character still appears:** reload once; the avatar builder URL is versioned so the lab-scientist build is fetched fresh. A hard reload (`Ctrl+F5`) also clears an older cached copy.
- **A wrong score message in Codemaker:** recompute black = right colour and right slot; white = right colour but wrong slot. Duplicates count once per pin. The app compares your steppers against the secret you actually locked; it does not advance on a lie.

## Credits

- **DEADLOCK** design, code and words: built for this workspace.
- **Three.js r188** (MIT) — pinned jsDelivr CDN in the import map: `three@0.188.0`.
- **Piper** voices from the [`rhasspy/piper-voices`](https://huggingface.co/rhasspy/piper-voices) collection; each voice's model card carries its own attribution/license. Piper runtime assets come from the local `piperalbaweb` project.
- **Phonon / fermion-research** 0.3.25 with the `FermionResearch/Phonon-2.5-English` model (see its model card).
- **RGNM** (MIT) — rigged avatar generation/rendering runtime and asset packs, copied into `public/avatar/`. The single-actor adapter and audio-level lip-sync idea came from the workspace’s **AI_WORDIMPOSTER** project. Its licence is at `public/avatar/RGNM-LICENSE.txt`.
- **mastermind-main** — scoring/cross-check reference: its two-pass `calculateScore` (remove exact matches, then pair leftovers) was compared directly with DEADLOCK’s five-pin scorer.
- **Zangeki Tofu (Kumao)** — the local `zangeki-tofu-scrape` mirror was the visual reference for the warm practical-lamp grade, tactile depth, restrained bloom and vignette. No Zangeki Tofu assets are copied into DEADLOCK.
- **Breakyard VR** — the local `breakyard-scrape` mirror was the visual reference for cold steel / warm amber contrast, layered industrial depth, compact dark HUD chips and clipped amber action buttons. No Breakyard assets or game code are copied into DEADLOCK; this was a visual-direction reference only.
- **Poe** for text generation only, via its OpenAI-compatible endpoint. Vex's current model is `gemma-4-31b-vercel`.

No Qwen3-TTS or GPT-SoVITS components are used in this folder. The shipped `POE_MODEL` is Gemma and every voice is Piper.
