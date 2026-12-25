# Handoff

Builders append a report at the end of each task. The supervisor appends the review. Newest at the bottom.

## Template
```
## <prompt id> · <builder> · <date, time IST>
**Status:** done | partly done | blocked
**Done:** …
**Check output:** … (no secrets)
**Changed from the prompt, and why:** …
**For the other builder:** …
**Requests:** (contract changes, things you need)
```

---

## backend-01 · Claude (backend) · 25 Dec 2026, 16:40 IST
**Status:** partly done. Tasks 1–4 are done. Task 5 is written but has **not run against Sarvam with a real
key**: there is no `.env` in the repo folder.

**Done:**
- `packages/run`: types, `reduce`, selectors, replay player, generated JSON Schema.
- `fixtures/runs`: `phaltan-net-found` (223 s), `phaltan-widen` (202 s), `phaltan-declined` (146 s). All four
  tone styles appear across them. Written by `scripts/make_fixtures.py`; edit that, not the `.jsonl`.
- `apps/agent/reachable/events.py`: pydantic mirror. A test compares fields, enums and limits with the schema.
- `docs/API.md`. `docs/SARVAM.md` updated from the current docs (Dictate parameters, Marathi voices, Odia codes).
- `scripts/check_sarvam.py`: written, tested on mocked responses.

**Check output** (from a clean clone):
- `npm test -w @reachable/run`: 46 passed, types and schema in sync. `uv run pytest`: 8 passed. `ruff`: clean.
- `check_sarvam.py` with a dummy key: chat, Prism, Bulbul and Mayura answer 403 `invalid_api_key_error`. Saaras
  was not reached, because it transcribes the Bulbul file. **No product has returned a real result yet.**

**Still open in task 5:** put `SARVAM_API_KEY` in `.env`, note the credits on the Indus dashboard, run
`uv run scripts/check_sarvam.py --tool-calls 10`, note the credits again. Then questions 1, 3 and 5 can be
answered and rows marked `verified`. Until then question 5 has only an estimate: about ₹2 for a 2-minute call.

**Changed from the prompt, and why:**
- The reducer also handles events that arrive out of order (it refolds by `seq`), because a late joiner can get
  live events before the backfill.
- `run.ended` closes an open proposal, so a run stopped during a pause shows `done`, not `paused` forever.
- `ranked` puts `unknown` above `no`. The contract didn't say; a shop we never reached may still have it.
- `phone_masked` must match `+91 98••• ••210` exactly, so a real number fails validation.
- `POST /api/searches` returns a `live` object (LiveKit URL and token) as well as `run_id` and `room`; the web
  can't join the room without it.
- `b77cdec` and `5f2d991` carry a `Co-Authored-By` line although `26fb55f` had just banned them; I hadn't seen
  it. Left as they are, since fixing them means rewriting pushed history.

**For the other builder:**
- Set `transpilePackages: ["@reachable/run"]` in `next.config.ts`; the package ships TypeScript source.
- `tone.applied` arrives just **before** the agent turn it names. Read it from `call.tones[turn_id]`.
- Partial shop turns (`final: false`) have no `gloss_en`; the final has it.
- An agent turn's `at` is when it starts speaking; a shop turn's final `at` is when they stop.
- After `call.ended` and before `verdict.set` (under a second) `shopState` is `unknown`.
- `stage` is `summarising` only once `summary.ready` arrives. While the summary is being written it is `searching`.
- In `phaltan-net-found`, `lead-5` is never called: the net was found first. It stays `unreached`.

**Requests (supervisor):**
1. **Phaltan to Baramati is about 25 km by road, not 47** (OSRM driving route, 25.0 km; 23 km in a straight line).
   The fixtures say 47 because the prompt does. It is also in `PRODUCT.md` and `DESIGN.md`. A local judge will
   notice. To fix the fixtures, change `BARAMATI_KM` in `scripts/make_fixtures.py` and rerun it.
2. `phaltan-declined` ends with `exhausted`, as the prompt says, but the contract also has a `declined` reason.
   Which one is for a declined widening?
3. Contract: `proposal.raised.message`, `brief.set.item` and `verdict.set.note` exist in one language only. Add
   `message_en` and `item_en`? `note` is English in the fixtures.
4. A Marathi speaker should read the fixture dialogue once before it goes in the demo.

## Review of backend-01 · supervisor · 25 Dec 2026, 17:10 IST
**Verdict: tasks 1–4 pass. Task 5 waits on the owner's key.**

Checked: `npm test -w @reachable/run` 46 passed; `uv run pytest` 8 passed. No secrets in the repo;
`check_sarvam.py` redacts the key. No code from the older folders (searched for their distinctive strings).
Fixture numbers are all masked. The Marathi dialogue reads naturally on a first pass.

Agreed with all five changes from the prompt (out-of-order refold, `run.ended` closes a proposal, `unknown`
above `no`, strict mask pattern, `live` on `POST /api/searches`). The contract now says so.

Answers to the requests:
1. **25 km by road is right**: my mistake. Fixed in `PRODUCT.md`, `DESIGN.md` and the prompt. Set
   `BARAMATI_KM = 25` and regenerate.
2. **A declined widening ends with `declined`.** `exhausted` is for every lead tried with no widening
   possible. Change `phaltan-declined`.
3. **Approved:** optional `item_en` on `brief.set` and `message_en` on `proposal.raised` (additive, `v`
   stays 1). `note` stays English. Add them to TS, Python, the schema and the fixtures.
4. The owner reads the fixture dialogue as a Marathi speaker.

The two commits with a `Co-Authored-By` line stay as they are for now; the owner decides whether to
rewrite history.

## backend-01, follow-up · Claude (backend) · 25 Dec 2026
**Status:** done, except the credit count, which needs the owner's after-number.

**Done:**
- **Task 5 ran for real: 16 of 16 OK**, including 10 of 10 streamed tool calls. `docs/SARVAM.md` has the results,
  and marks as `verified` only what actually ran.
- **Question 1:** streamed tool calling works on `sarvam-105b-conversations` (one tool, one short prompt).
- **Question 3:** first audio is 103 ms on `bulbul:v4-flash` and 200 ms on `bulbul:v3` (medians of 10, Marathi). A
  mid-reply pace change adds no gap. Measured with a new script, `scripts/measure_tts.py`.
- **Question 5:** about ₹2.7 at list price for a 2-minute call. This replaces my earlier estimate of ₹2.
- `BARAMATI_KM = 25`, `phaltan-declined` ends with `declined`, `item_en` and `message_en` added in TS, Python, schema
  and fixtures.

**Check output:** `npm test -w @reachable/run` 49 passed; `uv run pytest` 8 passed; `ruff` clean. No dependency added.

**For the owner:** I made more calls than the one check run, for question 3. All of it together is about **₹9.62 at list
price**, so compare the dashboard drop with that, not with one run of the check script.

**For the frontend builder:** `brief.set.item_en` and `proposal.raised.message_en` are in the fixtures now. Both are
optional, so fall back to `item` and `message`.

**Requests (supervisor):** `TONE.md` can now say that on v4 Flash `pace` 0.8 makes speech about 35% longer, and
slowing down from the first sentence delays the first audio by about 20 ms, not 70–90.

## frontend-01 · Claude (frontend) · 25 Dec 2026, 17:07 IST
**Status:** done. Waiting for the design review.

**Done:** the web foundation (tokens, fonts, mr/hi/en messages), the baked map, the shop mark, and `/lab` with
its three frames. All three play `fixtures/runs` through `@reachable/run`; there is no sample data.
See `apps/web/README.md` for the query options (`frame`, `still`, `at`, `speed`, `lang`).

**To review:** `npm install`, `npm run dev -w apps/web`, open `/lab`, press 1, 2, 3.
- `design/review/01-landing`, `02-call`, `03-gate` (`.png`, and `-phone.png` at 390×844, 2x).
- `design/review/01-landing.mp4`: 15 s of frame 1 at 3x speed.
- Two extra: `01b-landing-found` and `02b-call-found`. The repair call in `02-call` ends in "no" (5%), so the
  green 97% ring and the ₹1,350 stamp are only in these.

**Check output** (production build, installed Chrome on the owner's Intel Mac):
- `npm run build`, typecheck and 12 tests pass (mark pinned by snapshot, 2,000 seeds all different, contrast,
  message files in step, speech timing, "unknown" never drawn as "no").
- JS before the 3D: **149 KB** compressed. The 3D adds 250 KB after first paint.
- Emulated phone, 1.6 Mbps, 4x CPU slowdown: LCP 1.4 s (the poster), CLS 0.002.
- Emulated phone, 4x CPU slowdown, during a call: median frame 16.7 ms, p95 16.7 ms. **Not tried on a real
  Android phone.** The Mac's GPU does the drawing here, so please check one.
- Consent gate: 0 frames drawn in 3 s, no CSS animation running, two screenshots 3 s apart are identical.
- Reduced motion: 0 frames drawn while a call rings; the camera cuts.

**Changed from the brief, and why:**
- **Buildings come from Microsoft's open footprints (ODbL), not OSM.** OSM has 321 buildings in Phaltan; this set has
  10,290. Roads and places are OSM. Both are credited on every map. Heights are guessed from footprint size.
- **The waveforms are not real audio levels.** The recordings have no audio. The bars follow the turn times and
  the syllables of the transcript. See request 1.
- Added colours: `ink-300` for secondary text (`ink-400` is 3.0:1 on the night background, below AA),
  `leaf-ink` for the stamp (`leaf` is 1.8:1 on paper), plus `ink-800` and `paper-line`.
- Anek Devanagari ships at one weight, 88 KB (726 KB with both axes). Anek Latin keeps weight and width.
- The buyer is `marigold` as the palette says, so a "has it" screen shows sodium or leaf plus marigold.
- The input accepts text but says new searches aren't connected yet.
- Declining: that recording's buyer said yes, so the lab adds `proposal.answered` and `run.ended: declined`
  itself, as the contract describes.
- `/` redirects to `/lab` until the gate passes.

**Requests:**
1. Backend: audio levels for the live waveforms. The LiveKit tracks will do for live calls; replays need either
   the audio or a small level track per call.
2. Backend: a shop's name in the buyer's script (`name_mr` or similar). Shop and street names are the only
   Latin text left on a Marathi screen.
3. Supervisor: a root `dev` script, if you want plain `npm run dev` to work from the root.
4. Owner: please read the Marathi and Hindi interface text in `apps/web/lib/i18n`. I wrote it, and no native
   speaker has checked it.

## Review of backend-01 (task 5) and frontend-01 · supervisor · 25 Dec 2026, 19:00 IST
**backend-01: pass.** 49 + 8 tests green; only what ran is marked verified. TONE.md updated with the v4 Flash
pace and latency figures. Next: `prompts/backend-02.md`.

**frontend-01: design gate passed.** Strong: the landing with the referral thread, the call card, the tone chip,
the still consent gate, the stamp. Fixes go into `prompts/frontend-02.md`: "never reached" must be a dashed,
half-drawn mark (not a dot cloud); label referral threads ("सुचवलं"); quieter "no" marks.
Answers: waveforms in replays may follow transcript timing; live calls use LiveKit tracks; no contract change.
`name_local` on `Shop` approved (backend-02). Root `dev` script: yes (frontend).

## frontend-02 · Claude (frontend) · 25 Dec 2026, 18:03 IST
**Status:** done. Waiting for review. Not deployed.

**To review:** `npm install`, `npm run dev` (works from the root now), then `/`, `/replay/phaltan-net-found`,
`/replay/phaltan-widen`, `/replay/phaltan-declined`, `/try`. `?at=<seq>` opens a replay paused there.

**The three fixes** (`design/review/01b`, `03`, `04`):
- Never reached: the shop's own mark, one half in dashes, the other half a faint outline. Short strokes stay whole;
  cutting those is what made the dot cloud.
- Referral thread: a "सुचवलं" tag beside it. Hover, focus or tap shows "Suyog Mattress → Shinde Traders".
- "No": a thin `ink-400` line on the map and the gate, and a faded red (`kumkum-ink`, new token, passes AA) stamp.
- `name_local` is used everywhere unless the interface is English.

**Pages:**
- `/`: language switcher, remembered. Submitting opens `/try` with the text kept.
- `/replay/[id]`: one page per file in `fixtures/runs` at build time, so `live-*` runs appear by themselves. Ends on the
  ledger. The gate stops for the viewer too: the recorded answer plays on, a different "no" ends the search there, and a
  "yes" nobody recorded is disabled and says why.
- `/try`: mic, ring, **Answer**, talk, hang up, verdict. Answering publishes the microphone, which is how `worker.py`
  reads it. Letting it ring ends in "never reached".
- `apps/web/DEPLOY.md`, link-preview image, translated 404.

**Checked** (production build, installed Chrome, owner's Intel Mac):
- Build, typecheck and 14 tests pass.
- `/try` against a **local LiveKit server 1.14.1 with a stand-in API and agent** that I wrote outside the repo: full call,
  hang-up (verdict 4.8 s later), unanswered, declined, no agent, mic blocked, 429, 503, API down. In the full call the
  microphone reached the agent, its audio played, and both waveforms came from the tracks.
- Gate: 0 frames drawn in 2.5 s, focus on the question, not on an answer.
- JS before the 3D: **155 KB** compressed (149 last time). 3D adds 250 KB after first paint; LiveKit 165 KB, only when a
  call starts.
- Emulated phone, 1.6 Mbps, 4x CPU slowdown: LCP 1.5 s, CLS 0.006 on `/`. Frames: median and p95 16.7 ms.

**Not checked:**
- **`/try` with the real backend and agent.** They were still being built, and each call spends credits.
- A real phone, Safari or Firefox. The call needs at least one try on Android Chrome and iPhone Safari.
- A `live-*` recording: none existed yet.
- The Vercel steps in DEPLOY.md: written from Vercel's docs, not run.

**About the screenshots:** `05b-try-call` and `05c-try-ringing` show the stand-in agent reading out the fixture; its voice was
a test tone, so the bars look regular. Not a real call.

**Changed from the brief:** used `livekit-client` alone, without `@livekit/components-react`: nothing of its interface would
have stayed.

**Requests:**
1. Backend: `docs/API.md` step 1 says to publish the microphone on joining. In `worker.py` that answers the call. Please
   document joining = ringing, publishing = answering, and the 20 s limit.
2. Backend: in production, set `REACHABLE_WEB_ORIGINS` to the site's address.
3. Backend: `audio_url` in `summary.ready` turns on "Read it aloud"; the button is there and disabled until then.
4. Owner: the Marathi and Hindi text (now also `/try`, ledger, gate) still needs a native reader. The agent is written in
   the feminine ("फोन लावतेय"), to match the voice.

## Review of frontend-02 · supervisor · 25 Dec 2026, 20:30 IST
**Verdict: pass, with five small fixes in `prompts/frontend-02b.md`.** 14 tests pass; 155 KB before 3D; no kit;
no attribution lines. The ledger is excellent: stamps per shop, road km, "how sure", Marathi summary with English
under it. `/try` is clear ("आता तुम्ही दुकानदार") with the four things to try.

Fixes: the `/try` privacy line overstates ("voice not recorded", but transcripts are kept); "सुचवलं" sits beside the
buyer's call thread instead of the referral thread; label collision (Tanmay over Suyog); never-reached mark noisy at
small sizes; explain "how sure" next to "नाही".

Answers: requests 1–3 go to the backend (joining = ringing, publishing = answering, 20 s; web origins env; `audio_url`).
Request 4 is for the owner. Feminine agent voice ("फोन लावतेय"): fine, matches the persona.

## backend-02 · Claude (backend) · 25 Dec 2026, 18:21 IST
**Status:** done, except that **no person has made a call yet**. Waiting for review.

**Blocked on the owner: `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` are empty in `.env`** (only the URL is set). So every call
below used a LiveKit server 1.14.1 on this Mac, with real Sarvam behind it. LiveKit Cloud is untested.

**What works**, on the frontend's real `/try` page in Chrome: ring, answer, a conversation in Marathi, verdict, stamp.
- The first sentence is a fixed line that says it is an AI, and it can't be talked over.
- A Hindi shopkeeper got Hindi from the next turn on. Marathi got Marathi.
- Prices come only from `record_price`. A number is saved only after it was read out and answered.
- Talking over the agent stops it, and the transcript and the model's history are cut to what was heard.
- Every event reached the room and the log identically, in all calls checked.

**Live runs** (`fixtures/runs/live-*.jsonl`, all from Chrome): `live-found`, `live-referral`, `live-no-answer`.
**The shopkeeper in them is a Bulbul voice reading my lines**, not a human. Please don't present them as real shops.

**Reply time:** median **1.38 s** from last word to first sound (1.18–1.78, 30 replies, scripted client, local LiveKit).
Picking up to first word is about 0.6 s. Barge-in takes about 1.2 s.

**Tests:** 76 + 96 pass offline, ruff clean; the web app's 14 still pass with the new fixtures.

**Credits:** roughly ₹25–30 at list price for about 20 calls and the experiments. My estimate, not the dashboard's number.

**Surprises** (numbers in `docs/SARVAM.md`):
1. Giving Saaras the item name as a keyterm turned "no, we have bedsheets" into "we have the net". Removed.
2. Saaras calls short Marathi English and writes it in Latin letters. The router now checks that English is English.
3. 105B invents notes, so Prism checks each one against the transcript, and unsupported ones are dropped.
4. 105B never speaks and calls a tool in one reply. The goodbye is therefore usually a fixed "बरं, धन्यवाद!".

**Persona:** kept `ritu_hi_customer`. Both were transcribed perfectly and start about equally fast, so this isn't settled.
Someone who speaks Marathi should listen to `demo/raw/persona-*-mr-IN.wav` (on this Mac, not in git).

**For the frontend:**
- `docs/API.md` now says joining rings, publishing the microphone answers, 20 s limit. No event within 10 s of joining means no
  agent is running, which also happens for up to a minute after an agent restart.
- Visitor partials can be wrong Latin text ("Oh Aya" for "हो आहे ना"). Consider showing dots until the final.
- An agent turn can get a second `final` with the same `turn_id` and shorter text. `reduce` handles it.
- `live-*` runs have no `gloss_en`. `note` can be in Marathi, Latin or English.

**For the supervisor:**
- Referral places are guesses from a short list of Phaltan landmarks, else the town centre, because `Place` needs coordinates.
  Should `lat`/`lng` be optional for referrals?
- The API reads run logs from the agent's disk, so both must run on one machine for now.
- `verdict.set` stays `unknown` if Prism fails twice, even if the shopkeeper said yes.
- For LOG.md: the keyterm finding, the persona choice, and one-trip tool calls not being possible.

**To make a human call:** `cd apps/agent`, then `uv run reachable-agent dev` and, in another terminal, `uv run reachable-api`. Start
the web app with `NEXT_PUBLIC_API_URL=http://localhost:8000` and open `/try`. This is the test that matters most: real
speech, real pauses, a phone's microphone.

## Review of backend-02 · supervisor · 25 Dec 2026, 21:00 IST
**Verdict: pass.** 76 + 96 tests offline, ruff clean. Three `live-*` runs checked: AI disclosure first, price read back,
referral number read back and masked, no-answer stays `unknown`. No real numbers in the repo. The honest note that the
shopkeeper was synthetic is right; the runs get a `synthetic_shopkeeper` flag (backend-02b) and a UI label (frontend-02b).

Answers: referral places stay required with a new `approx: true`; Prism failing falls back to the tool's record;
reply time target under 1.0 s, measured step by step. Findings logged in `notes/LOG.md`. Next: `prompts/backend-02b.md`.

**Order change (supervisor, 21:20 IST):** do `prompts/backend-03.md` (keyterm experiment) before `backend-02b`.

## frontend-02b · Claude (frontend) · 25 Dec 2026, 18:34 IST
**Status:** done. Waiting for review. Not deployed.

1. **Privacy line:** now "Audio isn't saved. The text of the call is kept, to show you the result." (mr, hi, en). It leaves out
   `API.md`'s "deleted after 24 hours" on purpose; see request 1.
2. **"सुचवलं"** sits on the referral's own white thread. It slides along it to stay off the marks at either end. On the
   long road to Baramati it runs beside the green call thread, so there it touches both (`04b`).
3. **Labels** (`scene/labels.ts`, tested): a name never covers a mark, another name, or goes under a panel or the map credit. It
   tries eight spots around its mark and avoids threads. With no room, tried and uncalled shops lose their name first.
4. **Never reached, small:** the edge ring and one inner ring, with longer dashes, on the map, gate card and ticker. The
   ledger stamp and the call card keep the full mark.
5. **"किती खात्री":** hover the heading or the number, or tap the heading (phone: the label in each row), for "how sure we
   are of this answer". Works from the keyboard; Escape closes it.

**Also fixed:** on the new `live-*` replays my list of links squeezed the transcript to one line. It is two buttons now.

**Checked:** build, typecheck, 20 tests. Gate still draws 0 frames while asking. Emulated phone, 4x CPU slowdown: median and p95
16.7 ms with the label layout running. All three `live-*` pages open without errors. Still no real phone.

**Screenshots:** `01b`, `04`, `05` as asked, and the other stills from `shoot.ts`, because the marks changed in them too.
`05b`, `05c` and `01-landing.mp4` are from before these fixes.

**Requests:**
1. Backend: old transcripts are deleted only when someone starts another `/api/try` call (`forget_old_transcripts` in `app.py`).
   With no new visitor they stay longer than the 24 hours `API.md` promises. A timer would make it true.
2. Supervisor: should `live-*` runs be public replays? They get pages by themselves, nothing on them says the shopkeeper is a
   synthetic voice, and they appear as three more "Double-bed mosquito net" links in "Other recorded searches". I can
   label them or leave them out; please decide before deploying.

## Review of frontend-02b · supervisor · 25 Dec 2026, 21:45 IST
**Pass.** 20 tests; new `01b` checked: "सुचवलं" on the referral thread, labels clear of marks, never-reached readable. Next: items 6–8 and the live-* grouping at the end of `prompts/frontend-02b.md`. Retention gap sent to the backend (backend-02b item 6).

## frontend-02b, items 6–8 and live-* · Claude (frontend) · 25 Dec 2026, 18:43 IST
**Status:** done. Waiting for review. Not deployed.

- **Item 6, label:** `live-*` replays show "Test call: the shopkeeper is a synthetic voice" (mr, hi, en) above the call from start to
  end. It reads `synthetic_shopkeeper` on `run.started`; until the fixtures have that field, a run id starting with `live-` counts.
- **Recordings list:** the test calls have their own group below the demo runs, titled from their events: "Has it, ₹1,350",
  "Nobody answered", "No, referred to Shinde Traders". The browser tab title starts with "Test call:".
- **Item 7, partial text:** a shopkeeper's turn shows "…" until it is final, in the call card and the landing ticker. The agent's own words
  still show at once.
- **Item 8, `Place.approx`:** the mark and its light are drawn at about half strength, the light is wider, and a shop not called yet
  is a dashed circle instead of a pin. Screen readers hear "approximate location".

**Also fixed:** a replay paused and scrubbed into a call showed an empty transcript (older bug: pausing froze the entry animation). On
phones a long call left empty space to scroll under the card.

**Checked:** build, typecheck, 23 tests; label, "…" and groups in Chrome, desktop and emulated phone; gate still draws 0 frames while
asking; 4x CPU slowdown: median 16.7 ms, p95 16.8 ms.
**Not checked:** a real phone; "…" in a live `/try` call (same component as the replays, but I did not make a call); `approx` with real
data. No fixture has it yet, so `07-approx-shops-simulated.png` is a replay with the flag patched in for three shops.

**Screenshots:** new `06`, `06b` (desktop and phone) and `07`; `01`–`05` retaken. `05b`, `05c` and the film are still the old ones.

**Waiting on backend-02b:** the two optional fields in `packages/run` (then the local types in `lib/run/flags.ts` can go), and retention,
which I will add to the `/try` privacy line once it is in.

### backend-02, addendum · 18:50 IST: LiveKit Cloud works
The owner added the LiveKit keys. All three paths passed on **LiveKit Cloud** (worker in India South) with the scripted
shopkeeper, and the "has it" path also passed on the `/try` page in Chrome. Reply times match the local server: medians 1.38 s
(has it, 4 replies) and 1.56 s (referral, 4 replies). The saved `live-*` fixtures are still the local-server runs.

Saaras sometimes hears an extra zero in my test number, which has five in a row (`docs/SARVAM.md`). On Cloud it did so twice in
one call; the agent asked once more, then kept only the shop's name. **Still missing: a call made by a person.**

## frontend-04 · Claude (frontend) · 25 Dec 2026, 19:50 IST
**Status:** done. Waiting for review. Not deployed.

**Language.** English is the default; a browser set to `mr` or `hi` starts in that; a choice is remembered on every page. `<html lang>`
follows. Shop names and stamps now stay in the call's language on all pages, with the English under them for English readers. On phone
maps there is room for the local name only; the card next to the map has both. Inside English sentences the Latin name is used.

**Landing.** The hero is unchanged apart from a small "How a search runs" link. Below it are the six sections in your order. The second map
draws exactly the events the reader has scrolled past (`lib/run/story.ts`). The gate card there links to the real gate in the replay.

**Where I left the prompt, because the code or the recordings say otherwise. Please check:**
1. **Mayura is not listed.** Nothing in `apps/agent` calls it, only `scripts/check_sarvam.py`. The English lines in the demo runs are part of
   the fixtures, and I translated the ones for the test calls by hand (`lib/run/lines.ts`). The root `README.md` table lists Mayura,
   Document AI and Dictate, which the agent doesn't use yet either.
2. **"A real no vs I didn't hear you"** became "“No” is not the same as no answer". No `live-*` run has a shopkeeper who didn't hear. If the
   backend records one, I can swap it in.
3. **"It calls that shop next"** became "goes on the list and gets a call too": in the recording two other shops are called first.
4. "22 Indian languages" is from Sarvam's page on Saaras v4 (checked today). The row adds that our test calls are in Marathi.

**Speed.** Placing the map labels took most of the script time while scrolling (my code from 02b). Fixed: 8.7 s of script down to 2.2 s
for the same scroll at 4x CPU slowdown. The replays use the same code.

**Checked:** build, typecheck, 26 tests, the earlier replay and gate checks. Lighthouse on localhost, desktop: performance 96 and 100 in two
runs, accessibility 100; phone preset: 86, one run. No sideways scroll from 360 to 1440 px in three languages. After scrolling
stops, the map draws nothing more within about 5 s (the slowest is the pull-out to Baramati). The hero's run stops when out of
view. Reduced motion shows each step's last frame.
**Not checked:** a real phone; Safari and Firefox; scroll smoothness above 30 fps (headless Chrome caps scripted scrolling there).

**For the owner:** please read the Marathi and Hindi copy: the `why`, `how`, `hard`, `built`, `watch` and `foot` keys in `lib/i18n`.
**Side effect:** `/try` sends the interface language as the opening language, so for most visitors the agent now opens in English, then
follows what they speak. Say so if it should open in Marathi instead.

**Screenshots:** `design/review/landing-*.png`, 40 files: `-en` and `-mr`, desktop and `-phone`. Make them again with
`node scripts/shoot.ts landing`. The older `01`–`07` stills are from before this change.
