# backend-06d · Ask what's missing before calling

After backend-07. The place now comes from a picker at the top of `/app` (a demo town id), not from the request.
Same rules: no commits until the owner says, no attribution.

- `POST /api/search` takes `town` (a demo town id) and the item text. Reject unknown towns with a clear message.
  `GET /api/towns` lists the demo towns with their language and centre point, for the picker.
- **Clarify with `sarvam-105b`:** look at the request and ask **only what's missing and would change which shop
  says yes**: budget, size/model/variant, by when. At most 3 questions, one at a time, in the buyer's language,
  each with 2–4 suggested answers. Never ask what's already said ("2 kW geyser element under ₹1,000" needs no
  questions). Emit as events (`brief.question`, `brief.answer`) or extend `needs_detail`; update TS, Python,
  schema and `docs/CONTRACT.md` together.
- "Search anyway" (`/api/search/{id}/skip`) goes straight to the plan with what's known.
- Answers become the plan's limits (max price, needed by, size), shown in `brief.set`.
- **Measure** on 20 requests (10 vague, 10 complete): questions asked per request, how many were useful, how many
  asked something already given. Target: 0 questions for complete requests. Write it in `docs/SARVAM.md`.

Offline tests, one live check. Report in `notes/HANDOFF.md` and stop.
