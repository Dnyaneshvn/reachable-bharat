"""After a call to a phone: ring the shop the shopkeeper sent us to? Asked of the buyer, with the place as we
matched it and as it was heard, because "कात्रज" came back as "कॅटरज" on 28 Dec 2026 and ringing the wrong
place's shop is worse than asking.

The sentences are Claude's translations, not yet checked by a speaker of each language (`notes/HANDOFF.md`).
"""

from reachable.spoken import Spoken

CALL_IT: dict[Spoken, str] = {
    "mr-IN": "{place} येथील {shop} ला फोन करायचा का?",
    "hi-IN": "{place} में {shop} को फ़ोन करें?",
    "en-IN": "Call {shop} in {place}?",
    "ta-IN": "{place}-ல் உள்ள {shop}-க்கு போன் செய்யவா?",
    "te-IN": "{place}లోని {shop}కి ఫోన్ చేయాలా?",
    "kn-IN": "{place}ನಲ್ಲಿರುವ {shop}ಗೆ ಫೋನ್ ಮಾಡಲೇ?",
    "bn-IN": "{place}-এর {shop}-এ ফোন করব?",
    "gu-IN": "{place}માં {shop}ને ફોન કરીએ?",
    "ml-IN": "{place}-ലെ {shop}-ലേക്ക് വിളിക്കട്ടെ?",
    "pa-IN": "{place} ਵਿੱਚ {shop} ਨੂੰ ਫ਼ੋਨ ਕਰੀਏ?",
    "od-IN": "{place}ର {shop}କୁ ଫୋନ କରିବା କି?",
}


def call_it(lang: str, shop: str, place: str) -> str:
    return CALL_IT.get(lang, CALL_IT["en-IN"]).format(shop=shop, place=place)
