# Landing 01: the landing page tells the Pune story, and says the product is live

The site is live now: a visitor can start a real search at `/app` (the agent on LiveKit Cloud calls simulated shops).
The landing page (`/`) still tells the Phaltan story, and reads as if the site only plays recordings. Fix both.

Two other workers are in `apps/web` at the same time: the frontend worker on `/app` (`views/app/`, the place picker), and
the backend worker in `apps/agent`. Stay out of `views/app/` and `apps/agent/`. You'll share `lib/i18n/*.json`: add your
keys as one block, and read the file again right before each edit so you never overwrite their changes.

## Rules
- Work in `apps/web`. Don't commit or push.
- Only recordings that already exist (`fixtures/runs/`, `public/voices/`). No new runs and no Sarvam credits.
- Never fabricate or edit call audio. The labels "The shopkeepers are simulated. The agent is real." (or the page's
  existing equivalent) stay wherever calls play.
- Buyer location: Narhe, Pune, a public chowk. Never "my area" or "near me". Spell shops and places as in the town data
  (`apps/agent/reachable/demo_town/shops/`): Ranvata, Narhe, Katraj, Dongarmatha.
- Every new string in `en.json`, `mr.json` and `hi.json`.

## Part A: Pune first (do this now)
1. **The hero's two stories become Pune's.** `app/page.tsx` loads `phaltan-net-found` (found nearby) and `phaltan-widen`
   (goes farther, to Baramati). Use `pune-near` and `pune-budget` instead: `pune-budget` is the main one (a referral, a
   shop over budget, the buyer agrees to try farther, found in Katraj for ₹2,650). The camera goes to Narhe and then to
   Katraj, on the Pune map we already have (`public/map/pune.json`, `pune-web.json`), the way it goes to Baramati now.
2. **Every Phaltan line on the landing page becomes Pune's** where it's the example: `how.near.text`, `ask.nomap`,
   `ask.plays`, the example asks in the hero. Check each sentence against the run it describes (`fixtures/runs/*.jsonl`):
   item, prices, distances, shop names.
3. **Phaltan stays as a second town**, not deleted: where the page lists searches or towns, Pune comes first and Phaltan
   after it. Two real towns is a strength.
4. **Say it's live.** The hero's main button: **"Try a live search"** → `/app`. The second: **"Hear a real search"** →
   `/replay/pune-budget`. Remove or reword any sentence that says the site only plays saved searches. Keep `price.planned`
   as it is: pricing still isn't live.
5. **Languages:** where the page names languages, say "8 Indian languages", the tested count, and link the word to
   `docs/LANGUAGES.md` on GitHub if the page links out anywhere already. Not "20+".

Then stop and report (below), with screenshots. I'll review and push Part A on its own.

## Part B: any place in India (only after I tell you)
This waits until the place picker from `prompts/frontend-09-anywhere.md` is on the live site. Don't start it before.
- One line in the hero under the ask: "Search from any place in India." It links to `/app`.
- One short section, or a line in "How it runs": the two modes on `/app`. **Demo**: simulated shops around your place, and
  a real call. **Real shops**: the real shops from OpenStreetMap; next, Reachable will phone them through Sarvam Voice
  Agents.

## Check it
- Typecheck, all tests and `next build` pass.
- Screenshots of the landing page, desktop and phone-sized, in English and Marathi, in `design/review/landing-pune/`.
- Play both hero stories once end to end in a browser, with sound, and check the camera reaches Katraj.

## Report
- every string you changed, before → after;
- the screenshots;
- which run each sentence was checked against;
- test counts and the build result.
