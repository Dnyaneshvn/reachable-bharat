# frontend-06b · A short film of one real search, for X

The X teaser is illustrative (fictional shops, typed dialogue). This film is its proof: **one real search on `/app`**
with the real agent, the demo town and real call audio. It will be posted as a quote of the teaser. Same rules:
work in `apps/web/scripts/` and `design/review/`, don't commit, no attribution.

## The run
- Real backend (localhost:3011), not fixtures. One search, chosen so it shows the loop: a "no", a referral,
  a found. Take one call yourself (your mic) if it fits; otherwise all simulated shopkeepers.
- Don't retry until it looks good and splice. If you need several attempts, keep **one whole run** and say which
  attempt it was. Save its event log as `design/review/film-run.jsonl`.

## The cut (25–45 s, 1920×1080 and 1080×1080, 60 fps)
- Screen capture of `/app` at 1440 wide, scaled to fit, with the browser chrome removed.
- **Real time with honest speed-ups only:** waiting (ringing, planning) may run 2–4×, marked by a small mono
  label "2×" in the corner while it's sped up. Speech plays at 1× so it can be heard.
- **Audio:** the real call audio (agent and shopkeeper voices) as it was heard; room tone under the gaps. No music,
  or a very quiet bed only under the sped-up parts.
- **Captions** for every spoken line (call language, English under it), in our type, burned in, so it works muted.
- Small labels only where they help: "Plan", "Call 1", "Referral", "Asks before widening", "Found".
- First frame: the ask line with the item already typed. Last frame: the result ledger, held for 2 s.
- A line at the end, small: "Real agent on Sarvam. Demo town: shops simulated."
- No zoom-punches, no glitch, no typewriter, no fake cursor movement.

## Deliverables
`design/review/film-search-16x9.mp4`, `film-search-1x1.mp4`, `film-run.jsonl`, and a note with the measured
numbers from the run: number of calls, time from Start to found, languages used, cost if the backend logs it.
Report and stop.
