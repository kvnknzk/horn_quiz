# horn_quiz

Lightweight web quiz for practicing French horn fingerings, note reading, transposition, and related fundamentals.

## Objective
A personal, lightweight web app to help remember French horn fingerings, practice transposition, and reinforce note-reading skills.

---

## Project Structure & Design Spec

### Technical Stack & File Layout
- **Zero-build static SPA:** Plain HTML, CSS, and ES Modules (`<script type="module">`) served directly from the repo root (matching `wrangler.jsonc` `"directory": "."`).
- **CDN Libraries:**
  - **VexFlow** (loaded via trusted CDN such as jsDelivr) for crisp, dynamic client-side SVG music notation (single note on a staff, G/F clefs, accidentals, and ledger lines).
- **Planned Directory Layout:**
  ```text
  horn_quiz/
  ├── index.html            # Single-page app shell (landing view + quiz views)
  ├── assets/
  │   └── audio/horn/       # Bundled VSCO-2 CE (CC0 1.0) French horn MP3 samples
  ├── css/
  │   └── styles.css        # Mobile-first, zero-scroll (100dvh) responsive layout
  ├── js/
  │   ├── app.js            # View router & shared state
  │   ├── audio.js          # Web Audio API player (VSCO-2 CE horn samples at A=442 Hz + synth fallback)
  │   ├── music.js          # Pitch-class math, transposition logic, VexFlow staff renderer
  │   ├── transposition.js  # Quiz 1: Transposition quiz module
  │   └── fingering.js      # Quiz 2: Fingering quiz module (future)
  ├── wrangler.jsonc        # Cloudflare Workers Static Assets config
  └── README.md
  ```

### UX & Layout Principles
- **Mobile-first, zero scrolling:** Designed primarily for mobile portrait screens (e.g., Pixel 11 Pro Chrome). Every view fits within `100dvh` (`overflow: hidden`) with large, thumb-friendly touch targets and minimal text.
- **Landing Page:** Clean title and a simple list/grid of quiz launcher buttons (extensible as new modules are added):
  1. **Transposition** (Quiz 1)
  2. **Fingering** (Quiz 2 — coming later)
- **Audio Playback (Web Audio API):**
  - Uses the browser's native `AudioContext` to play real sampled French horn recordings (`VSCO-2 CE`, CC0 1.0) pitch-matched and tuned to **A = 442 Hz** (1.5s duration, with a brass synth fallback if offline).
  - Unlocks `AudioContext` and preloads samples on the user's first tap (e.g., launching a quiz from the landing page) to comply with mobile browser autoplay policies.
  - Includes a **Mute/Unmute** toggle in the top bar and allows tapping the staff to replay the note.

### Quiz 1: Transposition
- **Display:** Renders one random note on a single staff using VexFlow.
- **Controls / Switchers (top bar):**
  - **Back** button to return to the landing page.
  - **Clef switcher:** Treble (`G` clef, default) or Bass (`F` clef).
  - **Key switcher:** Horn in `F` (default, sounds a perfect 5th lower) or Horn in `E♭` (`Es`, sounds a major 6th lower). Designed to be easily extensible for additional horn keys later.
  - **Mute/Unmute** toggle button for audio playback.
- **Answer Input:**
  - 7 note-name buttons: `A`, `B`, `C`, `D`, `E`, `F`, `G`.
  - 2 accidental toggle buttons: `♭` (flat) and `♯` (sharp) — tapping an active accidental toggles it off (natural).
  - **Submit** button (displays the currently selected concert pitch, e.g., `B♭`).
- **Grading, Audio & Feedback:**
  - User answers in **concert pitch** (pitch class only; octave is not required).
  - **Enharmonic equivalents are accepted** as correct (e.g., `C♯` and `D♭` both match).
  - When unmuted, plays the **sounding concert pitch** when a new question appears and again when the answer is revealed (tapping the staff replays it).
  - After submitting, displays **Correct** or **Wrong** along with the expected concert-pitch answer:
    - On **Correct**: briefly shows feedback and auto-advances (or allows tapping **Next** immediately).
    - On **Wrong**: shows the right answer and waits for the user to tap **Next**.

### Quiz 2: Fingering *(Planned)*
- To be designed and implemented in a future iteration.

---

# Development & Deployment Guide

## Architecture
- **Development:** Google-hosted Antigravity Remote Agents (`antigravity.google.com`)
- **Source Control:** GitHub (`kvnknzk/horn_quiz`)
- **Hosting & CDN:** Cloudflare Workers (Static Assets) https://horn-quiz.kvn-knzk.workers.dev

---

## 1. Development Workflow (Antigravity Remote Agents)
1. Open [antigravity.google.com](https://antigravity.google.com) from any desktop or mobile browser.
2. Select the Remote Project connected to `kvnknzk/horn_quiz`.
3. Prompt the agent to build, edit, or test changes and push commits to GitHub (`main` for production, or feature branches for previews).
4. *Note:* The Remote Agent sandbox is ephemeral and cannot run `wrangler deploy` directly; all deployments happen automatically via GitHub pushes.

---

## 2. Deployment Setup (Cloudflare Workers)
Cloudflare automatically deploys whenever code is pushed to GitHub.

### Required Repo File (`wrangler.jsonc` at repo root)
```jsonc
{
  "name": "horn-quiz",
  "compatibility_date": "2026-11-13",
  "assets": {
    "directory": "."
  }
}
```
*(If static files are moved into a subfolder like `public/`, update `"directory"` to `"./public"`.)*

### Cloudflare Build Settings
- **Repository:** `kvnknzk/horn_quiz`
- **Build command:** *(empty)*
- **Deploy command:** `npx wrangler deploy`
- **Preview command:** `npx wrangler deploy` (with **Enable Preview builds: Yes**)
- **Path:** `/`
- **Build variables:** *(empty)*
- **API token:** Auto-generated by Cloudflare

---

## 3. Domain, Access & Costs
- **Custom Domain:** Add under Cloudflare Worker **Settings → Domains & Routes → Add → Custom Domain**.
- **Privacy (Optional):** Enable **Cloudflare Access** (Zero Trust) to require email OTP or Google login before loading the app.
- **Monthly Cost:** **$0/month** on Cloudflare Free tiers (unlimited static bandwidth, 500 builds/month, up to 100k dynamic Worker requests/day, up to 50 Zero Trust Access users).
