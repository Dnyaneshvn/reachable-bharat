# Plan

Five days, 25–29 Dec 2026 (29 Dec is the last full day). Each day ends with a commit, an update and posts.
Tick items as they land. Anything not done by its day moves down, never silently.

## Day 1 · Thu 25 Dec: foundation
- [x] Repo, layout, product context, architecture, Sarvam notes, tone spec, hackathon rules
- [ ] Public GitHub repo + first commit (starts the streak)
- [ ] `scripts/check_sarvam.py`: one real call each to chat v2, Prism, Saaras, Bulbul v4, Mayura.
      Record results in `SARVAM.md` (open questions 1, 2 and 5)
- [ ] Voice loop in a LiveKit browser room: Saaras v4 → 105B-conversations → Bulbul v4, Hindi + Marathi
- [ ] Update → **Started**. 1–2 posts. Product feedback form

## Day 2 · Fri 26 Dec: one real call, end to end
- [ ] Call prompt and tools: disclose AI, ask for the item, price, referral, read the number back, end
- [ ] Language router: Bulbul language per sentence from script + Saaras detection
- [ ] `RunEvent` contract in `packages/run` + Python mirror + fixture test
- [ ] Prism verdict after each call (`has_item`, `reached`, `price_confidence`)
- [ ] `/try` page: the agent calls you in the browser, you play the shopkeeper
- [ ] Demo clip → update → **Building**. 5 posts

## Day 3 · Sat 27 Dec: the search, not just a call
- [ ] Orchestrator: brief → leads → call queue → verdicts → referrals → new leads
- [ ] Radius gate: proposal raised, buyer accepts or declines, nothing silent
- [ ] Live run view: map, call cards, verdict chips, proposal dialog
- [ ] Intake: Dictate (voice) and Document AI (photo of a label or bill) → brief via `sarvam-105b`
- [ ] Deploy to Vercel: the live link works. 5 posts

## Day 4 · Sun 28 Dec: human tone and languages
- [ ] Tone layer: `repair`, `brisk`, `calm_exit`, `grateful` (see `TONE.md`), with Marathi cues
- [ ] Measure Bulbul v4 pace, pitch, loudness and pause; tune; before/after recordings
- [ ] Summary: `sarvam-105b` → Mayura → Bulbul read-aloud, in the buyer's language
- [ ] 10 languages working; test each one with a short scripted call
- [ ] Replay mode with recorded runs. 5 posts
- [ ] **Real-world proof:** 3–5 real searches with real shops that agreed to be called (shops you or
      friends know). Record shops called, minutes taken, distance found vs the nearest city option.
      These numbers go in the README and the demo video

## Day 5 · Mon 29 Dec: ship
- [ ] README with setup steps, screenshots, and what was built when
- [ ] Demo video (2 min, the Phaltan story in `PRODUCT.md`)
- [ ] Final submission (Discord instructions) → **Shipped**
- [ ] Last update and posts **before ~9 PM IST**. Everything closes at midnight

## Credits budget (1,000)
Measure the cost of one 2-minute call on Day 1 and write it here. Use replay and short scripted calls for
most testing; save live calls for the demo.

## Risks
| Risk | Fallback |
|---|---|
| Tool calling on 105B v2 is unreliable | Token Factory model for the call (counts as a product), 105B for brief and summary |
| Real telephony not ready | Browser `/try` + replay is the live link; real call only in the video |
| Credits run out | Replay fixtures; scripted short calls; ask on Discord |
| Bulbul v4 latency too high | `bulbul:v3` with its measured settings |

## If time runs short, cut in this order
1. Real telephony (keep browser calls + replays)  2. Extra pages  3. Languages beyond the first 5
4. Dictate (keep only if it really carries the buyer's voice input)

**Never cut:** the end-to-end search, the consent gate, the tone layer, the ledger result, real-world proof.
