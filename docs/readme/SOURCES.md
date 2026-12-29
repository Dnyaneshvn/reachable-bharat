# README review notes

## Numbers in the README and artwork

| Number | Where to check it |
| --- | --- |
| 30 s teaser | [Teaser storyboard](../../demo/teaser/STORYBOARD-v2.md), checked render. The X post ID and all badge URLs come from the original README at `344b26d`. |
| 11 products | [Judges’ product map](../../apps/web/views/JudgeGuide.tsx), [Sarvam API notes](../SARVAM.md), [Cowork setup and tests](../COWORK.md), and the Content Studio demos described in the [handoff](../../notes/HANDOFF.md). Cowork’s scheduled flow has offline validation. |
| Saaras v4, Bulbul v4 Flash, 105B and its Conversations variant | [Model settings](../../.env.example) and [verified models](../SARVAM.md). These are names and versions. |
| 750 W, ₹3,000, ₹4,200, 5.4 km, 2 more calls, 13 mm, ₹2,650, 3 in stock | [Pune event log](../../fixtures/runs/pune-budget.jsonl). See the brief, widening proposal, final shop turn and verdict. The first of the two proposed calls found the drill. |
| Real Bengaluru search for a 750 W drill | The owner’s [search](../../apps/web/public/judges/bengaluru-search.webp), [shop selection](../../apps/web/public/judges/bengaluru-review.webp), [dial](../../apps/web/public/judges/bengaluru-call.webp), and [widening proposal](../../apps/web/public/judges/bengaluru-result.webp) captures used in the judges’ guide. The shop didn’t pick up. |
| 29 s, call 3 | [Pune event log](../../fixtures/runs/pune-budget.jsonl), final `call.ended`. [Audio index](../../apps/web/public/voices/pune-budget/cues.json) identifies the recording. |
| ₹1,350 heard as ₹1,300, 11 available call languages | [Language tests](../LANGUAGES.md) cover the Kannada price, eight scripted LiveKit call tests, and three later searches with simulated shops. [Browser call options](../../apps/web/lib/speaks/call-languages.ts) list all 11. |
| 2 s without a first word | [Token Factory timeout](../../apps/agent/reachable/tokenfactory.py) and [forced failures](../../notes/HANDOFF.md#1-token-factory). |
| 1.52 s, median of 8 finished lines | [Marathi pause experiment](../SARVAM.md#a-shopkeeper-who-stops-to-think-2026-12-26), after the fix. |
| ₹1.29 per call, ₹0.68 agent and ₹0.61 shop, 17 calls, 32 s mean | [Demo town usage](../SARVAM.md#in-a-search-of-the-demo-town-measured-2026-12-26). This earlier sample predates English captions. |
| 26 Dec 2026, 9/11 → 2/10, 4 calls before and 4 after | [Pause trials](../SARVAM.md#a-shopkeeper-who-stops-to-think-2026-12-26). The denominators count pauses. |
| 24/24, 3 prices in 8 languages | [Price tests](../SARVAM.md#a-wrong-no-and-a-budget-the-shops-were-told-2026-12-26). Bulbul read the prices in words and Saaras transcribed them. |
| 32/32, 29 identified locally | [Language detection](../../notes/HANDOFF.md#2-language-detection). The remaining replies went to text language identification. |
| 34/34, 17 errors and 17 stalls | [Backup trials](../../notes/HANDOFF.md#1-token-factory). The two groups each passed 17/17. |
| 17/32 → 28/32, 179 lines, 9 of 147 good lines rejected | [English omission tests](../SARVAM.md#an-english-line-that-leaves-something-out). The same lines were used for tuning. |
| 3 calls, 124 s, ₹5.56, ₹3.56 agent and ₹2.00 shops | [Recorded run](../../fixtures/runs/README.md#in-pune-from-narhe) and [replacement run cost](../SARVAM.md#a-wrong-no-and-a-budget-the-shops-were-told-2026-12-26). |
| 24 hours for LiveKit runs, 7 days for private phone results, 8 days for photos at Sarvam | [Retention notes](../API.md#what-is-kept), [phone search API](../API.md#start-and-follow-a-search), and [photo tests](../SARVAM.md). The browser has [separate local history](../../apps/web/lib/app/searches.ts). |
| Node.js 24, Python 3.12, ports 3000 and 8000 | [Root package](../../package.json), [agent project](../../apps/agent/pyproject.toml) and [API basics](../API.md#basics). |
| 25 Dec 2026 start, 25–30 Dec 2026 hackathon | Original README, [decision log](../../notes/LOG.md) and [hackathon dates](../HACKATHON.md#dates-ist). |
| © 2026, PolyForm Noncommercial 1.0.0 | [License](../../LICENSE.md). |

## Files and checks

- [README](../../README.md) opens with the judges’ guide and the [current search screenshot](app.jpg).
- [Walkthrough GIF](demo.gif) uses the four Bengaluru captures above. Each step stays visible for 5–8 seconds. `ffprobe` reports 26 seconds at 960 × 624.
- [Wordmark, dark](wordmark-dark.svg) and [light](wordmark-light.svg), [flow, dark](flow-dark.svg) and [light](flow-light.svg), [architecture, dark](architecture-dark.svg) and [light](architecture-light.svg). The type is outlined from [Newsreader and IBM Plex Mono](../../apps/web/public/fonts). The shops use the eight-fold construction in the [design notes](../DESIGN.md).
- [Six PNG previews](preview/) rendered with headless Chrome. The local Markdown preview uses a GitHub-style layout. It is an approximation of GitHub’s renderer.
- The public guide and its five Bengaluru images were verified when the guide shipped. The README preview was checked locally in both themes and at a phone width. The Pune replay uses real models with simulated shops. The Bengaluru walkthrough uses screenshots from a real dial.
