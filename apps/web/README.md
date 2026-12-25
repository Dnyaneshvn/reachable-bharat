# Web app

Next.js (App Router). It folds run events into what it shows and never talks to Sarvam or holds a key.
Design brief: `../../docs/DESIGN.md`. Until the design gate passes, `/` redirects to `/lab`.

```sh
npm install                      # from the repo root
npm run dev -w apps/web          # http://localhost:3000/lab
npm run build -w apps/web
npm test -w apps/web
```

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
- `lib/run/`: the replay hook, the run's clock, and who was speaking when.
- `scene/`: the night town (three.js), loaded after first paint. It draws only while something is happening.
- `components/`, `lab/`: the interface.

## Baked files
- `npm run bake-map -w apps/web` writes `public/map/*.json`. Roads and places © OpenStreetMap contributors,
  buildings from Microsoft Global ML Building Footprints, both ODbL.
- `scripts/fonts.py` cuts the fonts in `public/fonts` (SIL Open Font License).
- With a server running (`BASE_URL`, default `http://localhost:3000`): `npm run poster`, `shoot` and `film`
  write the poster frames and the review captures.
