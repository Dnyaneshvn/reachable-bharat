# Launch film (first post)

A 35-second product film for X and LinkedIn. It shows what Reachable solves, with the product's own visuals,
in the owner's style: plain words, one real number, nothing claimed that wasn't measured.

## Formats
- Master: 1920×1080, 60 fps, H.264, ~35 s. Cut: 1080×1080 (LinkedIn, X feed). Later: 1080×1920.
- Works with the sound off: every line is on screen. Sound adds the phone call.

## Look
- The night town from `DESIGN.md`, the same palette and marks. No stock footage, no music bed with a "build".
- **Type is the hook:** large words set in Anek, extruded into 3D (real depth, lit by the sodium light),
  rising out of the map and settling flat into it. Marathi first, English under it.
- Camera moves are slow and planned (no shake, no zoom punches). Cuts on sound: ring, pickup, stamp.

## Script and shots
| Time | Picture | On screen | Sound |
|---|---|---|---|
| 0–4 s | Black. A single extruded **1** rises out of the dark, lit from below | **1** · "दुकान नकाशावर" / "shop on the map" | low room tone |
| 4–9 s | Camera pulls back: the 1 sits over Phaltan's centre; the town fills in around it, unlit | "फलटण, 1.5 किमीमध्ये: 1 दुकान" / "Phaltan, within 1.5 km: 1 shop on OpenStreetMap" · small: "Kothrud, Pune: 75" | distant traffic |
| 9–13 s | Windows across the town flicker on, faintly, many of them | "बाकीची दुकानं फक्त फोनवर" / "The rest are only a phone call away" | (owner to confirm this line) |
| 13–20 s | A thread of light leaves the buyer; ring; a mark draws itself as the shop answers; transcript line | "नमस्कार, मी रीचेबलची AI असिस्टंट…" + English under | ring, pickup, the agent's voice |
| 20–25 s | "नाही" from the shop; a new white thread runs shop to shop; the **सुचवलं** tag | "When a shop doesn't have it, Reachable asks who does." | shopkeeper: "शिंदे ट्रेडर्सला विचारा" |
| 25–29 s | Everything stops; the town greys; the consent card | "It asks before it searches farther." | silence |
| 29–33 s | Back to Phaltan: the referred shop answers; green; the stamp **मिळाले ₹1,350** presses into the ledger | "मिळाले · ₹1,350 · 0.9 km" | stamp |
| 33–35 s | Wordmark on the night town | "Reachable" · small: "Recorded run. Real roads, invented shops, synthetic voices." · "Built on Sarvam's Saaras, Bulbul and 105B" | room tone |

## Honesty rules for the film
- The run is a recording; shops are invented; voices are synthetic (Bulbul). The end card says so.
- The only statistic is the measured one: shops on OpenStreetMap within 1.5 km of Phaltan's centre (1) and
  Kothrud's (75), queried 25 Dec 2026. Name the source on screen.
- "The rest are only a phone call away" needs the owner's confirmation that Phaltan's market has many more shops
  than the map shows. If not confirmed, cut that line.
- Licences: Bulbul audio under Sarvam's terms (check they allow use in a personal post); OSM ODbL and Microsoft
  buildings credited in the end card.

## Who makes what
- Frontend (`prompts/frontend-03.md`): `/film/launch`, 3D type, timeline, capture to MP4.
- Backend (`prompts/backend-04.md`): the call audio track and its levels, rendered from a recorded run.
- Supervisor: this script, review against it, post copy.
