# Web app

Next.js (App Router). It folds run events into what it shows and never talks to Sarvam or holds a key.
Design brief: `../../docs/DESIGN.md`. Putting it online: [DEPLOY.md](DEPLOY.md).

```sh
npm install                      # from the repo root
npm run dev                      # http://localhost:3000
npm run build -w apps/web
npm test -w apps/web
```

## Pages
| Path | |
|---|---|
| `/` | The question, in front of a recorded search. Submitting opens `/try` with the text kept. |
| `/replay/<name>` | One page per file in `fixtures/runs`, made while building. `?at=<seq>` opens it paused after that event. |
| `/try` | The agent calls the visitor. Needs `NEXT_PUBLIC_API_URL` (see `docs/API.md`); without it, it offers a recording. |
| `/lab` | Design work. Linked from nowhere, not indexed. |

Every page takes `?lang=mr|hi|en`. A choice made in the switcher is remembered in the browser.

`/try` with a local backend: `NEXT_PUBLIC_API_URL=http://localhost:8000 npm run dev`, from the repo root. The
address is built into the page, so restart or rebuild after changing it.

## /lab
Three frames, played from `fixtures/runs` through `@reachable/run`. Keys `1` `2` `3` switch frames.

| Query | |
|---|---|
| `frame=1\|2\|3` | landing, live call, consent gate |
| `still=1` | hold the frame on its best moment, without the lab bar |
| `at=<seq>` | with `still=1`, hold on another event |
| `speed=2` | replay speed |
| `lang=mr\|hi\|en` | interface language |

## Where things are
- `lib/tokens.ts`: design tokens. The root layout writes them out as CSS variables; the scene reads them too.
- `lib/mark/`: the shop mark, drawn from a shop's id. A snapshot test pins it.
- `lib/run/`: the replay hook, the run's clock, who was speaking when, and what the page should show (`phase.ts`).
- `lib/live/`: the backend calls and the LiveKit room for `/try`. `livekit-client` loads when a call starts.
- `scene/`: the night town (three.js), loaded after first paint. It draws only while something is happening.
- `views/`: whole screens. `RunStage` shows any run, recorded or live. `components/`: the parts.

## Baked files
- `npm run bake-map -w apps/web` writes `public/map/*.json`. Roads and places © OpenStreetMap contributors,
  buildings from Microsoft Global ML Building Footprints, both ODbL.
- `scripts/fonts.py` cuts the fonts in `public/fonts` (SIL Open Font License).
- With a server running (`BASE_URL`, default `http://localhost:3000`): `npm run poster`, `og`, `shoot` and `film`
  write the poster frames, the link-preview picture and the review captures.
