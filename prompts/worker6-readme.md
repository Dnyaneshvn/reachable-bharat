# Worker 6: a world-class README, with diagrams drawn from scratch

You're a sixth worker on Reachable (`~/Desktop/reachable-bharat`): a voice agent that phones local shops for
you, in the shopkeeper's language. It asks only what's missing, calls shops one by one, follows referrals,
keeps to the buyer's budget, and asks before searching farther. It's for the Sarvam Year-End Hackathon, and the
README is what reviewers and judges read first. Other workers are working in this folder right now.

Read first: `README.md`, `docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/ARCHITECTURE.md`, `docs/SARVAM.md`,
`docs/LANGUAGES.md`, `docs/BUSINESS.md`, `docs/DEPLOY.md`, `docs/COWORK.md`, `notes/HANDOFF.md`,
`fixtures/runs/pune-budget.jsonl`, `demo/launch/BUILT-WITH.md`.

## Rules
- Edit only `README.md`. Create new files only in `docs/readme/`. Don't touch `apps/`, `packages/`, `demo/` or
  other docs. Don't commit; the owner reviews and commits.
- **Every number comes from a file in the repo** (run files, HANDOFF.md, the docs). Never from memory, never
  rounded into something nicer. List each number and its source file in your report.
- **Nothing planned is shown as working.** Voice Agents and Cowork appear only under "Next".
- Plain, short sentences in the project's voice (`docs/TONE.md` if present). No hype words ("revolutionary",
  "seamless", "cutting-edge", "game-changer"), no emoji, no "Introducing".
- Keep the existing badges, the License section and the "What was built when" section (you may move them).
- No AI attribution anywhere.

## Structure, top to bottom
1. **Hero:** the wordmark "reachable" as an SVG (light and dark), one line under it ("Reachable phones local
   shops for you, in their language."), then the badges.
2. **A 10-second GIF** of the budget search: ask → calls → found ₹2,650. Make it from
   `design/review/film-budget-16x9.mp4` with ffmpeg (palette method, about 960 px wide, under 8 MB,
   `docs/readme/demo.gif`). Link it to the live demo replay. Under it: links to the live app, the demo replay
   and the teaser.
3. **What it does:** three short lines. Then **Try it:** the live link and `/replay/pune-budget`.
4. **The flow diagram:** Ask → Questions → Plan → Call → Listen → Result. Each step names its Sarvam products:
   Ask (Dictate, Document AI), Questions (105B), Plan (Prism, 105B), Call (Saaras, Bulbul, 105B, Token Factory as
   backup, Voice Agents next), Listen (Mayura, Prism check), Result (Prism, Mayura). Cowork sits outside the loop
   as "repeat searches, next".
5. **Built on Sarvam:** every product with its job and a status: *in every search*, *built, being wired in*, or
   *next*. Take the status from `demo/launch/BUILT-WITH.md` and the README; ask me if they disagree.
6. **Voice and languages:** a short highlight on Bulbul (Sarvam's latest TTS model; confirm the exact model and
   version in `docs/SARVAM.md` and `.env.example`) and multilingual calls: a different voice for each shop,
   prices spoken in words, shopkeepers switching languages mid-sentence, the 8 languages tested in real calls
   (from `docs/LANGUAGES.md`).
7. **The architecture diagram:** browser → Next.js on Vercel → FastAPI → LiveKit agent on Fly.io (Mumbai) →
   Sarvam APIs, with Supabase for runs and events. Mark what's deployed today and what isn't (check
   `docs/DEPLOY.md` and the live site: `/api/health` isn't public yet).
8. **One call, step by step:** the pipeline inside a call: shopkeeper speech → Saaras (streaming) → 105B →
   Bulbul → back on the call; Prism after the call; Token Factory takes over if 105B fails or is silent for 2 s.
   Add the measured reply time and the cost of one call, with sources.
9. **Measured:** a short table of today's results (pause fix 9/11 → 2/10, prices 24/24, language 32/32, backup
   34/34, English check 28/32 from 17/32, cost per search). Each row says how it was measured.
10. **Honest by design:** the demo town of simulated shops, the agent saying it's an AI first, no real shop
    called without consent, what is stored and for how long (photos 8 days at Sarvam, audio of visitors never).
11. **Next:** Voice Agents (real phone calls; waiting on KYC) and Cowork (repeat searches on a schedule; waiting
    on the deploy), each with what's already done.
12. **Run it locally,** the repo layout, the license.

## The diagrams (from scratch, no Mermaid, no template look)
- SVG, drawn by hand in code, in `docs/readme/`: `flow-dark.svg`, `flow-light.svg`, `architecture-dark.svg`,
  `architecture-light.svg`, `wordmark-dark.svg`, `wordmark-light.svg`.
- Our design language from `docs/DESIGN.md`: night ink background `#14110E` (dark) or warm paper (light),
  inks `#ECE4D6` / `#B9AE9C` / `#8F8576`, sodium amber `#F2A33A` for calls, green `#7FC48A` only for "found".
  Thin lines, the eight-fold line mark for shops, generous space.
- Type: Newsreader and IBM Plex Mono from `apps/web/public/fonts/`. GitHub shows SVGs as images, which can't load
  outside fonts: either embed a subset of each font as base64 inside the SVG, or turn the text into outlines.
  Keep a plain-text alt description on every image.
- Show each pair with `<picture>` and `prefers-color-scheme`, so it matches GitHub's light or dark theme.
- Readable on a phone: no text smaller than about 14 px at GitHub's 830 px content width.
- Render each SVG to PNG with headless Chrome and look at it before reporting. ffmpeg here has no drawtext.

## Report
The new README (check it in a local Markdown preview; don't push), the diagrams as PNG previews
in `docs/readme/preview/`, the list of every number with its source, anything you couldn't verify, and the files
you created. Then stop for my review.
