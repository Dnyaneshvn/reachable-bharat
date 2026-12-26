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

## frontend-04b · Claude (frontend) · 25 Dec 2026, 20:13 IST
**Status:** done, waiting for review. **Nothing is committed or pushed**, as asked. Not deployed.

**Ink.** `--ink-1`, `--ink-2`, `--ink-3` and `--hair` are in `lib/tokens.ts` and used in the whole app, not just the landing. No element is
pure white. **One change from the prompt:** `--ink-3` is `#8F8576`, not `#7D7466`, which is 4.1:1 on the night ground and fails AA for
small text. Measured on `/` and `/try`: headlines 14.9:1, body 8.6:1, labels 5.2:1 (4.8:1 on the call panel). Map labels and
the text over the map weren't measured; they have a dark shadow behind them.
Amber is now for calls: the language switch and speed buttons use ink. It also stays on the item fields and the focus ring.

**Type.** Newsreader (OFL, self-hosted, 52 KB) for Latin, next to Tiro. I rendered it beside Source Serif 4: Newsreader has Tiro's
stroke weight. Headlines are 104 px at 1440 (83 px in Devanagari, which draws larger), body 20 px. The hero, `/try`, the consent
question and the ledger title use the serif too. Marathi and Hindi captions are in Anek: Plex Mono has no Devanagari and its spaces pull words apart.

**Sections.** 01 reading column, hanging quotes, pull quote. 02 the map as a figure with `Fig. 2a` to `2d` under it. 03 transcript with margin
notes on a hairline; English words in the Marathi line are underlined. 04 ledger on the same 12 columns. 05 one button, then the recordings.
- With section names now in the small labels, 02, 03, 04 and 05 have **new headlines**. Section 01 has one new sentence.
- Step 1 now quotes the agent's opening line from the recording, where it says it is an AI.

**`/try`.** मराठी · हिंदी · English, starting on the page's language. Checked with a stand-in API: the choice is sent as `lang` and the page
keeps its own language. **For the backend:** with an empty item field, `DEMO.item` is Marathi text even when `lang` is `en-IN` or `hi-IN`. I haven't
heard how that sounds in an English call.

**Checked:** build, typecheck, 26 tests, replay and gate checks, reduced motion, no sideways scroll from 360 to 1440 px in three languages, map at rest
within about 5 s. Lighthouse on localhost, desktop: performance 100 and 100, accessibility 100; phone preset: 87, one run.
**Not checked:** a real call from `/try` with the new choice, a real phone, Safari, Firefox.

**For the owner:** please read the new Marathi and Hindi: `*.label`, `*.title`, `why.*`, `how.*.fig`, `watch.*` and `try.speaks*` in `lib/i18n`.
**For the supervisor:** `docs/DESIGN.md` still has the old palette and type (no inks, no Newsreader).

**Screenshots:** `design/review/landing-*.png` replaced, 44 files (new: `3-how-0-title`). The `01`–`06` stills, with `05-try`, and the
link preview image are new too.

## Review of frontend-04b · supervisor · 25 Dec 2026, 20:45 IST (uncommitted)
**Pass.** The inks, Newsreader headlines and per-section layouts read as a designed page now. Keeping `--ink-3` at
`#8F8576` for AA was right. New headlines approved ("Shopkeepers don't speak in neat sentences." stays).
"साडे तेराशे" checked: the live partials say "साडे तेराशे रुपये" and the final says "₹1350", so the margin note is true.
Small: in the hero, the dashed thread runs through "तन्मय जनरल स्टोअर्स"; route the label clear of threads.
Next: `prompts/frontend-05.md` (the descent). Still no commits until 26 Dec.

## frontend-05 · Claude (frontend) · 25 Dec 2026, 21:11 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.** Not deployed. The owner also asked, while I was working, for an
animation that follows the scroll below the hero; that is in here too ("The thread").

**The flight.** India at night, down to Phaltan in 6 s, in one move: night lights → main roads for 50 km around → street lamps → buildings →
the live run. `scene/fall.ts` is the camera as a function of time, so the film can draw any frame: `/lab?frame=1&still=1&fall=1.5`.
- The night picture is NASA Black Marble 2016, split into lights and ground (`scripts/bake-night.py`). Credited on the hero and in the footer.
- Calls run along the real streets (shortest way on the baked roads) as a stream of grains; rings open while a phone rings.
- Any click, key or scroll cuts the flight short, in about half a second. It plays once per visit. Opening `/#how` skips it.
- **Typing works:** net → that recording; walker → starts at the call that leads to the question, and the consent card shows in the hero;
  "walker in Baramati" → flies there; geyser → its replay page; anything else → flies to the town, then `/try`. A place without a map
  gets a line saying so. The matching is a few keywords (`lib/run/match.ts`), and the page says a recorded search is playing.
- **Labels:** a name now takes any free spot, also a step further out, before it lets a thread cross it. "तन्मय जनरल स्टोअर्स" is clear. Test added.

**The thread.** The call goes on down the page at the pace of the scroll: from the hero to the margin, into the map of section 02, out under it,
behind the ledger page, and to "Be the shopkeeper", where it turns green. Still when the hand is still. With reduced motion it is simply there.

**Different from the prompt**
- **No `postprocessing` package:** 6.39.6 needs three below 0.188 and we have 0.188. Bloom, grain and vignette are our own (`scene/glow.ts`).
- **Building heights are guessed** (1 to 3 storeys): Microsoft gives none here, and OpenStreetMap has them for one building in Phaltan.
- **Street lamps are spaced by road class,** not surveyed; OpenStreetMap has none for Phaltan.
- The marks are revealed as drawn strokes lying on the ground, not as an SDF.
- The run opens on the **second** call. The first rings 21 s with no answer; it is on the map as "never reached".
- "Recommended" threads stay arcs over the roofs: a name passed on doesn't travel by road, and the two can be told apart.

**Measured** on this laptop (2016, integrated Intel HD 530, headless Chrome, time between animation frames, one run each)
| | flight | ringing | scrolling 4000 px in 6 s |
|---|---|---|---|
| Desktop 1440×900 | median 16.7, 95% 16.8, worst 100 ms | 16.7 / 16.8 / 17 | 16.7 / 16.8 / 100 |
| Phone, emulated, CPU slowed 4× | 16.7 / 33.3 / 50 | 16.7 / 16.7 / 17 | 16.7 / 33.4 / 167 |

- A device that falls behind gets a coarser canvas (down to 64%), and one step back after landing. In these runs desktop ended at 100%, the phone at 80%.
  With the machine busy, frames were clearly worse and the canvas coarser.
- First paint 0.3 s desktop, 1.2 s phone preset. Night pictures 0.66 MB; the whole first load 1.6 MB.
- **Lighthouse went down:** desktop performance 90 (was 100), phone 81 (was 87), one run each. It is main-thread time while the scene is
  built (240 ms and 770 ms of blocking). Accessibility 100.

**Checked:** build, typecheck, 49 tests, skipping by key, click and wheel, no WebGL (the town's picture, the run goes on, asking still works), reduced motion,
gate still (0 frames in 2 s) and declining it, hero at rest when scrolled away, no sideways scroll at 1440, replay pages as before.
**Not checked:** a real phone, a 2020 MacBook Air, Safari, Firefox; contrast of the words over the moving lights; `/try` with a live call.

**For the owner:** please read `ask.nomap` and `ask.plays` in Marathi and Hindi.
**For the supervisor:** `docs/DESIGN.md` needs the flight, the thread and the lamps. New dependency `@react-three/fiber`: `package-lock.json` goes
with `apps/web` in the commit. The two films are 14 MB together; decide if they belong in the public repo.

**To look at,** in `design/review/`: `descent-{0,1.5,3,4.5,6}s.png`, `descent-live-ringing.png`, `descent-live-talking.png` (each also `-phone`),
`descent.mp4` (23 s), `descent-scroll.mp4`. `landing-*.png` and the link preview are new; `01`–`07` are older.

## Owner's changes after frontend-05 · Claude (frontend) · 25 Dec 2026, 21:52 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.** The owner asked for two things directly: replace the warm paper, which
had too much contrast and looked too basic; and an all-English first screen, after which the reader picks the language of the example calls.

**The paper is gone from the whole app,** and so are its tokens (`paper`, `carbon`, `leaf-ink`, `kumkum-ink`). One dark component for each need:
- **The question** (`ConsentCard`): the way it would go. The town, a mark for each shop tried, a road that stops at a bar, the next town unlit.
- **The result** (`Ledger`): the shop to go to, large, with how sure we are around its mark and the price; everyone else is a line each.
- **A call's verdict** (`VerdictSlip`): one line in the colour of the answer. The rubber stamp is gone.
- **Built on Sarvam** (`CallScore`): the test call `live-found` on its own clock, a line for each of the four models. It follows the scroll, the
  mouse or the arrow keys. Start times come from the recording; how long each turn lasts is partly estimated from its text.

**Language.** The first screen is in English whatever the browser's language is: names, speech, verdicts. Below it is "Every call starts with hello":
Marathi, Hindi, Tamil, Telugu, Kannada, Bengali, or English only. Every example call after it is in that language with English under it, and it can be
changed again in 02, 03 and 04. It is remembered, and `/try` starts on it if it is Marathi or Hindi. (How it asks changed after this: see the next entry.)
- The page itself is still in three languages. That switch is in the footer now, and picking Marathi or Hindi offers the whole page in it.
- The calls were recorded in Marathi. In other languages the page says it is a translation (02 and 04 leave that to the picker above them and 03).
- Replay pages show the recordings as they were made.

**Checked:** build, typecheck, 54 tests, no Indian script on the first screen for 13 s with a Marathi browser, picking by keyboard, 360 to 1440 px with
Tamil and Kannada, gate and replay pages, reduced motion, no WebGL. Lighthouse, one run each: desktop 98, phone 71, accessibility 100. The phone run was on
a busy machine (load 17 to 25); it was 81 before. Flight, desktop: median 16.7 ms, 95% 33 ms, with the canvas down to 64% under the same load.
**Not checked:** a real phone, Safari, Firefox, a screen reader.

**For the owner, before submitting:** I wrote the Tamil, Telugu, Kannada and Bengali lines and **no native speaker has read them** (`lib/speaks/lines.json`,
29 lines each). Please also read the Hindi there, and `hello.*`, `built.text`, `gate.next.*`, `how.ledger.*` in Marathi and Hindi.
**For the backend:** the page shows the agent opening in Tamil, Telugu, Kannada and Bengali, but `call/prompt.py` has opening lines only for Marathi, Hindi and
English, and falls back to Hindi. Either add them or tell me to drop those four.
**For the supervisor:** `docs/DESIGN.md` still describes the khata page, the stamp and the paper.

**To look at:** `design/review/descent-scroll.mp4` (Tamil is picked on the way), `landing-1b-hello-*`, `landing-3-how-3-*`, `landing-3-how-4-*`, `landing-5-sarvam-*`,
`03-gate`, `04-replay-ledger`, `04b-replay-widen-ledger`.

## The page asks for a language · Claude (frontend) · 25 Dec 2026, 22:10 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.** The owner wanted the language choice to feel like the page demands it.
- **It rings.** The thread's light stops at a ringing point and stays there until somebody answers. The screen holds for 1.15 screens of scroll while
  the seven greetings turn like a drum; one button follows them ("Answer in Tamil"). Turning picks nothing; a click on any greeting also answers.
- **(Removed since, see the last entry.) Nothing below can be read yet.** Until then the example calls in 01 to 04 are only their sound, with "Pick a language to read this".
  That shakes the bar below. Screen readers get the words in the page's language all along. The question card and the result in 02 stay readable, in English.
- **(Removed since.) It follows.** Past the greetings the question sits along the bottom with all seven, until it is answered or the last section comes. The map's credit moves up for it.
- **Answered:** the line lights up, the words come one by one, and the light goes on.
- Scrolling is never locked, and English is one of the seven. With reduced motion the greetings are a plain list.
- Also fixed: after a corner the thread's light lagged behind the reader for the whole next stretch (`lib/way.ts`).

**Checked:** build, typecheck, 54 tests, wheel, keyboard, picking from the bar, reduced motion, 360 to 1440 px, no page errors.
Wheel: desktop median and 95% 16.7 ms; phone size with a 4x slower processor median 33 ms, 95% 67 ms, worst 250 ms. Lighthouse, one run each on a busy
machine: desktop 99, phone 76, accessibility 100.
**Not checked:** a real phone, Safari, Firefox, a screen reader.
**For the owner:** new Marathi and Hindi to read: `hello.text`, `waiting`, `answer`, `now`.
**To look at:** `design/review/descent-scroll.mp4`, `landing-1b-hello-ringing-*`, `landing-1b-hello-answered-*`.

**Fixed after the owner tried it:** once answered, the wheel was dead on scrolling back up, and a refresh kept the first choice. Now the wheel always turns
with the scroll, both ways. At the language in use it shows the connected line; at any other, "The calls below are in Tamil" and a quieter "Answer in
Kannada". The choice lasts from page to page (`/try` still starts on Marathi or Hindi) but not over a refresh: the page then asks again. The section keeps
its full height, so nothing jumps, and a reader who answers early has the rest of the wheel to scroll past. The language of the page itself is still saved.
Also fixed: an error when leaving the landing page during a scroll (`TownView.tsx`). Checked at 1440, 390 and 360 px and with reduced motion. The frame
times and Lighthouse above are from before this fix.

## A map behind the greetings · Claude (frontend) · 25 Dec 2026, 22:57 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.** The owner found the language section plain and asked for a live map behind it.
- **The point that rings is a real place.** India at night moves under it as the wheel turns: Phaltan, Lucknow, Chennai, Hyderabad, Bengaluru, Kolkata, and
  the whole country for English. It draws back between two places, and the stretch being travelled is a line.
- **The lights are real** (NASA Black Marble 2016). Those of the states where the greeting's language is mostly spoken turn sodium; the phone's rings go out
  over them; an answer brings them up from the phone outwards, and they stay lit while the wheel turns on.
- **No borders are drawn.** State shapes (Natural Earth, public domain) only choose which lights belong to a language, with their edges blurred.
- Files: `scene/speech-map.ts` (one WebGL 2 quad, no three.js), `lib/speaks/where.ts` (+2 tests), `scripts/bake-speech.py`, `public/map/speech-*.webp` (252 KB,
  fetched only when the first screen's flight is over). Without WebGL the section is as it was. With reduced motion the map stands still.

**Checked:** build, typecheck, 56 tests, both ways of scrolling, refresh, 360 to 1440 px, reduced motion, no WebGL, no page errors.
**Speed is not settled.** The laptop's graphics chip was up to 93% busy with other apps, and numbers swung with or without the map. With the chip freer the map
held 60 frames a second at full size; when it wasn't, it went down to about half size by itself. Lighthouse on the same build: desktop 70 to 93, phone 63 to 68
(99 and 76 earlier today); the map is not loaded in that time. Measure again on a quiet machine.
**Not checked:** a real phone, Safari, Firefox.
**To look at:** `design/review/landing-1b-hello-*`, `descent-scroll.mp4`.

## Going past the greetings picks the last one · Claude (frontend) · 25 Dec 2026, 23:06 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.** Both asked for by the owner.
- **No unanswered state any more.** A reader who scrolls to the end of the wheel without choosing is answered in its last greeting, and the page goes on
  in it. The unreadable lines and the question along the bottom are deleted. Opening the page further down does the same.
- **That one is English** (the owner's decision), so English is last on the wheel: Marathi, Hindi, Tamil, Telugu, Kannada, Bengali, English. The map sets
  out from Phaltan and ends with the whole country. The rule holds whatever language the page itself is in.
- **A pointer shows the click:** it comes to the button and presses it, every 4.8 s until there is an answer. On touch screens it is a fingertip. It goes away
  when the reader's own pointer or keyboard is on the button, and isn't there with reduced motion.

**Checked:** build, typecheck, 57 tests, scrolling through without a click on desktop, phone size and with reduced motion, changing it afterwards, refresh at
the top (asks again) and further down (English), 360 to 1440 px, no page errors. Not checked: a real phone, Safari, Firefox.
**To look at:** `design/review/landing-1b-hello-ringing-*` (the press), `descent-scroll.mp4` (choppy, about 8 frames a second: the laptop was very busy, so record it again before using it).

## The logo · Claude (frontend) · 25 Dec 2026, 23:26 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.** The owner asked for the mandala logo of their earlier Reachable project, rewritten here.
- **The figure:** eight open petals, a ring and a point, with a lowercase "reachable". It is meant to look the same as the old one, which is the owner's own
  artwork. I read the old component to match its shape; the code here is new (`components/Logo.tsx`), and no file was copied.
- **Where:** first screen, footer, call pages, `/try`, browser tab (`app/icon.svg`, cream on a dark tile) and the link preview. It takes the place of the wide bold name.
- It draws itself petal by petal when a page opens, and turns an eighth under the mouse. With reduced motion it stands still.
- On phones the call pages have a dark fade behind the name, where the map used to run through it.

**For the supervisor and the owner:** `docs/DESIGN.md` says "never a mark for Reachable itself", to stay clear of Sarvam's own brand. This goes against it on
the owner's request, and that file needs changing. To keep some distance the logo is only ever lines, in the colour of the text: no fill, no gradient.
**Checked:** build, typecheck, 57 tests, 1440 and 390 px, reduced motion, tab icon at 16 px on light and dark tabs, no page errors. Not checked: Safari
(older versions don't show SVG tab icons), Firefox.
**To look at:** `design/review/landing-1-hero-*`, `landing-7-footer-*`, `apps/web/app/opengraph-image.png`. Replay and `/try` stills there still show the old name.

## frontend-04c · Claude (frontend) · 26 Dec 2026, 10:05 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.**
- **New section `05 · Pricing`** between "Built on Sarvam" and "Watch or try" (now `06`): three ruled columns, the bill for one search, the small print and
  the button to `/try`. Copy in en, mr and hi. The mr and hi are mine and need a native reader. Code: `views/home/Pricing.tsx`.
- **Dark, not paper.** The prompt says "paper ledger"; the owner had the paper removed, so this follows the ledger as it is now.
- **Two additions to the prompt's bill:** a Prism row (under ₹0.01, from `docs/SARVAM.md`), because the section above says four models work on every answered
  call; and "The models only, at Sarvam's list prices. The phone line and servers are extra", because `docs/BUSINESS.md` puts a whole search at ₹22–26, not ₹14.
- The 105B and Prism figures in `docs/SARVAM.md` rest on assumed token counts. The page says "about" on the totals, not on those rows.
- The button is outlined: the orange one is the next section's.

**For the supervisor:** the headline "Pay when it finds it." is true only of the first column. Businesses pay monthly and brands pay per shop checked.
On a phone "not live yet" comes after the bill, a long way below the prices, as the prompt orders it. It could go right under the headline.
**Checked:** build, typecheck, 57 tests, no page errors; en, mr, hi at 1440 and 390 px, mr at 360 and 768, hi at 1024: nothing runs over. Not checked: a real phone,
Safari, Firefox.
**To look at:** `design/review/landing-5b-pricing-*.png`; `landing-6-watch-*.png` retaken for its new number.

## Pricing, as a bill that fills in · Claude (frontend) · 26 Dec 2026, 10:22 IST
**Status:** replaced by the entry below; its code and pictures are gone. Nothing here to review. **Nothing is committed or pushed.** The owner found the table of frontend-04c less convincing than the rest of the page
and asked for this. It replaces that layout, and goes against that prompt in the ways listed here.
- **The price is shown on the net search the reader has just watched.** The page's thread now runs down through its five shops. Each rings as the light gets to it,
  draws its mandala and adds ₹0. At the one that has it a green line runs to the total, which rolls from ₹0 to ₹99. Scrolling back undoes it.
- **Under it, the geyser search, which found nothing: ₹0.** Both are the recorded runs; `lib/run/bill.test.ts` fails if they stop saying what the page says.
- **"Free while it's being built…" is right under the headline** now. Businesses and brands are two lines below, so the headline is about the ₹99 only.
- **The model costs moved to "Built on Sarvam"** as small print, with the phone line and servers named as extra.
- New words in en, mr, hi are mine and need a native reader.
- Without JavaScript or with reduced motion the bill is simply complete.

**Checked:** build, typecheck, 59 tests, no page errors; 360, 390, 768, 1024, 1440, 1920 px; reduced motion; what a screen reader is given (not with a real one).
`lib/mark` "different shops get different marks" timed out once during a build and passes otherwise. Not checked: a real phone, Safari, Firefox.
**To look at:** `design/review/pricing-scroll.mp4` first (13 s), then `landing-5b-pricing-{1-calling,2-found,3-not-found}-*`. They replace the four stills of 04c.
`landing-5-sarvam-*` don't show the cost line yet. Retake: `node scripts/shoot.ts pricing`.

## Pricing in three columns · Claude (frontend) · 26 Dec 2026, 10:30 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.** The owner found the bill confusing and asked for the usual three columns, in general terms.
- **Each column:** who it is for, the price, the action, four lines of what you get. The prices are the ones in the prompt. No example search.
- **Our way:** the page's thread runs along the top of the columns. As the light gets to each, it rings, draws a mandala, and the price's digits go round once and
  stop at the same price. Everything can be read before that; the price is only dimmer.
- **New headline: "Pay for answers, not for calls."** The prompt's "Pay when it finds it." is true of the first column only.
- **"Not open yet"** stands where businesses and brands would have a button, as there is nowhere to send them.
- **To confirm, because they are promises:** the feature lines are mine, from what the product does today and `docs/BUSINESS.md`. "About ₹75 a search" is
  ₹2,999 / 40. New words in mr and hi need a native reader.
- The light crosses the page a little quicker everywhere (`ACROSS` 0.3 to 0.25 in `lib/way.ts`), so that the third column lights up in time.

**Checked:** build, typecheck, 57 tests, no page errors; en, mr, hi between 360 and 1440 px; reduced motion. Not checked: a real phone, Safari, Firefox.
**To look at:** `design/review/landing-5b-pricing-*.png`, `pricing-scroll.mp4`. `landing-5-sarvam-*` don't show the cost line yet.

## frontend-06, the workspace at /app · Claude (frontend) · 26 Dec 2026
**Status:** done against recorded runs and a stand-in backend, waiting for review. **Nothing is committed or pushed.** The real `/api/search` appeared in the tree while
I was finishing; **the page has not been run against it yet**, and there are no `demo-*.jsonl` so far. With no backend, **Find it** says live searches aren't running and offers
the three recorded searches, which play through every stage here.

**The idea:** the column is one notebook page with a line down its margin, and that line is the search's thread. It starts at "you", goes through each shop's
mark, is lit as far as the search has come, and ends at a bar when the search has to ask. Plan, calls and question are the same list opening in place; only the
result is a new page. The map has two thirds of the screen, and calls run along the streets as on the landing.

**As the prompt asks:** the editable sentence (Enter sets, Esc puts back), the language of the calls, plan with Start and Change, live call with transcript and
waveforms, referrals as new lines, **Take this call**, the pause, the ledger with **Listen**, "Your searches" in this browser only, and the states listed.
**My choices, to check:**
- "Demo town: the shops were simulated, the agent was real" shows for live and `synthetic_shopkeeper` runs only. The three older recordings are invented from end to
  end, so they keep "Recorded run. Shops and calls are invented, the streets are real". The plan says which one it is before Start.
- If the visitor took a call, the line names the shop they answered for.
- When a shop never picked up, the empty result says "Not found", not "Nobody had it".
- "Your searches" also lists recorded searches that were watched, marked as recorded. It holds 12, and "Forget them all" empties it. A live search is kept with its
  transcript, because the server deletes it after a day. That includes what the visitor said, if they took a call.
- Added: Stop searching, sound on/off, and pause and speed for recordings.
- The landing doesn't link to `/app` yet; its input still goes to a recording or `/try`. `/app?item=…` fills the question in, so it is a small change when wanted.

**Against `docs/API.md` as it stands today** (I read it, and `lib/live/api.ts` uses the same paths and fields):
- `/start` can answer `daily_cap` or `rate_limited`: the page goes back to the question, says so and offers the recordings.
- No event within 20 s means no worker was free: the same, with "Live searches aren't running right now".
- `/take`: the page moves to the new room and leaves the first; the microphone is asked for before the call is taken.
- Not used yet: `searches_left`, `recorded_run`, `needed_by: "tomorrow"`.

**Next:** one run against the real backend, with a taken call. It spends Sarvam credits, so it needs the owner's or the backend's go-ahead.

**Also changed:** the ledger's narrow layout goes by its own width, not the screen's (so also on `/replay` on tablets); `/try` and `/app` share `lib/live/room.ts`; whole demo searches will be
listed as searches, not as test calls. A recorded search is also served as `/recordings/<id>`.

**Checked:** typecheck, build, 63 tests (6 new). Against a stand-in backend with a real LiveKit room and a fake microphone: plan, nothing called before Start, taking a call, answering it,
the microphone let go afterwards, the question (Enter alone does nothing), an answer that fails, result, history after a reload, stop, one more question first, no room, microphone refused.
`/try` again: answer, hang up, busy. Every stage in en, mr, hi at 360, 390, 768, 1024 and 1440 px: nothing runs over. Tab order, reduced motion, no WebGL.
**Not checked:** the real backend, a real phone, Safari, Firefox, a real screen reader, frame times. The film is a 30 fps file, but this laptop drew 2,092 frames
for its 120 seconds (about 17 a second), so don't judge smoothness from it. New words in Marathi and Hindi (`app.*`) need a native reader.

**To look at,** in `design/review/`: `app-search.mp4` (one whole recorded search, played at 2×), then `app-1-ask`, `1b-ask-limits`, `2-plan`, `3-live`, `3b-referral`, `4-consent`, `5-result`, `5b-listen`,
`6-nobody`, `7-searches`, `8-cap`, each `-en`, `-mr` and `-phone`. `6-nobody` is the declined recording with its question taken out, as no recording ends that way.
Retake: `BASE_URL=http://localhost:<port> node scripts/shoot.ts app` and `search`, against a build with any `NEXT_PUBLIC_API_URL`
(without `BASE_URL` it photographs whatever is on port 3000, and `8-cap` then shows the wrong message).

## backend-06, a real search in the demo town · Claude (backend) · 26 Dec 2026, 13:45 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.** The whole search works live, and `/api/search` now takes what `/app` sends. The page itself hasn't been tried against it.

**What works, with real Saaras, 105B, Bulbul and Prism on both ends of the call:**
- Type an item: 105B names it in three languages, the shops are put in order, and nobody is called before Start.
- One call at a time. A shop somebody names jumps the queue. It stops at the first shop that has it within the limit, asks before Baramati, and ends with a checked summary.
- 13 shops (10 Phaltan, 3 Baramati), each a YAML file with its own voice. Prism checks every reply against the shop's list before it is spoken.
- Taking a shop's call before it rings or in the middle of it, hanging up, and watching the rest.
- Limits: 3 searches a visitor, 100 a day (`REACHABLE_DAILY_SEARCHES`), 8 calls, 90 s a call. Runs are deleted after 24 h.

**Fixtures, all real runs from today:** `demo-found` (1 call), `demo-referral` (2 calls, a shop that is on no list), `demo-widen` (4 calls, asks, then Baramati).

**Cost at list price:** ₹1.26 a minute of call for the agent and ₹1.14 for the simulated shop. The three fixtures' searches cost ₹1.16, ₹2.40 and ₹5.40 for both sides.
**For the owner:** 100 searches a day is about ₹120 to ₹540. If a credit is ₹1, full days would use up 1,000 credits in 2 to 8 days. Consider a lower cap until judging.

**Different from the prompt:**
1. **Not in Supabase.** backend-05 isn't done, so runs are files and the limits are in SQLite. That needs the API and the agent on one machine until then.
2. **Prism orders the shops, not 105B.** The right kind of shop came first for 12 of 12 items, against 4 to 10 for 105B. 105B still names the item.
3. The code is in `apps/agent/reachable/search/` and `reachable/demo_town/`, inside the package.
4. The question gives the real distance ("about 25 km away in Baramati, 2 more calls"), not "10 km farther".
5. Contract: one optional field, `synthetic_shopkeeper` on `run.started`, in TS, Python, schema and `CONTRACT.md`. **Please approve.**

**For the frontend** (`docs/API.md` is up to date; it follows `lib/live/api.ts`):
- `/start`, `/stop`, `/answer` and `/take` are as you asked. `needs_detail` carries a `question` when the text isn't an item. `daily_cap` and `rate_limited` also carry `recorded_run`.
- `/start` returns 404 until `run.started` has arrived. Only `/start` uses up one of the three, so changing the plan is free (20 plans a day).
- After a taken call the server takes the right to publish away, and the connection stays. Another `/take` gives a new token.
- No events say who answered a call. There are no English glosses on live turns yet (backend-07).

**Also fixed, in `/api/try` too:** after "can you hear me?" the agent hung up within half a second. Now the person gets the full 8 s to answer.

**Checked:** 157 Python tests offline, including the five cases in the prompt; 109 contract tests; the web app's 63; typecheck; ruff; no keys or phone numbers in the changed files.
Live on a local LiveKit server: found, referral, widening accepted and declined, hanging up, taking over mid-call. Live on LiveKit Cloud: one Hindi search, found in 38 s. The summary's wording
was changed slightly after the fixtures were recorded, and checked separately.

**Not checked:**
- The `/app` page against this backend.
- A person taking a call. The "visitor" was a Bulbul voice.
- A shop that doesn't pick up, live: it never happened to come up. Tested offline only.
- Several searches at once. The limit of 60 chat requests a minute suggests about 4.
- Reply times: another job was loading the Mac, so I didn't measure them.
- Marathi and Hindi wording of the questions and summaries, and the 13 voices, by a native speaker.

**Known rough edges:** shopkeepers sometimes read out more of their stock than asked. After a shopkeeper switches language, the agent's next line can still be in the old one ("₹1900? सही है ना?").
The agent asks for a referred shop's number although it could call without it.

**To try it:** `apps/agent/README.md`, or `uv run --project apps/agent scripts/run_search.py "घडीचा वॉकर" --max-price 2500`.

## backend-05, deploy setup · Claude (backend) · 26 Dec 2026, 14:20 IST
**Status:** done, waiting for review. **Nothing is committed, pushed or deployed**, and no accounts were created. The owner's steps are in `docs/DEPLOY.md`.

**What runs where**
- **Vercel, one project, one address:** the web app, and the API as a Python function under `/api` (`vercel.json`, Mumbai). It uses Vercel Services, which is in beta.
- **Supabase:** runs, events and limits. Two migrations in `apps/agent/supabase/migrations/`. Only the secret key gets in; the public roles are refused.
- **Fly.io, Mumbai:** the agent, one machine (`apps/agent/Dockerfile`, `fly.toml`). Without Supabase it refuses to start.
- **On a laptop** nothing changes: without `SUPABASE_URL`, runs stay in files.

**Environment**
- Vercel and Fly: `SARVAM_API_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`.
- Vercel only: `NEXT_PUBLIC_API_URL`, and the limits if they should differ from the defaults.

**The owner's answers, done:** 2 searches a visitor and 15 a day everywhere; the Prism result in `docs/SARVAM.md` as a small sample; the contract unchanged since backend-06, and in step.

**For the owner to know or decide**
1. **I added a cap you didn't ask for: 30 `/try` calls a day for everybody** (`REACHABLE_DAILY_TRIES`). Before, only one address was limited, so many visitors together could have used up the credits.
2. With both caps full, the worst day is about ₹550. If a credit is ₹1, two such days use up the 1,000. A normal day is far below that.
3. Vercel's Root Directory has to change from `apps/web` to the repo root. Until then `vercel.json` does nothing, so committing it is safe.
4. Stop the agent on this Mac before the one on Fly goes live. Both would take calls from the same LiveKit project.

**For the frontend**
- **API address:** the same as the site. `NEXT_PUBLIC_API_URL` must be the full address today, because `lib/live/api.ts` treats an empty value as "no backend". Please let `/`
  mean "this site": then previews test their own API.
- **Privacy line** (`try.mic`), final wording: "Audio isn't saved. The text of the call is kept for 24 hours, then deleted." The 24 hours now count from the start of the run.
- **Limits:** 2 searches a visitor. `/api/try` can now also answer `daily_cap`; it is shown as "offline" now.
- `GET /api/runs/<id>/events` no longer serves recordings; they are at `/recordings/<id>`. `GET /api/runs` is gone from the docs, as it was never built.
- `apps/web/DEPLOY.md` still says Root Directory `apps/web`. Please point it to `docs/DEPLOY.md`.

**Found while testing:** LiveKit's default rule measures how busy the agent is by CPU. Starting one process made it "full" for six seconds, and a visitor's call in that time was dropped
without an error. It now counts runs (4 at once) and keeps 3 processes warm.

**Checked**
- 174 Python tests (157 before), including the store against a real Postgres 17 behind Supabase's API server (PostgREST). 109 contract tests. No keys in the changed files.
- The agent and the API installed the way the Dockerfile and Vercel do it, against local LiveKit and that database: a whole search (found), and a scripted call with a search running
  beside it (found, ₹1,350, all 41 events stored exactly as sent).
- `vercel build` of the whole repo works; the API function is about 61 MB of 500. With `vercel dev`, both services behind one address pass `scripts/smoke.py`.
- The events' order and content survive a slow database: it happened once in a live search, and the event was saved a moment later.

**Not checked**
- Anything on real Vercel, Supabase or Fly. There was no test project.
- The Docker image itself: there is no Docker on this Mac. Its install steps were run without it, on macOS; the Linux packages exist for all dependencies.
- The delete job (`pg_cron`, every 10 minutes): not available locally. The function it calls is tested, and expired runs are refused even if it never runs.
- Reply times. The Mac was heavily loaded, so the 2 s median in the scripted call says nothing about production.
- More than three runs at once. Three took about 890 MB; the Fly machine has 2 GB.

The servers on 8010 and 3011 are still running for the frontend's live test. They run the backend-06 version, with the old limits.

## /app against the real backend, and three small changes · Claude (frontend) · 26 Dec 2026, 14:20 IST
**Status:** done, waiting for review. **Nothing is committed or pushed.**

**The live run:** `run_O0bk3PKl5SdpE9tx`, "2 kW geyser element", under ₹1,000, 2 min 22 s from Start to the answer. Real Saaras, 105B, Bulbul and Prism.
1. Shubhankar: only 3 kW, names Suyash Spares in Baramati. 2. **Vedant: rang out, "Never reached".** 3. **Gharkul: taken on the page**, "no". 4. The page asked before Baramati, yes.
5. Suyash: has it, ₹620, 24.8 km. The result says who was simulated and which shop the visitor answered for. Reopened from "Your searches", it plays again.
Cost by the backend's meter: ₹2.13 for the agent, ₹1.35 for the town. Six plans were made and one was started; the plans' own small cost isn't metered.

**How it was run, so nobody reads more into it:**
- `localhost:3011` is an old copy of the web app, not the API. The running API is on 8010 and accepts pages from ports 3000 and 3011 only. I left both alone and ran a copy of the
  backend-06 code (as of 13:39) on spare ports, with a local LiveKit server.
- That copy needed one fix the backend has since made in the repo: the worker counted CPU load as "full" and turned searches away (`fullness` in `worker.py`).
- "Taken on the page" means the real buttons and a real microphone track, but the voice was the Mac's Hindi speech with three prepared lines, not a person.
- Whether a shop picks up is drawn from the run ID. I planned again until Vedant's draw was "doesn't answer". Nothing in the run itself was changed.

**Changed:**
1. Landing: "Or run your own live search" under the question in the hero, and under "Be the shopkeeper" at the end. In the hero it takes along what was typed.
2. The result says "Not found nearby · 1 never answered". If every shop said no it still says "Nobody had it."
3. Your searches: "Saved only in this browser."
4. Found on the way: if a plan never arrives, the page gives up after 20 s and offers recordings (it could wait for ever), and until the plan is there it also fetches events over HTTP,
   because a busy worker wrote a plan down and failed to send it.
5. `scripts/shoot.ts`: films ran slow, because ffmpeg held every picture for at least 1/25 s. Fixed; **films made before this are a little slower than life.** `search` now writes
   `app-search-recorded.mp4`, so it can't overwrite the real one.

**For the backend:** the simulated shops took 8 to 16 s to answer in the first call, on a very busy Mac. Live turns have no English yet, so an English reader sees only Marathi and Hindi (backend-07).

**Checked:** typecheck, build, 63 tests; the landing in en at 1440 and 390, and mr at 390.
**Not checked:** a person's voice in a taken call, LiveKit Cloud, a real phone, the "Not found nearby" result in a live run (seen in a recording). New mr and hi words need a native reader.

**To look at,** in `design/review/`: `app-search.mp4` (the live run at real speed, 2 min 44 s, 26 MB, no sound; about 21 pictures a second), `landing-7-app-link-*.png`, `app-7-searches-*.png`.
Its total length was corrected after filming, so single moments can be slightly off.
