"""Prices in words, for the voice. The transcript keeps the digits.

105B writes digits and this says them. Left to itself it put ₹4200 into words as "चौवीसशे वीस" (2,420), and the
shopkeeper had to correct it (2026-12-26).
"""

import re

from reachable.spoken import Spoken

# 1 to 99. Marathi, Hindi, Bengali and Gujarati have a word of their own for nearly every one.
_TO_99: dict[str, list[str]] = {
    "mr-IN": """
        एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस
        एकवीस बावीस तेवीस चोवीस पंचवीस सव्वीस सत्तावीस अठ्ठावीस एकोणतीस तीस
        एकतीस बत्तीस तेहतीस चौतीस पस्तीस छत्तीस सदतीस अडतीस एकोणचाळीस चाळीस
        एक्केचाळीस बेचाळीस त्रेचाळीस चव्वेचाळीस पंचेचाळीस सेहेचाळीस सत्तेचाळीस अठ्ठेचाळीस एकोणपन्नास पन्नास
        एक्कावन्न बावन्न त्रेपन्न चोपन्न पंचावन्न छप्पन्न सत्तावन्न अठ्ठावन्न एकोणसाठ साठ
        एकसष्ट बासष्ट त्रेसष्ट चौसष्ट पासष्ट सहासष्ट सदुसष्ट अडुसष्ट एकोणसत्तर सत्तर
        एक्काहत्तर बाहत्तर त्र्याहत्तर चौऱ्याहत्तर पंच्याहत्तर शहात्तर सत्त्याहत्तर अठ्ठ्याहत्तर एकोणऐंशी ऐंशी
        एक्क्याऐंशी ब्याऐंशी त्र्याऐंशी चौऱ्याऐंशी पंच्याऐंशी शहाऐंशी सत्त्याऐंशी अठ्ठ्याऐंशी एकोणनव्वद नव्वद
        एक्क्याण्णव ब्याण्णव त्र्याण्णव चौऱ्याण्णव पंच्याण्णव शहाण्णव सत्त्याण्णव अठ्ठ्याण्णव नव्व्याण्णव""".split(),
    "hi-IN": """
        एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस
        इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस
        इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस
        इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास
        इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ
        इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर
        इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी
        इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे
        इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे""".split(),
    "bn-IN": """
        এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ এগারো বারো তেরো চোদ্দো পনেরো ষোলো সতেরো আঠারো উনিশ কুড়ি
        একুশ বাইশ তেইশ চব্বিশ পঁচিশ ছাব্বিশ সাতাশ আঠাশ ঊনত্রিশ ত্রিশ
        একত্রিশ বত্রিশ তেত্রিশ চৌত্রিশ পঁয়ত্রিশ ছত্রিশ সাঁইত্রিশ আটত্রিশ ঊনচল্লিশ চল্লিশ
        একচল্লিশ বিয়াল্লিশ তেতাল্লিশ চুয়াল্লিশ পঁয়তাল্লিশ ছেচল্লিশ সাতচল্লিশ আটচল্লিশ ঊনপঞ্চাশ পঞ্চাশ
        একান্ন বাহান্ন তিপ্পান্ন চুয়ান্ন পঞ্চান্ন ছাপ্পান্ন সাতান্ন আটান্ন ঊনষাট ষাট
        একষট্টি বাষট্টি তেষট্টি চৌষট্টি পঁয়ষট্টি ছেষট্টি সাতষট্টি আটষট্টি ঊনসত্তর সত্তর
        একাত্তর বাহাত্তর তিয়াত্তর চুয়াত্তর পঁচাত্তর ছিয়াত্তর সাতাত্তর আটাত্তর ঊনআশি আশি
        একাশি বিরাশি তিরাশি চুরাশি পঁচাশি ছিয়াশি সাতাশি অষ্টাশি ঊননব্বই নব্বই
        একানব্বই বিরানব্বই তিরানব্বই চুরানব্বই পঁচানব্বই ছিয়ানব্বই সাতানব্বই আটানব্বই নিরানব্বই""".split(),
    "gu-IN": """
        એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ દસ અગિયાર બાર તેર ચૌદ પંદર સોળ સત્તર અઢાર ઓગણીસ વીસ
        એકવીસ બાવીસ ત્રેવીસ ચોવીસ પચ્ચીસ છવ્વીસ સત્તાવીસ અઠ્ઠાવીસ ઓગણત્રીસ ત્રીસ
        એકત્રીસ બત્રીસ તેત્રીસ ચોત્રીસ પાંત્રીસ છત્રીસ સાડત્રીસ આડત્રીસ ઓગણચાલીસ ચાલીસ
        એકતાલીસ બેતાલીસ ત્રેતાલીસ ચુંમાલીસ પિસ્તાલીસ છેતાલીસ સુડતાલીસ અડતાલીસ ઓગણપચાસ પચાસ
        એકાવન બાવન ત્રેપન ચોપન પંચાવન છપ્પન સત્તાવન અઠ્ઠાવન ઓગણસાઠ સાઠ
        એકસઠ બાસઠ ત્રેસઠ ચોસઠ પાંસઠ છાસઠ સડસઠ અડસઠ ઓગણસિત્તેર સિત્તેર
        એકોતેર બોતેર તોતેર ચુંમોતેર પંચોતેર છોતેર સિત્યોતેર ઇઠ્યોતેર ઓગણએંસી એંસી
        એક્યાસી બ્યાસી ત્યાસી ચોર્યાસી પંચાસી છ્યાસી સત્યાસી અઠ્યાસી નેવ્યાસી નેવું
        એકાણું બાણું ત્રાણું ચોરાણું પંચાણું છન્નું સત્તાણું અઠ્ઠાણું નવ્વાણું""".split(),
    # Punjabi and Odia from what we know, not checked by a native speaker (design/words-to-check-ml-pa-or.md).
    "pa-IN": """
        ਇੱਕ ਦੋ ਤਿੰਨ ਚਾਰ ਪੰਜ ਛੇ ਸੱਤ ਅੱਠ ਨੌਂ ਦਸ ਗਿਆਰਾਂ ਬਾਰਾਂ ਤੇਰਾਂ ਚੌਦਾਂ ਪੰਦਰਾਂ ਸੋਲਾਂ ਸਤਾਰਾਂ ਅਠਾਰਾਂ ਉੱਨੀ ਵੀਹ
        ਇੱਕੀ ਬਾਈ ਤੇਈ ਚੌਵੀ ਪੱਚੀ ਛੱਬੀ ਸਤਾਈ ਅਠਾਈ ਉਨੱਤੀ ਤੀਹ
        ਇਕੱਤੀ ਬੱਤੀ ਤੇਤੀ ਚੌਂਤੀ ਪੈਂਤੀ ਛੱਤੀ ਸੈਂਤੀ ਅਠੱਤੀ ਉਨਤਾਲੀ ਚਾਲੀ
        ਇਕਤਾਲੀ ਬਤਾਲੀ ਤਰਤਾਲੀ ਚੁਤਾਲੀ ਪੰਤਾਲੀ ਛਿਆਲੀ ਸੰਤਾਲੀ ਅਠਤਾਲੀ ਉਨੰਜਾ ਪੰਜਾਹ
        ਇਕਵੰਜਾ ਬਵੰਜਾ ਤਰਵੰਜਾ ਚਰਵੰਜਾ ਪਚਵੰਜਾ ਛਪੰਜਾ ਸਤਵੰਜਾ ਅਠਵੰਜਾ ਉਨਾਹਠ ਸੱਠ
        ਇਕਾਹਠ ਬਾਹਠ ਤਰੇਹਠ ਚੌਂਹਠ ਪੈਂਹਠ ਛਿਆਹਠ ਸਤਾਹਠ ਅਠਾਹਠ ਉਨੱਤਰ ਸੱਤਰ
        ਇਕਹੱਤਰ ਬਹੱਤਰ ਤਿਹੱਤਰ ਚੌਹੱਤਰ ਪਚੱਤਰ ਛਿਹੱਤਰ ਸਤੱਤਰ ਅਠੱਤਰ ਉਨਾਸੀ ਅੱਸੀ
        ਇਕਾਸੀ ਬਿਆਸੀ ਤਿਰਾਸੀ ਚੌਰਾਸੀ ਪਚਾਸੀ ਛਿਆਸੀ ਸਤਾਸੀ ਅਠਾਸੀ ਉਨਾਨਵੇਂ ਨੱਬੇ
        ਇਕਾਨਵੇਂ ਬਾਨਵੇਂ ਤਿਰਾਨਵੇਂ ਚੌਰਾਨਵੇਂ ਪਚਾਨਵੇਂ ਛਿਆਨਵੇਂ ਸਤਾਨਵੇਂ ਅਠਾਨਵੇਂ ਨੜਿਨਵੇਂ""".split(),
    "od-IN": """
        ଏକ ଦୁଇ ତିନି ଚାରି ପାଞ୍ଚ ଛଅ ସାତ ଆଠ ନଅ ଦଶ ଏଗାର ବାର ତେର ଚଉଦ ପନ୍ଦର ଷୋହଳ ସତର ଅଠର ଊଣେଇଶି କୋଡ଼ିଏ
        ଏକୋଇଶି ବାଇଶି ତେଇଶି ଚବିଶି ପଚିଶି ଛବିଶି ସତାଇଶି ଅଠାଇଶି ଅଣତିରିଶି ତିରିଶି
        ଏକତିରିଶି ବତିଶି ତେତିଶି ଚଉତିରିଶି ପଞ୍ଚତିରିଶି ଛତିଶି ସଇଁତିରିଶି ଅଠତିରିଶି ଅଣଚାଳିଶି ଚାଳିଶି
        ଏକଚାଳିଶି ବୟାଳିଶି ତେୟାଳିଶି ଚଉରାଳିଶି ପଞ୍ଚଚାଳିଶି ଛୟାଳିଶି ସତଚାଳିଶି ଅଠଚାଳିଶି ଅଣଚାଶ ପଚାଶ
        ଏକାବନ ବାଉନ ତେପନ ଚଉବନ ପଞ୍ଚାବନ ଛପନ ସତାବନ ଅଠାବନ ଅଣଷଠି ଷାଠିଏ
        ଏକଷଠି ବାଷଠି ତେଷଠି ଚଉଷଠି ପଞ୍ଚଷଠି ଛଅଷଠି ସତଷଠି ଅଠଷଠି ଅଣସ୍ତରି ସତୁରି
        ଏକସ୍ତରି ବାସ୍ତରି ତେସ୍ତରି ଚଉସ୍ତରି ପଞ୍ଚସ୍ତରି ଛଅସ୍ତରି ସତସ୍ତରି ଅଠସ୍ତରି ଅଣାଅଶୀ ଅଶୀ
        ଏକାଅଶୀ ବୟାଅଶୀ ତେୟାଅଶୀ ଚଉରାଅଶୀ ପଞ୍ଚାଅଶୀ ଛୟାଅଶୀ ସତାଅଶୀ ଅଠାଅଶୀ ଅଣାନବେ ନବେ
        ଏକାନବେ ବୟାନବେ ତେୟାନବେ ଚଉରାନବେ ପଞ୍ଚାନବେ ଛୟାନବେ ସତାନବେ ଅଠାନବେ ଅନେଶତ""".split(),
}
# 100 on its own, 100 before more, 200 to 900, and 1,000.
_HUNDREDS: dict[str, tuple[str, str, list[str], str]] = {
    "mr-IN": ("शंभर", "एकशे", "दोनशे तीनशे चारशे पाचशे सहाशे सातशे आठशे नऊशे".split(), "हजार"),
    "hi-IN": ("सौ", "एक सौ", [f"{n} सौ" for n in "दो तीन चार पाँच छह सात आठ नौ".split()], "हज़ार"),
    "bn-IN": ("একশো", "একশো", "দুশো তিনশো চারশো পাঁচশো ছশো সাতশো আটশো নশো".split(), "হাজার"),
    "gu-IN": ("સો", "એકસો", "બસો ત્રણસો ચારસો પાંચસો છસો સાતસો આઠસો નવસો".split(), "હજાર"),
    "pa-IN": ("ਸੌ", "ਇੱਕ ਸੌ", [f"{n} ਸੌ" for n in "ਦੋ ਤਿੰਨ ਚਾਰ ਪੰਜ ਛੇ ਸੱਤ ਅੱਠ ਨੌਂ".split()], "ਹਜ਼ਾਰ"),
    "od-IN": ("ଶହେ", "ଏକ ଶହ", [f"{n} ଶହ" for n in "ଦୁଇ ତିନି ଚାରି ପାଞ୍ଚ ଛଅ ସାତ ଆଠ ନଅ".split()], "ହଜାର"),
}

_EN_ONES = (
    " one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
    "seventeen eighteen nineteen"
).split(" ")
_EN_TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ")

_TA_ONES = (
    " ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது பத்து பதினொன்று பன்னிரண்டு பதிமூன்று பதினான்கு "
    "பதினைந்து பதினாறு பதினேழு பதினெட்டு பத்தொன்பது"
).split(" ")
# On its own, and before more.
_TA_TENS = "  இருபது முப்பது நாற்பது ஐம்பது அறுபது எழுபது எண்பது தொண்ணூறு".split(" ")
_TA_TENS_AND = "  இருபத்தி முப்பத்தி நாற்பத்தி ஐம்பத்தி அறுபத்தி எழுபத்தி எண்பத்தி தொண்ணூற்றி".split(" ")
_TA_HUNDREDS = " நூறு இருநூறு முந்நூறு நானூறு ஐநூறு அறுநூறு எழுநூறு எண்ணூறு தொள்ளாயிரம்".split(" ")
_TA_THOUSANDS = (" ஆயிரம் இரண்டாயிரம் மூவாயிரம் நாலாயிரம் ஐயாயிரம் ஆறாயிரம் ஏழாயிரம் எட்டாயிரம் ஒன்பதாயிரம் பத்தாயிரம்").split(" ")

_TE_ONES = (
    " ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది పది పదకొండు పన్నెండు పదమూడు పద్నాలుగు పదిహేను పదహారు "
    "పదిహేడు పద్దెనిమిది పందొమ్మిది"
).split(" ")
_TE_TENS = "  ఇరవై ముప్పై నలభై యాభై అరవై డెబ్బై ఎనభై తొంభై".split(" ")

_KN_ONES = (
    " ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು ಆರು ಏಳು ಎಂಟು ಒಂಬತ್ತು ಹತ್ತು ಹನ್ನೊಂದು ಹನ್ನೆರಡು ಹದಿಮೂರು ಹದಿನಾಲ್ಕು ಹದಿನೈದು "
    "ಹದಿನಾರು ಹದಿನೇಳು ಹದಿನೆಂಟು ಹತ್ತೊಂಬತ್ತು"
).split(" ")
_KN_TENS = "  ಇಪ್ಪತ್ತು ಮೂವತ್ತು ನಲವತ್ತು ಐವತ್ತು ಅರವತ್ತು ಎಪ್ಪತ್ತು ಎಂಬತ್ತು ತೊಂಬತ್ತು".split(" ")
_KN_JOINED = " ೊಂದು ೆರಡು ಮೂರು ನಾಲ್ಕು ೈದು ಾರು ೇಳು ೆಂಟು ೊಂಬತ್ತು".split(" ")  # 1 to 9 after a ten: ಐವತ್ತೈದು
_KN_HUNDREDS = " ನೂರು ಇನ್ನೂರು ಮುನ್ನೂರು ನಾನ್ನೂರು ಐನೂರು ಆರುನೂರು ಏಳುನೂರು ಎಂಟುನೂರು ಒಂಬೈನೂರು".split(" ")

# Malayalam joins like Tamil: നൂറ് → നൂറ്റി, ആയിരം → ആയിരത്തി before more.
_ML_ONES = (
    " ഒന്ന് രണ്ട് മൂന്ന് നാല് അഞ്ച് ആറ് ഏഴ് എട്ട് ഒൻപത് പത്ത് പതിനൊന്ന് പന്ത്രണ്ട് പതിമൂന്ന് പതിനാല് പതിനഞ്ച് പതിനാറ് പതിനേഴ് പതിനെട്ട് പത്തൊൻപത്"
).split(" ")
_ML_TENS = "  ഇരുപത് മുപ്പത് നാൽപ്പത് അമ്പത് അറുപത് എഴുപത് എൺപത് തൊണ്ണൂറ്".split(" ")
_ML_TENS_AND = "  ഇരുപത്തി മുപ്പത്തി നാൽപ്പത്തി അമ്പത്തി അറുപത്തി എഴുപത്തി എൺപത്തി തൊണ്ണൂറ്റി".split(" ")
_ML_HUNDREDS = " നൂറ് ഇരുനൂറ് മുന്നൂറ് നാനൂറ് അഞ്ഞൂറ് അറുനൂറ് എഴുനൂറ് എണ്ണൂറ് തൊള്ളായിരം".split(" ")
_ML_THOUSANDS = (" ആയിരം രണ്ടായിരം മൂവായിരം നാലായിരം അയ്യായിരം ആറായിരം ഏഴായിരം എണ്ണായിരം ഒൻപതിനായിരം പതിനായിരം").split(" ")

RUPEES: dict[Spoken, str] = {
    "mr-IN": "रुपये", "hi-IN": "रुपये", "en-IN": "rupees", "ta-IN": "ரூபாய்", "te-IN": "రూపాయలు",
    "kn-IN": "ರೂಪಾಯಿ", "bn-IN": "টাকা", "gu-IN": "રૂપિયા", "ml-IN": "രൂപ", "pa-IN": "ਰੁਪਏ", "od-IN": "ଟଙ୍କା",
}  # fmt: skip


def in_words(n: int, lang: str) -> str:
    """1 to 99,999, as said before the word for rupees."""
    if not 0 < n < 100_000:
        raise ValueError(n)
    return _SAY[lang](n)


def _northern(lang: str, n: int) -> str:
    if n < 100:
        return _TO_99[lang][n - 1]
    hundred, hundred_and, more, thousand = _HUNDREDS[lang]
    if n < 1000:
        hundreds, rest = divmod(n, 100)
        said = more[hundreds - 2] if hundreds > 1 else hundred_and if rest else hundred
    else:
        thousands, rest = divmod(n, 1000)
        said = f"{_TO_99[lang][thousands - 1]} {thousand}"
    return f"{said} {_northern(lang, rest)}" if rest else said


def _english(n: int) -> str:
    if n < 20:
        return _EN_ONES[n]
    if n < 100:
        return f"{_EN_TENS[n // 10]} {_EN_ONES[n % 10]}".strip()
    size, word = (100, "hundred") if n < 1000 else (1000, "thousand")
    many, rest = divmod(n, size)
    return f"{_english(many)} {word} {_english(rest) if rest else ''}".strip()


def _tamil(n: int) -> str:
    if n < 20:
        return _TA_ONES[n]
    if n < 100:
        tens, ones = divmod(n, 10)
        return f"{_TA_TENS_AND[tens]} {_TA_ONES[ones]}" if ones else _TA_TENS[tens]
    if n < 1000:
        hundreds, rest = divmod(n, 100)
        said = _TA_HUNDREDS[hundreds]
    else:
        thousands, rest = divmod(n, 1000)
        said = _TA_THOUSANDS[thousands] if thousands <= 10 else f"{_tamil(thousands)} ஆயிரம்"
    if not rest:
        return said
    # நூறு → நூற்றி, ஆயிரம் → ஆயிரத்தி
    joined = said.removesuffix("ம்") + "த்தி" if said.endswith("ம்") else said.removesuffix("று") + "ற்றி"
    return f"{joined} {_tamil(rest)}"


def _telugu(n: int) -> str:
    if n < 20:
        return _TE_ONES[n]
    if n < 100:
        return f"{_TE_TENS[n // 10]} {_TE_ONES[n % 10]}".strip()
    if n < 1000:
        hundreds, rest = divmod(n, 100)
        said = f"{_TE_ONES[hundreds]} వందల" if hundreds > 1 else "నూట" if rest else "వంద"
    else:
        thousands, rest = divmod(n, 1000)
        said = "వెయ్యి" if thousands == 1 else f"{_telugu(thousands)} వేల"
    return f"{said} {_telugu(rest)}" if rest else said


def _kannada(n: int) -> str:
    if n < 20:
        return _KN_ONES[n]
    if n < 100:
        tens, ones = divmod(n, 10)
        return _KN_TENS[tens][:-1] + _KN_JOINED[ones] if ones else _KN_TENS[tens]
    if n < 1000:
        hundreds, rest = divmod(n, 100)
        return f"{_KN_HUNDREDS[hundreds][:-1]} {_kannada(rest)}" if rest else _KN_HUNDREDS[hundreds]
    thousands, rest = divmod(n, 1000)
    said = "ಸಾವಿರ" if thousands == 1 else f"{_kannada(thousands)} ಸಾವಿರ"
    return f"{said}ದ {_kannada(rest)}" if rest else said


def _joined_ml(said: str) -> str:
    return said.removesuffix("ം") + "ത്തി" if said.endswith("ം") else said.removesuffix("റ്") + "റ്റി"


def _malayalam(n: int) -> str:
    if n < 20:
        return _ML_ONES[n]
    if n < 100:
        tens, ones = divmod(n, 10)
        return f"{_ML_TENS_AND[tens]} {_ML_ONES[ones]}" if ones else _ML_TENS[tens]
    if n < 1000:
        hundreds, rest = divmod(n, 100)
        said = _ML_HUNDREDS[hundreds]
    else:
        thousands, rest = divmod(n, 1000)
        said = _ML_THOUSANDS[thousands] if thousands <= 10 else f"{_malayalam(thousands)} ആയിരം"
    return f"{_joined_ml(said)} {_malayalam(rest)}" if rest else said


_SAY = {
    **{lang: (lambda n, lang=lang: _northern(lang, n)) for lang in _TO_99},
    "en-IN": _english, "ta-IN": _tamil, "te-IN": _telugu, "kn-IN": _kannada, "ml-IN": _malayalam,
}  # fmt: skip

_SIGN = r"(?:₹|\brs\.?|रु\.|रू\.|ரூ\.|రూ\.|ರೂ\.|রু\.|રૂ\.|രൂ\.|ਰੁ\.)\s*"
_WORD = r"\s*(?:rupees?|रुप|ரூபா|రూపా|ರೂಪಾ|টাকা|রুপি|રૂપિ|രൂപ|ਰੁਪ|ଟଙ୍କା)"
_AMOUNT = re.compile(
    rf"(?P<sign>{_SIGN})?(?<![\d.,])(?P<n>\d{{1,2}},\d{{3}}|\d{{1,5}})(?![\d,]*\d|\.\d)(?P<word>(?={_WORD}))?"
    r"(?P<tail>\s*/-|-?(?:ला|ना|को)(?![\u0900-\u097f]))?"
    # "₹4 हजार" isn't four rupees.
    r"(?!\s*(?:हजार|हज़ार|सौ|शे|लाख|thousand|hundred|lakh|k\b|ஆயிர|வேல|వేల|వంద|ಸಾವಿರ|ನೂರು|হাজার|শো|હજાર|સો|ആയിര|നൂറ|ਹਜ਼ਾਰ|ਹਜਾਰ|ਸੌ|ହଜାର|ଶହ))",
    re.IGNORECASE,
)


def prices_in(text: str) -> list[int]:
    """The amounts written in digits as money, in order."""
    found = (m for m in _AMOUNT.finditer(text) if m["sign"] or m["word"] is not None)
    return [int(m["n"].replace(",", "")) for m in found]


def say_prices(text: str, lang: str, *, price: int | None = None) -> str:
    """ "₹4200, बरोबर ना?" → "चार हजार दोनशे रुपये, बरोबर ना?". Other numbers stay digits, except `price`, which
    is one even without a sign, and in Kannada all of them: Bulbul drops the tens when it reads digits there.
    "₹1350" came out as 1300, "₹620" as 600, wrong 4 times out of 5 and with three voices (2026-12-26).

    Said in words, Saaras heard 4200, 2650 and 1350 right in all eight languages (2026-12-26)."""

    def spell(match: re.Match[str]) -> str:
        n = int(match["n"].replace(",", ""))
        tail = match["tail"] or ""
        money = bool(match["sign"] or match["word"] is not None or tail.strip() == "/-")
        if not n or not (money or n == price or lang == "kn-IN"):
            return match[0]
        said = in_words(n, lang)
        if match["word"] is not None or not money:
            return said + tail
        if tail.strip(" -") in ("ला", "ना") and lang == "mr-IN":
            return f"{said} रुपयांना"
        return f"{said} {RUPEES[lang]}" + (f" {tail.strip('- ')}" if tail.strip(" -/") else "")

    return _AMOUNT.sub(spell, text) if lang in _SAY else text


# "Hundred" and "thousand" in all their forms: a price in words of the model's own.
_IN_WORDS = re.compile(
    r"शंभर|शे(?![\u0900-\u097f])|हजार|हज़ार|(?<![\u0900-\u097f])सौ|hundred|thousand|நூறு|நூற்|ஆயிர|ாயிர|వంద|నూట|వెయ్యి|వేల|ನೂರ|ನೂರು|"
    r"ಸಾವಿರ|শো|হাজার|સો(?![\u0a80-\u0aff])|હજાર|നൂറ|ആയിര|ായിര|ਸੌ|ਹਜ਼ਾਰ|ਹਜਾਰ|ଶହ|ହଜାର",
    re.IGNORECASE,
)
_SAY_BACK: dict[Spoken, str] = {
    "mr-IN": "₹{n}, बरोबर ना?", "hi-IN": "₹{n}, सही है ना?", "en-IN": "₹{n}, is that right?",
    "ta-IN": "₹{n}, சரியா?", "te-IN": "₹{n}, కరెక్టేనా?", "kn-IN": "₹{n}, ಸರಿನಾ?", "bn-IN": "₹{n}, ঠিক তো?",
    "gu-IN": "₹{n}, બરાબર ને?", "ml-IN": "₹{n}, ശരിയല്ലേ?", "pa-IN": "₹{n}, ਠੀਕ ਹੈ ਨਾ?", "od-IN": "₹{n}, ଠିକ ତ?",
}  # fmt: skip


def with_the_right_price(sentence: str, lang: str, said: list[int], numbers: set[int] = frozenset()) -> str:
    """The agent's sentence, unless it names a price that is neither one of those `said` nor any other of the
    shopkeeper's `numbers`, or puts one in words, where nobody can check it. Then the last one said is read
    back instead."""
    if not said or lang not in _SAY_BACK:
        return sentence
    written = prices_in(sentence)
    in_words_ = not written and re.search(_WORD, sentence, re.IGNORECASE) and _IN_WORDS.search(sentence)
    if in_words_ or not {*written} <= {*said} | numbers:
        return _SAY_BACK[lang].format(n=said[-1])
    return sentence
