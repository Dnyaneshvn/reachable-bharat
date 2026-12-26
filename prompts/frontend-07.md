# frontend-07 · Speak your request, read every call in English

After frontend-06c. The backend adds Mayura glosses and `/api/dictate` (`prompts/backend-07.md`). Same rules: our
own components from scratch, don't commit, no attribution.

## 1. Speak the request (Dictate)
- In the ask line, a small mic mark at the right of the input (drawn in our line style, not an icon-font mic).
  Press and hold, or tap to start and tap to stop; 15 s at most, a thin amber line under the input fills as time
  passes. The words appear in the input as the buyer's language, editable before **Find it**.
- Microphone refused, too long, nothing heard, daily limit: one quiet sentence under the input each, no modal.
- Works on `/app` and in the landing's hero input.

## 2. English under every call (Mayura)
- Live turns show the original line, then the English gloss in the smaller ink when it arrives (it can come a
  second later; the line doesn't jump: reserve the space).
- Toggle in the column: *Original · English · Both* (default Both), remembered.
- The result summary shows in the buyer's language, English under it.
- A one-line note in the ledger's footer: *"Translated with Sarvam Mayura."* and in the ask line's mic state:
  *"Heard with Sarvam."*

## 3. Languages
- When the backend sends the tested list (backend-08), the language picker and greeting wheel show only those.

Screens of each state at 1440 and 390, en and mr. A 20 s capture of dictating a request in Marathi. Report and stop.
