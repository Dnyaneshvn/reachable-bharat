# Lessons carried over

Know-how from my earlier prototypes (written before 25 Dec, not part of this repo's code). These are
ideas and measurements; the code here is written fresh.

## Voice calls in Indian languages
- **Detect the language; don't assume it.** Pinning STT to `hi-IN` turned Tamil speech into half-Tamil,
  half-Devanagari nonsense. Set to `auto`, the same audio came back intact, and Hindi came back unchanged.
- **Use code-mixed mode for STT.** Shop calls mix two scripts in one sentence. A mode that picks one
  language per utterance drops half of it, and plain transcribe turned English words into Devanagari
  ("fabric" → "फैब्रिक"), which hurts the LLM and the tools.
- **Choose the TTS language per sentence, from the text.** With `hi-IN` fixed, Sarvam TTS rejected every
  English sentence ("Text must contain at least one character from the allowed languages"). The call
  looked healthy with a full transcript, but no audio played. Devanagari can be Hindi or Marathi, so
  break the tie with what STT detected.
- **Send TTS whole sentences.** Streaming fragments in the wrong script are what Sarvam rejects.
- **Accuracy over speed for numbers.** One wrong digit in a phone number ends the demo; use the
  `balanced` STT mode, and always read numbers back.

## The search
- **"Never reached" is not "doesn't have it."** Four calls that ring out are `unknown`, not "no".
- **Widening the search is a decision for the buyer.** A real search once called 44 businesses and
  returned courier-only results 98 km away without mentioning that the search had changed.
- **Road distance, not straight-line.** Phaltan → Pune is 85 km straight and 98 km by road.
- **OpenStreetMap is nearly empty for small towns** (one named shop in 10 km around Phaltan). Referrals
  and buyer-named shops matter more than maps.
- **Make the UI a fold of events**, so a recorded run replays exactly like the live one.

## Tone (from my voice-delivery research)
- Real LLMs already choose kind words. What sounds wrong is the voice staying the same.
- A small fixed set of styles, decided before the reply, works better than free-form instructions.
- Keep markers out of history and the transcript: what was spoken must equal what was stored, or the
  interruption trim breaks.
- Measured on `bulbul:v3`: pace curve, blank-line pause, the first-sentence delay. See `docs/TONE.md`.
- Without help, an LLM lost the thread 7 times in 10 after a second "what?". A one-turn hint fixed most.
