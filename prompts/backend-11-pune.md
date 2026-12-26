# backend-11 · Pune demo town: the buyer in Narhe, shops out to Katraj, Bibwewadi and Market Yard

After the lost-price fix. Pune is the town visitors will recognise, and it shows the gap even in a city: the
local hardware, electrical and wholesale shops aren't on any app. Phaltan and Baramati stay (the small-town story, the landing
and the film). Same rules: no commits until the owner says, no attribution.

## The town
- **The buyer is in Narhe** (south Pune). Start point: a public spot (a main chowk), never a home address.
- **Near (within ~5 km): 6 shops in Narhe, Dhayari and along Sinhgad Road** (Vadgaon, Anand Nagar): general
  store, electrical, hardware, medical, mobile accessories.
- **Farther (~5–10 km, asks first): 8–9 shops in Katraj** (hardware, building supplies, auto parts),
  **Bibwewadi** (electrical and plumbing wholesalers) and **Market Yard, Gultekdi** (wholesale household and kitchen
  goods). Invented shop names, real roads, Marathi and Hindi speakers (one Gujarati trader in Market Yard fits).
- **All shops are invented.** Never use a real shop's name or phone number, even where real shops list theirs.
- The consent step: nearby shops first, then *"Katraj is about 6 km away by road, 2 more calls. Should I call
  them?"* (real road distance, as in Baramati).
- Each shop a YAML with stock, prices, temperament, referrals that fit the trade: a hardware item "कात्रजला
  मिळेल", an electrical item "बिबवेवाडीत बघा", a household item "मार्केट यार्डात विचारा". Vary them.

## Proof
- Add Pune to `GET /api/towns` as the **first** town (default), with its centre and language.
- 3 real searches saved with sound: found nearby; referral within Narhe; consent → found farther out
  (`pune-near`, `pune-referral`, `pune-farther`). Check every price and yes/no as in 06c.
- Give the frontend the bounding box (Narhe to Market Yard) for the map bake.

Cost logged in `docs/SARVAM.md`. Report in `notes/HANDOFF.md` and stop.
