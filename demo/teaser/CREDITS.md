# Reachable · Fourth cut · Source ledger

All 18 clips below were downloaded on **26 December 2026**. The source links lead to the original listings. The date and site licence apply to each row. Keep footage and rendered intermediates local.

| Shot | Local file in `footage/` | Source | Creator or publisher | Site and licence | Downloaded |
|---|---|---|---|---|---|
| handoff | customer.mp4 | [Local shopping bag](https://www.pexels.com/video/woman-getting-his-items-from-a-man-5896101/) | Gustavo Fring | [Pexels][p] | 2026-12-26 |
| visit | 4443766.mp4 | [Goa market street](https://www.pexels.com/video/a-street-with-shops-and-people-walking-down-it-4443766/) | cottonbro studio | [Pexels][p] | 2026-12-26 |
| receiver | 4520095.mp4 | [Green rotary phone](https://www.pexels.com/video/green-rotary-phone-4520095/) | Andrew Kota | [Pexels][p] | 2026-12-26 |
| order | 7287525.mp4 | [Seller taking orders](https://www.pexels.com/video/man-busy-taking-orders-by-phone-7287525/) | Kampus Production | [Pexels][p] | 2026-12-26 |
| dial | 1721320.mp4 | [Black rotary phone](https://www.pexels.com/video/a-ringing-vintage-telephone-1721320/) | Videogrammer .com | [Pexels][p] | 2026-12-26 |
| keys | m242.mp4 | [Keyboard](https://mixkit.co/free-stock-video/typing-on-a-laptop-242/) | Mixkit | [Mixkit Free][m] | 2026-12-26 |
| pack | 7855142.mp4 | [Seller packing a purchase](https://www.pexels.com/video/a-seller-packing-the-purchase-7855142/) | Kampus Production | [Pexels][p] | 2026-12-26 |
| open | 4440956.mp4 | [Unboxing](https://www.pexels.com/video/boxes-post-delivery-delivery-man-4440956/) | Polina Tankilevitch | [Pexels][p] | 2026-12-26 |
| search | 5545116.mp4 | [Hand using a phone](https://www.pexels.com/video/close-up-of-a-hand-using-a-cellphone-5545116/) | Armin Rimoldi | [Pexels][p] | 2026-12-26 |
| sort | 4156510.mp4 | [Parcel conveyor](https://www.pexels.com/video/packages-moving-on-a-conveyor-belt-4156510/) | Erkan Avanoğlu | [Pexels][p] | 2026-12-26 |
| rider | 7362583.mp4 | [Motorcycle courier](https://www.pexels.com/video/delivery-man-driving-a-motorcycle-7362583/) | RDNE Stock project | [Pexels][p] | 2026-12-26 |
| street | 5009674.mp4 | [Traffic in India](https://www.pexels.com/video/vehicles-on-the-road-in-india-5009674/) | Meenakshi Vinay Rai | [Pexels][p] | 2026-12-26 |
| bag | 4440950.mp4 | [Paper bag on counter](https://www.pexels.com/video/boxes-post-delivery-delivery-man-4440950/) | Polina Tankilevitch | [Pexels][p] | 2026-12-26 |
| wheel | 2673732.mp4 | [Motorcycle wheel](https://www.pexels.com/video/wheel-of-a-motorcycle-2673732/) | Kelly | [Pexels][p] | 2026-12-26 |
| walk | m31136.mp4 | [Courier looking for address](https://mixkit.co/free-stock-video/delivery-man-looking-for-an-address-on-the-street-31136/) | Mixkit | [Mixkit Free][m] | 2026-12-26 |
| scooter | 4168426.mp4 | [Scooter courier](https://www.pexels.com/video/a-delivery-man-riding-his-scooter-4168426/) | Norma Mortenson | [Pexels][p] | 2026-12-26 |
| door | m31155.mp4 | [Doorstep delivery](https://mixkit.co/free-stock-video/delivering-a-package-to-the-door-of-a-house-31155/) | Mixkit | [Mixkit Free][m] | 2026-12-26 |
| pickup | 7287526.mp4 | [Seller answering a phone](https://www.pexels.com/video/woman-answering-phone-call-and-writing-7287526/) | Kampus Production | [Pexels][p] | 2026-12-26 |

[p]: https://www.pexels.com/license/
[m]: https://mixkit.co/license/#videoFree

The three Mixkit listings identify the **Mixkit Stock Video Free License** and give no individual byline. Mixkit is credited as publisher. The other 15 use the **Pexels License**. The selected originals measure 1920 × 1080 except for the bag exchange at 2560 × 1440. The edit uses crops, time changes and a warm grade. All stock audio is discarded.

## Artwork and type

The 6203 bearing is an original 3D illustration. [The renderer](art/bearing.cpp) calculates reflections from a [studio light texture](art/strip-light.png), with steel races, rolling balls, brass retainers and studs. [Studio compositing](src/studio.tsx) places the part against white and reveals the next shot through the centre opening. The texture is abstract and specific to this project. The town, illuminated windows and call paths are drawn in [night.tsx](src/night.tsx), with shop marks from [town.tsx](src/town.tsx). No external map or product capture appears.

Newsreader, IBM Plex Mono, Anek Latin and Anek Devanagari come from [the project font folder](../../apps/web/public/fonts/). See the SIL Open Font Licences for [Newsreader](../../apps/web/public/fonts/OFL-Newsreader.txt), [Plex](../../apps/web/public/fonts/OFL-Plex.txt) and [Anek](../../apps/web/public/fonts/OFL-Anek.txt).

## Sound

Original instrumental and effects produced for the second cut with Sound on 26 December 2026. The same score and effects run under this edit. Original sources stay in the local, ignored `sound/` folder. The cue sheet and final mix are in [mix-english.mjs](mix-english.mjs).

| Source | Use |
|---|---|
| score.wav | Thirty-second instrumental. Plucked strings, wooden percussion, bass and keys. A break for the sold-out part and a harmonic change as Reachable appears. |
| walk.wav | Close footsteps on pavement under the market street. |
| scenes.wav | Selected nonverbal inserts of keyboard taps, parcel packing, scooter, shop bell and bag rustle. The opening crowd recording is excluded. |
| signal.wav | Mechanical reel, low impact at the town reveal, directional signal and closing chime. |
| [Project sound effects](../edit/sounds.py) | Indian ringback under the phone era, line hiss, pickup, room tone and stamp. |

No stock soundtrack, recorded dialogue, voiceover or call audio is in the mix. All dialogue appears in type.

## Language and example

The 20+ figure applies to speech recognition. The [Saaras v4 language list](https://docs.sarvam.ai/api/speech-to-text/faq) includes 22 Indian languages plus English. [Bulbul voice output](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul) covers 11 languages including English. The [agent’s language contract](../../apps/agent/reachable/events.py) lists 11 codes. The title refers to model coverage, without claiming tests in every language.

Royal Traders is a fictional name in this story. The 6203 search, stock, referral, ₹350 price and 900 m distance are illustrative. People in the clips are stock performers. No participation or endorsement is implied.
