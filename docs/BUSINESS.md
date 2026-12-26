# Business model (draft, 26 Dec 2026)

Planned prices; none are live and nothing is billed. Every assumption is marked.

## Cost of one search (5 calls of 2 minutes)
| Part | ₹ per search | Basis |
|---|---|---|
| Sarvam models: Saaras, Bulbul, 105B, Prism | 14 | measured on test calls, list prices (`SARVAM.md`) |
| Phone line to real shops, ~10 min | 6–10 | **assumption**: Indian telephony at ~₹0.6–1/min; check Exotel or Plivo |
| LiveKit, servers, storage | 1–2 | **assumption** |
| **Total** | **about 22–26** | |

## Cost of one demo search (measured 26 Dec 2026, 7 searches)
In the demo town we pay for both ends of the call, and there is no phone line. Sarvam at list prices; details in `SARVAM.md`.

| Search | Our agent | The simulated shops | Together |
|---|---|---|---|
| 1 call, found | ₹0.64 | ₹0.52 | ₹1.16 |
| 2 calls, found through a referral | ₹1.24 | ₹1.16 | ₹2.40 |
| 4 calls, found in the next town | ₹2.78 | ₹2.62 | ₹5.40 |

**With English under every line (added later that day) our agent's side goes up:** ₹1.07 for 1 call, about ₹5.50 for 4 and about ₹7.80 for 7 (the last two partly estimated). About half of it is Mayura, the translation.

The daily cap is 15 searches until judging ends. That was about ₹17 to ₹81 a day before the English lines and is about **₹22 to ₹120** with them (estimated).
If every search used all 8 calls at full length it was ₹435, and would be roughly ₹600 now (estimated). Spoken requests and photos add at most about ₹25 a day.
The agent's side is ₹1.26 per minute of call, so ₹12.60 for the 10 minutes above, close to the ₹14. How long a call with a real
shop lasts is still an assumption: these took 32 seconds on average, because simulated shopkeepers answer at once.

## Pricing rule
Price ≈ cost ÷ find rate ÷ (1 − target margin). Target gross margin 70–80%, as is usual for software.
With cost ₹25, a find rate of 60% (**unknown**; measured on day 4) and 75% margin: about ₹165 per item found.

## Planned prices
| Customer | Model | Price | Gross margin at the assumptions above |
|---|---|---|---|
| People buying for themselves or family | Pay only when found; first search free | ₹99 per item found | ~60% |
| Businesses that source daily (clinics, contractors, repair shops) | Monthly bundle | ₹2,999 for 40 searches | ~65–70% |
| Brands and distributors | Per shop checked for stock | ₹12 per shop | ~70% |

## What decides it
1. **Find rate.** At 30% the consumer price barely covers cost; at 80% it is healthy. Measure it with real shops.
2. **Willingness to pay.** ₹99 is a guess. Ask 15–20 people who phone shops often.
3. **Shops keep answering.** If AI calls become common, give shops a reason to pick up (orders, leads).
4. **Rules on automated calls** (TRAI, do-not-disturb registry): consent and AI disclosure before scaling.

Costs fall with scale: model prices are dropping, and shorter calls and cached prompts cut the per-search cost.
