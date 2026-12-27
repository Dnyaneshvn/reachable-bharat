# Launch film · Source ledger

## Selected opening · 27 December 2026

[Four selected shots](footage/opening-selection.png) · [Visit preview](footage/visit-sofia.mp4) · [Selected shots](footage/selection.json)

**1D → 2A → 3B → 4A.** The opening crowd is illustrative footage of Vitosha Boulevard in Sofia, Bulgaria. The Pune story begins with the product recording. The two-second silent preview retains the full frame and softens the shop signs. The cut uses that softened preview for Visit. The other shots start 7.70, 1.95 and 3.00 seconds into their respective masters. The opening uses picture only.

The three owner-suggested sources below were downloaded on 27 December 2026 under the [Pexels License](https://www.pexels.com/license/).

| Status | Clip | Creator | Local file | Notes |
|---|---|---|---|---|
| Visit · 1D | [Lively evening walk on Vitosha Boulevard](https://www.pexels.com/video/lively-evening-walk-on-vitosha-boulevard-36937065/) | Nikolay Demirev | `36937065.mp4` | 1920 × 1080, 30 fps. Source seconds 3.20–5.20. |
| Reviewed | [Walking along the street in London](https://www.pexels.com/video/people-walking-along-the-street-in-london-3624085/) | George Morina | `3624085.mp4` | Supplied download is 1280 × 720. |
| Reviewed | [London business district](https://www.pexels.com/video/people-walking-in-the-street-along-the-business-district-in-london-3542095/) | George Morina | `3542095.mp4`, `3542095-4k.mp4` | HD and UHD. Prominent advertising. |

## Score, voice and recorded picture · 27 December cut

- **The music** was written for this film in [song.py](song.py) and [score.py](score.py). Every instrument is modelled in code. It uses no samples or loops.
- Girish, Sarvam Bulbul v4 Flash, en-IN, reads the thirteen English lines. [Takes and text](narrator/record.py) and [estimated costs](NOTES.md) are recorded locally.
- [The three original Marathi calls](../../design/review/film-budget/) and [the 27 December event stream](../../fixtures/runs/pune-budget.jsonl) supply the dialogue, English translations and search facts. The shopkeepers are simulated. The agent is real.
- [Room, ringback, pickup and stamp](../edit/sounds.py) come from the project. The sweeps, keys and taps are now the Mixkit files below, placed by the [mix](mix.py).
- [The 61.43-second screen film](../../design/review/film-budget-16x9.mp4) supplies the app, globe, roads and result. Both versions keep the original interface full frame. Its native soundtrack supplies the launch cut. The extended cut uses the WebMs. The [Reachable mark](../../apps/web/components/Logo.tsx), [petal timing](../../apps/web/components/Logo.module.css), [greeting wheel](../../apps/web/views/home/Hello.module.css) and [thread](../../apps/web/views/home/Thread.module.css) guide the opening and end titles.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). [Building footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) © Microsoft, ODbL. Night lights from [NASA Black Marble](https://blackmarble.gsfc.nasa.gov/).
- [Newsreader](../../apps/web/public/fonts/OFL-Newsreader.txt), [IBM Plex Mono](../../apps/web/public/fonts/OFL-Plex.txt) and [Anek](../../apps/web/public/fonts/OFL-Anek.txt) come from the product, SIL Open Font License.

## Sound effects · 27 December 2026

Downloaded from Mixkit under its [Sound Effects Free License](https://mixkit.co/license/modal/sfxFree/), which allows commercial films without attribution but not sharing the files on their own. They stay in the ignored `sound/` folder. Mixkit names no creator and does not say how each one was recorded.

| Use | File | Title and source | Creator |
|---|---|---|---|
| Sweeps | `sound/effects/whoosh.wav` | [Quick air woosh, 2605](https://assets.mixkit.co/active_storage/sfx/2605/2605.wav) | Mixkit |
| Typing | `sound/effects/keys.wav` | [Slow typing on a keyboard, 2532](https://assets.mixkit.co/active_storage/sfx/2532/2532.wav) | Mixkit |
| Answer and Start | `sound/effects/tap.wav` | [Interface click, 1126](https://assets.mixkit.co/active_storage/sfx/1126/1126.wav) | Mixkit |

The other options and three unused music tracks are listed in `sound/candidates/SOURCES.md`.

## Earlier options and retained shots

[Previous Visit options](footage/visit-options.png) · [Full sheet](footage/picks.png) · [Source times and framing](footage/picks.json)

The original Visit candidates are retired. The other selections are **2A** for Call, **3B** for Online and **4A** for 10 minutes. The three original Visit options are from 4K masters. These illustrative shots have no verified connection to Pune or the recorded search. Each preview is a silent two-second extract with the proposed 16:9 crop.

[Play 1A](footage/visit-1A.mp4) · [Play 1B](footage/visit-1B.mp4) · [Play 1C](footage/visit-1C.mp4)

The nine candidates were sourced on 27 December 2026 under the [Pexels License](https://www.pexels.com/license/). Files stay local in the ignored `footage/` folder. Only the four selected shots appear in this cut.

| ID | Era | Source | Creator | File | Source pixels | Frame at |
|---|---|---|---|---|---|---|
| 1A | Visit | [Following a shopper](https://www.pexels.com/video/man-carrying-bag-13244326/) | 8K | `13244326-4k.mp4` | 3840 × 2160 | 2.32 s |
| 1B | Visit | [At the shop counter](https://www.pexels.com/video/people-at-the-cashier-counter-8421356/) | Kampus Production | `8421356-4k.mp4` | 3840 × 2160 | 0.85 s |
| 1C | Visit | [Opening for the day](https://www.pexels.com/video/a-person-flips-the-store-open-signage-5399637/) | Amina Filkins | `5399637-4k.mp4` | 3840 × 2160 | 2.58 s |
| 2A | Call | [Dialling the next shop](https://www.pexels.com/video/using-a-landline-telephone-854698/) | Pixabay | `854698.mp4` | 1920 × 1080 | 9.85 s |
| 2B | Call | [A voice on the line](https://www.pexels.com/video/close-up-shot-of-a-man-talking-on-the-phone-7535113/) | Mikhail Nilov | `7535113.mp4` | 1920 × 1080 | 7.48 s |
| 3A | Online | [Packing the order](https://www.pexels.com/video/a-person-packing-a-box-for-shipment-7308170/) | RDNE Stock project | `7308170.mp4` | 1920 × 1080 | 7.25 s |
| 3B | Online | [Phone and payment card](https://www.pexels.com/video/a-man-using-a-smartphone-while-holding-a-bank-card-7535095/) | Mikhail Nilov | `7535095.mp4` | 1920 × 1080 | 3.62 s |
| 4A | 10 minutes | [Courier bag in motion](https://www.pexels.com/video/close-up-shot-of-thermal-bag-from-the-delivery-man-4168703/) | Norma Mortenson | `4168703-4k.mp4` | 3840 × 2160 | 5.46 s |
| 4B | 10 minutes | [Street lights behind the rider](https://www.pexels.com/video/a-person-riding-a-motorcycle-at-night-16686250/) | syam krishnan | `16686250-4k.mp4` | 2160 × 3840 | 2.54 s |

<details>
<summary>Additional sources screened for Visit on 27 December 2026</summary>

All entries below use the Pexels License except m981, which uses the [Mixkit Free License](https://mixkit.co/license/#videoFree). The previous two Visit options have been retired.

| File | Creator | Source |
|---|---|---|
| `13244326.mp4` | 8K | [Man carrying bag](https://www.pexels.com/video/man-carrying-bag-13244326/) |
| `16668588-4k.mp4` | 8K | [A man walking down a narrow alley in india](https://www.pexels.com/video/a-man-walking-down-a-narrow-alley-in-india-16668588/) |
| `18541849.mp4` | Hindustani Lens | [Cashier at billing counter](https://www.pexels.com/video/cashier-at-billing-counter-18541849/) |
| `20031164-4k.mp4` | Balaraju Bhukya | [Charminar night street hyderabad](https://www.pexels.com/video/charminar-night-street-hyderabad-20031164/) |
| `2016738.mp4` | Carlos Prieto | [People buying fruits and vegetables in the market](https://www.pexels.com/video/people-buying-fruits-and-vegetables-in-the-market-2016738/) |
| `4156530.mp4` | Rajnesh Banaita "Yadav" | [A vendor selling spices and religious artifacts](https://www.pexels.com/video/a-vendor-selling-spices-and-religious-artifacts-4156530/) |
| `4391744.mp4` | Ketut Subiyanto | [People opening a door](https://www.pexels.com/video/people-opening-a-door-4391744/) |
| `5330825.mp4` | George Morina | [People walking on the street](https://www.pexels.com/video/people-walking-on-the-street-5330825/) |
| `5399637.mp4` | Amina Filkins | [A person flips the store open signage](https://www.pexels.com/video/a-person-flips-the-store-open-signage-5399637/) |
| `5404704.mp4` | Amina Filkins | [A door sign indication when store is open or closed](https://www.pexels.com/video/a-door-sign-indication-when-store-is-open-or-closed-5404704/) |
| `5405542.mp4` | Amina Filkins | [A woman getting inside a shop](https://www.pexels.com/video/a-woman-getting-inside-a-shop-5405542/) |
| `6229589.mp4` | Bonus Studio | [Changing the open and close signage at the shop](https://www.pexels.com/video/changing-the-open-and-close-signage-at-the-shop-6229589/) |
| `6565406.mp4` | Tim Douglas | [Women crossing paths](https://www.pexels.com/video/women-crossing-paths-6565406/) |
| `6685030.mp4` | Gustavo Fring | [Man checking mechanic tools](https://www.pexels.com/video/man-checking-mechanic-tools-6685030/) |
| `6685167.mp4` | Gustavo Fring | [Man walking into a store](https://www.pexels.com/video/man-walking-into-a-store-6685167/) |
| `6956647.mp4` | Cup of Couple | [A person getting the shopping bag](https://www.pexels.com/video/a-person-getting-the-shopping-bag-6956647/) |
| `7563901.mp4` | RDNE Stock project | [Video of a person holding paper bag](https://www.pexels.com/video/video-of-a-person-holding-paper-bag-7563901/) |
| `8351658.mp4` | Kindel Media | [A person paying at a cashier](https://www.pexels.com/video/a-person-paying-at-a-cashier-8351658/) |
| `8382847.mp4` | Tanmay Bansal | [Elderly woman making garlands on the street](https://www.pexels.com/video/elderly-woman-making-garlands-on-the-street-8382847/) |
| `8421356.mp4` | Kampus Production | [People at the cashier counter](https://www.pexels.com/video/people-at-the-cashier-counter-8421356/) |
| `8465746.mp4` | Kampus Production | [Man opening the store](https://www.pexels.com/video/man-opening-the-store-8465746/) |
| `8470300.mp4` | Anastasia Shuraeva | [Mechanic picking screws](https://www.pexels.com/video/mechanic-picking-screws-8470300/) |
| `8491515.mp4` | Thirdman | [A woman wearing a traditional clothes](https://www.pexels.com/video/a-woman-wearing-a-traditional-clothes-8491515/) |
| `8540430.mp4` | RDNE Stock project | [A person paying a vendor](https://www.pexels.com/video/a-person-paying-a-vendor-8540430/) |
| `m981.mp4` | Mixkit | [Outdoor marketplace in slow motion](https://mixkit.co/free-stock-video/outdoor-marketplace-in-slow-motion-981/) |

</details>

<details>
<summary>Screened sources outside the shortlist, including lower-resolution copies</summary>

These local downloads were reviewed only. They were downloaded on 27 December under the Pexels License.

| File | Creator | Pexels page |
|---|---|---|
| `14234186.mp4` | khanhhoangminh | [Scooters on street at night](https://www.pexels.com/video/scooters-on-street-at-night-14234186/) |
| `14335865.mp4` | tejinder ladi photography | [People walking on the street between market stalls](https://www.pexels.com/video/people-walking-on-the-street-between-market-stalls-14335865/) |
| `15689201.mp4` | Ali Alcántara | [Close up view of a person using a smartphone](https://www.pexels.com/video/close-up-view-of-a-person-using-a-smartphone-15689201/) |
| `16668588.mp4` | 8K | [A man walking down a narrow alley in india](https://www.pexels.com/video/a-man-walking-down-a-narrow-alley-in-india-16668588/) |
| `16686250.mp4` | syam krishnan | [A person riding a motorcycle at night](https://www.pexels.com/video/a-person-riding-a-motorcycle-at-night-16686250/) |
| `18837240.mp4` | indra projects | [A group of people riding motorcycles at night](https://www.pexels.com/video/a-group-of-people-riding-motorcycles-at-night-18837240/) |
| `19041728.mp4` | vikesh zen | [A street with people walking and a market](https://www.pexels.com/video/a-street-with-people-walking-and-a-market-19041728/) |
| `20031164.mp4` | Balaraju Bhukya | [Charminar night street hyderabad](https://www.pexels.com/video/charminar-night-street-hyderabad-20031164/) |
| `3255324.mp4` | fauxels | [Close up of a man talking privately on his cellphone](https://www.pexels.com/video/close-up-of-a-man-talking-privately-on-his-cellphone-3255324/) |
| `4168284.mp4` | Norma Mortenson | [A man riding a scooter](https://www.pexels.com/video/a-man-riding-a-scooter-4168284/) |
| `4168425.mp4` | Norma Mortenson | [City man work outdoors](https://www.pexels.com/video/city-man-work-outdoors-4168425/) |
| `4168703.mp4` | Norma Mortenson | [Close up shot of thermal bag from the delivery man](https://www.pexels.com/video/close-up-shot-of-thermal-bag-from-the-delivery-man-4168703/) |
| `4629766.mp4` | Ketut Subiyanto | [A man answering his cellphone](https://www.pexels.com/video/a-man-answering-his-cellphone-4629766/) |
| `4921830.mp4` | Ketut Subiyanto | [A person holding and using a smartphone](https://www.pexels.com/video/a-person-holding-and-using-a-smartphone-4921830/) |
| `4922675.mp4` | Pavel Danilyuk | [A person riding a motorcycle at night](https://www.pexels.com/video/a-person-riding-a-motorcycle-at-night-4922675/) |
| `5069172.mp4` | Dolesh Agrawal | [A busy street in india](https://www.pexels.com/video/a-busy-street-in-india-5069172/) |
| `5985881.mp4` | Artyom Hunter | [Close up view of a person answering a ringing phone](https://www.pexels.com/video/close-up-view-of-a-person-answering-a-ringing-phone-5985881/) |
| `6170057.mp4` | Tima Miroshnichenko | [Delivering a parcel](https://www.pexels.com/video/delivering-a-parcel-6170057/) |
| `6285697.mp4` | Gustavo Fring | [Close up video of a man talking on the phone](https://www.pexels.com/video/close-up-video-of-a-man-talking-on-the-phone-6285697/) |
| `6612303.mp4` | Mikhail Nilov | [High angle shot of people paying for online shopping](https://www.pexels.com/video/high-angle-shot-of-people-paying-for-online-shopping-6612303/) |
| `6613107.mp4` | Mikhail Nilov | [A man having a phone call in his mobile phone](https://www.pexels.com/video/a-man-having-a-phone-call-in-his-mobile-phone-6613107/) |
| `6682259.mp4` | Kampus Production | [Man receiving a package](https://www.pexels.com/video/man-receiving-a-package-6682259/) |
| `6715777.mp4` | Kampus Production | [A woman receiving a package from a delivery man](https://www.pexels.com/video/a-woman-receiving-a-package-from-a-delivery-man-6715777/) |
| `6715779.mp4` | Kampus Production | [Video of a man delivering package](https://www.pexels.com/video/video-of-a-man-delivering-package-6715779/) |
| `6715794.mp4` | Kampus Production | [Man delivering a parcel on doorstep](https://www.pexels.com/video/man-delivering-a-parcel-on-doorstep-6715794/) |
| `6756650.mp4` | Joshua Malic | [Close up view of a person scrolling through a smartphone](https://www.pexels.com/video/close-up-view-of-a-person-scrolling-through-a-smartphone-6756650/) |
| `6771533.mp4` | Max Vakhtbovych | [Close up view of a person shopping online](https://www.pexels.com/video/close-up-view-of-a-person-shopping-online-6771533/) |
| `6868694.mp4` | Kindel Media | [Delivery woman with a courier backpack standing on an electric scooter](https://www.pexels.com/video/delivery-woman-with-a-courier-backpack-standing-on-an-electric-scooter-6868694/) |
| `6898061.mp4` | Mikhail Nilov | [Close up video of a person shopping online](https://www.pexels.com/video/close-up-video-of-a-person-shopping-online-6898061/) |
| `6994589.mp4` | Kindel Media | [Man delivering a package](https://www.pexels.com/video/man-delivering-a-package-6994589/) |
| `7174377.mp4` | Antoni Shkraba | [A man talking on the phone while at work](https://www.pexels.com/video/a-man-talking-on-the-phone-while-at-work-7174377/) |
| `7205517.mp4` | SHVETS production | [Putting tape on a box](https://www.pexels.com/video/putting-tape-on-a-box-7205517/) |
| `7308090.mp4` | RDNE Stock project | [A business person preparing a package](https://www.pexels.com/video/a-business-person-preparing-a-package-7308090/) |
| `7362582.mp4` | RDNE Stock project | [Video of a food delivery rider](https://www.pexels.com/video/video-of-a-food-delivery-rider-7362582/) |
| `7362706.mp4` | RDNE Stock project | [Delivery man getting the order from his insulated bag](https://www.pexels.com/video/delivery-man-getting-the-order-from-his-insulated-bag-7362706/) |
| `7534330.mp4` | Mikhail Nilov | [Person using smartphone while holding credit card](https://www.pexels.com/video/person-using-smartphone-while-holding-credit-card-7534330/) |
| `7535106.mp4` | Mikhail Nilov | [A man using a smartphone while holding a bank card](https://www.pexels.com/video/a-man-using-a-smartphone-while-holding-a-bank-card-7535106/) |
| `7560581.mp4` | SHVETS production | [Person typing on a phone](https://www.pexels.com/video/person-typing-on-a-phone-7560581/) |
| `7835289.mp4` | Kampus Production | [Delivery man riding a bike](https://www.pexels.com/video/delivery-man-riding-a-bike-7835289/) |
| `8992903.mp4` | Artem Podrez | [A man carrying a delivery bag while riding a scooter](https://www.pexels.com/video/a-man-carrying-a-delivery-bag-while-riding-a-scooter-8992903/) |
| `9460730.mp4` | Mike Jones | [A man receiving a delivery](https://www.pexels.com/video/a-man-receiving-a-delivery-9460730/) |

</details>

---

# Archive · 26 December cut

The earlier export and credits below describe the previous film. Its opening footage is excluded from the 27 December selection.

## Location and hardware

All clips were sourced on 26 December 2026 under the [Pexels License](https://www.pexels.com/license/). The source files stay in the ignored `footage/` directory. The three opening shots illustrate the search. The street is in Goa. No shop in the film is presented as a participant in the recorded run.

| Use | File | Creator | Source |
|---|---|---|---|
| Drill bit | 3843699.mp4 | Roman Kaiuk | [Using a drill to make a hole](https://www.pexels.com/video/using-a-drill-to-make-a-hole-3843699/) |
| Hands sorting hardware | 8470009.mp4 | Anastasia Shuraeva | [Person holding bolts](https://www.pexels.com/video/person-holding-bolts-8470009/) |
| Market street, from the teaser library | 4443766.mp4 | cottonbro studio | [A street with shops and people walking down it](https://www.pexels.com/video/a-street-with-shops-and-people-walking-down-it-4443766/) |
| Warehouse alternate, unused | 4727768.mp4 | Luday Leguen | [Hardware warehouse](https://www.pexels.com/video/video-footage-of-hardware-warehouse-4727768/) |

## Sound

- **The music** · original music made for this film on 27 December 2026, from [song.py](song.py) and [score.py](score.py). No samples.
- Narration uses Sarvam Bulbul v4 Flash, Girish, en-IN. The [recording script](narrator/record.py) contains the nine approved lines with numbers written out.
- [Recorded calls and cue times](../../design/review/film-budget/) from the [Pune budget run](../../fixtures/runs/pune-budget.jsonl). The agent called simulated shopkeepers in Marathi. The three complete WebM recordings supply every call voice.
- [Project sound effects](../edit/sounds.py) supply room tone, ringback, pickup and stamp. [Mix script](mix.py) supplies the transition sounds and levels.

## Picture and type

- [Reachable screen film](../../design/review/film-budget-16x9.mp4) supplies the interface, globe and town. Frames from this recording also texture the two 3D shots.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). [Building footprints](https://github.com/microsoft/GlobalMLBuildingFootprints) © Microsoft, ODbL. Night lights from [NASA Black Marble](https://blackmarble.gsfc.nasa.gov/).
- [Newsreader](../../apps/web/public/fonts/OFL-Newsreader.txt) and [IBM Plex Mono](../../apps/web/public/fonts/OFL-Plex.txt) from the website's font files, SIL Open Font License.
