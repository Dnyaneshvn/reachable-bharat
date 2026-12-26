# Languages, and what was tested in each

**Offer only the languages in this table.** The agent follows a shopkeeper into Punjabi, Malayalam or Odia too, but nobody has tried it.

Tested on 26 Dec 2026 with real calls: LiveKit on a laptop, and Sarvam's real models. **Every voice was Bulbul's. No person has spoken to the
agent in Tamil, Telugu, Kannada, Bengali or Gujarati, and no native speaker has checked the wording.**

| Language | Code | Agent's voice | `/try` call | Search in the demo town | Replies in `/try`, median |
|---|---|---|---|---|---|
| Marathi | `mr-IN` | `ritu_hi_customer` | ✓ | `demo-found`, `demo-referral`, `demo-widen` (earlier the same day) | 1.5 s |
| Hindi | `hi-IN` | `ritu_hi_customer` | ✓ | shops that answer in Hindi, in the same runs | 1.9 s, 2.9 s * |
| English | `en-IN` | `ritu_hi_customer` | ✓ | not tried: no shop in the town opens in English | 1.6 s |
| Tamil | `ta-IN` | `thenmozhi_ta_customer` | ✓ | `demo-ta-found` | 1.5 s |
| Telugu | `te-IN` | `bindu_te_customer` | ✓ | `demo-te-found` | 2.0 s |
| Kannada | `kn-IN` | `spoorthi_kn_customer` | ✓ | `demo-kn-found` | 1.5 s |
| Bengali | `bn-IN` | `roopa_bn_conversational` | ✓ | `demo-bn-found` | 2.9 s, 2.9 s * |
| Gujarati | `gu-IN` | `pooja_gu_customer` | ✓ | `demo-gu-found` | 2.0 s, 3.0 s * |

- **Replies** are from the end of the shopkeeper's last word to the agent's first sound, 2 to 5 replies per call, so take them as rough. Three calls ran at once.
- \* Two calls each, on a laptop that was also rendering video (load 66 to 170). The slowest single replies were 7.7 s (Hindi) and 5.9 s (Gujarati), both after a price.
  We can't tell the laptop's share from the language's.

## What each test was
- **`/try`:** a scripted shopkeeper with a native Bulbul voice says they have it, for "1350" the way people say it ("साडेतेराशे", "ஆயிரத்து முன்னூத்தி அம்பது").
  In all eight languages the agent opened in the right language, asked for the item, asked the price, read 1,350 back, and the verdict was "yes, ₹1,350".
  Repeat one with `uv run --project apps/agent scripts/play_shopkeeper.py ta-IN`.
- **Search:** the buyer types in the language. The first shop doesn't have it and names another that is on no list. The agent notes the name, rings it,
  gets the price, confirms it and writes the summary in the buyer's language. All 12 searches in the five new languages ended with the right shop and price
  (Tamil and Telugu 3 each, Kannada, Bengali and Gujarati 2 each). The last of each, which was also the tidiest, is the fixture.
- **Numbers, outside calls:** Bulbul read prices and a 10-digit phone number and Saaras wrote them down, in all eight. Phone numbers were right and are masked, in digits and in words.

## What failed
**Fixed**
| What | Now |
|---|---|
| **Bulbul drops the tens of a number in Kannada:** "₹1350" was heard as 1300, "₹620" as 600 (4 of 5 wrong) | Numbers are written out in words before Kannada is spoken. Prices are in every language. |
| The first Tamil, Telugu and Kannada calls ended before they began: LiveKit's Sarvam plugin 1.9.7 refuses voices it doesn't know | `reachable/bulbul.py` adds ours to its list. |
| A bare "₹1350" was labelled Malayalam in a Tamil call, Gujarati in a Marathi one and Hindi in an English one | Digits alone never change the language. |
| "750 वॉటల మిక్సీ": 105B put Devanagari letters into the item in Telugu, Kannada, Bengali and Gujarati | It writes the local name first (24 of 24 in one script). A mixed name is asked for again, then replaced by the English one. |
| The verdict came 20 to 56 s after a call on a busy laptop, because the buyer waited for the sound file | The file is finished in the background: 2 to 4 s in the next 6 searches. |

**Not fixed**
- **Wording a native speaker should look at first:** in Bengali the agent asks "ঠিক শুনেছেন তো?" ("did *you* hear right?") where it means "did I". `demo-bn-found` has the same mistake ("ঠিক শুনলেন তো?").
  In Kannada it once said 1,350 as "thirteen hundred fifty" (ಹದಿಮೂರು ನೂರ ಐವತ್ತು).
- **Telugu "వెయ్యిన్నర" (1,500) was heard as 1,050 or 1,000.5**, 3 times out of 3. "పదిహేను వందలు" was fine. The agent reads the price back, which should catch it; not tried.
- **Gujarati "સીડી" (ladder) is written "CD"** in the transcript. The verdict was still right.
- Some names are misheard: "Malnad Railway" for Malnad Rainwear, "Tadda" for Padma. In the town the right shop was still found, because its list is short.
- 105B once wrote the Kannada for "mosquito" wrongly (ಮಚ್ಚೆ for ಸೊಳ್ಳೆ), 1 time in 3.
- If a shopkeeper pauses in the middle of a sentence, the agent answers into the pause. It happened in the first call of 2 of 3 Tamil searches, 1 of 3 Telugu
  and 1 of 2 Kannada, all on the busy laptop, and once in `/try` in Bengali. Each still ended right.
- Short answers are often written in Latin letters ("Haudu, namma hatra ide."), as in Marathi and Hindi.

**Not tested:** a person speaking any of the five; dialects; shop noise or a phone line; a shopkeeper who changes language during a call in one of the five;
the question about looking further away, in the five (it is written for each, and only the tests read it).

## For the web app
`reachable/spoken.py` holds the same list, and the API refuses any other for `lang`, `call_lang` and `buyer_lang`:
```ts
["mr-IN", "hi-IN", "en-IN", "ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN"]
```
