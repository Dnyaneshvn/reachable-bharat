# README review notes

## Numbers in the README and artwork

| Number | Where to check it |
| --- | --- |
| 30 s teaser | [Teaser storyboard](../../demo/teaser/STORYBOARD-v2.md), checked render. The X post ID and all badge URLs come from the original README at `344b26d`. |
| 9 products | Original README badge. [Launch list](../../demo/launch/BUILT-WITH.md) and [handoff](../../notes/HANDOFF.md) give 5 in the search and 4 built, being wired in. The future products are excluded. |
| Saaras v4, Bulbul v4 Flash, 105B and its Conversations variant | [Model settings](../../.env.example) and [verified models](../SARVAM.md). These are names and versions. |
| 750 W, ₹3,000, ₹4,200, 5.4 km, 2 more calls, 13 mm, ₹2,650, 3 in stock | [Pune event log](../../fixtures/runs/pune-budget.jsonl). See the brief, widening proposal, final shop turn and verdict. The 2 calls were proposed. The first one found the drill. The GIF also shows the actual run’s timestamps, shop distances, prices and confidence. |
| 29 s, call 3 | [Pune event log](../../fixtures/runs/pune-budget.jsonl), final `call.ended`. [Audio index](../../apps/web/public/voices/pune-budget/cues.json) identifies the recording. |
| ₹1,350 heard as ₹1,300, 8 languages | [Language tests](../LANGUAGES.md), Kannada and the scripted LiveKit calls. |
| 2 s without a first word | [Token Factory timeout](../../apps/agent/reachable/tokenfactory.py) and [forced failures](../../notes/HANDOFF.md#1-token-factory). |
| 1.52 s, median of 8 finished lines | [Marathi pause experiment](../SARVAM.md#a-shopkeeper-who-stops-to-think-2026-12-26), after the fix. |
| ₹1.29 per call, ₹0.68 agent and ₹0.61 shop, 17 calls, 32 s mean | [Demo town usage](../SARVAM.md#in-a-search-of-the-demo-town-measured-2026-12-26). This earlier sample predates English captions. |
| 26 Dec 2026, 9/11 → 2/10, 4 calls before and 4 after | [Pause trials](../SARVAM.md#a-shopkeeper-who-stops-to-think-2026-12-26). The denominators count pauses. |
| 24/24, 3 prices in 8 languages | [Price tests](../SARVAM.md#a-wrong-no-and-a-budget-the-shops-were-told-2026-12-26). Bulbul read the prices in words and Saaras transcribed them. |
| 32/32, 29 identified locally | [Language detection](../../notes/HANDOFF.md#2-language-detection). The remaining replies went to text language identification. |
| 34/34, 17 errors and 17 stalls | [Backup trials](../../notes/HANDOFF.md#1-token-factory). The two groups each passed 17/17. |
| 17/32 → 28/32, 179 lines, 9 of 147 good lines rejected | [English omission tests](../SARVAM.md#an-english-line-that-leaves-something-out). The same lines were used for tuning. |
| 3 calls, 124 s, ₹5.56, ₹3.56 agent and ₹2.00 shops | [Recorded run](../../fixtures/runs/README.md#in-pune-from-narhe) and [replacement run cost](../SARVAM.md#a-wrong-no-and-a-budget-the-shops-were-told-2026-12-26). |
| 24 hours for live runs, 8 days for photos at Sarvam | [Retention notes](../API.md#what-is-kept), [store](../../apps/agent/reachable/store.py) and [photo tests](../SARVAM.md). The browser has [separate local history](../../apps/web/lib/app/searches.ts). |
| Node.js 24, Python 3.12, ports 3000 and 8000 | [Root package](../../package.json), [agent project](../../apps/agent/pyproject.toml) and [API basics](../API.md#basics). |
| 25 Dec 2026 start, 25–30 Dec 2026 hackathon | Original README, [decision log](../../notes/LOG.md) and [hackathon dates](../HACKATHON.md#dates-ist). |
| © 2026, PolyForm Noncommercial 1.0.0 | [License](../../LICENSE.md). |

## Files and checks

- [README](../../README.md) and this source list. The original badges, build history and license are retained.
- [Demo GIF](demo.gif) from `design/review/film-budget-16x9.mp4`. The local source film is ignored by Git. The cut uses an ffmpeg palette. ffprobe reports 10.000000 s, 960 × 540, 7,414,767 bytes. The duration and width follow the worker brief.
- [Wordmark, dark](wordmark-dark.svg) and [light](wordmark-light.svg), [flow, dark](flow-dark.svg) and [light](flow-light.svg), [architecture, dark](architecture-dark.svg) and [light](architecture-light.svg). The type is outlined from [Newsreader and IBM Plex Mono](../../apps/web/public/fonts). The shops use the eight-fold construction in the [design notes](../DESIGN.md).
- [Six PNG previews](preview/) rendered with headless Chrome. The local Markdown preview uses a GitHub-style layout. It is an approximation of GitHub’s renderer.
- The public root, workspace and Pune replay returned HTML successfully. The health endpoint returned an HTML error. The public final-call audio matched the saved file. X returned a page, but video playback there was not checked.
- The demo uses real models with simulated shops. No paid calls, real-shop tests, cloud deployments or fresh installs were run for this review. The model version was checked against the repository. No claim about a newer release is needed.
