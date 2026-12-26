# backend-08 · Three more languages, tested for real

After backend-07. The leaderboard counts a language only if the product really works in it, and so do we.
Goal: **Gujarati, Tamil and Bengali** (swap one for Telugu or Kannada if Bulbul's voice is weak), on top of
Marathi and Hindi.

- Demo town: add a small second town per language, or 2 shops per language in an existing town whose shopkeepers
  speak it (say, a Gujarati hardware trader in Baramati). Real roads, invented names, each with its own Bulbul voice.
- The agent: opening line, item naming, price read-back, referral capture and the summary in each language. Check
  numbers and prices ("साडेतीनशे", "முன்னூற்று ஐம்பது") are read and heard correctly.
- **Proof per language:** one live search against the demo town, saved as a fixture
  (`demo-gu-found.jsonl` etc.), plus one `/try` call where the agent speaks it. Write in `docs/LANGUAGES.md`: what
  was tested, what failed, the reply times, and that a native speaker hasn't checked it yet (unless one has).
- Keep the list the web shows (greeting wheel, language picker) in step: only tested languages are offered.
  Give the frontend the list.

Report in `notes/HANDOFF.md` and stop.
