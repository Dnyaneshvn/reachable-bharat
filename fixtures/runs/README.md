# Recorded runs

One `RunEvent` per line. The `phaltan-` runs are written by `python3 scripts/make_fixtures.py`; edit that, not these
files. The `live-` runs are real calls and the `demo-` runs real searches, saved by `scripts/save_run.py` with only the
run ID changed.

| Run | What happens |
|---|---|
| `phaltan-net-found` | Mosquito net from a photo of a bill. One shop never answers, one refers us to Shinde Traders, one can't hear, one is busy. Shinde Traders has it for ₹1,350. |
| `phaltan-widen` | Folding walker. Nobody in Phaltan has it, the buyer agrees to try Baramati, and the second shop there has it. |
| `phaltan-declined` | Geyser element, Hindi buyer. The buyer says no to Baramati and the run ends. |

**Shops, people and calls are invented.** The streets are real (© OpenStreetMap contributors).

## Live runs, 25 Dec 2026
Real calls between our agent and the `/try` page in Chrome. **The shopkeeper is a synthetic voice reading invented lines,
not a person.** There are no English glosses and no tone events yet.

| Run | What happens |
|---|---|
| `live-found` | Has it, for ₹1,350. The agent reads the price back. |
| `live-referral` | Doesn't have it, and names Shinde Traders. The number is read back and confirmed, then masked. |
| `live-no-answer` | Rings for 20 s. The verdict is `unknown`, not no. |

## Searches in the demo town, 26 Dec 2026
Real searches from `scripts/run_search.py`: our agent plans, calls, asks and sums up, and **the shopkeepers are simulated**
(`synthetic_shopkeeper: true` on `run.started`). Each answers from its own list in `apps/agent/reachable/demo_town/shops/`, through
the same phone line and speech models. No English glosses and no tone events yet.

| Run | What happens |
|---|---|
| `demo-found` | A pressure cooker, under ₹2,000. The first shop has it. |
| `demo-referral` | A mosquito net, under ₹1,500. The first shop doesn't have it and names Shinde Traders, which is on no list. They have it. |
| `demo-widen` | A folding walker, under ₹2,500. Nobody in Phaltan has it. The buyer agrees to Baramati, and a shop there has it. |
