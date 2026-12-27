# Recorded runs

One `RunEvent` per line. The `phaltan-` runs are written by `python3 scripts/make_fixtures.py`; edit that, not these
files. The `live-` runs are real calls and the `demo-` and `pune-` runs real searches, saved by `scripts/save_run.py` with only the
run ID changed.

| Run | What happens |
|---|---|
| `phaltan-net-found` | Mosquito net from a photo of a bill. One shop never answers, one refers us to Shinde Traders, one can't hear, one is busy. Shinde Traders has it for ₹1,350. |
| `phaltan-widen` | Folding walker. Nobody in Phaltan has it, the buyer agrees to try Baramati, and the second shop there has it. |
| `phaltan-declined` | Geyser element, Hindi buyer. The buyer says no to Baramati and the run ends. |

**Shops, people and calls are invented.** The streets are real (© OpenStreetMap contributors).

## Live runs, 25 Dec 2026
Real calls between our agent and the `/try` page in Chrome. **The shopkeeper is a synthetic voice reading invented lines,
not a person.** The English lines were added on 26 Dec with Mayura; a doubtful one is left out. No tone events yet.

| Run | What happens |
|---|---|
| `live-found` | Has it, for ₹1,350. The agent reads the price back. |
| `live-referral` | Doesn't have it, and names Shinde Traders. The number is read back and confirmed, then masked. |
| `live-no-answer` | Rings for 20 s. The verdict is `unknown`, not no. |

## Searches in the demo town, 26 Dec 2026
Real searches from `scripts/run_search.py`: our agent plans, calls, asks and sums up, and **the shopkeepers are simulated**
(`synthetic_shopkeeper: true` on `run.started`). Each answers from its own list in `apps/agent/reachable/demo_town/shops/`, through
the same phone line and speech models. The English lines are Mayura's, or 105B's where Mayura's was
doubtful, and are left out if both were. No tone events yet.

**`pune-budget`** is one real run of 27 Dec, kept as it happened. In calls 2 and 3 Bulbul stopped about 1 s into the AI intro; the agent
waited 1.5 s and said the whole intro again, and the shop said a word over its start that nobody wrote down. You hear that in the sound.
**`pune-budget-v1`** is the run of 26 Dec that it replaces. Its English and summary were written again afterwards from the same events
(`scripts/redo_words.py pune-budget --summary`), because one English line had lost a fact and the summary began with the dear shop.

| Run | What happens |
|---|---|
| `demo-found` | A pressure cooker, under ₹2,000. The first shop has it. |
| `demo-referral` | A mosquito net, under ₹1,500. The first shop doesn't have it and names Shinde Traders, which is on no list. They have it. |
| `demo-widen` | A folding walker, under ₹2,500. Nobody in Phaltan has it. The buyer agrees to Baramati, and a shop there has it. |
| `demo-questions` | A wheelchair in Baramati, in English. Three questions first: one answer typed, one tapped, one skipped. |
| `demo-ta-found`, `-te-`, `-kn-`, `-bn-`, `-gu-` | The first shop doesn't have it and names another, which does. In Tamil, Telugu, Kannada, Bengali and Gujarati. |

### In Pune, from Narhe
| Run | What happens |
|---|---|
| `pune-near` | A 9 watt LED bulb. The first shop, 2.2 km away, has it for ₹110. |
| `pune-referral` | A 6 foot ladder, under ₹3,000. A shop on Sinhgad Road names Ranvata Hardware in Narhe, which is on no list. They have it for ₹2,450. |
| `pune-farther` | A drill machine, under ₹3,000. Three shops nearby don't have it and one says Katraj. The buyer agrees to 5.4 km, and the first shop there has it for ₹2,650. |
| `pune-budget` | A drill machine. Two questions first: 750 watt, up to ₹3,000. The first shop has none and names Ranvata Hardware for it in its first answer; Ranvata has one for ₹4,200. That isn't counted as found: the buyer is asked about Katraj, agrees, and the first shop there has it for ₹2,650. 3 calls, 116 s. |
| `pune-budget-v1` | The same search on 26 Dec. The first shop names Ranvata first for ladders and rope, and for the drill only when asked again. 3 calls, 124 s. |
