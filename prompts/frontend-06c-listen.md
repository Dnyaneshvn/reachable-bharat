# frontend-06c · Hear a recorded search

The backend voices the recorded searches with Bulbul (`prompts/backend-06c-voices.md`): one file per call in
`public/voices/<run-id>/`, with `cues.json`. Same rules: our own components, don't commit, no attribution.

- **Replay plays the voices in sync.** The transcript line being spoken lights up as it plays; the waveforms use the
  real audio levels. The map's thread pulses with the voice.
- **Sound is off until the visitor turns it on** (browsers block autoplay with sound anyway). One quiet control in
  the column: *"Listen"* / *"Mute"*, remembered for the session. Speed controls (1×, 2×) keep the voices at 1× and
  skip the silences instead.
- **Ledger "Listen"** on a call plays that call's audio.
- **Label, small, under the transcript:** *"Voices: Sarvam Bulbul. Agent and shopkeepers are synthetic."* For
  turns marked `voiced: false`, show *"A visitor spoke here; not recorded."*
- Landing: in the how-it-works section, a single *"Hear a call"* that plays the first call of `demo-referral`.
- Loading: fetch a call's audio only when it's about to play. No spinner; the waveform stays flat until ready.
- Reduced motion and no-audio browsers: the text still plays.

Then re-cut the X film (`prompts/frontend-06b-film.md`) **with sound**, from a demo-town run saved with its real
audio (`save_run.py --with-audio`). Screenshots and a 20 s capture with sound. Report and stop.
