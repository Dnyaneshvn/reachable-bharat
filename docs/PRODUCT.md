# Product context

## One line
An AI agent that phones local shops for you, in their language, and finds what you need when it isn't
online anywhere.

## The problem
In a town like Phaltan (Satara district, Maharashtra), most shops have no website, no listing on a
marketplace, and often not even a pin on a map. OpenStreetMap shows one named shop inside 10 km of
Phaltan; Pune, 98 km away by road, shows 400+. The shops exist. They are just invisible to anything that
searches online.

So people do it by hand: ask a neighbour, call five shops, get told "nahi hai, Baramati mein dekho",
call again. It takes an afternoon, it happens in three languages at once, and it is exactly the kind of
chore people put off.

Online search answers a different question. It returns what ships from a city warehouse in four days, not
what is on a shelf 2 km away today.

## Who it is for
- **Primary:** a buyer in a tier-2 or tier-3 town who needs a specific item locally: a spare part, a
  medicine, a hardware fitting, a school uniform size, an openable mosquito net.
- **Also:** people buying *for* someone in their home town (a son in Pune finding a walker for a parent
  in Phaltan), and small businesses sourcing stock.

## What it does
1. **You ask** by voice (Dictate), text, or a photo of the label or an old bill (Document AI). Reachable
   turns that into a brief: the item, the must-haves, the budget, the area. It asks one or two questions
   when something important is missing.
2. **It finds shops to call:** shops you name, shops on the map, and shops other shopkeepers point to.
3. **It calls them, one at a time,** in the shopkeeper's language. It says it is an AI calling for a
   customer, asks for the item, checks price and stock, and if they don't have it, asks who else might.
4. **You watch it happen:** a live map and call log show who is being called, what they said, and what
   is left to try.
5. **It stops to ask before widening:** "Nobody in Phaltan has it. Baramati is 25 km by road; three shops there
   were recommended. Should I call them?"
6. **You get a short result** in your language: who has it, at what price, how far, and how sure we are.

## What makes it different
- **Shops that aren't online.** Referrals ("try Shinde Traders near the bus stand") grow the list beyond
  any map. Each referral is a lead the next call can follow.
- **Indian languages as people really speak them.** Marathi, Hindi and English mixed in one sentence, and
  10+ languages in total. The language is detected per call and chosen per sentence.
- **A voice that sounds human, turn by turn.** Slower and simpler when the shopkeeper says "kay? parat
  sanga" ("what? say it again"), brief when they're busy, calm and apologetic when they're annoyed. See
  `TONE.md`.
- **Honest results.** "Didn't answer" is never reported as "doesn't have it". Every verdict carries a
  probability (Sarvam Prism) and the call it came from.
- **Consent before scope changes.** The agent never silently turns a local search into a courier search.

## What it is not
- Not a marketplace or a listing site. No seller signup needed.
- Not a bargaining bot. It asks the price; it doesn't haggle in v1.
- Not hidden. It always says it is an AI, and it never places an order without the buyer.

## Hackathon fit
- **Track:** Stop Procrastinating ("an agent that gets everyday tasks done for you"). Backup: Save More
  Money (compare local prices by phone).
- **Judges score:** works end to end, Sarvam at the heart of it, useful, original, polished. See
  `HACKATHON.md`.

## Demo story (2 minutes)
A buyer in Phaltan photographs an old mosquito-net bill. Reachable reads it, confirms "openable, double
bed, under ₹1,500", and starts calling. Shop 1 doesn't pick up (stays "unknown"). Shop 2 says "nahi" and
names Shinde Traders. Shop 3 can't hear and says "kay?": the agent slows down and simplifies. Shinde
Traders has it for ₹1,350. The buyer gets a Marathi summary, read aloud.

## Constraints and ethics
- **Real calls only with consent.** The public live link lets visitors play the shopkeeper in the browser,
  or watch recorded runs. Real phone calls to real shops happen only in the demo video, with permission.
- **AI disclosure** in the first sentence of every call.
- **Indian telecom rules:** respect DND and calling hours (no calls before 9 AM or after 9 PM).
- **No personal data** shared with shops beyond what the request needs.
