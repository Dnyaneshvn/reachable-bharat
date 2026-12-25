# @reachable/run: the run-event contract

The `RunEvent` types, the pure reducer, the selectors and the replay player. The agreement itself is
[docs/CONTRACT.md](../../docs/CONTRACT.md).

```ts
import { initialState, reduce, stage, ranked, parseJsonl, play } from "@reachable/run";

let state = initialState();
const player = play(parseJsonl(text), { speed: 2, onEvent: (e) => (state = reduce(state, e)) });
player.pause(); player.resume(); player.setSpeed(4); player.stop();
```

- The package ships TypeScript source. In Next.js, set `transpilePackages: ["@reachable/run"]`.
- `reduce` ignores a `seq` it has already applied, and gives the same state in whatever order events
  arrive, so a backfill can land after live events.
- `tone.applied` names the agent turn it styles, and arrives just **before** that turn. Find it at
  `call.tones[turn_id]`.
- An agent turn's `at` is when it starts speaking. A shop turn's final `at` is just after they stop.

## Changing the contract
1. Get the change approved (`notes/HANDOFF.md`), then edit `src/types.ts`.
2. `npm run schema -w @reachable/run` regenerates `schema/run-event.schema.json`.
3. Update `apps/agent/reachable/events.py`; its tests fail until it matches the schema.
4. Update `scripts/make_fixtures.py` and run it.

`npm test -w @reachable/run` type-checks, fails if the schema is stale, and runs the tests offline.
