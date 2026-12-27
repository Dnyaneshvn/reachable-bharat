# Frontend 09: choose any place, Demo and Real shops

Today `/app` searches from three fixed towns (Pune from Narhe, Phaltan, Baramati). Let the buyer pick any place in India,
and add a toggle between two modes. The backend worker is building the API from `prompts/backend-12-anywhere.md` at the
same time. **Build against the contract and fixtures it writes** (`docs/API.md`, section "Anywhere", and
`fixtures/api/anywhere/`). If they aren't there yet, wait for them rather than inventing your own.

## Rules
- Work in `apps/web`. Don't commit or push.
- No new map provider and no keys: draw the area with the same town map we have, from the roads `/api/area` returns.
  Buildings may be missing in a new place, and that's fine. Keep the look.
- Keep Pune, Phaltan and Baramati, and every replay, exactly as they are.
- Every new string goes in `lib/i18n/en.json`, `mr.json` and `hi.json`.

## 1. Choosing the place
- In `views/app/Place.tsx`: the three towns stay as quick choices, plus a search box ("Search any place in India") with
  results as you type, from `/api/places`.
- **"Use my location":** the browser's location, only when the buyer taps it. Round to 3 decimals before sending, look
  it up with `/api/places/reverse`, and show the place's name. If the buyer refuses or it fails, say so in one line and
  leave the search box.
- Show the place's language ("Calls in Tamil"). If the backend says the state's language isn't supported yet and Hindi is
  used, show that in one plain line.

## 2. The toggle: Demo · Real shops
A visible two-way switch at the top of the map, **Demo · Real shops**, on the same place and map. Demo is the default.

**Demo:** invented shops around the place, each labelled **Simulated**, and the full search as today.

**Real shops:** the real shops from `/api/area`, on the map and in a list: name, kind, distance. No prices, no stock, no
phone numbers, and nothing that looks like an answer from the shop. Above the list, exactly this:

> **Next: Reachable will phone these shops through Sarvam Voice Agents.**
> Until then, try the demo: the same search with simulated shops.

The search button in this mode is disabled and reads **"Calling with Sarvam Voice Agents: next"**. A link under it
switches to Demo with the same place.

If the real shops couldn't load, say "Real shops couldn't load right now" and keep Demo working. Credit
"© OpenStreetMap contributors" wherever real shops or new-place roads are shown.

## 3. Check it
- Tests for the place search, location refused, the toggle, the Real-shops wording, and the disabled button.
- With the fixtures, and later the backend: a place in Tamil Nadu and one in Karnataka in both modes, on desktop and on a
  phone-sized screen. Screenshots in `design/review/anywhere/`.
- Typecheck, all tests and `next build` pass.

## Report
- what you built, file by file;
- the screenshots;
- anything in the contract that didn't fit, and what you did about it;
- test counts and build result.
