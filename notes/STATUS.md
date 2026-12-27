# Status and direction

Updated 27 Dec 2026, evening. Updates and posts close at **12 AM IST on 30 Dec** (the end of 29 Dec).

## Where we're leaning
**Ship features first. Edge-case tuning waits until 29 Dec morning.** A worker that finishes a feature moves to the
next feature, not to polishing the last one. Small bugs go in "Later" below.

## Done
- **Live site:** real searches on https://reachable-bharat.vercel.app (Vercel, API in Mumbai), agent on LiveKit
  Cloud in Mumbai, Supabase in Mumbai with runs deleted after 24 h. First live search: found for ₹1,350 in 37 s.
- **Any place in India (built, not pushed):** place search, "Use my location", Demo · Real shops, the call language
  from the state, Find it waits for the area. Searches passed in Coimbatore (Tamil, with a referral), Mysuru
  (Kannada, with a referral), Kochi, Ludhiana and Bhubaneswar.
- **11 languages (built, not pushed):** Malayalam, Punjabi and Odia added; one live search each, all found.
- **Areas kept in Supabase:** the 5th migration is written (`20261227120000_areas.sql`); the owner runs it.
- **Agent fixes (not pushed):** item names in the call's letters (105B, then transliteration, then Mayura, then
  English); never asks a shop for another shop's number; says the price back once.
- **Landing (not pushed):** the Pune drill search in the hero, Try a live search and Hear a real search,
  "8 tested languages", the clean map glow with `NEXT_PUBLIC_MAP_LOOK`.
- **Price test:** Bulbul v4 Flash read 21 of 24 prices from plain digits; all 3 misses were Kannada. Prices stay as
  words.

## In progress
- **Landing worker:** "How a search runs" follows only the Pune drill search; map colours fixed per step.
- **Main frontend worker:** the `/app` redesign (`prompts/frontend-10-layout.md`). The place picker ships with it.
- **Backend worker:** "Call my phone" core with Voice Agents: one allowlisted number, caps, kill switch. Plan first.
- **Film worker:** sound and zoom pass on the launch film.

## Next, in order
1. **28 Dec:** the owner runs the 5th migration. Push the landing, the backend, then the redesign and the place picker
   together. Untick Token Factory and language detection until they are really in the call.
2. **28 Dec evening:** record the real-time demo on the live site (one take, Coimbatore in Tamil) and update the
   submission.
3. **29 Dec morning:** "Call my phone" live; record a short clip of a real phone ringing.
4. **29 Dec day:** edge cases from "Later", README and landing say 11 languages, final posts.
5. **29 Dec, ~9 PM IST:** freeze. Last update and posts before midnight.

## Later (29 Dec, if time)
- Wire Token Factory (backup for 105B) and language detection into the call, then tick them again.
- Digits in transliterated item names (Tamil digits for "750 watt"?), checked live.
- Odia: one odd line ("do you need any other help?"); the missing English line on the bulb run.
- "Call my phone" sign-in, approval and emails (needs Resend, Google sign-in, sign-ups turned back on).
- The soft halo over built-up areas on the map.
- Native checks: `design/words-to-check-mr-hi.md`, `design/words-to-check-ml-pa-or.md`.
