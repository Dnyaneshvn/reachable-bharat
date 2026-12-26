"""Counts what the buyer would be asked for 20 requests, 10 vague and 10 complete. About ₹0.50.

    uv run --project apps/agent scripts/measure_questions.py

What each request already says, and which questions could change the shop, was written down before the first
run. `--tune` runs other requests, the ones the prompt was written with.
"""

import argparse
import asyncio
import time
from collections import Counter

import httpx
from reachable.search.clarify import look_for_gaps, questions
from reachable.search.order import NotAnItem
from reachable.search.plan import plan
from reachable.usage import Meter

S, B, D = "size", "budget", "needed_by"
# (language, request, what would be useful to ask, what it already says)
VAGUE = [
    ("mr-IN", "प्रेशर कुकर हवा", {S, B}, set()),
    ("hi-IN", "मुझे जूते चाहिए", {S, B}, set()),
    ("en-IN", "ceiling fan", {S, B}, set()),
    ("ta-IN", "மெத்தை வேணும்", {S, B, D}, set()),
    ("en-IN", "wheelchair for my father", {S, B, D}, set()),
    ("hi-IN", "मोटरसाइकिल का टायर", {S, B, D}, set()),
    ("mr-IN", "पाण्याची टाकी", {S, B, D}, set()),
    ("gu-IN", "મોબાઇલ કવર", {S}, set()),
    ("bn-IN", "মিক্সার গ্রাইন্ডার", {S, B}, set()),
    ("en-IN", "inverter battery, need it today", {S, B}, {D}),
]
COMPLETE = [
    ("en-IN", "2 kW geyser element under ₹1,000", set(), {S, B}),
    ("mr-IN", "पाच लिटरचा प्रेशर कुकर, दीड हजारापर्यंत", set(), {S, B}),
    ("hi-IN", "डबल बेड की मच्छरदानी 1500 के अंदर, आज ही", set(), {S, B, D}),
    ("en-IN", "size 8 men's leather sandals, max 800 rupees", set(), {S, B}),
    ("ta-IN", "750 வாட் மிக்ஸி, 4000 ரூபாய்க்குள்ள", set(), {S, B}),
    ("hi-IN", "झाड़ू", set(), set()),
    ("mr-IN", "१२ वॅटचा LED बल्ब", set(), {S}),
    ("te-IN", "6 అడుగుల అల్యూమినియం నిచ్చెన, 3000 లోపు, ఈ వారంలో", set(), {S, B, D}),
    ("en-IN", "90/100-10 tyre for Honda Activa, up to 1800", set(), {S, B}),
    ("kn-IN", "ಕಪ್ಪು ಛತ್ರಿ, 400 ರೂಪಾಯಿ ಒಳಗೆ", set(), {B}),
]
TUNE = [
    ("en-IN", "gas stove", {S, B}, set()),
    ("hi-IN", "पंखा", {S, B}, set()),
    ("mr-IN", "कपाट", {S, B, D}, set()),
    ("ta-IN", "சைக்கிள்", {S, B, D}, set()),
    ("en-IN", "fridge for a family of four", {S, B, D}, set()),
    ("mr-IN", "टॉर्च", set(), set()),
    ("en-IN", "school bag under 700", set(), {B}),
    ("hi-IN", "26 इंच साइकिल ट्यूब", set(), {S}),
    ("gu-IN", "1 HP પાણીની મોટર, 5000 સુધી", set(), {S, B}),
    ("en-IN", "size 6 cricket bat up to 1200 by tomorrow", set(), {S, B, D}),
]


async def ask(client: httpx.AsyncClient, meter: Meter, lang: str, text: str) -> tuple[list, float]:
    looking = asyncio.create_task(look_for_gaps(text, lang, client, meter))
    try:
        order = await plan(text, client, meter, buyer_lang=lang, call_lang=lang, max_price_inr=None,
                           needed_by=None, max_distance_km=5)  # fmt: skip
    except NotAnItem:
        print(f"  NOT UNDERSTOOD: {text}")
        looking.cancel()
        return [], 0
    planned = time.monotonic()
    gaps = await looking
    if not gaps:
        print(f"  THE MODEL FAILED: {text}")
    return questions(gaps, order.brief, lang), time.monotonic() - planned


async def main(tune: bool, rounds: int) -> None:
    meter, some = Meter(), asyncio.Semaphore(4)
    groups = {"tuning": TUNE} if tune else {"vague": VAGUE, "complete": COMPLETE}
    async with httpx.AsyncClient() as client:

        async def one(lang: str, text: str) -> tuple[list, float]:
            async with some:
                return await ask(client, meter, lang, text)

        for number in range(rounds):
            for name, requests in groups.items():
                counts: Counter[str] = Counter()
                answers = await asyncio.gather(*(one(lang, text) for lang, text, *_ in requests))
                for (_, text, useful, given), (asked, _) in zip(requests, answers, strict=True):
                    print(f"  {text}  → {len(asked)}")
                    for q in asked:
                        kind = "useful" if q.about in useful else "idle"
                        kind = "asked again" if q.about in given else kind
                        counts[kind] += 1
                        counts["all"] += 1
                        choices = " · ".join(o.label for o in q.options)
                        print(f"      [{kind}] {q.about}: {q.text}  ({choices})  {q.text_en}")
                waits = sorted(wait for _, wait in answers)
                print(
                    f"round {number + 1}, {name}: {len(requests)} requests, {counts['all']} questions, "
                    f"{counts['useful']} useful, {counts['idle']} idle, "
                    f"{counts['asked again']} already said; "
                    f"waited {waits[len(waits) // 2]:.1f} s longer than for the plan (median)\n"
                )
    print(meter.report())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--tune", action="store_true")
    parser.add_argument("--rounds", type=int, default=1)
    options = parser.parse_args()
    asyncio.run(main(options.tune, options.rounds))
