# Business model (draft, 26 Dec 2026)

Planned prices; none are live and nothing is billed. Every assumption is marked.

## Cost of one search (5 calls of 2 minutes)
| Part | ₹ per search | Basis |
|---|---|---|
| Sarvam models: Saaras, Bulbul, 105B, Prism | 14 | measured on test calls, list prices (`SARVAM.md`) |
| Phone line to real shops, ~10 min | 6–10 | **assumption**: Indian telephony at ~₹0.6–1/min; check Exotel or Plivo |
| LiveKit, servers, storage | 1–2 | **assumption** |
| **Total** | **about 22–26** | |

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
