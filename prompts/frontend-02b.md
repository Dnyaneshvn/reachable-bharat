# frontend-02b · Small fixes from the frontend-02 review

Short task. Same ownership and rules as before. Stage only `apps/web` and `design`.

1. **The privacy line on `/try` must be exactly true.** "तुमचा आवाज रेकॉर्ड होत नाही" is not: the agent stores the
   call's transcript and events (`apps/agent/runs/*.jsonl`). Say: audio is not saved; the text of the call is
   kept to show the result (mr/hi/en). Check with the backend's `docs/API.md` and fix the wording if that differs.
2. **Put "सुचवलं" on the referral thread itself** (Suyog Mattress → Shinde Traders, the white line), not beside the
   green call thread from the buyer. In `01b` and `04` it reads as if the buyer's call was the referral.
3. **Label collisions on the map:** "तन्मय जनरल स्टोअर्स" sits on top of Suyog's mark and the threads in `01b` and
   `04`. Add simple collision avoidance (offset or hide the lower-priority label; never cover a mark).
4. **"Never reached" at small sizes:** at landing zoom, Varad Bedding House's half-dashed mark still reads as noise.
   Below ~40 px, use fewer rings and longer dashes so the shape stays readable. The ledger stamp is fine.
5. Keep the ledger's "किती खात्री" ("how sure") as confidence in the verdict shown, but add a one-line
   explanation on hover/tap ("how sure we are of this answer"), since 95% next to "नाही" can read as "95% has it".

New screenshots `01b`, `04`, `05` (desktop and phone), then a short report in `notes/HANDOFF.md`.

## Added after the backend-02 review
6. Runs whose `run.started` has `synthetic_shopkeeper: true` (the `live-*` runs) show a small label:
   "Test call: the shopkeeper is a synthetic voice" (mr/hi/en). Never present them as real shops.
7. Visitor partial transcripts can be wrong Latin text ("Oh Aya" for "हो आहे ना"). Show a quiet "…" until the final.
8. `Place.approx: true` (coming from the backend) = an approximate location: draw the shop's mark softer, with no
   exact pin.

## Decision on the live-* recordings (supervisor, after the 02b report)
Keep them public: they are the only replays of the real agent. Do items 6–8 above, and in the recordings list put
them in their own group, **"Test calls with a synthetic shopkeeper"**, below the demo runs, each with a distinct
title from what happens in it ("has it, ₹1,350", "no, referred to Shinde Traders", "nobody answered"), not three
"Double-bed mosquito net" links. Once the backend sets retention (backend-02b item 6), add it to the `/try` privacy line.
