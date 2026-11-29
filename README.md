# horn_quiz

Lightweight web quiz for practicing French horn fingerings, note reading, transposition, and related fundamentals.

## Objective
A personal, lightweight web app to help remember French horn fingerings, practice transposition, and reinforce note-reading skills.

---

## Project Structure & Design Spec

### Technical Stack & File Layout
- **Zero-build static SPA & Offline PWA:** Plain HTML, CSS, ES Modules (`<script type="module">`), and a vanilla Service Worker ([`sw.js`](./sw.js)) served directly from the repo root (`.nojekyll` disables Jekyll processing on GitHub Pages).
- **Vendored Dependencies (self-hosted, no runtime CDN calls):**
  - **VexFlow 5.0.0** (`vendor/vexflow.js`, MIT) for dynamic client-side SVG music notation (single note on a staff, G/F clefs, accidentals, and ledger lines).
  - **Local WOFF2 fonts** (`assets/fonts/`, SIL OFL 1.1) for `Instrument Serif` and `Plus Jakarta Sans`.
- **Offline & Crawler Protections:**
  - [`sw.js`](./sw.js) precaches the full app shell, vendored VexFlow, fonts, PWA icons, horn samples, and all 62 German voice clips upfront. *(Bump `CACHE_VERSION` in `sw.js` when deploying asset changes.)*
  - [`robots.txt`](./robots.txt) and `<meta name="robots">` tags discourage search engine indexing.
- **Directory Layout:**
  ```text
  horn_quiz/
  ├── index.html               # Single-page app shell (landing view + quiz views)
  ├── manifest.webmanifest     # PWA installability manifest
  ├── sw.js                    # Service Worker (eager offline precaching)
  ├── robots.txt               # Disallow crawlers
  ├── .nojekyll                # Serve static files directly on GitHub Pages
  ├── LICENSE                  # MIT License
  ├── THIRD_PARTY_LICENSES.md  # Licenses & attributions for bundled assets
  ├── assets/
  │   ├── audio/horn/          # Bundled VSCO-2 CE (CC0 1.0) French horn MP3 samples
  │   ├── audio/voice/         # Bundled German vocal note MP3 clips (Piper TTS + WORLD vocoder)
  │   └── fonts/               # Self-hosted WOFF2 fonts (SIL OFL 1.1)
  ├── css/
  │   └── styles.css           # Mobile-first, zero-scroll (100dvh) responsive layout
  ├── icons/                   # SVG & PNG PWA app icons (including maskable & Apple touch)
  ├── js/
  │   ├── app.js               # View router, shared state & Service Worker registration
  │   ├── audio.js             # Web Audio API player (VSCO-2 CE horn samples at A=442 Hz + synth fallback)
  │   ├── music.js             # Pitch-class math, transposition logic, horn fingerings, VexFlow renderer
  │   ├── quiz.js              # Unified quiz controller (Transposition, Fingering, Mixed modes)
  │   └── theme.js             # 2-stage Light/Dark theme controller (persisted + system fallback)
  ├── vendor/
  │   └── vexflow.js           # Vendored VexFlow 5.0.0
  └── README.md
  ```

### UX & Layout Principles
- **Mobile-first, zero scrolling:** Designed primarily for mobile portrait screens. Every view fits within `100dvh` (`overflow: hidden`) with large, thumb-friendly touch targets and minimal text.
- **Landing Page:** Clean title, a top-right light/dark mode toggle (2-stage, persisted to `localStorage` with `prefers-color-scheme` default), and a simple list/grid of quiz launcher buttons (extensible as new modules are added):
  1. **Transposition** (Quiz 1)
  2. **Fingering** (Quiz 2)
  3. **Mixed** (Quiz 3)
- **Audio Playback (Web Audio API):**
  - Uses the browser's native `AudioContext` to play real sampled French horn recordings (`VSCO-2 CE`, CC0 1.0) pitch-matched and tuned to **A = 442 Hz** (1.5s duration, with a brass synth fallback if offline) or selectable voices via the extensible `AUDIO_VOICES` registry (`Horn`, `Synth`, `Horn+Voice`).
  - The 62 German vocal note clips (`B1`–`F5`) used by `Horn+Voice` were generated offline with Piper TTS using the CC0 `de_DE-thorsten-high` (low/mid register) and `de_DE-kerstin-low` (high register) German voice models, then vowel-stretched and pitch-locked to **A = 442 Hz** via the WORLD vocoder (`pyworld`) and encoded as mono MP3s with FFmpeg.
  - Unlocks `AudioContext` and preloads samples on the user's first tap (e.g., launching a quiz from the landing page) to comply with mobile browser autoplay policies.
  - Includes a **Mute/Unmute** toggle in the top bar and allows tapping the staff to replay the note.

### Quiz 1: Transposition
- **Display:** Renders one random written note on a single staff using VexFlow. After answering correctly or revealing the answer, displays two side-by-side staves: the written question note (e.g., `Horn in F`) and the sounding `Concert Pitch` note.
- **Controls / Selectors (top bar):**
  - **Back** button to return to the landing page.
  - **Clef dropdown:** `Mix` (default), `Treble` (`G` clef), or `Bass` (`F` clef).
  - **Key dropdown:** Horn in `F` (default, sounds a perfect 5th lower) or Horn in `E♭` (`Es`, sounds a major 6th lower). Populated from `HORN_KEYS` for easy extensibility.
  - **Voice dropdown:** `Horn` (default, VSCO-2 CE samples) or `Synth` (brass synth). Populated from `AUDIO_VOICES` for adding more sample sets later.
  - **Mute/Unmute** toggle button for audio playback.
- **Answer Input:**
  - 12-note Northern European chromatic grid (`C`, `Cis/Des`, `D`, `Dis/Es`, `E`, `F`, `Fis/Ges`, `G`, `Gis/As`, `A`, `Ais/B`, `H`).
  - **Submit** button (displays the currently selected concert pitch).
- **Grading, Audio & Feedback:**
  - User answers in **concert pitch** (pitch class only; octave is not required).
  - **Enharmonic equivalents are accepted** as correct.
  - When unmuted, plays the **sounding concert pitch** when a new question appears and on submit (tapping the staff replays it).
  - After submitting:
    - On **Correct**: shows the concert pitch name and acceptable `B` and `F` horn fingerings, reveals both the written and concert pitch staves, and waits for the user to tap **Next** (so they can review the answer before continuing).
    - On **Wrong**: keeps the keypad unlocked so another answer can be entered immediately without clicking a Retry button, and displays **Show Answer** alongside **Submit**.

### Quiz 2: Fingering
- **Display & Top Bar:** Same VexFlow staff (expanding to written + concert pitch staves on answer reveal), Clef / Key / Voice dropdowns, audio replay, and mute toggle as Quiz 1.
- **Answer Input:**
  - 5-button, 4-column fingering plate:
    - Column 1 (2 rows): `B` (German B♭ horn side) and `F` (F horn side).
    - Columns 2–4 (1 row each): toggleable valve buttons `1`, `2`, `3` (leave all off for open `0`).
  - **Submit** button showing the selected side and valve combination (e.g., `Submit B 12`, `Submit F 0`).
- **Grading & Feedback:**
  - Accepts any standard primary or alternate `B` / `F` fingering for the sounding pitch.
  - On **Wrong**, keeps the fingering plate immediately editable and reveals **Show Answer** alongside **Submit**; displays the concert pitch name, acceptable `B` and `F` fingerings, and both written & concert pitch staves when correct or revealed.

### Quiz 3: Mixed
- **Display & Top Bar:** Same VexFlow staff (expanding to written + concert pitch staves on answer reveal), Clef / Key / Voice dropdowns, audio replay, and mute toggle, plus a `1/2` / `2/2` step badge.
- **Alternating Two-Step Flow:**
  1. **Step 1/2 (Transposition):** Displays a written note and asks for its concert pitch on the 12-note chromatic grid. After answering correctly (or revealing), shows both written and concert pitch staves until the user taps **Fingering →**, then returns to the single written note staff for Step 2/2 (without spoiling the fingerings).
  2. **Step 2/2 (Fingering):** Keeps the same written note on the staff and asks for the double horn fingering (`B` / `F` + valves `1`, `2`, `3`). After answering correctly (or revealing), shows the concert pitch, acceptable fingerings, and both written & concert pitch staves until the user taps **Next →**.
- **Immediate Retry:** Both steps allow immediately entering another answer after a wrong attempt without a Retry button.

---

# Deployment & Licensing

## Hosting (GitHub Pages)
This project is a zero-build static site served directly from the `main` branch via GitHub Pages:

- **URL:** `https://kvnknzk.github.io/horn_quiz/`
- **GitHub Settings:** **Settings -> Pages -> Build and deployment -> Deploy from a branch** -> `main` / `/ (root)`.
- Because all asset, manifest, and Service Worker paths are relative (`./`), the app works directly under the `/horn_quiz/` subpath with full offline PWA support.

## License & Credits
- Project code is licensed under the [MIT License](./LICENSE).
- Bundled third-party assets (VexFlow 5.0.0, VSCO-2 CE horn samples, Piper German voice models, Instrument Serif, and Plus Jakarta Sans) are credited with their respective licenses in [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md).
