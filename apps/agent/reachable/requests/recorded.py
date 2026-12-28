"""What a real shop hears first: the AI disclosure, and that the call is recorded.

Voice Agents records every connected call, and the docs (read 27 Dec 2026) give no switch to turn it off. A
shop that never agreed to it is told so in the first breath. The owner's own test calls don't say it: they
know. `prompt.disclosure` is in `call/`, which this work leaves alone, so the sentence is added here.

The sentences are Claude's translations, not yet checked by a speaker of each language (`notes/HANDOFF.md`).
"""

from reachable.call.prompt import disclosure
from reachable.spoken import Spoken

RECORDED: dict[Spoken, str] = {
    "mr-IN": "हा कॉल रेकॉर्ड केला जात आहे.",
    "hi-IN": "यह कॉल रिकॉर्ड की जा रही है।",
    "en-IN": "This call is recorded.",
    "ta-IN": "இந்த அழைப்பு பதிவு செய்யப்படுகிறது.",
    "te-IN": "ఈ కాల్ రికార్డ్ చేయబడుతోంది.",
    "kn-IN": "ಈ ಕರೆಯನ್ನು ರೆಕಾರ್ಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ.",
    "bn-IN": "এই কলটি রেকর্ড করা হচ্ছে।",
    "gu-IN": "આ કૉલ રેકોર્ડ થઈ રહ્યો છે.",
    "ml-IN": "ഈ കോൾ റെക്കോർഡ് ചെയ്യുന്നുണ്ട്.",
    "pa-IN": "ਇਹ ਕਾਲ ਰਿਕਾਰਡ ਕੀਤੀ ਜਾ ਰਹੀ ਹੈ।",
    "od-IN": "ଏହି କଲ୍ ରେକର୍ଡ କରାଯାଉଛି।",
}


def intro_for_a_shop(lang: Spoken, referring_shop: str | None = None) -> str:
    intro = f"{disclosure(lang)} {RECORDED[lang]}"
    if referring_shop:
        clause = {
            "en-IN": f"{referring_shop} said you might have it.",
            "mr-IN": f"{referring_shop} मधल्या लोकांनी सांगितलं की ते तुमच्याकडे मिळू शकेल.",
            "hi-IN": f"{referring_shop} वालों ने बताया कि शायद आपके यहाँ मिल जाए।",
        }.get(lang)
        if clause:
            return f"{intro} {clause}"
    return intro
