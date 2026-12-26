# frontend-06e · Pune on the map

With backend-11. Same rules: our own components, don't commit.

- Bake Pune with `scripts/bake-map.ts` (and the night lights) for the bounding box backend gives: Narhe in the
  south to Market Yard in the north. It's bigger than Phaltan, so keep the file small: main and secondary roads for the
  whole box, buildings only around Narhe, Sinhgad Road, Katraj, Bibwewadi and Market Yard. Target under the Phaltan files' size ×2.
- Labels at area level: Narhe, Dhayari, Sinhgad Road, Katraj, Bibwewadi, Market Yard.
- **Pune is the default in the place picker:** "Narhe, Pune ▾". Phaltan and Baramati stay in the list.
- The descent on Start lands on Narhe; the threads to Katraj, Bibwewadi and Market Yard run out across the city, and the
  consent pause holds the camera so both ends are in view.
- Landing and the X film stay on Phaltan.

Screens of the Pune states at 1440 and 390, a 30 fps capture of `pune-farther`. Report and stop.
