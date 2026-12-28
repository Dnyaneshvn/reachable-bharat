"""What the buyer is told: the question before going further, and the summary at the end.

105B writes the summary from facts. If it gets a number or an unanswered call wrong, the plain sentences here
are used instead. They are always true, only less pleasant.
"""

import json
import logging
from dataclasses import dataclass
from typing import Any, Final, Literal

import httpx

from reachable import settings
from reachable.call.language import scripts
from reachable.call.numbers import whole_numbers as numbers
from reachable.demo_town.town import local_name, zone_name
from reachable.events import Lang
from reachable.gloss import is_right
from reachable.sarvam import ask_json, ask_prism, translate
from reachable.spoken import SCRIPT, Spoken, letters, written_in
from reachable.usage import Meter

logger = logging.getLogger("reachable.search")

_PROPOSAL: dict[Spoken, dict[str, str]] = {
    "mr-IN": {
        "tried": "आतापर्यंत {called} दुकानांना फोन केला, पण तुम्हाला हवं तसं अजून मिळालं नाही.",
        "tried_one": "आतापर्यंत एका दुकानाला फोन केला, पण तुम्हाला हवं तसं अजून मिळालं नाही.",
        "none": "तुम्ही सांगितलेल्या अंतरात फोन करण्यासारखं दुकान नाही.",
        "silent": "{silent} दुकानांनी फोन उचलला नाही.", "silent_one": "एका दुकानाने फोन उचलला नाही.",
        "ask": "{town} रस्त्याने साधारण {km} किमीवर आहे. तिथे आणखी {n} फोन करू का?",
        "ask_one": "{town} रस्त्याने साधारण {km} किमीवर आहे. तिथे आणखी एक फोन करू का?",
    },
    "hi-IN": {
        "tried": "अब तक {called} दुकानों को फ़ोन किया, पर आपको जैसा चाहिए वैसा अभी नहीं मिला।",
        "tried_one": "अब तक एक दुकान को फ़ोन किया, पर आपको जैसा चाहिए वैसा अभी नहीं मिला।",
        "none": "आपकी बताई दूरी में फ़ोन करने लायक कोई दुकान नहीं है।",
        "silent": "{silent} दुकानों ने फ़ोन नहीं उठाया।", "silent_one": "एक दुकान ने फ़ोन नहीं उठाया।",
        "ask": "{town} सड़क से लगभग {km} किमी दूर है। वहाँ {n} और फ़ोन करूँ?",
        "ask_one": "{town} सड़क से लगभग {km} किमी दूर है। वहाँ एक और फ़ोन करूँ?",
    },
    "en-IN": {
        "tried": "I've called {called} shops and haven't found what you want yet.",
        "tried_one": "I've called one shop and haven't found what you want yet.",
        "none": "There's no shop to call within the distance you gave.",
        "silent": "{silent} of them didn't pick up.", "silent_one": "One didn't pick up.",
        "ask": "{town} is about {km} km away by road, {n} more calls. Should I call them?",
        "ask_one": "{town} is about {km} km away by road, one more call. Should I call them?",
    },
    "ta-IN": {
        "tried": "இதுவரைக்கும் {called} கடைகளுக்கு ஃபோன் பண்ணினேன், ஆனா நீங்க கேட்டது இன்னும் கிடைக்கல.",
        "tried_one": "இதுவரைக்கும் ஒரு கடைக்கு ஃபோன் பண்ணினேன், ஆனா நீங்க கேட்டது இன்னும் கிடைக்கல.",
        "none": "நீங்க சொன்ன தூரத்துக்குள்ள ஃபோன் பண்ற மாதிரி கடை இல்ல.",
        "silent": "{silent} கடைகள்ல ஃபோன் எடுக்கல.", "silent_one": "ஒரு கடையில ஃபோன் எடுக்கல.",
        "ask": "{town} ரோடு வழியா சுமார் {km} கிமீ தூரம். அங்க இன்னும் {n} ஃபோன் பண்ணட்டுமா?",
        "ask_one": "{town} ரோடு வழியா சுமார் {km} கிமீ தூரம். அங்க இன்னும் ஒரு ஃபோன் பண்ணட்டுமா?",
    },
    "te-IN": {
        "tried": "ఇప్పటివరకు {called} షాపులకు ఫోన్ చేశాను, కానీ మీకు కావలసింది ఇంకా దొరకలేదు.",
        "tried_one": "ఇప్పటివరకు ఒక షాపుకు ఫోన్ చేశాను, కానీ మీకు కావలసింది ఇంకా దొరకలేదు.",
        "none": "మీరు చెప్పిన దూరంలో ఫోన్ చేయదగిన షాపు లేదు.",
        "silent": "{silent} షాపులు ఫోన్ ఎత్తలేదు.", "silent_one": "ఒక షాపు ఫోన్ ఎత్తలేదు.",
        "ask": "{town} రోడ్డు మార్గంలో దాదాపు {km} కి.మీ. దూరం. అక్కడ ఇంకా {n} ఫోన్లు చేయమంటారా?",
        "ask_one": "{town} రోడ్డు మార్గంలో దాదాపు {km} కి.మీ. దూరం. అక్కడ ఇంకో ఫోన్ చేయమంటారా?",
    },
    "kn-IN": {
        "tried": "ಇಲ್ಲಿಯವರೆಗೆ {called} ಅಂಗಡಿಗಳಿಗೆ ಫೋನ್ ಮಾಡಿದೆ, ಆದರೆ ನಿಮಗೆ ಬೇಕಾದದ್ದು ಇನ್ನೂ ಸಿಕ್ಕಿಲ್ಲ.",
        "tried_one": "ಇಲ್ಲಿಯವರೆಗೆ ಒಂದು ಅಂಗಡಿಗೆ ಫೋನ್ ಮಾಡಿದೆ, ಆದರೆ ನಿಮಗೆ ಬೇಕಾದದ್ದು ಇನ್ನೂ ಸಿಕ್ಕಿಲ್ಲ.",
        "none": "ನೀವು ಹೇಳಿದ ದೂರದಲ್ಲಿ ಫೋನ್ ಮಾಡುವಂಥ ಅಂಗಡಿ ಇಲ್ಲ.",
        "silent": "{silent} ಅಂಗಡಿಗಳು ಫೋನ್ ಎತ್ತಲಿಲ್ಲ.", "silent_one": "ಒಂದು ಅಂಗಡಿ ಫೋನ್ ಎತ್ತಲಿಲ್ಲ.",
        "ask": "{town} ರಸ್ತೆಯಲ್ಲಿ ಸುಮಾರು {km} ಕಿ.ಮೀ. ದೂರ. ಅಲ್ಲಿ ಇನ್ನೂ {n} ಫೋನ್ ಮಾಡಲಾ?",
        "ask_one": "{town} ರಸ್ತೆಯಲ್ಲಿ ಸುಮಾರು {km} ಕಿ.ಮೀ. ದೂರ. ಅಲ್ಲಿ ಇನ್ನೊಂದು ಫೋನ್ ಮಾಡಲಾ?",
    },
    "bn-IN": {
        "tried": "এখন পর্যন্ত {called}টা দোকানে ফোন করেছি, কিন্তু আপনি যা চান তা এখনও পাইনি।",
        "tried_one": "এখন পর্যন্ত একটা দোকানে ফোন করেছি, কিন্তু আপনি যা চান তা এখনও পাইনি।",
        "none": "আপনি যে দূরত্ব বলেছেন, তার মধ্যে ফোন করার মতো দোকান নেই।",
        "silent": "{silent}টা দোকান ফোন ধরেনি।", "silent_one": "একটা দোকান ফোন ধরেনি।",
        "ask": "{town} রাস্তায় প্রায় {km} কিমি দূরে। সেখানে আরও {n}টা ফোন করব?",
        "ask_one": "{town} রাস্তায় প্রায় {km} কিমি দূরে। সেখানে আরও একটা ফোন করব?",
    },
    "gu-IN": {
        "tried": "અત્યાર સુધી {called} દુકાનોને ફોન કર્યો, પણ તમારે જોઈએ છે એ હજી મળ્યું નથી.",
        "tried_one": "અત્યાર સુધી એક દુકાનને ફોન કર્યો, પણ તમારે જોઈએ છે એ હજી મળ્યું નથી.",
        "none": "તમે કહેલા અંતરમાં ફોન કરવા જેવી કોઈ દુકાન નથી.",
        "silent": "{silent} દુકાનોએ ફોન ઉપાડ્યો નહીં.", "silent_one": "એક દુકાને ફોન ઉપાડ્યો નહીં.",
        "ask": "{town} રસ્તે લગભગ {km} કિમી દૂર છે. ત્યાં હજી {n} ફોન કરું?",
        "ask_one": "{town} રસ્તે લગભગ {km} કિમી દૂર છે. ત્યાં હજી એક ફોન કરું?",
    },
    "ml-IN": {
        "tried": "ഇതുവരെ {called} കടകളിൽ വിളിച്ചു, പക്ഷേ നിങ്ങൾക്ക് വേണ്ടത് ഇനിയും കിട്ടിയില്ല.",
        "tried_one": "ഇതുവരെ ഒരു കടയിൽ വിളിച്ചു, പക്ഷേ നിങ്ങൾക്ക് വേണ്ടത് ഇനിയും കിട്ടിയില്ല.",
        "none": "നിങ്ങൾ പറഞ്ഞ ദൂരത്തിനുള്ളിൽ വിളിക്കാൻ പറ്റിയ കടയില്ല.",
        "silent": "{silent} കടകളിൽ ഫോൺ എടുത്തില്ല.", "silent_one": "ഒരു കടയിൽ ഫോൺ എടുത്തില്ല.",
        "ask": "{town} റോഡ് വഴി ഏകദേശം {km} കിലോമീറ്റർ ദൂരെയാണ്. അവിടെ {n} കടകളിൽ കൂടി വിളിക്കട്ടെ?",
        "ask_one": "{town} റോഡ് വഴി ഏകദേശം {km} കിലോമീറ്റർ ദൂരെയാണ്. അവിടെ ഒരു കടയിൽ കൂടി വിളിക്കട്ടെ?",
    },
    "pa-IN": {
        "tried": "ਹੁਣ ਤੱਕ {called} ਦੁਕਾਨਾਂ ਨੂੰ ਫ਼ੋਨ ਕੀਤਾ, ਪਰ ਤੁਹਾਨੂੰ ਜੋ ਚਾਹੀਦਾ ਹੈ ਉਹ ਅਜੇ ਨਹੀਂ ਮਿਲਿਆ।",
        "tried_one": "ਹੁਣ ਤੱਕ ਇੱਕ ਦੁਕਾਨ ਨੂੰ ਫ਼ੋਨ ਕੀਤਾ, ਪਰ ਤੁਹਾਨੂੰ ਜੋ ਚਾਹੀਦਾ ਹੈ ਉਹ ਅਜੇ ਨਹੀਂ ਮਿਲਿਆ।",
        "none": "ਤੁਹਾਡੀ ਦੱਸੀ ਦੂਰੀ ਵਿੱਚ ਫ਼ੋਨ ਕਰਨ ਵਾਲੀ ਕੋਈ ਦੁਕਾਨ ਨਹੀਂ ਹੈ।",
        "silent": "{silent} ਦੁਕਾਨਾਂ ਨੇ ਫ਼ੋਨ ਨਹੀਂ ਚੁੱਕਿਆ।", "silent_one": "ਇੱਕ ਦੁਕਾਨ ਨੇ ਫ਼ੋਨ ਨਹੀਂ ਚੁੱਕਿਆ।",
        "ask": "{town} ਸੜਕ ਰਾਹੀਂ ਲਗਭਗ {km} ਕਿਲੋਮੀਟਰ ਦੂਰ ਹੈ। ਉੱਥੇ {n} ਹੋਰ ਫ਼ੋਨ ਕਰਾਂ?",
        "ask_one": "{town} ਸੜਕ ਰਾਹੀਂ ਲਗਭਗ {km} ਕਿਲੋਮੀਟਰ ਦੂਰ ਹੈ। ਉੱਥੇ ਇੱਕ ਹੋਰ ਫ਼ੋਨ ਕਰਾਂ?",
    },
    "od-IN": {
        "tried": "ଏଯାଏଁ {called}ଟି ଦୋକାନକୁ ଫୋନ କଲି, କିନ୍ତୁ ଆପଣ ଯାହା ଚାହୁଁଛନ୍ତି ତାହା ଏଯାଏଁ ମିଳିନି।",
        "tried_one": "ଏଯାଏଁ ଗୋଟିଏ ଦୋକାନକୁ ଫୋନ କଲି, କିନ୍ତୁ ଆପଣ ଯାହା ଚାହୁଁଛନ୍ତି ତାହା ଏଯାଏଁ ମିଳିନି।",
        "none": "ଆପଣ କହିଥିବା ଦୂରତା ଭିତରେ ଫୋନ କରିବା ଭଳି ଦୋକାନ ନାହିଁ।",
        "silent": "{silent}ଟି ଦୋକାନ ଫୋନ ଉଠାଇଲେ ନାହିଁ।", "silent_one": "ଗୋଟିଏ ଦୋକାନ ଫୋନ ଉଠାଇଲା ନାହିଁ।",
        "ask": "{town} ରାସ୍ତାରେ ପ୍ରାୟ {km} କିଲୋମିଟର ଦୂର। ସେଠାରେ ଆଉ {n}ଟି ଫୋନ କରିବି?",
        "ask_one": "{town} ରାସ୍ତାରେ ପ୍ରାୟ {km} କିଲୋମିଟର ଦୂର। ସେଠାରେ ଆଉ ଗୋଟିଏ ଫୋନ କରିବି?",
    },
}  # fmt: skip


def proposal(
    lang: Lang, *, town: str, km: float, new: int, called: int, silent: int, over: "Finding | None" = None
) -> str:
    """`over`: the cheapest shop that has it for more than the limit. The buyer may rather take that one."""
    words = _PROPOSAL[lang]
    place = zone_name(town) if lang == "en-IN" else local_name(town, SCRIPT[lang])
    if over:
        parts = [_SUMMARY[lang]["over"].format(shop=over.name_in(lang), price=f"{over.price_inr:,}")]
    else:
        so_far = "none" if not called else "tried_one" if called == 1 else "tried"
        parts = [words[so_far].format(called=called)]
    if silent:
        parts.append(words["silent_one" if silent == 1 else "silent"].format(silent=silent))
    parts.append(
        words["ask_one" if new == 1 else "ask"].format(town=place, km=round(km) if km >= 10 else km, n=new)
    )
    return " ".join(parts)


UNCONFIRMED: Final = "has it, price not confirmed"


@dataclass(frozen=True)
class Finding:
    """One shop we rang, as the summary may tell it."""

    name: str
    name_local: str
    place: str
    road_km: float | None
    result: Literal["has it", "has it, but over the price limit", "has it, price not confirmed",
                    "doesn't have it", "never answered", "answered, but it stayed unclear"]  # fmt: skip
    price_inr: int | None = None
    note: str | None = None
    about: bool = False  # `road_km` is the straight line × 1.3, round a place chosen anywhere

    def name_in(self, lang: Lang) -> str:
        """The local name, unless the buyer reads another script: a Tamil summary with a name in Devanagari
        in it helps nobody."""
        return self.name_local if scripts(self.name_local)[letters(lang)] else self.name


_SUMMARY: dict[Spoken, dict[str, str]] = {
    "mr-IN": {
        "has": "{shop}कडे आहे, ₹{price} ला, {km} किमीवर.",
        "unconfirmed": "{shop}कडे आहे, {km} किमीवर. किंमत कन्फर्म झालेली नाही.",
        "over": "{shop}कडे आहे, पण ₹{price} ला, म्हणजे तुमच्या मर्यादेपेक्षा जास्त.",
        "none": "फोन उचललेल्या दुकानांत तुम्हाला हवं तसं मिळालं नाही.",
        "silent": "{shops}: फोन उचलला नाही, त्यामुळे त्यांच्याकडे आहे की नाही ते कळलं नाही.",
        "declined": "तुमच्या सांगण्यानुसार पुढे शोधलं नाही.",
    },
    "hi-IN": {
        "has": "{shop} के पास है, ₹{price} में, {km} किमी दूर।",
        "unconfirmed": "{shop} के पास है, {km} किमी दूर। कीमत कन्फ़र्म नहीं हुई।",
        "over": "{shop} के पास है, पर ₹{price} में, यानी आपकी सीमा से ज़्यादा।",
        "none": "जिन दुकानों ने फ़ोन उठाया, उनमें आपको जैसा चाहिए वैसा नहीं मिला।",
        "silent": "{shops}: फ़ोन नहीं उठाया, इसलिए उनके पास है या नहीं, यह पता नहीं चला।",
        "declined": "आपके कहने पर आगे नहीं ढूँढा।",
    },
    "en-IN": {
        "has": "{shop} has it for ₹{price}, {km} km away.",
        "unconfirmed": "{shop} has it, {km} km away. Price not confirmed.",
        "over": "{shop} has it, but for ₹{price}, which is over your limit.",
        "none": "None of the shops that answered has what you want.",
        "silent": "{shops} didn't pick up, so we don't know whether they have it.",
        "declined": "As you asked, I didn't search any further.",
    },
    "ta-IN": {
        "has": "{shop} கடையில இருக்கு, விலை ₹{price}, {km} கிமீ தூரம்.",
        "unconfirmed": "{shop} கடையில இருக்கு, {km} கிமீ தூரம். விலை உறுதி ஆகல.",
        "over": "{shop} கடையில இருக்கு, ஆனா விலை ₹{price}, நீங்க சொன்னதை விட அதிகம்.",
        "none": "ஃபோன் எடுத்த கடைகள்ல நீங்க கேட்டது இல்ல.",
        "silent": "{shops}: ஃபோன் எடுக்கல, அதனால அங்க இருக்கா இல்லையான்னு தெரியல.",
        "declined": "நீங்க சொன்னபடி அதுக்கு மேல தேடல.",
    },
    "te-IN": {
        "has": "{shop}లో ఉంది, ధర ₹{price}, {km} కి.మీ. దూరం.",
        "unconfirmed": "{shop}లో ఉంది, {km} కి.మీ. దూరం. ధర కన్ఫర్మ్ కాలేదు.",
        "over": "{shop}లో ఉంది, కానీ ధర ₹{price}, అంటే మీరు చెప్పిన దానికంటే ఎక్కువ.",
        "none": "ఫోన్ ఎత్తిన షాపుల్లో మీకు కావలసింది లేదు.",
        "silent": "{shops}: ఫోన్ ఎత్తలేదు, కాబట్టి వాళ్ల దగ్గర ఉందో లేదో తెలియలేదు.",
        "declined": "మీరు చెప్పినట్టే ఇంకా దూరం వెతకలేదు.",
    },
    "kn-IN": {
        "has": "{shop} ಅಂಗಡಿಯಲ್ಲಿ ಇದೆ, ಬೆಲೆ ₹{price}, {km} ಕಿ.ಮೀ. ದೂರ.",
        "unconfirmed": "{shop} ಅಂಗಡಿಯಲ್ಲಿ ಇದೆ, {km} ಕಿ.ಮೀ. ದೂರ. ಬೆಲೆ ಖಚಿತವಾಗಿಲ್ಲ.",
        "over": "{shop} ಅಂಗಡಿಯಲ್ಲಿ ಇದೆ, ಆದರೆ ಬೆಲೆ ₹{price}, ಅಂದರೆ ನೀವು ಹೇಳಿದ್ದಕ್ಕಿಂತ ಹೆಚ್ಚು.",
        "none": "ಫೋನ್ ಎತ್ತಿದ ಅಂಗಡಿಗಳಲ್ಲಿ ನಿಮಗೆ ಬೇಕಾದದ್ದು ಇಲ್ಲ.",
        "silent": "{shops}: ಫೋನ್ ಎತ್ತಲಿಲ್ಲ, ಹಾಗಾಗಿ ಅವರ ಹತ್ರ ಇದೆಯೋ ಇಲ್ಲವೋ ಗೊತ್ತಾಗಲಿಲ್ಲ.",
        "declined": "ನೀವು ಹೇಳಿದಂತೆ ಮುಂದೆ ಹುಡುಕಲಿಲ್ಲ.",
    },
    "bn-IN": {
        "has": "{shop}-এ আছে, দাম ₹{price}, {km} কিমি দূরে।",
        "unconfirmed": "{shop}-এ আছে, {km} কিমি দূরে। দাম নিশ্চিত হয়নি।",
        "over": "{shop}-এ আছে, কিন্তু দাম ₹{price}, মানে আপনার সীমার চেয়ে বেশি।",
        "none": "যে দোকানগুলো ফোন ধরেছে, তাদের কাছে আপনি যা চান তা নেই।",
        "silent": "{shops}: ফোন ধরেনি, তাই তাদের কাছে আছে কি না জানা যায়নি।",
        "declined": "আপনার কথামতো আর খুঁজিনি।",
    },
    "gu-IN": {
        "has": "{shop}માં છે, ભાવ ₹{price}, {km} કિમી દૂર.",
        "unconfirmed": "{shop}માં છે, {km} કિમી દૂર. ભાવ કન્ફર્મ થયો નથી.",
        "over": "{shop}માં છે, પણ ભાવ ₹{price}, એટલે કે તમારી મર્યાદા કરતાં વધારે.",
        "none": "જે દુકાનોએ ફોન ઉપાડ્યો, એમની પાસે તમારે જોઈએ છે એ નથી.",
        "silent": "{shops}: ફોન ઉપાડ્યો નહીં, એટલે એમની પાસે છે કે નહીં એ ખબર ન પડી.",
        "declined": "તમે કહ્યું એમ આગળ શોધ્યું નહીં.",
    },
    "ml-IN": {
        "has": "{shop}-ൽ ഉണ്ട്, വില ₹{price}, {km} കിലോമീറ്റർ ദൂരെ.",
        "unconfirmed": "{shop}-ൽ ഉണ്ട്, {km} കിലോമീറ്റർ ദൂരെ. വില ഉറപ്പായിട്ടില്ല.",
        "over": "{shop}-ൽ ഉണ്ട്, പക്ഷേ വില ₹{price}, അതായത് നിങ്ങളുടെ പരിധിയേക്കാൾ കൂടുതൽ.",
        "none": "ഫോൺ എടുത്ത കടകളിൽ നിങ്ങൾക്ക് വേണ്ടത് ഇല്ല.",
        "silent": "{shops}: ഫോൺ എടുത്തില്ല, അതുകൊണ്ട് അവരുടെ അടുത്ത് ഉണ്ടോ എന്ന് അറിയില്ല.",
        "declined": "നിങ്ങൾ പറഞ്ഞതുപോലെ കൂടുതൽ തിരഞ്ഞില്ല.",
    },
    "pa-IN": {
        "has": "{shop} ਕੋਲ ਹੈ, ₹{price} ਵਿੱਚ, {km} ਕਿਲੋਮੀਟਰ ਦੂਰ।",
        "unconfirmed": "{shop} ਕੋਲ ਹੈ, {km} ਕਿਲੋਮੀਟਰ ਦੂਰ। ਕੀਮਤ ਪੱਕੀ ਨਹੀਂ ਹੋਈ।",
        "over": "{shop} ਕੋਲ ਹੈ, ਪਰ ₹{price} ਵਿੱਚ, ਯਾਨੀ ਤੁਹਾਡੀ ਹੱਦ ਤੋਂ ਵੱਧ।",
        "none": "ਜਿਨ੍ਹਾਂ ਦੁਕਾਨਾਂ ਨੇ ਫ਼ੋਨ ਚੁੱਕਿਆ, ਉਹਨਾਂ ਕੋਲ ਤੁਹਾਨੂੰ ਜੋ ਚਾਹੀਦਾ ਹੈ ਉਹ ਨਹੀਂ ਹੈ।",
        "silent": "{shops}: ਫ਼ੋਨ ਨਹੀਂ ਚੁੱਕਿਆ, ਇਸ ਲਈ ਪਤਾ ਨਹੀਂ ਲੱਗਾ ਕਿ ਉਹਨਾਂ ਕੋਲ ਹੈ ਜਾਂ ਨਹੀਂ।",
        "declined": "ਤੁਹਾਡੇ ਕਹਿਣ ਤੇ ਅੱਗੇ ਨਹੀਂ ਲੱਭਿਆ।",
    },
    "od-IN": {
        "has": "{shop}ରେ ଅଛି, ଦାମ ₹{price}, {km} କିଲୋମିଟର ଦୂରରେ।",
        "unconfirmed": "{shop}ରେ ଅଛି, {km} କିଲୋମିଟର ଦୂରରେ। ଦାମ ନିଶ୍ଚିତ ହୋଇନି।",
        "over": "{shop}ରେ ଅଛି, କିନ୍ତୁ ଦାମ ₹{price}, ଅର୍ଥାତ୍ ଆପଣଙ୍କ ସୀମାଠାରୁ ବେଶୀ।",
        "none": "ଯେଉଁ ଦୋକାନ ଫୋନ ଉଠାଇଲେ, ସେମାନଙ୍କ ପାଖରେ ଆପଣ ଚାହୁଁଥିବା ଜିନିଷ ନାହିଁ।",
        "silent": "{shops}: ଫୋନ ଉଠାଇଲେ ନାହିଁ, ତେଣୁ ସେମାନଙ୍କ ପାଖରେ ଅଛି କି ନାହିଁ ଜଣାପଡ଼ିଲା ନାହିଁ।",
        "declined": "ଆପଣଙ୍କ କଥା ଅନୁସାରେ ଆଉ ଖୋଜିଲି ନାହିଁ।",
    },
}  # fmt: skip


# What the buyer can use comes first, whoever was rung first.
_FIRST = ("has it", UNCONFIRMED, "has it, but over the price limit")


def _best_first(findings: list[Finding]) -> list[Finding]:
    return sorted(findings, key=lambda f: _FIRST.index(f.result) if f.result in _FIRST else len(_FIRST))


def _starts_with_the_dear_one(text: str, findings: list[Finding]) -> bool:
    """Is a shop over the limit told before one within it?"""
    fits, over = (
        [text.find(f"{f.price_inr:,}") for f in findings if f.result == result]
        for result in (_FIRST[0], _FIRST[2])
    )
    return bool(fits and over) and min(over) < min(fits)


# In front of an estimated distance. The same words the proposals use.
ABOUT: dict[Spoken, str] = {
    "mr-IN": "साधारण", "hi-IN": "लगभग", "en-IN": "about", "ta-IN": "சுமார்", "te-IN": "దాదాపు",
    "kn-IN": "ಸುಮಾರು", "bn-IN": "প্রায়", "gu-IN": "લગભગ", "ml-IN": "ഏകദേശം", "pa-IN": "ਲਗਭਗ", "od-IN": "ପ୍ରାୟ",
}  # fmt: skip


def plain_summary(lang: Lang, findings: list[Finding], *, declined: bool) -> str:
    words = _SUMMARY[lang]

    def sentence(key: str, f: Finding) -> str:
        template = words[key]
        # All languages put distance in the last clause of the first sentence.
        if f.road_km is None:
            prefix, _, distance = template.partition(", {km}")
            stop = "।" if "।" in distance else "."
            template = prefix + stop
            if key == "unconfirmed":
                template += " " + distance.rpartition(stop + " ")[2]
        km = f"{ABOUT[lang]} {f.road_km}" if f.about else str(f.road_km)
        return template.format(shop=f.name_in(lang), price=f"{f.price_inr:,}" if f.price_inr else "", km=km)

    parts = []
    for f in findings:
        if f.result == "has it":
            parts.append(sentence("has", f))
        elif f.result == UNCONFIRMED:
            parts.append(sentence("unconfirmed", f))
    if not any(f.result in ("has it", UNCONFIRMED) for f in findings) and any(
        f.result != "never answered" for f in findings
    ):
        parts.insert(0, words["none"])
    parts += [words["over"].format(shop=f.name_in(lang), price=f"{f.price_inr:,}")
              for f in findings if f.result == "has it, but over the price limit"]  # fmt: skip
    if silent := [f.name_in(lang) for f in findings if f.result == "never answered"]:
        parts.append(words["silent"].format(shops=", ".join(silent)))
    if declined:
        parts.append(words["declined"])
    return " ".join(parts)


_WRITE = """\
You tell a buyer how a search by phone went, from the facts given. Two or three short, plain sentences, \
spoken style, no lists. You speak to the buyer: "your limit", never "our".
{rules}
Use only the facts. Write numbers in digits exactly as given, prices like ₹1,350. Don't advise.
`text` in {language}, what they said too, with each shop's local name. `text_en` says the same in English, \
with its English name."""
_HAS = """\
Start with who "has it". For each: the price, how many km away, and what else they said, if anything."""
_OVER = 'Shops that have it "over the price limit": the price, and that it is over your limit.'
_NOBODY = "Say that nobody we reached has it."


def _rules(findings: list[Finding], silent: str) -> str:
    """Only what applies. Told what to say of shops that never answered, "if any", 105B once said it when all
    of them had: "we could not reach any other shops" (2026-12-26)."""
    results = {f.result for f in findings}
    over = "has it, but over the price limit" in results
    rules = [_HAS] if "has it" in results else [] if over else [_NOBODY]
    if over:
        rules.append(_OVER)
    if "never answered" in results:
        rules.append(f"Shops that never answered: {silent}")
    return "\n".join(f"{n}. {rule}" for n, rule in enumerate(rules, start=1))


# Here 105B writes only the English, and Mayura says it in the buyer's language. 105B respelled the shops
# ("டங்கர்மதா ஹார்டுவேர்") and mixed two kinds of digits in Bengali, and Mayura did neither. It left English in
# Hindi ("so we do not know whether उनके पास है"), so Marathi and Hindi stay with 105B (2026-12-26).
_BY_MAYURA = ("ta-IN", "te-IN", "kn-IN", "bn-IN", "gu-IN", "ml-IN", "pa-IN", "od-IN")
_SILENT = "name them and say that we don't know whether they have it. Never say they don't."
# For English that is to be translated. "Never answered" became "we never called them" in Tamil, "whether
# they have it" became "whether they have a phone" in Bengali, and "so" stayed English in Kannada. Not for the
# others: with this, 105B's own Marathi got worse (2026-12-26).
_SILENT_FOR_MAYURA = """\
name them and say that they didn't pick up the phone, in those words. Then say that we don't know whether \
they have the item, and name the item again. Never say they don't have it.
Short sentences, without "so" or "which". How far a shop is gets a sentence of its own."""


def _facts(lang: Lang, item: str, findings: list[Finding], *, limit: int | None) -> str:
    # Without the addresses, which it respells ("Bhigwan Chowk" became "भीमगाव चौक"), and without the
    # distance to shops there is no reason to go to. Once somebody has it, the shops that don't are left out:
    # it went through them all.
    somebody = any(f.result.startswith("has it") for f in findings)
    rows: list[dict[str, Any]] = [
        {
            "they_also_said" if k == "note" else k: v  # "The note is 48 inch", it wrote
            for k, v in (f.__dict__ | {"name_local": f.name_in(lang)}).items()
            if v is not None
            and k not in ("place", "about")
            and (k != "road_km" or f.result.startswith("has it"))
        }
        for f in findings
        if not (somebody and f.result == "doesn't have it")
    ]
    facts: dict[str, Any] = {"item": item, "shops_called": rows}
    if any(f.about for f in findings):
        facts["road_km_is_a_guess"] = "the straight line × 1.3, so say about how far"
    # Or it goes on about a price that is within the limit.
    if limit and any(f.result == "has it, but over the price limit" for f in findings):
        facts["price_limit_inr"] = limit
    return json.dumps(facts, ensure_ascii=False)


async def summary(
    lang: Lang,
    item: str,
    findings: list[Finding],
    client: httpx.AsyncClient,
    meter: Meter,
    *,
    declined: bool = False,
    limit: int | None = None,
) -> tuple[str, str]:
    """In the buyer's language, and in English."""
    findings = _best_first(findings)
    plain = tuple(plain_summary(to, findings, declined=declined) for to in (lang, "en-IN"))
    if any(f.result == UNCONFIRMED for f in findings):
        # Always in these words. 105B turned a missing price into "they didn't tell the price" (2026-12-26),
        # though the shop had, and the call had missed it.
        return plain[0], plain[1]
    first = "en-IN" if lang in _BY_MAYURA else lang  # what 105B writes `text` in
    facts = _facts(first, item, findings, limit=limit)
    fields = ["text_en"] if first == "en-IN" else ["text", "text_en"]
    schema = {
        "type": "object",
        "properties": {field: {"type": "string"} for field in fields},
        "required": fields,
        "additionalProperties": False,
    }
    check = {
        "wrong": {
            "type": "noul",
            "instructions": "Does the summary say anything that the facts don't, or contradict them?",
        },
        "silent_as_no": {
            "type": "noul",
            "instructions": "Does the summary say that a shop that never answered doesn't have the item?",
        },
    }
    try:
        written = await ask_json(
            client,
            _WRITE.format(
                language=written_in(first),
                rules=_rules(findings, _SILENT_FOR_MAYURA if lang in _BY_MAYURA else _SILENT),
            ),
            [{"role": "user", "content": facts}],
            schema,
            meter=meter,
        )
        text_en = written["text_en"].strip()
        if lang in _BY_MAYURA:
            text = await translate(client, text_en, "en-IN", lang, meter=meter)
            if numbers(text) != numbers(text_en):
                raise ValueError(f"other numbers than in the English: {text}")
            # Mayura once had a Kannada shop "bring the net from 0.9 km away".
            if not await is_right(text, text_en, client, meter):
                raise ValueError(f"Mayura said something else: {text}")
        else:
            text = text_en if lang == "en-IN" else written["text"].strip()
        if not text or not text_en:
            raise ValueError("an empty summary")
        if odd := numbers(f"{text} {text_en}") - numbers(facts) - {*range(len(findings) + 1)}:
            raise ValueError(f"numbers that aren't in the facts: {odd}")
        for version in {text, text_en}:
            # A shop over the limit is worth knowing about even when another one is within it.
            if untold := {f.price_inr for f in findings if f.price_inr} - numbers(version):
                raise ValueError(f"prices left out: {untold}")
            if far := [f.name for f in findings if f.result == "has it" and f"{f.road_km}" not in version]:
                raise ValueError(f"doesn't say how far: {far}")
            if _starts_with_the_dear_one(version, findings):
                raise ValueError("starts with a shop over the limit")
            body = {
                "model": settings.PRISM_MODEL,
                "state": f"Facts:\n{facts}\n\nSummary:\n{version}",
                "questions": check,
            }
            p = await ask_prism(client, body, meter=meter)
            if max(p.values()) >= 0.5:
                raise ValueError(f"Prism doubts it: {p}")
        if declined:  # 105B turned this into "there is no need to search any further"
            text, text_en = (
                f"{text} {_SUMMARY[lang]['declined']}",
                f"{text_en} {_SUMMARY['en-IN']['declined']}",
            )
        return text, text_en
    except (httpx.HTTPError, KeyError, AttributeError, TypeError, ValueError) as error:
        logger.warning("using the plain summary: %s", error)
        return plain[0], plain[1]
