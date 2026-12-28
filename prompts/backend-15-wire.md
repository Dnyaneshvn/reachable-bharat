# Backend 15: Token Factory and language detection in live calls

## Why
Both are built and measured but not used in a live call. The submission lists every Sarvam product we use, so
each one must really run in a search.
- **Token Factory backup:** if Sarvam 105B errors or hasn't started replying in 2 s, an open model on Token
  Factory replies instead. Forced failures: 34 of 34 answered in under 1 s (notes, 26 Dec).
- **Language detection:** a word list, then Sarvam's language ID when unsure. 32 of 32 right; answering a Hindi
  shop in Hindi went from 3 of 12 to 12 of 12.

## Build (only in `apps/agent/reachable/call/`, `tokenfactory.py`, `langdetect.py`; another worker is in
`requests/` and `phone/`)
1. Wire the backup into the LiveKit call's LLM step, behind `REACHABLE_LLM_BACKUP=on` (default on). Each switch
   writes a run event (existing contract, or a new optional field) so the replay can show it.
2. Wire language detection into each shopkeeper turn: when the shop answers in another language, the agent's next
   reply is in that language, and the event says which language was detected.
3. Keep the measured numbers: rerun the forced-failure test and the 12 Hindi replies on the local LiveKit server.

## Rules
- Local LiveKit only for tests. Sarvam credits: only the reruns above.
- pytest, ruff; report the two reruns' numbers and the file list. Don't commit, don't deploy the agent.
