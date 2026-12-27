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

## frontend-06c: waiting for the voices, and what the page needs from them · Claude (frontend) · 26 Dec 2026, 15:10 IST
**Status:** done since; the report is further down (16:25 IST). Kept for the format request.

**For the backend, so the files fit the first time.** `prompts/backend-06c-voices.md` leaves the format of `cues.json` open. Proposed, one per run:
```json
{ "run": "demo-referral", "calls": { "call-1": { "file": "call-1.webm", "duration_ms": 31200,
  "turns": [{ "turn_id": "call-1-t1", "start_ms": 0, "end_ms": 4100, "voiced": true }] } } }
```
1. `turn_id` as in the run's `call.turn` events, every final turn listed, in the order spoken. Times are counted from the start of that call's file.
2. A new voice says a line faster or slower than it was said in the run. With sound on, the page follows the cues instead of the events' times, so the files needn't match the recorded timing.
   Natural gaps between turns, please; nothing for the ringing.
3. `voiced: false` turns: `start_ms` = `end_ms`, no silence in the file. The page gives them reading time.
4. A call nobody answered has no file and no entry.
5. One mixed mono file is enough: who is speaking comes from the cues. Older Safari can't play WebM/Opus; if it is cheap, add `call-1.m4a` next to it, otherwise those visitors get the text.
6. `save_run.py --with-audio`: the same format, so the film and the page use one player. There `start_ms` and `end_ms` are what was really heard.

**For whoever wrote `frontend-06b-film.md`:** `localhost:3011` is a web server. The API was on 8010 and has to allow the page's port in `REACHABLE_WEB_ORIGINS`.

## backend-06c, voices for the recordings · Claude (backend) · 26 Dec 2026, 15:25 IST
**Status:** done, not committed. Next is backend-07, after review.

**1. The six recordings have voices.** `apps/web/public/voices/<run>/`: one sound file per call and `cues.json`. 18 calls, 105 turns, 8 min 46 s. The largest search is
317 KB of WebM; everything is 2.9 MB, with `.m4a` copies for older Safari. The agent has its own voice and each of the 12 shops has another, with the phone filter on the shop's side.
- **Sarvam: about ₹15.60 at list price**: Bulbul 9.67 (4,833 characters), Saaras 3.52 to check the result, and about 2.40 for two test searches (estimated). Table in `docs/SARVAM.md`.
- **Checked:** Saaras transcribed all 105 turns; every price and every yes or no came back as written. **Nobody has listened to them.** Please do, before they go on the landing page.
- A masked number is read as "nine eight, *tone*, three six four". Two misspellings by Saaras ("5 L-चा", "Bigwan Chowk") are respelled before reading, in the sound only.

**2. Demo-town calls now keep their real sound**, if both sides are synthetic. It is deleted with the run after 24 h, and no address serves it.
- **Tried with two real searches** (local LiveKit, Postgres in place of Supabase). All simulated: kept, saved with `save_run.py --with-audio`, and Saaras heard the right words in all 6 cues.
  A "visitor" (a script with a Bulbul voice) taking over 6 s into the call: nothing kept, including those 6 s.
- `--with-audio` refuses a run with a masked number in it, because the sound would still contain the digits.

**3. Contract: unchanged.** The page finds the files from the recording's name, so `voices` on `run.started` isn't needed.

**"Never voice a visitor":** no event says who answered, so it is now written down in `fixtures/runs/answered-by.json`. A shop's line gets a voice only if that says `simulated` or
`invented`; a run that isn't listed is refused. For the three `demo-*` runs I checked it against what the simulated shops spent on Bulbul. `live-found` run through the script came out with
its 3 shop turns silent (then deleted).

**For the owner:** a third migration, `20261226150000_run_calls.sql`, before the agent is deployed (`docs/DEPLOY.md`). Without it searches work, but no sound is kept.

**For the frontend** (format in `docs/API.md`; your 11 voice tests pass with these files):
- Your proposal, with one difference: times stay on the call's own clock, because `withVoices` can hold a line back but not bring it forward. The pauses are the call's own.
- My first draft had `v` and `picked_up_at`. Both are gone; `Cues` still lists them, and nothing uses them. New: `file_m4a`.
- "Audio isn't saved" stays true wherever a visitor speaks (`/try`, taking a call). Don't say it about a whole demo search.

**Tests:** Python 201 passed and 5 skipped (those 5 passed against Postgres 17), contract 109, ruff and types clean, no keys in the files.
**Not tested:** Safari, real Supabase or Fly, a person taking over a call.
**Files:** `apps/agent/` (new: `voices.py`, `call/recorder.py`, a migration, `test_voices.py`; `av` is now named as a dependency, it was already installed), `scripts/voice_recording.py`,
`save_run.py`, `play_shopkeeper.py` (a pace), `fixtures/runs/answered-by.json`, `apps/web/public/voices/`, `docs/API.md`, `SARVAM.md`, `DEPLOY.md`.
**Still running:** the servers on 3011 and 8010 and their agent, from before. May I stop them now?

## frontend-06c, Listen on recordings, and the film with sound · Claude (frontend) · 26 Dec 2026, 16:25 IST
**Status:** done, not committed. Stopped for review. frontend-07 waits for this review and for backend-07.

**1. A recorded search can be heard**, in `/app` and `/replay`. Sound is off until *Listen* is pressed; the choice lasts for the session.
- The voice, the lit words, the waveforms (real levels) and the thread on the map run on one clock. In the films, a line lights within 53 ms of its voice.
- At 2× and 4× the voices stay at 1× and the pauses inside a call shrink.
- A call's sound is fetched when it starts to ring, not before. If it doesn't load, the words go on and one line says so.
- *Listen* in the result plays that call, one at a time. The landing has *Hear a call* (first call of `demo-referral`).
- Added: where a visitor spoke, the label is "Voice: Sarvam Bulbul. The agent is synthetic.", since "shopkeepers are synthetic" would be untrue there.

**2. The film.** `film-search-16x9.mp4` and `film-search-1x1.mp4`, 62.3 s, 60 fps, with the calls' own sound.

| The run (first and only attempt, demo town, nothing spliced) | |
|---|---|
| Asked | a double-bed mosquito net with a zip, in Marathi, up to ₹1,500 |
| Calls | 3: never answered; a "no" that named Shinde Traders; Shinde Traders has it, ₹1,350, 5 in stock |
| Start to found | 91.7 s (result on screen at 92.6 s) |
| Language | Marathi, with some English words |
| Cost | ₹2.45: agent ₹1.24, simulated shops ₹1.21 |

**Differs from the prompt:**
- **62 s, not 25–45.** Speech stays at 1× and nothing is cut out, so it can't be shorter. Under 45 s means dropping part of a call: your decision.
- The film is this run played back in `/app`, not a screen recording of it live. The page was slowed while filming so that Chrome could keep up, then put back to real time.
  Waiting runs at 4× and says so. Some moments still repeat a picture, for 0.2 s at most.
- There is no "Asks before widening" label, because this search never had to ask.
- The English captions are my translations (`film-run/gloss.json`), not Mayura's. Someone who reads Marathi should check them.

**For the backend:** `cues_from_sound` took a 5 ms click at 15.68 s on the agent's side for speech, so `call-2-t2` ended at 15,700 ms. I set it to 8,820 in the film's copy only.

**Checked in Chrome:** `/app`, `/replay`, landing, `/try`; yes and no to widening; mute, pause, reload, keyboard, less motion; no Web Audio, missing files, missing cues, `.m4a` only.
Types clean, build passes, tests 75 of 75. One earlier run failed "different shops get different marks" in `lib/mark`, which I haven't changed. It passed in every run since, 6 of them alone; cause not found.

**Not tested:** nobody has listened to any of this, films included; I only measured timing and level. Safari and Firefox, a real phone, a screen reader, native readers for the new mr and hi lines.

**Files:** `apps/web/` (new: `lib/run/voices.ts`, `sound.ts`, `use-voice.ts`, `components/VoiceNote`, `views/home/HearCall`, `scripts/film.ts`).
`design/review/`: the two films, `app-listen.mp4` (20 s with sound), `film-run.jsonl` and `film-run/`, 24 stills `listen-*`. The `.mp4` files are ignored by git and stay local.

## backend-08, languages · Claude (backend) · 26 Dec 2026, 16:30 IST
**Status:** done, not committed. Next is backend-07, after review.

**Eight languages work in real calls: Marathi, Hindi, English, Tamil, Telugu, Kannada, Bengali and Gujarati.** That is everything on the greeting wheel and in the pickers, plus Gujarati.
Everybody in these calls spoke with a Bulbul voice. **No person has tried the five new ones, and no native speaker has checked the wording.** Details in `docs/LANGUAGES.md`.
- **`/try`:** one call in each of the eight, with a scripted shopkeeper. Each opened in its language, asked for the item and the price, read ₹1,350 back and ended with "yes, ₹1,350".
- **Demo town:** searches in all five new languages, 12 in all. Each was sent on by the first shop to one on no list, and ended with the right shop and price.
  Five are saved with their real sound: `demo-ta-found`, `demo-te-found`, `demo-kn-found`, `demo-bn-found`, `demo-gu-found`. One Marathi search afterwards still worked.
- **Replies:** median 1.5 to 2.0 s in five languages. Hindi 1.9 to 2.9, Gujarati 2.0 to 3.0, Bengali 2.9, but those ran while the laptop was rendering video, so don't compare them.
- **Sarvam: about ₹67** at list price, partly estimated (table in `docs/SARVAM.md`).

**Problems the calls showed, now fixed**
- Bulbul drops the tens of a number in Kannada (₹1350 is heard as 1300), so numbers are written out in words there.
- LiveKit's plugin refused the Tamil, Telugu and Kannada voices, which ended those calls at once.
- **From my 06c:** the buyer waited for the sound file before seeing the verdict, 20 to 56 s on a busy laptop. It is now finished in the background: 2 to 4 s.
- `save_run.py` looked for unmasked phone numbers in Latin and Devanagari digits only. Now in every script.

**Not fixed**
- **Bengali asks "did you hear right?" where it means "did I"**, also in the saved `demo-bn-found`. Please have a Bengali speaker look before that one is shown.
- Telugu "వెయ్యిన్నర" (1,500) was heard as 1,050 or 1,000.5, 3 times of 3. The agent reads prices back, which should catch it; not tried.
- Gujarati "સીડી" (ladder) is written "CD" in the transcript.
- If a shopkeeper pauses mid-sentence, the agent answers into the pause. Seen in 5 of these calls, all on the busy laptop.

**For the frontend**
- The list to offer: `["mr-IN", "hi-IN", "en-IN", "ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN"]`. The pickers in `TryView.tsx` and `views/app/Ask.tsx` have only mr, hi and en; they can offer all eight.
  The greeting wheel is already within the list, and can add Gujarati.
- For a search, send the language as `call_lang` too. The two shops of each new language are only rung when `call_lang` is theirs.
- `/api/try`: `item` can be in any of these scripts; it is translated to `lang` first (about a second). Leave it out for the demo item in that language.
- `recordings.ts` picks up the five new runs by itself. Your 80 tests pass with them; I haven't looked at the pages.

**For the owner:** `REACHABLE_OPENING_LANGUAGE` is gone from `.env.example` and no longer read, because the request says the language. You can delete it from `.env`.

**Contract:** unchanged. **`docs/DEPLOY.md`:** the third migration was already in step 1.2, so nothing to add.
**Tests:** Python, contract (164) and web (80) pass, ruff clean, no keys in the files. The 5 database tests are skipped; I didn't run them against Postgres this time.
**Files:** `apps/agent/` (new: `spoken.py`, `bulbul.py`, 10 shops in `demo_town/shops/`, `tests/test_languages.py`), `scripts/play_shopkeeper.py`, `scripts/save_run.py`,
`fixtures/runs/`, `apps/web/public/voices/demo-{ta,te,kn,bn,gu}-found/`, `packages/run/test/fixtures.test.ts`, `docs/LANGUAGES.md`, `API.md`, `SARVAM.md`, `.env.example`.
**Stopped:** the servers on 3011 and 8010 and their agent, and all of my test servers.

## backend-06d, ask before calling · Claude (backend) · 26 Dec 2026, 17:05 IST
**Status:** done, not committed. The owner sent this one before backend-07, which is still to do.

**1. Towns.** `GET /api/towns` lists the demo towns with their languages and centre. `POST /api/search` takes `town`; distances, order and "search further away" start from there.
An unknown one gets `400`: "no demo town 'pune', only phaltan, baramati".
- **There are two: Phaltan (20 shops) and Baramati (3).** frontend-06d also expects towns for the languages of backend-08. They don't exist: that prompt allowed two shops per language in
  an existing town, and they are in Phaltan. **For the supervisor:** is that enough for the picker, or do you want a town per language?

**2. Questions.** A vague request gets up to 3, one at a time, in the buyer's language: size or model, highest price, by when. Tap an option, type something, or "Search anyway".
The answers are in `brief.set` before the plan is shown.
- **20 requests, 3 rounds: no questions at all for the 10 complete ones,** and none about something already said. The 10 vague ones got 14 to 16, all of a useful kind.
- **It asks too little rather than too much:** never the size of a pressure cooker or the model for a phone cover. I left that, because tuning on the test requests would spoil the numbers.
- **Live, three searches and one stopped before calling:** tapped answers in Marathi, a typed one from Baramati, "Search anyway" after a question and at once.

**Contract** (as the prompt asks; TS, Python, schema and `CONTRACT.md` together): new `brief.question` and `brief.answer`, and `needed_by` on `brief.set`. `v` stays 1: old runs are still valid.
`openQuestion(state)` is the one to show; the stage stays `briefing` until there is a plan.

**Fixed on the way: the planner lost sizes.** "inverter battery, 150 Ah" was searched as "inverter battery", also without questions. In the first live run the shop was never asked about
"folding", though the buyer had said it. All sizes are kept now (22 of 22 tried).

**Found, not fixed: a price told but not recorded.** In one live call the agent said "I've noted the price, ₹5,200" and hadn't. The search rang two more shops, and the summary said that shop
hadn't told its price. It happened in 1 of the 3 live searches; worth its own task.

**For the frontend**
- **Send `town` to get questions.** Without it (as `/app` does today, with `origin`) nothing is asked, so today's page keeps working. I'll remove `origin` when you no longer send it.
- `POST /api/search/:id/reply` with `question_id` and `option_id` or `text`; `POST /api/search/:id/skip`. The `201` has `questions`, how many to expect at most. All in `docs/API.md`.
- Show **Start** only after `brief.set`: before it `/start` is `409 no_plan_yet`. After a size or a typed answer the plan takes 1 to 2 s more.
- `needed_by` is also in `must_have`, as a phrase in the language of the calls. Show one of them.
- **Fixture: `demo-questions`**, a real run with its sound: 3 questions, one typed answer, one tapped, one skipped, then a wheelchair in Baramati. It appears among the recordings by itself.
  Your 85 tests and the typecheck pass with it; I haven't looked at the page.

**Not checked:** the wording of the questions by a native speaker (8 languages), and live questions in the five newer languages. The price suggestions are 105B's guesses.
**Sarvam:** about ₹10 at list price, partly estimated. Details in `docs/SARVAM.md`.
**Tests:** Python 306 passed and 5 skipped (they need a database), contract 176, web 85, ruff clean, no keys in the files. My test servers are stopped.
**Files:** `apps/agent/` (new: `search/clarify.py`, `search/ask.py`, `tests/test_clarify.py`; `road_km` in every shop file is now per town), `packages/run/`, `scripts/measure_questions.py`,
`run_search.py`, `fixtures/runs/demo-questions.jsonl`, `apps/web/public/voices/demo-questions/`, `docs/API.md`, `CONTRACT.md`, `SARVAM.md`.

## Lost price, and backend-11 Pune · Claude (backend) · 26 Dec 2026, 17:30 IST
**Status:** done, not committed. backend-07 is still to do. The lost price had no prompt of its own; backend-11 says it comes first, so I did it first.

**1. Lost price: fixed.** If a shop has the item and the agent recorded no price, Prism now looks for one in the transcript, among numbers that were really said. On 41 real calls it found the lost
₹5,200 and agreed with the recorded price in the other 40. It costs next to nothing. It can't find a price that is only written in words.

**2. Pune.** First in `GET /api/towns`. The buyer is at Shree Controls Chowk on Narhe Gaon Road. 15 invented shops on real roads:
- **Near, 6:** Narhe 3, Dhayari 1, Sinhgad Road 2 (0.4 to 4.7 km). Ranvata Hardware in Narhe is on no list, so only a referral leads there.
- **Farther, 9:** Katraj 3 (5.3 to 5.5 km), Bibwewadi 3 (7.7 to 8.7), Market Yard 3 (10.4 to 11.7). One Market Yard trader speaks Gujarati.
- 11 speak Marathi, 3 Hindi, 1 Gujarati. No two shops in Pune sound the same. I looked for all 15 names on OpenStreetMap and the web and found none. That doesn't prove there is no such shop.

**Where the distances differ from the prompt** (road distances from OSRM, not my choice):
- Katraj is **5.3 to 5.5 km** from that chowk, not 6. The question says "about 5.4 km".
- Market Yard is **over 10 km**, not 5 to 10.
- Anand Nagar itself is 5.7 km away, so the shop "near Anand Nagar" is a little before it, at 4.7 km. Otherwise it would need the buyer's yes.

**3. The question** now reads as in the prompt, in all 8 languages and for Phaltan too: "Katraj is about 5.4 km away by road, 2 more calls. Should I call them?"
- It asks about **one part of the city at a time**, so a yes to Katraj isn't a yes to Market Yard. It starts with where a shopkeeper sent us, else the nearest.
- Searches in Pune stay in Pune, and those in Phaltan and Baramati never go there.

**4. Three real searches, with sound.** Prices and every yes or no match the shops' lists, and I had Saaras listen to all 46 turns again.
- `pune-near`: LED bulb, first shop, ₹110.
- `pune-referral`: 6 foot ladder. A shop on Sinhgad Road names Ranvata Hardware in Narhe: ₹2,450.
- `pune-farther`: drill machine. Three shops don't have it, one says Katraj, the buyer agrees, and the first shop there has it for ₹2,650. 4 calls, 2 min 46 s.
- `pune-near` was run twice. The first summary gave the price twice, because the agent's note only repeated it. Such notes are dropped now.

**For the frontend (06e)**
- **Map box: south 18.435, west 73.795, north 18.500, east 73.890.** It holds every shop and the whole driving route to each (those need 18.4447 to 18.4894, 73.8102 to 73.8794), with a margin.
- Middles for the labels: Narhe 18.4447, 73.8217 · Dhayari 18.4588, 73.8122 · Sinhgad Road 18.4700, 73.8220 · Katraj 18.4530, 73.8610 · Bibwewadi 18.4750, 73.8620 · Market Yard 18.4855, 73.8700.
- `center.name` is "Narhe" and `name` is "Pune". `to_area` in a question is the part of the city.
- A request without `town` still starts in Phaltan, because today's page sends `origin`. **Send `town: "pune"` to make Pune the default.**
- The three recordings turn up in the list by themselves. Your 91 tests and the typecheck pass; I haven't looked at the page.

**Not checked:** a call to the Gujarati trader, and live searches to Bibwewadi or Market Yard (plans and offline tests only). The new question by a native speaker, and the 14 new voices by ear.
**Seen, not changed:** Dongarmatha asked who was calling and the agent went straight on to the price. It had said so in its first sentence.
**Sarvam:** about ₹13 at list price, partly estimated. Details in `docs/SARVAM.md`.
**Tests:** Python 322 passed and 5 skipped (they need a database), contract 209, web 91, ruff clean, no keys in the files. My test servers are stopped.
**Files:** `apps/agent/` (`demo_town/town.py`, 15 new files in `shops/`, `places.py`, `search/`, `call/verdict.py`, tests), `packages/run/test/fixtures.test.ts`, `scripts/save_run.py`, `run_search.py` (starts in Pune
by default), `fixtures/runs/pune-*.jsonl`, `apps/web/public/voices/pune-*/`, `docs/API.md`, `SARVAM.md`.

## frontend-06d (the start of a search) and frontend-06e (Pune) · Claude (frontend) · 26 Dec 2026, 17:50 IST
**Status:** both done, not committed. 06e came in while I was finishing 06d, so there is one report. frontend-07 has not been started.

**06d**
- **Place line** at the top of `/app`, remembered in this browser. The list is `GET /api/towns`, limited to towns we have a map of, each with its first language, and "Live search runs in demo towns for now."
- **Empty page:** India at night on the globe, the chosen town as one warm point with its name, "What do you need?" beside it.
- **Questions** as numbered lines with choices to tap, a line for your own words, and "Search anyway". Answers settle into the limits sentence. Built on backend-06d's real events and endpoints; `/app` now always sends `town`, so **`origin` can go**.
- **Start:** 3 s from the globe to the streets while the first call is already starting. Phones and reduced motion crossfade.
- "Tomorrow" is a limit now too, because the backend can answer with it.

**06e**
- **Map:** `pune.json` 435 KB (Phaltan's is 308), in the backend's box. Buildings and small lanes only around the six areas. `pune-web.json` (125 KB) is the main roads for the way down.
- **Pune is the default: "Narhe, Pune ▾".** A visitor who stays in Pune downloads no other town.
- Labels for the six areas. They can move 26 px at most: with more, Market Yard was drawn south of Bibwewadi on a phone.
- **The question:** the camera takes 1.5 s to get both ends in, then the map is still. In Phaltan it still freezes at once, as before.
- Landing and the X film stay on Phaltan.

**Bugs the real runs showed, fixed**
- A search from Baramati landed on black, without streets, and the globe pointed at Phaltan.
- `pune-farther` listed "Dongarmaatha Hardware · Not called" under the call to Dongarmatha Hardware: a name is written down as it was heard. Now matched by who named it and how it sounds. **During the calls before that one it still shows the misheard spelling.**

**Different from the prompts**
- The globe sways 15° each way instead of going round: there is only a picture of India's side.
- Seen from orbit, the three towns are a few pixels apart, so changing town hardly turns the globe.
- There is no town per language: the backend has none.
- `app-pune.mp4` plays the calls at 4×. At their own speed it would be almost 3 minutes.
- Without WebGL everything still works, but only Phaltan has a still picture of its streets. For Pune and Baramati the picture of India stays.

**Checks:** 92 tests, typecheck and build pass. In Chrome: skip, own words, keyboard only, a lost answer, a lost start, town remembered, reduced motion, no WebGL, New search, yes and no to the question, landing, `/try`, `/replay`.
- **Way down, Radeon Pro 450:** median frame 16.7 ms, 95% under 33.4 ms, worst usually 50 to 130 ms. Later runs at 11% battery were capped at 30 fps.
- Once the browser closed by itself in the reduced-motion check. No crash log, and it passed in the 3 other runs. Not explained.

**Not tested**
- **No live search against the real backend:** it costs Sarvam credits. The questions ran against `scripts/stand-in.ts` (the API's shapes, invented questions; its events pass the contract's schema). The town list was read from the real `towns()`.
- Safari, Firefox, a real phone, a screen reader. The new Marathi and Hindi words by a native reader, also नऱ्हे / नर्हे and सिंहगड रस्ता.

**For review:** `design/review/flow-*.png` (26), `app-flow.mp4`, `pune-*.png` (24), `app-pune.mp4`. The films are git-ignored. The `flow-*` set was taken before Pune became the default, so it shows Phaltan.
**New files:** `lib/map/towns.ts`, `lib/app/{towns,questions}.ts`, `views/app/{Place,Questions}`, `scripts/stand-in.*`, `public/map/{pune,pune-web}.json`, `public/map/work-night*.webp`.
**Stopped:** my servers on 3210 and 8130.

## Live search from Narhe, and the Pune film · Claude (frontend) · 26 Dec 2026
**Status:** not committed. The owner asked for no more work on Phaltan and Baramati, so I stopped there.

**The live search** (real backend, a private copy, runs kept in files): "drill machine" from Narhe. Two questions (700 to 800 watt, up to ₹3,500), three questions about going farther (Katraj, Bibwewadi, Market Yard), 8 calls, 6 minutes, no page errors. **Nobody had it.** ₹12 at Sarvam (agent 6.1, town 6.0).

**Fixed on the page**
- "8 shops in Narhe don't have it" when most were elsewhere. It now says "8 shops we called".
- Ghumtara Pumps was listed "Not called" while it was called: the name had been written in Devanagari.
- "not specified" was shown as a place.
- Four "recommended" labels on the map. Only the newest has one now; the list still says it for each shop.
- "700 to 800 watt · Any price" had its capital in the middle.
- An area's name stayed under a shop's name after the question was answered.
- Seen while filming: in a narrow window a long call was covered in grey haze, and the panel had dark patches on the way down.

**For the backend, from this run (not changed by me)**
1. **A wrong "no".** Dongarmatha, the shop that sells the drill, answered "नाही, मी खरा माणूस नाही. हे demo गावातलं दुकान आहे. मी computer आहे." The verdict was `has_item: no`, `p_yes` 0.055. It never said whether it has a drill, so by product rule 3 this is `unknown`. It probably cost the search its answer.
2. The same line: the simulated shopkeeper took "do you have a 700 to 800 watt drill?" as "are you real?".
3. Navpaya answered in Hindi. The agent's next sentence is marked `hi-IN` but is mostly Marathi: "ठीक है, समजलं. तुम्हाला दुसरी कोणती दुकान माहिती आहे का…"
4. `place_hint: "not specified"` should be left out. `name: "घुमतारा pumps स्वामी विवेकानंद मार्गे"` has the address in it.
5. The summary ends "Nobody had it, so there was no need to ask about price and distance."

**The film:** `design/review/film-pune-16x9.mp4` and `film-pune-1x1.mp4`, 68 s, 60 fps, -16 LUFS, from `pune-farther` and its recorded voices.
- **Played in full at 1×:** call 1 up to the referral, question and answer in call 2, all of call 4. The rest, with all of call 3, goes by silently at 12×, and the picture says so. All the speech would make it close to 2 minutes. `film-pune/cut.json` lists what is heard.
- The globe is there for about 2 s, then the way down at 2×. The question about Katraj stays 1.4 s longer than in the run, so it can be read.
- The captions are my translations (`film-pune/gloss.json`). Someone who reads Marathi should check them.
- **Nobody has listened to it.** I measured level and timing only.
- Filmed again after the haze fix. In the panel a line lights at most 98 ms from its voice (wide) and 20 ms (square). The films are git-ignored.

**Checks:** 94 tests and typecheck pass. The live run was replayed through the fixed page. After the haze fix I compared still pictures only; the full browser checks were not run again.


## Price not confirmed, and backend-07 (Mayura, Dictate) · Claude (backend) · 26 Dec 2026, 18:28 IST
**Status:** built and tested, not committed. The page still needs its part, see below.

**1. The price rule: done on the backend.** If a shop has it and no price was recorded or found, the summary says "has it, 0.8 km away. Price not confirmed.", in all 8 languages, with or without a budget.
105B never words that case, so it can't guess. Tested in every language. The rule is in `docs/CONTRACT.md`. **The ledger is the page's**, and today it leaves the price out without a word.

**2. The call step: English under every turn (Mayura).** The turn goes out first, and the English follows 0.6 to 1.6 s later. **It adds nothing to the call:** the agent answers after 0.41 s (median)
with it, 0.43 s in earlier calls without.
- Mayura makes real mistakes: "साडेतेराशे" (1,350) became 3,300. So Prism checks each line and a doubtful one gets no English. In the recordings that is 17 of 115 turns.
- The recordings have their English lines now.
- Item names stay with 105B: Mayura made "Tarpon" of a tarpaulin.

**3. The result step: the summary in the buyer's language.** Mayura writes it in Tamil, Telugu, Kannada, Bengali and Gujarati. In Marathi and Hindi 105B is better, so it stays. If a number or the
meaning doesn't match, the plain sentences are used. It takes 3.4 to 4.7 s in those five languages, about 2 before. That is a wait at the very end.

**4. The ask step: speaking (Dictate).** `POST /api/dictate`, 15 s, 10 a visitor and 60 altogether a day. Language right in 10 of 10 phrases, and "3… no, 5 litres" gives 5. The phrases were read by Bulbul,
**so a person still has to try it.** We store no audio.

**Cost, please decide:** Mayura is about half of what a search costs us. 1 call ₹1.07, 4 calls about ₹5.50, 7 about ₹7.80 (the last two partly estimated). With 15 searches a day that is
₹22 to ₹120, simulated shops included. **691.51 credits are left** (dashboard, 18:20). To save, English could be only for the shop's turns.

**The code calls these Sarvam products now:** Saaras v4, sarvam-105b, sarvam-105b-conversations, Prism, Bulbul v4 Flash, Mayura, Dictate, Document AI.
Mayura is live in every search. **Dictate and Document AI are reachable only through the API until the page has its buttons**, so please don't list them in the README before that.

**For the frontend**
- **Missing price:** show "Has it, price not confirmed" in the ledger and wherever a `yes` has no `price_inr`: `Ledger.tsx`, `Verdict.tsx`, `RunPage.tsx` (171, 195), `outcome.yes`, `recordings.ts` (72).
- **Microphone in the ask box:** send the recording as the body, no form, and stop at 15 s. Put the text in the box so the buyer can correct it, then search with `source: "voice"`. Details in `docs/API.md`.
- English lines need nothing: `gloss_en` arrives with a repeat of the same turn, and the page already shows it.

**Not good yet:** English lines guess "his" or "her". The planner turned a Tamil "folding walker" into nonsense Marathi in one search, and nobody had it. The new wording in 8 languages hasn't been read by native speakers.

## backend-10, a photo of a label or list (Document AI) · Claude (backend) · 26 Dec 2026, 18:28 IST
**Status:** built and tested, not committed. It has no button yet.

`POST /api/photo` gives the line for the ask box, and from there everything is as today, with the same questions. A list gives a choice: "Which one should I look for?"
- **10 of 10 pictures read correctly, and the item right in all 9 that had one**; the birthday card was refused with "Only the label, please." 1.6 to 1.9 s.
- I drew those pictures, and the handwriting was a font. **Real photos and real handwriting are untested.**
- JPEG, PNG and WebP. 4 MB, not the 5 in the prompt, because Vercel refuses more than 4.5. 5 a visitor and 30 altogether a day.

**Two things differ from the prompt**
- **"Delete after reading" is only half possible.** We store nothing, but Sarvam keeps the picture for 8 days and I found no way to delete it. We remove place and camera data first. The page should say so; the sentence is in `docs/API.md`.
- **We can't tell that a person is in the picture,** only that there is no item in the text. A person holding a label would be read.

**For the frontend:** a photo button. Shrink the picture to about 2,000 px, send it as the body, and search with `source: "photo"`.
**For you, before the next deploy:** run the fourth migration, `20261226190000_speak_and_photo.sql`. I have only read it through, never run it. Without it neither button works on the deployed site. Pillow is a new dependency of the API.

## backend-09 step 1, can a real phone ring? · Claude (backend) · 26 Dec 2026, 18:28 IST
**Not today, but yes once you have a phone number, and that needs your KYC.** I read the docs and looked at your Sarvam account. I created, rented and called nothing.

- **What is missing:** the account has no phone number. Phone numbers → Rent from Sarvam → Individual → email → KYC → buy a number. The docs don't say how long KYC takes. **Only you can do this.**
- **Price:** ₹3.90 a minute with the line, so ₹7.80 for 2 minutes, plus about ₹59 for the number for 30 days, without GST. The number **renews by itself**. It comes out of the same credits. Whether hackathon credits
  are an exception isn't stated.
- **One call to one number** is a single request, so the allowlist can be on our side.
- **Our backend during the call:** yes. Verdict and referral can become events as they happen. **The talk itself would not appear line by line:** I found no live feed of phone calls. The transcript comes when the agent uses a tool, and at the end.
- **Languages:** all our eight, with the same models. The voice is fixed for the whole call, ours changes with the shopkeeper.
- **Open:** whether their call recordings can be turned off. Our rule is no recordings, so this comes first in step 2.

**My view: worth it as one proof for the video, not as the way searches are made.** The browser call shows more: live lines, checked prices, changing voices. If KYC isn't through by the time you film, skip it.
Details in `docs/SARVAM.md`. **I'm stopping here for your go.** The pause fix is next and doesn't depend on this.

**Tests for all three:** Python 358 passed and 5 skipped (they need a database), contract 209, web 94 (one of them, `mark.test.ts` "different shops get different marks", ran over its 5 s limit twice while this Mac was busy and passes with more time), ruff clean, no keys in the files. My test servers are stopped.
**Sarvam:** about ₹76 at list price, partly estimated.
**Files:** new `apps/agent/reachable/gloss.py`, `search/photo.py`, `tests/test_gloss.py`, `test_photo.py`, the migration. Changed: `api/`, `call/worker.py`, `runlog.py`, `sarvam.py`, `settings.py`, `store.py`, `usage.py`, `search/`,
`pyproject.toml`, `uv.lock`, `scripts/save_run.py`, `play_shopkeeper.py`, `fixtures/runs/`, `.env.example`, `docs/` (API, SARVAM, CONTRACT, DEPLOY, BUSINESS).

## The wrong "no", and the budget story for the film · Claude (backend) · 26 Dec 2026, 19:16 IST
**Status:** done, not committed. `pune-budget` is a real run, saved with its sound. **Listen to call 2 before you film it**, see below.

**1. The wrong "no": fixed, in both places.**
- **The verdict:** if a shopkeeper never says whether they have it, it is `unknown` now. Prism is asked "do they say yes?" and "do they say no?" instead of "did they answer?". On 89 real calls no right verdict changed; two that were this mistake did.
- **The simulated shop** says it is a computer only when the caller asks. "This is the shopkeeper speaking" used to set it off.
- The agent asks for the item once more if the answer isn't about it. No live call has needed that yet.
- Not solved: "हो, बोला" (yes, go on) as the only answer still counts as a yes.

**2. Over the budget.** It already didn't count as found. Three things were missing or wrong:
- The question didn't say so. Now: "Ranvata Hardware has it, but for ₹4,200, which is over your limit. Katraj is about 5.4 km away by road, 2 more calls. Should I call them?" In all 8 languages, with sentences we already had.
- It would first have rung nearby shops that hardly sell such things. Now it asks first. Likely shops nearby are still rung before, and the unlikely ones if there is nowhere further.
- **The budget could get into the item's name**, so the agent asked shops for "a drill up to 3,000 rupees". That broke the first live run. 1 of 12 requests before, 0 of 12 after.
- The summary has to give the price of every shop that has it, or the plain sentences are used.

**3. The town.** Bhakkam (Sinhgad Road) sends you to Ranvata (Narhe) for a drill: ₹4,200. Dongarmatha (Katraj) has the same kind for ₹2,650. Prakashvat is now "light bulbs, tube lights and fans", as on its shelves, instead of "electrical",
which made it a likely shop for a drill.

**4. The run, from Narhe, in Marathi:** "ड्रिल मशीन हवी आहे, 3000 रुपयांपर्यंत"
| | Shop | Result | Call |
|---|---|---|---|
| 1 | Bhakkam Hardware | no, names Ranvata | 26 s |
| 2 | Ranvata Hardware | yes, ₹4,200, over | 26 s |
| | *Question about Katraj, yes after 3 s* | | |
| 3 | Dongarmatha Hardware | yes, ₹2,650 | 32 s |

**1 min 49 s in all, found. ₹4.89** at list price (our agent 3.08, the shops 1.81).

**It took three runs, not one** (13 calls, ₹26.59 together). In the first the budget was in the item's name. In the second the agent asked for the wattage, my script answered 500 watt, and both drills are 750 watt, so Ranvata's no was right.
In the third no question came. **When you film it live and it asks for a size, say that any will do.**

**What isn't good in this run**
- **Call 2: the shop says ₹4200 and the agent repeats "चौवीसशे वीस रुपये?", 2,420.** The shop corrects it, and the price in the ledger is right. But it can be heard. 105B gets numbers wrong when it says them in words.
- The Marathi summary is clumsy and starts with the dear shop.
- Also seen, in the second run: the summary called the 750 watt drill at Dongarmatha a "500 watt" one, and the verdict was yes (0.67).

**For the frontend:** nothing has to change. The question is still `widen_area`, with a new sentence. The run is in the list by itself, and your tests pass. Nobody has looked at it on the page.

**Tests:** Python 381 passed and 5 skipped (they need a database), contract 220, web 95, typecheck and ruff clean. My test servers are stopped.
**Files:** `call/verdict.py`, `call/prompt.py`, `demo_town/mind.py`, four shops in `demo_town/shops/`, `search/` (`loop.py`, `order.py`, `plan.py`, `words.py`), tests, `packages/run/test/fixtures.test.ts`, `fixtures/runs/`,
`apps/web/public/voices/pune-budget/`, `docs/SARVAM.md`, and in `docs/CONTRACT.md` one half-sentence: `unknown` also when they never said.

## The film from pune-budget · Claude (frontend) · 26 Dec 2026
**Status:** done, not committed. `design/review/film-budget-16x9.mp4` (59.8 s) and `film-budget-1x1.mp4` (59.6 s), 60 fps, -16.1 LUFS, English captions. The 68 s film (`film-pune-*`) is on hold and still there.

- **Opening, 11 s:** globe, typing "drill machine", two questions, plan. **`pune-budget` has no questions.** These two are real, word for word, from my live search from Narhe earlier today. They are played by `scripts/stand-in.ts`,
  and I gave the answers for the film ("Any is fine", "₹3,000"), which make the same request as `pune-budget`. The film says "Questions from a second real search" while they are there.
- **At 1×:** "Do you have a drill machine?", the referral, ₹4,200, the question to the buyer, and all of the exchange about ₹2,650. The question stays 1.4 s longer than in the run, so it can be read.
- **At 8×, silent, and labelled:** "Greeting, sped up. It says it is an AI." and "Rest of the call, sped up."
- **Left out of the sound:** in call 2 the agent repeats ₹4,200 as 2,420 and the shop corrects it. That part is in "Rest of the call, sped up". The words pass by in the panel.
- The captions are my translations (`film-budget/gloss.json`). Mayura's English in the panel is hidden in the film, so that there are not two versions. A Marathi reader should check mine. **Nobody has listened to the film.**

**Fixed on the page, because this run showed it:** a shop over the buyer's limit came first in the result, in green, above the one that fits. Now the shops within the limit come first, in the summary's order. The other one is among "Also called" with
"Over your limit", also in the list during the search, and it isn't green on the map. If only dear shops have the item, they are still the result, and it says so. New words: `verdict.over` in en, mr and hi (native reader please).

**Checks:** 96 tests, typecheck and build pass. The result was looked at in English at 1440 only.
**Not changed, please decide:** a verdict of `unknown` reads "Never reached", but since today it also means "they never said".
**Files:** `scripts/film.ts`, `scripts/stand-in.ts` (`FILM=`), `lib/run/outcome.ts`, `components/Ledger`, `views/app/RunPage`, `scene/model.ts`. My servers are stopped. No Sarvam credits spent.

## Three bugs in the film, and a new pune-budget · Claude (backend) · 26 Dec 2026
**Status:** done, not committed. `pune-budget` is replaced by a new real run, with its sound. **The film was cut from the old one and has to be cut again.**

**1. "Who is calling?"** The agent answers with one fixed sentence, "I'm Reachable's AI assistant, calling for a customer", and asks for the item again. If they have already said they have it, it goes on from there.
Code says the sentence, not 105B. In all 8 languages, with tests. Two real calls with a scripted shopkeeper who asks right after the intro: in the first the sentence came twice, because 105B repeated it. Fixed, and right in the second.
The simulated shopkeeper only asks if the caller hasn't said who they are.

**2. Prices.** 105B turned ₹4200 into words itself, and got it wrong. Now it writes digits and code says the words, in all 8 languages. 4,200, 2,650 and 1,350 have tests, and Saaras heard all 24 right when Bulbul said them.
If 105B still writes another price, or one in words, the agent says "₹4200, is that right?" instead, and a price nobody said isn't saved.

**3. The run, from Narhe, in Marathi:** "ड्रिल मशीन"
| | | Result | Call |
|---|---|---|---|
| | Question: how many watts? | "750 वॅट", typed: the options were 500, 700, 1000 and any | |
| | Question: the most you want to pay? | "₹3,000 पर्यंत", an option | |
| 1 | Bhakkam Hardware | no, names Ranvata | 40 s |
| 2 | Ranvata Hardware | yes, ₹4,200, over | 27 s |
| | *"…over your limit. Katraj is about 5.4 km away by road, 2 more calls. Should I call them?"* | yes, after 3 s | |
| 3 | Dongarmatha Hardware | yes, ₹2,650, 3 in stock | 29 s |

**3 calls, 2 min 4 s, found. ₹5.56** at list price (our agent 3.56, the shops 2.00). One search, first try. Both prices are right in the saved sound too (Saaras heard them so). The tests before it cost about ₹6.
The script answers the questions after 1 s each, so they go by fast. They are in the fixture as `brief.question` and `brief.answer`.

**What isn't good in this run**
- Call 1: the shop's first answer names Ranvata for "ladders and rope", which nobody asked about. Asked who has a drill, it names Ranvata for that.
- The Marathi summary still starts with the dear shop, and is clumsy.

**For the frontend:** `pune-budget` now has its own questions, so the stand-in from the second search isn't needed. Call 2 has no wrong price in it, so nothing has to be left out of the sound. Turn ids and times are new: 120 events, and `cues.json` is new.
I haven't looked at the run on the page.

**Not checked:** no native speaker has read the new sentences and number words. 105B read all 396 number words of Marathi, Hindi, Bengali and Gujarati back right.

**Tests:** Python 424 passed and 5 skipped (they need a database), contract 220, web 96, typecheck and ruff clean. My test servers are stopped.
**Files:** `call/rupees.py` (new), `call/agent.py`, `numbers.py`, `prompt.py`, `record.py`, `demo_town/mind.py`, tests, `scripts/run_search.py` (a reply that matches an option taps it), `scripts/play_shopkeeper.py` (`who`),
`fixtures/runs/`, `apps/web/public/voices/pune-budget/`, `docs/SARVAM.md`, `docs/LANGUAGES.md`.
**Next:** the pause fix.

## Worker 3: Token Factory and language detection · Claude (worker 3) · 26 Dec 2026
**Status:** built and tested offline, measured against the real API. **Not wired in, not committed.** New files only:
`apps/agent/reachable/tokenfactory.py`, `apps/agent/reachable/langdetect.py`, `apps/agent/tests/test_tokenfactory.py`, `apps/agent/tests/test_langdetect.py`.
The measuring scripts are outside the repo (my scratchpad). Ask if you want them as `scripts/measure_tokenfactory.py`.

### 1. Token Factory
`GET /v2/models` (no key needed) lists the serverless chat models: `gemma4`, `deepseekv4.1-flash-1017` / `-1214`, `qwen38-27b`, `glm5.3`, `glm5.3-flash`, plus 105B.
**Every open model costs more per token than 105B** (105B ₹10/₹25 per 1M in/out, introductory price until the end of 2026; gemma4 ₹35/₹90; deepseek ₹14/₹55; qwen ₹18/₹230).
So moving the town off 105B costs more. What it buys is keeping 105B's 60 requests a minute for our agent. The GLM models can't turn thinking off, so I left them out.
The OpenAI-style `Authorization: Bearer <key>` works on `/v2/chat/completions`, and so does `max_completion_tokens`.

**The shopkeepers: the same 10 turns, twice each, per model** (Bhakkam Hardware in Marathi: no drill → names Ranvata, hammer yes, ₹310, "are you a machine?";
Navpaya in Hindi: tile cutter yes, ₹3,100, "₹3,100, right?", taps → names Jalvahika, "are you a real person?"). The prompt, schema and checks were `mind.py`'s own, and Prism read every reply.

| Model | Turns right (auto checks) | Median / p90 / max s | ₹ per turn | Read by me |
|---|---|---|---|---|
| sarvam-105b | 20/20 | 0.21 / 0.29 / 0.60 | 0.012 | Once listed all its stock unasked ("बाकी आमच्याकडे पितळी कुलूप, हातोडी…") |
| **gemma4** | 20/20 | 0.26 / 0.42 / 0.58 | 0.040 | Shortest, most like a counter: "नाही, ड्रिल मशीन नाहीये." "मी मशीन आहे." |
| deepseekv4.1-flash-1214 | 20/20 | 0.83 / 1.41 / 2.03 | 0.024 | Good, but slow, and twice the output tokens |
| qwen38-27b | 19/20 | 0.36 / 1.14 / 1.70 | 0.033 | Said "हो, हातोडी आहे" with no stock id, so mind.py would reject it |

The checks: the right stock ids, no number that isn't on the list, the price when asked, the right referral, "computer/मशीन" when asked, the right language, and Prism `invents` < 0.5. All ten turns are easy ones, so the table separates the models on speed and cost more than on quality.
**Pick: `gemma4`** (`TOWN_LLM`). Sarvam's page says it "is not specifically tuned for Indian languages". Its Marathi and Hindi were fine here, but **I did not test it in ta, te, kn, bn or gu.** Until someone does, keep those shops on 105B (see the wiring).

**The backup for our agent.** `with_backup` starts 105B. If 105B raises, or says nothing within `BACKUP_AFTER_SECONDS` (2.0 s), the reply comes from `BACKUP_LLM` (gemma4) through LiveKit's OpenAI plugin. The Sarvam plugin refuses models that aren't Sarvam's.
Only the start of a reply is guarded: once 105B has said a word, starting over would say it twice. 105B Conversations started its reply in 0.15 to 0.64 s in 12 of 12 tries.
Forced failures (the real call prompt, `record_availability` and `record_price` as tools, three shop replies in Hindi and Marathi):

| Forced | Tries | Answered by | From failure to first word | Second step (words after the tool result) |
|---|---|---|---|---|
| error (key refused, 403) | 17 | gemma4, 17/17 | 0.18 to 0.95 s, most under 0.45 | gemma4, 0.10 to 0.47 s |
| slow (a server that never answers) | 17 | gemma4, 17/17 | 0.18 to 0.74 s after the 2 s wait, so 2.2 to 2.7 s from the start | gemma4, 0.09 to 0.67 s |

In all 34, gemma4 made the right tool calls: `has_item` was right every time, and `record_price(3100)` came when the price had been said. Its notes were English ("2 feet size"); 105B's were in Hindi or Marathi.
**The ledger** says who answered. For example `{"gemma4": {"replies": 18, "backup": 18, "llm_in": 17625, "llm_out": 522, "rupees": 0.66}}`; 105B's replies are counted with no tokens, because the session counts those already. One backup reply costs about ₹0.037.
**Not tested:** a real LiveKit call with the backup in `llm_node`. I drove the LLM streams directly, not through an `AgentSession`.

### 2. Language detection
Product: Sarvam's language identification, `POST /text-lid` (₹0.35 per 1,000 characters, at most 1,000). Translate's `source_language_code: auto` does the same job; I measured both.
The set: 32 shopkeeper replies, mostly real turns from `fixtures/runs`. mr 12 (7 mixed with English, 2 romanised as Saaras writes them), hi 6, en 4, and ta, te, kn, bn, gu 2 each. Plus 8 of our agent's lines, among them the Navpaya one.

| | Right | Time |
|---|---|---|
| `/text-lid` | 31/32 replies, 8/8 agent lines | 0.50 to 1.89 s, median about 0.6 s |
| Mayura, `auto` | 31/32 | median about 1.2 s (0.5 s for English); ₹2 per 1,000 characters |
| `guess` (local, by words) | never wrong; it decides 29 alone and leaves 3 open | 0 ms |
| `guess`, then `/text-lid` for what it leaves open | **32/32** | 0 ms for 29 of 32 |
| `tag` on our own lines | 8/8 | 0 ms |
| today's `LanguageRouter.route` on our own lines | 4/8 | |

Both Sarvam products called "नाहीये! सकाळपासून नुसते फोन चालू आहेत, ठेवा आता." Hindi. **0.6 s is too long to wait for before each reply**, so `ShopLanguage.heard` decides from the words when they are clear (two marker words or more, or a script that isn't Devanagari).
Otherwise it starts `/text-lid` at the end of the shopkeeper's turn, and `settled()` waits at most 0.3 s for it before the reply.
**The Navpaya bug** was the router, not the detection. `route` tags every Devanagari sentence with the last language it heard, so "ठीक है, समजलं. तुम्हाला दुसरी कोणती दुकान माहिती आहे का?" became `hi-IN`. `tag` reads the sentence itself, and says `mr-IN`.
**Then 105B has to answer in Hindi.** A call in Marathi and a shop answering in Hindi, real 105B Conversations, 12 replies each:
without a note **3/12** came out all in Hindi. With `langdetect.note("hi-IN", "mr-IN")` at the end of the instructions for that reply, **12/12**. Without a note, the gemma4 backup answered a Hindi shop in Hindi 16 of 18 times; twice it said "₹3100, बरोबर आहे ना?". So it needs the note too, and it gets it: the note goes into `chat_ctx`, which both models read.

### Cost
About **₹10 at list price**, estimated from the token and character counts: the shopkeeper comparison ₹2.5, the backup runs ₹2.7, language ID and Mayura ₹3.6, the note test ₹0.6.
A third backup run was not planned: an import ran the test script again, ₹0.8 of the total. I could not read the balance.

### Wiring for backend (exact)
1. **`usage.py`:** add `"lid_chars", "open_llm_rupees"` to `What`, and `"lid_chars": 0.35 / 1e3, "open_llm_rupees": 1.0` to `RUPEES`.
   Until then, my code adds neither to the meter, so a report never holds a cost it can't price.
2. **`demo_town/mind.py`, `Shopkeeper`:** in `__init__`, `self._ledger = tokenfactory.Ledger(meter, "town")`. In `_checked`, in place of `ask_json(self._client, …, meter=self._meter, side="town", …)`:
   ```python
   model = tokenfactory.TOWN_LLM if self.shop.language in ("mr-IN", "hi-IN") else settings.PLAN_LLM
   answer = await tokenfactory.ask_json(
       self._client, model, instructions(self.shop), self._said, reply_schema(self.shop),
       ledger=self._ledger, max_tokens=250, temperature=0.4,
   )
   ```
   `tokenfactory.ask_json` meters 105B as `llm_in`/`llm_out`, as before, and open models as `open_llm_rupees`. Prism stays as it is.
3. **`call/agent.py`, `ShopCaller`:**
   - `__init__`: `self.shop_lang = langdetect.ShopLanguage(brief.lang, self._client, meter)`, `self._call_lang = brief.lang`, `self.ledger = tokenfactory.Ledger(meter, "agent")` and `self.backup = tokenfactory.Backup(self.ledger)`.
   - `_on_heard`: `lang = self.shop_lang.heard(text) if event.is_final else self.shop_lang.current`.
   - Everywhere else: replace `self.router.current` with `self.shop_lang.current`, and `self.router.route(sentence)` (in `_right_price` and `tts_node`) with `langdetect.tag(sentence, self.shop_lang.current)`. Then `LanguageRouter` is unused in `agent.py`.
   - `llm_node`, at the top: `lang = await self.shop_lang.settled()`, then `if extra := langdetect.note(lang, self._call_lang): chat_ctx = _with_note(chat_ctx, extra)`.
   - `llm_node`, the stream: `primary = Agent.default.llm_node(self, chat_ctx, tools, model_settings)` and `_by_sentence(self.backup.stream(primary, chat_ctx, tools, model_settings), check)`.
4. **`call/line.py`**, after `meter.add_session(...)`: keep `caller.ledger.report()` with the cost, e.g. `store.save_cost(run_id, {**meter.report(), "models": …})`. The cost is saved in `worker.py`, so the ledgers have to reach it from there.
5. `.env.example`: `REACHABLE_TOWN_LLM=gemma4`, `REACHABLE_BACKUP_LLM=gemma4`, `REACHABLE_BACKUP_AFTER_SECONDS=2.0`.
6. **`docs/SARVAM.md`**, rows to add: Token Factory: `GET /v2/models`, no key, prices and the reasoning switches per model; Bearer auth works (verified 2026-12-26).
   `/text-lid`: 31/32, median 0.6 s, the Marathi line it gets wrong (verified 2026-12-26). gemma4 with a forced tool call: right in 20 of 20 shop turns (verified 2026-12-26).

No change to the event contract. Importing `livekit.plugins.openai` added about 7 s on this loaded machine (load average 150), once per worker.

**Checks:** my 60 tests pass. The whole Python suite: 502 passed, 5 skipped (they need a database). ruff is clean.
**Not checked:** a real call with the wiring in; gemma4 as a shopkeeper outside Marathi and Hindi; whether 105B follows the note into ta, te, kn, bn or gu. No native speaker read the marker word lists in `langdetect.py`.

## Worker 4: Content Studio (dubbing, and the shop's own voice) · Claude (worker 4) · 26 Dec 2026, 21:15 IST
**Status:** the dubbing is done and checked. The four films are cut from the frontend's draft render. **They must be mixed again from the final films** (`prepare` + `mix`, free, about 10 minutes), which the frontend
is filming now. The shop's own voice is built and tested offline, and **waits for the owner's sample**. Nothing committed.

**What Content Studio really offers** (docs read 26 Dec, and the dubbing used)
- **Dubbing API:** `POST /dubbing/jobs`, upload, `start`, poll. You give it a file and the languages, nothing else: **no glossary, no transcript, no way to correct a word** (that exists only in the Studio editor). Per speaker it clones the voice. It gives back
  sound (`audio`), `srt` and video. Its files come about 10 s after the job says `completed`. Their links last 6 h. **₹40 a minute of source per language.**
- **Voice cloning API (beta):** `POST /voices/create` from 5 to 60 s of one speaker (10 to 15 s recommended). It speaks only through `POST /voices/clone`, ₹2 per 1,000 characters. **Bulbul's `/text-to-speech` and LiveKit's plugin can't use a cloned voice.**
  `DELETE /voices/delete/{voice_id}` removes the voice and its audio, in the API and in Studio. 50 voices per org on the Starter plan.
- **Consent:** the API has no consent field. Consent is a checkbox in the Studio app only ("I acknowledge and consent to the recording, processing, cloning, and use of my voice…"), and the terms say you must have the right to the voice. So **we keep consent ourselves**: see below.
- **Retention:** "Until an Owner sets a retention period, your workspace's data is retained indefinitely." Content Studio can't have its own period yet, and the dubbing pages say nothing about deleting a job. **The dubbing uploads (the invented shops' turns) stay at Sarvam.** Please set a data period in Settings → Workspace → Data policy.

**1. The dubbed films:** `design/review/dub/film-budget-{en,hi}-{16x9,1x1}.mp4` (git-ignored)
- **Only the shops' 5 heard turns went to the dubbing API, one job a call, one speaker each.** All 8 heard turns in 2 languages would cost at least ₹43, over the 40. With one speaker per job no voice gets mixed up.
- **The agent's 3 turns are its own Bulbul voice** (`ritu_hi_customer`), from lines written in the script, with prices said by `speakable`. That is because **our agent never speaks with a cloned voice, and the dubbing clones.** The agent sounds just as it does on the calls. Each shop keeps its own voice.
- **Prices:** Saaras listened to all 16 dubbed turns: **₹4,200 and ₹2,650 are right in every turn that has them, in both languages.** One thing went wrong first: in English, "four thousand two hundred" ran into the next turn and the cut split it. Now the cut falls where the subtitles break.
- **Fixed by hand:** in English the dub squeezed call-1-t5's end ("in Nar…"), and in Hindi it said "नरे" for Narhe. I had that turn said again through `/voices/clone`, with its dubbed voice as the reference (`fix`). Saaras now hears "Narhe" and "नरहे". It hears "Ranwata" for Ranvata.
- **Timing:** each turn starts where the Marathi one did, and every one ends at least 0.25 s before the next. One was sped up: English call-2-t3 ("…4200 rupees"), by 3.5 % (5.4 s to 5.2 s). −16.0 LUFS on all four.
- **Marked as dubbed:** under the logo, "AI-dubbed English audio · the calls were in Marathi" (1:1: "AI-dubbed English audio"). **For the post text:** "The calls were in Marathi; this English (Hindi) audio is an AI dub made with Sarvam's dubbing. Prices checked against the run."
- **Not good:** the captions stay the film's English in the Hindi version too. The English captions say "Ranavata", "Raanvata" and "Nare" where the dub says Ranvata and Narhe (I told the frontend). **Nobody has listened to the films**, and no native Hindi speaker has read the lines.

**2. "Reachable for shops": the shop's own voice** (`apps/agent/reachable/studio.py`)
- `python -m reachable.studio consent <sample> <shop id> <name>` asks for the owner's statement in their own words and keeps it beside the sample, tied to the file by its SHA-256. `make` refuses to upload without it, or if the file has changed since.
- `make <sample> <lang>` creates the voice and prints the `.env` line, `try` says one line, `list` lists the voices, and **`forget <voice id>` deletes the voice at Sarvam.** (In Studio: Voice library → the voice → Delete.)
- `ShopVoice` stands in for `make_tts(...)` in the bot. **The first thing it says on a call is "नमस्कार, <shop>. हा AI सहाय्यक बोलतोय, आवाज दुकानाच्या मालकांचा आहे."** It has no gendered verb (Hindi and English too). It refuses `side="agent"`, and the languages
  we can't check: a shop in any other language keeps Bulbul. A test checks that nothing in `reachable/call/` imports it.
- The sample, its consent and anything the clone says live in `demo/own-voice/`, which is in `.gitignore`, as is `design/review/dub/`. (That was the one existing file I changed, as the prompt asked.)
- **Not tried for real:** `speak` with a saved `voice_id`, which needs the sample. With a reference clip it works (the two fixes above).

**Wiring for the backend to apply** (I didn't edit these)
1. `apps/agent/reachable/demo_town/bot.py`, in `__init__`, instead of the `self._tts = make_tts(...)` line:
   ```python
   own = studio.own_voice(shop.id)  # from reachable import studio
   self._tts = (
       studio.ShopVoice(own, shop.language, shop.name_local, side="shop", pace=PACE[shop.temperament], rate=RATE)
       if own else make_tts(shop.voice, shop.language, speech_sample_rate=RATE, pace=PACE[shop.temperament])
   )  # fmt: skip
   ```
   The `tts_chars` meter stays right: ₹2 per 1,000 is what Bulbul v4 Flash costs. Latency is higher, one REST call a sentence. Please measure it on a call.
2. `demo_town/mind.py`: for a shop with its own voice, add to its system prompt: "You are the owner's AI assistant, speaking in their voice. If asked, say you are an AI, never that you are the owner." Today it says "the shopkeeper speaking".
3. `.env.example`: `REACHABLE_OWN_VOICE=` (`<shop id>:<voice id>`, e.g. `dongarmatha-hardware:svc-…`).

**From the owner, please:** one WAV (or M4A) file of **10 to 15 s, you alone, in a quiet room**, speaking Marathi as you would at the counter. Save it as `demo/own-voice/owner.wav`. Then run `! cd apps/agent && uv run python -m reachable.studio consent ../../demo/own-voice/owner.wav dongarmatha-hardware "<your name>"`
and type the consent yourself. I suggest Dongarmatha Hardware because it is the shop that has the drill in the film. Any Marathi or Hindi shop works.

**Cost: about ₹33.6** at list price, under the 40: dubbing ₹31.60 (23.7 s × 2 languages), Bulbul ₹0.73, Saaras ₹0.92, the two clone fixes ₹0.36. The trial mix and the one to come are free.
**Tests:** `tests/test_studio.py` 12 passed, offline, and ruff is clean. The full suite wasn't run, because the frontend is filming and needs the CPU. No keys in the files.
**Files (new):** `apps/agent/reachable/studio.py`, `apps/agent/tests/test_studio.py`, `scripts/dub-film.py`. Working files in `design/review/dub/work/` (ignored). Changed: `.gitignore`.
**Next:** when the frontend says the finals are in `design/review`, run `uv run --project apps/agent scripts/dub-film.py prepare && … mix`.

## English that leaves something out, the summary's order, and pauses · Claude (backend) · 26 Dec 2026
**Status:** done, not committed.

**1. Missing facts in the English.** Prism is now also asked whether the item, yes or no, where to get it, the price or the place is missing. On 179 lines it stops 28 of the 32 with something missing (17 before) and 9 of 147 good ones (6 before).
A refused line is translated again by 105B and checked again, so fewer lines stay empty.
`pune-budget` has new English, without new calls. t5: "Yes, you can get drill machines at Raanvata Hardware, Nare Industrial Estate Road, Nare." All 20 turns have English. The shop is spelled Ranvata, Raanvata and Ranavata in different lines.

**2. The summary** starts with the shops within the budget. **I also wrote the saved summary of `pune-budget` again,** Marathi and English, so it is newer than the run. It was made from the run's own results, and the notes say so (`fixtures/runs/README.md`).
"Dongarmatha Hardware has the 750 watt drill machine for ₹2,650, 5.3 km away, and they also said 3 in stock, 13 mm. Ranvata Hardware has it for ₹4,200, 1.0 km away, but it is over your limit of ₹3,000, and they also said 13 mm size."
The Marathi still has "3 इन स्टॉक" in it.

**3. Pauses.** A scripted shopkeeper who stops in the middle of a sentence, 4 calls before and 4 after:
| | Before | After |
|---|---|---|
| The agent spoke into the pause | 9 of 11 | 2 of 10 |
| Reply to a finished line, median | 1.56 s and 1.74 s | 1.52 s |

The two left are the same line: "you, to Shinde Traders … ask". "One minute, let me look" gets a "yes, sure". A line that breaks off and stays that way is answered about 1.5 s later than before. Tested by voice in Marathi only, with a synthetic voice.
The first version still let go too early, 60 ms before the shop's words came. That is fixed, and the numbers above are from after it.

**Also fixed:** 105B sometimes wrote "null" as the place of a named shop, and it was shown as a place. Not in any saved run.

**For the frontend:** in `pune-budget` only `gloss_en` and the two summary texts changed. Ids, times, results and sound are the same. The film has its own English (`gloss.json`), so this only matters on the page.

**Cost: about ₹77,** of which ₹49 for 32 test calls. That is more than I had planned: two rounds had to be repeated, one because the machine was rendering video. About 570 credits should be left; please check the dashboard.

**My mistake:** I ran the formatter over all of `apps/agent` a few times, last at 20:45, and it went over the files of workers 3 and 4 there. `test_tokenfactory.py` and `test_langdetect.py` were rewritten at 20:45. It changes layout only.

**Decide:** should 105B translate all call lines instead of Mayura? It costs ₹0.0025 a line against ₹0.10 to 0.15, and had 28 right of 32 that Mayura had wrong or doubtful. I haven't tried it on ordinary lines.

**Tests:** Python 528 passed (workers 3 and 4's included) and 5 skipped, which need a database. Contract 220, web 97, typecheck clean, ruff clean on my files. My test servers are stopped, nothing is staged.
**Files:** `gloss.py`, `call/pause.py` (new), `call/agent.py`, `call/line.py`, `call/prompt.py`, `call/record.py`, `sarvam.py`, `search/words.py`, `tests/test_pause.py` (new), `test_gloss.py`, `test_call.py`, `scripts/redo_words.py` (new),
`scripts/play_shopkeeper.py` (`pauses`, `pauses-no`), `fixtures/runs/pune-budget.jsonl`, `fixtures/runs/README.md`, `docs/SARVAM.md`.

## The budget film rebuilt, "Didn't say", the unconfirmed price, mic, English lines, photo · Claude (frontend) · 26 Dec 2026
**Status:** all four parts built and tested against a stand-in, not committed. **No real Dictate, Document AI or search call was made**, so no credits were spent.

**0. "Didn't say".** A shop that picked up and never answered the question says so, everywhere a result shows. "Never reached" is only for shops nobody reached.

**1. The film,** from the `pune-budget` of 20:22 with the corrected line: `design/review/film-budget-16x9.mp4` (64.4 s) and `-1x1.mp4` (64.3 s), 60 fps, -16.1 LUFS, peak -1.8 dBTP. They replace the earlier two.
- Longer than 60 s on purpose: the owner said quality matters more than length.
- The questions are the run's own ("750 watt" typed, "Up to ₹3,000" tapped). The note about a second search is gone. At 1×: the eight lines asked for, and the question about Katraj, held 1.6 s longer than in the run.
- At 8×, silent and labelled: "Greeting, sped up. It says it is an AI.", "The shop doesn't have one. Sped up.", "Rest of the call, sped up."
- Captions are `gloss_en`, word for word. ₹4,200, ₹2,650 and ₹3,000 match on screen and in the words.
- **The lines light up at most 0.19 s (16:9) and 0.14 s (1:1) off the voice**; the earlier films had 0.04 s. The Mac was busy.
- **Nobody has listened to it.**

**2. Price.** A shop that has it without a confirmed price says "Price not confirmed": result page, list, open call, slip.

**3. Mic and English.** Mic on `/app` and in the landing's field: tap or hold, stops itself at 15 s, Escape drops it. The words land in the field, and nothing is searched until "Find it". The recording is only in memory. Then `source: "voice"`.
Original / English / Both: starts as Original in live searches and Both in recorded ones, remembered separately. A line without English says "No English for this line."

**4. Photo.** Camera mark, or drop a file on the form. Made smaller in the browser (2,000 px, place and camera data gone). Several items: a choice. "Label only, no people. Sarvam keeps the photo for 8 days." is there before a photo is taken. Then `source: "photo"`.

**Also:** while calls are shown the page now says "The shopkeepers are simulated, the agent is real." It was only on the plan and the result.

**For the backend, please**
1. **Turning English off saves nothing yet.** Mayura translates every live line whatever the page shows. Needed: a field on `/api/search`, e.g. `english: false` by default (unknown fields are refused, so I don't send one), and a way to turn it on during a search.
2. **Photos with people aren't refused.** `no_label` only comes when no item is found, so a person holding a label is read. The page can only ask for "no people".
3. **Names in `gloss_en`:** "Raanvata", "Ranavata" and "Nare" for Ranvata and Narhe. One of them is a caption in the film. If the run changes, I film again.
4. Some English is by 105B now, and the page says "Translated with Sarvam Mayura."

**Checks:** 97 tests, typecheck and build pass. The states of the ask step, and of a call, in en, mr and hi at 1440 and 390, in Chrome with a made-up microphone. The landing's mic in en at 1440 and mr at 390.
**Not tested:** a real voice or photo, a real phone's camera and microphone, Safari, Firefox.
**Native reader:** 35 new lines in Marathi and Hindi: `design/words-to-check-mr-hi.md`. "Didn't say" is also new in ta, te, kn and bn (`lib/speaks/lines.json`).
**To look at:** `design/review/ask/` (78 screens), `ask-voice-mr.mp4` (16 s), `ask-photo-mr.mp4` (12 s). In these the stand-in answers: always the same words, and the drill questions even after a bearing.
**Files:** new `components/{Speak,Show,ShownAs,Growing}`, `lib/live/use-dictation.ts`, `use-photo.ts`, `lib/app/shown.ts`. Changed: `Ask`, `RunPage`, `Listen`, `AppView`, `Landing`, `Transcript`, `Ledger`, `Verdict`, `Ticker`, `ConsentCard`, `CallCard`, `lib/run/outcome.ts`, `lib/live/api.ts`, i18n, `scripts/film.ts`, `stand-in.ts`.

## Three wordings, and the budget film again · Claude (frontend) · 26 Dec 2026
**Status:** done, not committed. `design/review/film-budget-16x9.mp4` and `-1x1.mp4` are new: 64.3 s each, 60 fps, -16.1 LUFS, peak -1.8 dBTP. Same run and voices as before.
- **"referred"**, not "recommended", on the map and in the list. Marathi "दुकानाने सांगितलं", Hindi "दुकान ने बताया" ("a shop told us"): सुचवलं and सुझाया also sound like advice. "Suggested by …" is as it was.
- **No voice for the summary:** "Read it aloud" and the note about it are not shown. No fixture has one today, so the button shows nowhere until a run brings `audio_url`.
- **With a budget,** the plan line ends "…and stop when one has it within your budget."

**Checks:** 97 tests, typecheck and build pass. Plan, call and result in en, mr and hi at 1440 and 390. In the film: frames of the plan, the prices, the question and the result. The lines light up at most 0.13 s (16:9) and 0.03 s (1:1) off the voice.
**Small flaw in the film:** in the short sped-up gap between the agent's first question and the shop's answer, the label already says "Rest of the call, sped up."
**Not done:** nobody has listened to it. "Raanvata" and "Nare" are still in one caption: that is the run's line, see the request above.
**Native reader:** the new words are in `design/words-to-check-mr-hi.md`.

## The demo can be heard · Claude (frontend) · 26 Dec 2026
**Status:** built and tested in Chrome; Safari on the Mac partly; **no iPhone or Android phone was tested**. Not committed.

**What it does now, on the landing, in `/app` and on `/replay`**
- Sound is on unless the visitor muted it. Mute is kept in local storage (`reachable.sound`).
- Until the browser allows sound, the demo shows "Listen to the call". The first click, tap or key anywhere starts the voices. The sentence being said starts over, nothing before it.
- If a press wasn't enough, or a call's sound doesn't load, the control says "Tap for sound" and tries again.
- The control is one drawn button (`components/SoundSwitch.tsx`). Its bars move with the measured voice.

**The landing never had voices.** Its demo now plays the recorded Marathi ones. While they are heard, the lines are the Marathi ones with English under them, in every page language. Unheard, it is shown in the reader's language as before.

**Also decided**
- With sound on, the landing's demo stops at its end ("From the start") and doesn't loop.
- It is quiet when scrolled away, in a background tab, and while the visitor uses the microphone.
- "Listen" on a result plays even when the demo is muted: it was asked for.
- **iPhone silent mode:** the page asks iOS to treat the voices like a video (`navigator.audioSession.type = "playback"`), so they should be heard in silent mode, and other apps' music may stop. A page can't see the switch; otherwise the call would go by unheard under "Mute". The microphone sets it back to "auto" first.

**Tested**
| Where | What happened |
|---|---|
| Chrome, 1440 and 390 (touch), en, mr, hi | Blocked at first, control shows, first press starts the voices from the start of the sentence. Mute is kept over a reload. Still blocked, files missing, microphone, background tab, `/replay`, "Listen": all right. Where the browser allows sound, it starts by itself. |
| Safari 17.6 on the Mac | Landing: heard without a press. `/replay`: once blocked, and the control showed for as long as it was; once heard. Muted earlier: silent, control shows. **No press was tested**, I can't click in Safari from here. |
| iPhone, Android | Not tested: there is none here, and 390 px in Chrome isn't a phone. |

98 tests, typecheck and build pass. On phones the landing's map sits a little higher, to make room. `scripts/film.ts` and `shoot.ts` now start the sound with a click on the page; they were not run.
**To look at:** `design/review/sound/`. **Native reader:** two new lines each, in `design/words-to-check-mr-hi.md`.

## Shopkeepers stay on the item; pune-budget not replaced · Claude (backend) · 27 Dec 2026
**Status:** the shopkeeper fix is done and tested, not committed. **`pune-budget` is unchanged:** both live reruns were spoiled by Bulbul stopping in the middle of the AI intro, so there is no new run and no `pune-budget-v1`.

**1. The fix,** for every demo-town shop (they share one set of rules in `demo_town/mind.py`):
- New rules: without the item, a shop may name the one shop listed for that same item, in the same answer, with where it is, or says it doesn't know where. Never another product. A shop's name once per answer.
- 105B now also says what the caller wants and which referral it uses. Code rejects a line that names goods another shop is listed for that nobody asked about, a referral for something else, or a shop named twice. Rejected lines are written again, as with invented prices.
- Tests: `test_a_referral_names_the_asked_item` over all 18 pairs of different referrals in the town, and the Bhakkam line from 26 Dec ("ladders and rope at Ranvata") is never spoken.

**2. The reruns** from Narhe, "ड्रिल मशीन", 750 W, up to ₹3,000, questions answered. On LiveKit Cloud, because the local LiveKit server I used before was in a scratch folder that has since been cleared.
| | Run 1 (07:08) | Run 2 (07:11) |
|---|---|---|
| Call 1, Bhakkam | "नाही, आमच्याकडे drill machine नाही. रानवाटा hardware, नरे industrial estate road, नरे इथे drill machine मिळतील." Right. | Intro stopped; it misheard the question ("7 म्हणजे काय?"), `unknown`, no referral |
| Prices read back | ₹4,200 and ₹2,650, both right | ₹2,650, right |
| Asked before Katraj | yes | yes |
| AI intro | **stopped after 0.7 s in calls 2 and 3**, then about 14 s of silence | stopped in call 1 |
| Calls, time | 3 calls, 2 min 24 s, found | 4 calls, 2 min 53 s, found |
| Cost | ₹4.71 | ₹6.41 |
Run 1 would be right apart from the intros. But a shop that never heard "I'm an AI" breaks rule 4, so I didn't save it as the film. **Total ₹11.12**, under the cap of 15; a third run would have gone over it.

**Why the intro stopped:** Bulbul sent 0.7 s of sound and then nothing for 10 s ("TTS failed after partial audio… WebSocket receive timeout"). It didn't happen in 26 Dec's run, which used local LiveKit. My pause hold only waits before a reply's first sound after the shop has spoken, so it isn't the cause. I don't know yet whether it's Sarvam or the cloud room.
**A bug this shows:** if the intro is cut off, the agent goes on to the item without saying it is an AI. I'd make it say the intro again when it didn't finish. Not done: not asked for.

**Both runs are kept outside the repo,** in `/private/tmp/claude-501/s/050601706057/scratchpad/` (events only).
**Also:** `scripts/save_run.py` now accepts digits in a name (`pune-budget-v1`).
**Tests:** Python 530 passed, 5 skipped (need a database); contract 220; ruff clean on my files. My servers are stopped.
**Files:** `apps/agent/reachable/demo_town/mind.py`, `apps/agent/tests/test_demo_town.py`, `scripts/save_run.py`, `docs/SARVAM.md`.

## The saved-search lists · Claude (frontend) · 27 Dec 2026
**Status:** done, not committed. The landing stays in Phaltan; nothing else changed.

- `apps/web/lib/run/listed.ts` holds the 12 searches and their order: pune-budget, pune-near, pune-referral, phaltan-net-found, phaltan-widen, phaltan-declined, demo-questions, demo-found, demo-ta-found, demo-te-found, demo-kn-found, demo-gu-found. All three lists use it: the landing's "Or watch a recorded search", `/app` when a search can't start, and "Other recorded searches" on every replay page.
- Everything else is left out of the lists (pune-farther, demo-widen, demo-referral, live-*, demo-bn-found, and pune-budget-v1 once it exists). Their files and replay pages stay: `/replay/pune-farther`, `/replay/live-found` and `/replay/demo-bn-found` answer 200. With every `live-*` hidden, the "test calls" heading on the landing has nothing under it, so it goes too.
- Still linked elsewhere, on purpose: the landing's "hard parts" section links to the test calls it describes, and `/app?watch=<any>` still opens any recording.
- On `/app`, what the visitor typed still moves the matching search to the top (e.g. "geyser" puts phaltan-declined first). That's how it worked before.
- Checked in Chrome: landing en at desktop, mr at phone size, hi at desktop; `/app` in the same three; a replay page. The links come in the order above every time, with no page errors. 100 tests (2 new), typecheck and build pass.
- **The budget film is not refilmed:** `pune-budget` hasn't changed yet (see backend's entry above). I'll refilm when the new run is in.

**To look at:** `design/review/list/` (landing, `/app` in mr and hi, replay).

## The AI intro is never skipped, Bulbul stalls, candidates · Claude (backend) · 27 Dec 2026
**Status:** steps 1–3 done and tested, not committed. **Step 4: one try, not used; `pune-budget` unchanged.** The try cost ₹10.93, so a second would go over the ₹12 cap.

**1. The AI intro.** `ShopCaller.open_call` says the intro and waits until it has played. If it didn't reach them whole (Bulbul stalled, or the line was cut), it says "माफ करा, लाईन तुटली. मी रीचेबलची AI असिस्टंट आहे, एका ग्राहकासाठी फोन केलाय." (all 8 languages, with English for the page), up to 3 times, then hangs up. The item question comes only after a whole intro, and anything the shop says before that gets no reply.
Tests (`tests/test_intro.py`): every pattern of whole and broken intros, up to three, never has the question before a whole intro. Live, in try 1 call 1: the intro broke, the apology and intro came whole, then the question.

**2. Bulbul stalls.** No audio for 1.5 s in the middle of a sentence cancels that stream and says the sentence again, once. Bulbul gives no word timings, so it is the whole sentence, not just the rest. The gap is counted from when audio arrives, not when it plays, and a test checks that slow playback isn't taken for a stall. Every stall and every slow start (over 1.5 s to first audio) is logged with call id, time and LiveKit host.
- **Bulbul alone, no LiveKit:** 12 intros, no stall, largest gap 0.61 s.
- **Local LiveKit** (rebuilt from source, v1.14.1, in `~/.local/share/reachable-livekit/`): **it stalled there too**, twice on the intro of try 1's call 1. Our process wasn't blocked, and the shop's Bulbul stream in the same seconds was fine.
- So it is not LiveKit Cloud. So far only the agent's voice stalls, and only at the start of a call (4 of 4 stalls today). My guess is Sarvam with several of our streams open at once, but I haven't shown it.

**3. Candidates.** `scripts/save_run.py --into fixtures/runs/candidates` writes the events, the sound (`voices/<name>/`) and who answered (`<name>.answered-by.json`) there. Git ignores the folder (its own `.gitignore`; the root one is untouched), and the 24-hour cleanup of the run store doesn't reach it. Try 1 is there as `pune-budget-try1`.

**4. Try 1** (local LiveKit, 07:30, "ड्रिल मशीन", 750 W, ₹3,000):
| Check | |
|---|---|
| Call 1 refers to Ranvata for the drill | yes, but only 60 s in, not in its first answer |
| Every shop hears the whole AI intro | yes: call 1 after the apology, calls 2 and 3 first time |
| Both prices read back right | yes, ₹4,200 and ₹2,650 |
| Asks before Katraj | yes |
It passes the four checks, **but I didn't use it:** in call 1, after the repeated intro, the shop's replies ran into the agent's question. Bhakkam then heard "7" and **read out its whole stock** (locks, hammer, paint, hinges) three times. That is the "other products" your rule forbids, and 86 s of it isn't fit for the film.
3 calls (86, 28, 30 s), 2 min 55 s, ₹10.93 (agent 7.00, shops 3.93).

**Fixed after the try (offline, no cost):** my check from this morning only covered goods that *other shops* are listed for. It now also covers the shop's own stock, other than the item it says the caller wants. All of Bhakkam's stock lines in try 1, and yesterday's ladders line, are caught. None of the 20 good shop answers in today's runs and in `pune-budget` is. Exact matching for English words, so "pan" isn't found in "Panchavati". New test over every shop's stock.

**Tests:** Python 551 passed, 5 skipped (need a database); contract 220; ruff clean on my files. My servers and LiveKit are stopped.
**Files:** `call/agent.py`, `call/prompt.py`, `demo_town/mind.py`, `tests/test_intro.py` (new), `tests/test_demo_town.py`, `tests/test_pause.py`, `scripts/save_run.py`, `fixtures/runs/candidates/.gitignore` (new), `docs/SARVAM.md`.
**Spent today:** ₹11.12 (the two runs this morning) + ₹1.70 (Bulbul alone) + ₹10.93 (try 1) = **₹23.75**.

## pune-budget replaced · Claude (backend) · 27 Dec 2026
**Status:** done, not committed. The new `pune-budget` is one real run, from 07:47 today, on local LiveKit; the old one is `pune-budget-v1`.

| Check | |
|---|---|
| Call 1 refers to Ranvata for the drill in its first answer | yes: "नाही, आमच्याकडे drill machine नाही. रानवाटा Hardware, Nare Industrial Estate Road, Nare इथे मिळेल." |
| Every shop hears the whole AI intro | yes. In calls 2 and 3 only after one retry, see below |
| No shop lists other stock or products | yes, also run through the code check |
| Prices read back right | ₹4,200 and ₹2,650 |
| Asks before Katraj | yes, and the buyer says yes |
3 calls (25, 32, 32 s), 1 min 56 s, found. **₹4.95** (agent 3.04, shops 1.91). The summary begins with Dongarmatha, then Ranvata over the limit.

**What you'll hear in calls 2 and 3:** Bulbul stopped about 1 s into the AI intro. After 1.5 s the agent said the whole intro again, and the shop said a short word over its start. Saaras never wrote that word down, so it has no line. The intro starts about 4 s after pick-up, against 0.6 s in call 1.
I fixed the cues for it (`voices.cues_from_sound`, with a test). Without the fix the shop's line in calls 2 and 3 seemed to begin 6 s early, over the agent's question.

**For the frontend:** `pune-budget` is new: 104 events, new turn ids and times, new sound and `cues.json` in `apps/web/public/voices/pune-budget/`. The film was cut from the old run, which is now `pune-budget-v1` (its events and sound are unchanged; only `run` is renamed). Your `outcome.test.ts` passes with the new run.
**Files:** `fixtures/runs/pune-budget.jsonl`, `pune-budget-v1.jsonl` (new), `answered-by.json`, `README.md`, `apps/web/public/voices/pune-budget/`, `pune-budget-v1/` (new), `apps/agent/reachable/voices.py`, `tests/test_voices.py`, `tests/test_events.py`, `packages/run/test/fixtures.test.ts`, `docs/SARVAM.md`.
**Tests:** Python 555 passed, 5 skipped (need a database); contract 231; web 101; typecheck and ruff clean. My servers and LiveKit are stopped.
**Spent today:** ₹23.75 before, ₹4.95 now, **₹28.70** in all.

## The budget film from the new pune-budget · Claude (frontend) · 27 Dec 2026
**Status:** done, not committed. `design/review/film-budget-16x9.mp4` (61.4 s) and `film-budget-1x1.mp4` (61.3 s), 60 fps, −16.1 LUFS, peak −1.6 and −1.7 dBFS. Cut from backend's `pune-budget` of 07:47 today; they replace the films from `pune-budget-v1`.

- **Opening, 12 s:** "drill machine" typed, then the run's own two questions, answered "750 watt" and "Up to ₹3,000" (in the run the buyer typed them in Marathi; the film's page is in English).
- **At 1×:** "Do you have a 750 watt drill machine?" and the referral to Ranvata in call 1, ₹4,200 and its read-back in call 2, the question before Katraj (held 1.6 s longer, so it can be read), ₹2,650 and its read-back in call 3.
- **Sped up, silent and labelled:** the greetings ("Greeting, sped up. It says it is an AI.") and the rest of each call ("Rest of the call, sped up."). **No turn's text is hidden now:** a sped-up turn shows its own words and English, a little dimmer. The label moved to the corner beside the speed, e.g. "8× · Rest of the call, sped up." (`scripts/film.ts`).
- Captions are `gloss_en` word for word. One still says "Raanvata Hardware, Nare Industrial Estate Road, Nare": those are the run's own words.
- The lines light up at most 196 ms (16:9) and 218 ms (1:1) from the voice.
- `design/review/film-budget.jsonl` and `film-budget/` (cues, calls, `cut.json`) are now the new run. Stills: `design/review/film-budget-stills/`.
- **Worker 4's dubbed films** (`design/review/dub/`) were made from the old film. They no longer match it.
- **Nobody has listened to it.** My servers and the stand-in are stopped; the local build is back to no API address. No Sarvam credits spent.
