#!/usr/bin/env python3
"""Writes fixtures/runs/*.jsonl: three invented runs that follow docs/CONTRACT.md.

    python3 scripts/make_fixtures.py

Shops, people and calls are invented; streets and coordinates are real (OpenStreetMap, 2026-12-25).
Timing comes from the length of each line, so an edited line keeps a believable pace. The output is the
same on every run. Standard library only.
"""

import json
import random
from datetime import UTC, datetime, timedelta
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "fixtures" / "runs"

PHALTAN = {"name": "Phaltan", "lat": 17.9908, "lng": 74.4299}
BARAMATI = {"name": "Baramati", "lat": 18.1479, "lng": 74.5734}
# By road: OSRM driving route, 25.0 km (2026-12-25).
BARAMATI_KM = 25

MR, HI = "mr-IN", "hi-IN"
# Characters per second, by ear for unhurried shop talk. An assumption, not a measurement.
SHOP_CPS, AGENT_CPS = 14.5, 13.5
STYLE_PACE = {"repair": 0.8, "brisk": 1.12, "calm_exit": 0.85, "grateful": 1.0}


class Run:
    def __init__(self, name: str, start: str, seed: int) -> None:
        self.name = name
        self.now = datetime.fromisoformat(start).astimezone(UTC)
        self.rng = random.Random(seed)
        self.events: list[dict] = []
        self.calls = 0

    def wait(self, low: float, high: float | None = None) -> None:
        seconds = low if high is None else self.rng.uniform(low, high)
        self.now += timedelta(milliseconds=round(seconds * 1000))

    def emit(self, type_: str, **payload) -> None:
        at = self.now.isoformat(timespec="milliseconds").replace("+00:00", "Z")
        event = {"v": 1, "run": self.name, "seq": len(self.events) + 1, "at": at, "type": type_}
        event |= {k: v for k, v in payload.items() if v is not ...}
        self.events.append(event)

    def lead(self, lead_id, name, name_local, kind, street, lat, lng, phone, source, km, referred_by=...) -> None:
        place = {"name": street, "lat": lat, "lng": lng}
        shop = {"id": lead_id.replace("lead", "shop"), "name": name, "name_local": name_local,
                "kind": kind, "place": place, "phone_masked": phone}
        self.emit("lead.added", lead_id=lead_id, shop=shop, source=source, referred_by=referred_by,
                  road_km=km)

    def call(self, lead_id: str, attempt: int = 1) -> "Call":
        return Call(self, lead_id, attempt)

    def save(self) -> None:
        lines = [json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in self.events]
        (OUT / f"{self.name}.jsonl").write_text("\n".join(lines) + "\n", encoding="utf-8")
        first, last = (datetime.fromisoformat(self.events[i]["at"]) for i in (0, -1))
        print(f"{self.name}: {len(lines)} events, {(last - first).total_seconds():.0f} s")


class Call:
    """One phone call. An agent turn's `at` is when it starts speaking; a shop turn's final is when the
    transcript settles, just after they stop."""

    def __init__(self, run: Run, lead_id: str, attempt: int) -> None:
        run.calls += 1
        self.run, self.lead_id, self.id = run, lead_id, f"call-{run.calls}"
        self.turns = 0
        self.connected_at: datetime | None = None
        run.wait(1.2, 2.0)
        run.emit("call.started", call_id=self.id, lead_id=lead_id, attempt=attempt)
        run.wait(0.2, 0.4)
        self.status("dialing")
        run.wait(1.6, 2.6)

    def status(self, status: str) -> None:
        self.run.emit("call.status", call_id=self.id, status=status)

    def connect(self, ring_s: float) -> None:
        self.status("ringing")
        self.run.wait(ring_s)
        self.status("connected")
        self.connected_at = self.run.now
        self.run.wait(0.4, 0.7)

    def turn(self, speaker: str, text: str, gloss: str, lang: str, final: bool = True) -> None:
        self.run.emit("call.turn", call_id=self.id, turn_id=f"{self.id}-t{self.turns}", speaker=speaker,
                      text=text, lang=lang, gloss_en=gloss if final else ..., final=final)

    def agent(self, text: str, gloss: str, lang: str = MR, tone: tuple[str, str] | None = None) -> None:
        self.turns += 1
        cps = AGENT_CPS
        if self.turns > 1:
            self.run.wait(0.5, 0.8)
        if tone:
            style, reason = tone
            self.run.emit("tone.applied", call_id=self.id, turn_id=f"{self.id}-t{self.turns}",
                          style=style, reason=reason)
            cps *= STYLE_PACE[style]
        if self.turns > 1:
            self.run.wait(0.4, 0.7)
        self.turn("agent", text, gloss, lang)
        self.run.wait(len(text) / cps)

    def shop(self, text: str, gloss: str, lang: str = MR) -> None:
        self.turns += 1
        self.run.wait(0.4, 1.1)
        words, speech = text.split(), len(text) / SHOP_CPS
        spoken = 0.0
        if len(words) >= 6:
            for share in (0.4, 0.75):
                self.run.wait(speech * share - spoken)
                spoken = speech * share
                self.turn("shop", " ".join(words[: round(len(words) * share)]), "", lang, final=False)
        self.run.wait(speech - spoken + 0.3)
        self.turn("shop", text, gloss, lang)

    def referral(self, name: str, place_hint: str, phone=...) -> None:
        self.run.wait(0.3)
        self.run.emit("referral.captured", call_id=self.id, from_lead_id=self.lead_id, name=name,
                      place_hint=place_hint, phone_masked=phone)

    def end(self, has_item: str, p_yes: float | None, note: str, price=...) -> None:
        """Hang up, then the verdict a moment later."""
        self.run.wait(0.5, 0.9)
        talked = (self.run.now - self.connected_at).total_seconds() if self.connected_at else 0
        self.run.emit("call.ended", call_id=self.id, duration_s=round(talked), reached=talked > 0)
        self.run.wait(0.5, 0.9)
        self.run.emit("verdict.set", lead_id=self.lead_id, call_id=self.id, has_item=has_item,
                      p_yes=p_yes, price_inr=price, note=note)

    def no_answer(self, ring_s: float) -> None:
        self.status("ringing")
        self.run.wait(ring_s)
        self.status("no_answer")
        self.end("unknown", None, "Rang out. Nobody picked up.")

    def busy(self) -> None:
        self.status("busy")
        self.end("unknown", None, "Line was busy.")


def net_found() -> None:
    r = Run("phaltan-net-found", "2026-12-25T11:04:12+05:30", seed=1)
    r.emit("run.started", buyer_lang=MR, origin=PHALTAN)
    r.wait(3.4)
    r.emit("brief.set", item="डबल बेडची मच्छरदाणी", item_en="Double-bed mosquito net", must_have=["चेनवाली, उघडता येणारी"], budget_inr=1500,
           area={**PHALTAN, "radius_km": 5}, source="photo")
    r.wait(1.1)
    r.lead("lead-1", "Varad Bedding House", "वरद बेडिंग हाऊस", "bedding", "Ring Road", 17.9854, 74.4359, "+91 98••• ••142",
           "buyer", 1.0)
    r.wait(0.8)
    r.lead("lead-2", "Suyog Mattress", "सुयोग मॅट्रेस", "bedding", "Jalmandir Road", 17.9877, 74.4334, "+91 94••• ••507",
           "map", 0.6)
    r.wait(0.3)
    r.lead("lead-3", "Tanmay General Stores", "तन्मय जनरल स्टोअर्स", "general store", "MSEB Colony", 17.9879, 74.4345,
           "+91 70••• ••618", "map", 0.7)
    r.wait(0.3)
    r.lead("lead-4", "Haridas Cloth Stores", "हरिदास क्लॉथ स्टोअर्स", "cloth", "Pandharpur Road", 17.9971, 74.4326,
           "+91 99••• ••033", "map", 0.8)
    r.wait(0.3)
    r.lead("lead-5", "Gharkul Home Needs", "घरकुल होम नीड्स", "home goods", "Dahiwadi Phaltan Road", 17.9862, 74.4392,
           "+91 88••• ••271", "map", 1.3)

    r.call("lead-1").no_answer(21)

    c = r.call("lead-2")
    c.connect(5.2)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. डबल बेडची चेनवाली मच्छरदाणी आहे का तुमच्याकडे?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Do you have a double-bed "
            "mosquito net, the kind with a zip?")
    c.shop("नाही हो, मच्छरदाणी नाही ठेवत आम्ही. गाद्या आणि उशा फक्त.",
           "No, we don't keep mosquito nets. Only mattresses and pillows.")
    c.agent("बरं. मग फलटणमध्ये कुणाकडे मिळेल, सांगता येईल का?",
            "All right. Could you tell me who in Phaltan might have one?")
    c.shop("एस.टी. स्टँडजवळ शिंदे ट्रेडर्स आहे बघा, त्यांच्याकडे मिळेल. नंबर देऊ का?",
           "Try Shinde Traders near the ST stand, they should have it. Want the number?")
    c.agent("हो, सांगा ना.", "Yes, please.")
    c.shop("घ्या, +91 98••• ••364.", "Here you go: +91 98••• ••364.")
    c.referral("Shinde Traders", "एस.टी. स्टँडजवळ", "+91 98••• ••364")
    c.agent("+91 98••• ••364, बरोबर ना? खूप मदत झाली तुमची, धन्यवाद!",
            "+91 98••• ••364, is that right? You've been a great help, thank you!",
            tone=("grateful", "Gave a referral and a number"))
    c.shop("हो हो, बरोबर.", "Yes, yes, that's right.")
    c.end("no", 0.02, "Only mattresses and pillows.")
    r.wait(0.7)
    r.lead("lead-6", "Shinde Traders", "शिंदे ट्रेडर्स", "home goods", "Phaltan ST Stand Road", 17.9912, 74.4372,
           "+91 98••• ••364", "referral", 0.9, referred_by="lead-2")

    c = r.call("lead-3")
    c.connect(7.4)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. डबल बेडची चेनवाली मच्छरदाणी मिळेल का?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Would you have a double-bed "
            "mosquito net with a zip?")
    c.shop("हॅलो? काय?", "Hello? What?")
    c.agent("मी AI असिस्टंट बोलतेय. ग्राहकाला डबल बेडसाठी मच्छरदाणी हवी आहे.",
            "I'm an AI assistant. A customer needs a mosquito net for a double bed.")
    c.shop("काय? परत सांगा, आवाज नीट येत नाहीये.", "What? Say it again, I can't hear you properly.")
    c.agent("मच्छरदाणी. मोठ्या बेडसाठी. आहे का?", "A mosquito net. For a big bed. Do you have one?",
            tone=("repair", "Asked to repeat twice"))
    c.shop("हां, मच्छरदाणी! आहे की, पण सिंगल बेडची. डबलची संपली.",
           "Ah, a mosquito net! I do, but for a single bed. The double ones are sold out.")
    c.agent("बरं, कळलं. सांगितल्याबद्दल धन्यवाद.", "All right, got it. Thank you for telling me.")
    c.end("no", 0.05, "Single-bed nets only. Double is sold out.")

    c = r.call("lead-4")
    c.connect(4.1)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. डबल बेडची चेनवाली मच्छरदाणी आहे का?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Do you have a double-bed "
            "mosquito net with a zip?")
    c.shop("अरे जल्दी बोलो, दुकान में customer खड़े हैं।", "Make it quick, there are customers waiting in the shop.", HI)
    c.agent("Double bed की zip वाली मच्छरदानी है?", "Do you have a double-bed mosquito net with a zip?", HI,
            tone=("brisk", "Busy with customers"))
    c.shop("नहीं, वो नहीं रखते। चादर और पर्दे हैं बस।", "No, we don't keep those. Just bedsheets and curtains.", HI)
    c.agent("ठीक है, शुक्रिया।", "Okay, thank you.", HI)
    c.end("no", 0.02, "Only bedsheets and curtains.")

    c = r.call("lead-6")
    c.connect(4.6)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. सुयोग मॅट्रेसवाल्यांनी तुमचं नाव सांगितलं. "
            "डबल बेडची चेनवाली मच्छरदाणी आहे का?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Suyog Mattress gave us your "
            "name. Do you have a double-bed mosquito net with a zip?")
    c.shop("हो, आहे ना. Double bed ची, zip वाली, दोन्ही बाजूंनी उघडते.",
           "Yes, we do. Double bed, with a zip, opens on both sides.")
    c.agent("छान. किंमत किती आहे?", "Great. How much is it?")
    c.shop("चौदाशेची आहे, पण साडेतेराशेला देऊ.", "It's 1,400, but I'll give it for 1,350.")
    c.agent("एक हजार तीनशे पन्नास रुपये, बरोबर? आणि आज मिळेल का?",
            "One thousand three hundred and fifty rupees, is that right? And is it available today?")
    c.shop("हो, stock मध्ये चार-पाच पीस आहेत. रात्री आठपर्यंत दुकान चालू असतं.",
           "Yes, there are four or five in stock. The shop is open till eight at night.")
    c.agent("खूप छान, मी ग्राहकाला कळवते. धन्यवाद!", "Wonderful, I'll let the customer know. Thank you!")
    c.shop("बरं, पाठवा त्यांना.", "All right, send them over.")
    c.end("yes", 0.97, "4–5 in stock. Open till 8 pm.", price=1350)

    r.wait(3.1)
    r.emit("summary.ready", lang=MR,
           text="शिंदे ट्रेडर्सकडे तुम्हाला हवी तशी मच्छरदाणी आहे: डबल बेडची, चेनवाली, ₹1,350 ला. दुकान एस.टी. "
                "स्टँडजवळ, सुमारे 900 मीटरवर आहे आणि रात्री आठपर्यंत चालू असतं. बाकी तीन दुकानांत ती नव्हती. "
                "वरद बेडिंगने फोन उचलला नाही, त्यामुळे त्यांच्याकडे आहे की नाही ते कळलं नाही.",
           text_en="Shinde Traders has the net you want: double bed, with a zip, for ₹1,350. The shop is near "
                   "the ST stand, about 900 metres away, and stays open till 8 pm. Three other shops didn't "
                   "have it. Varad Bedding House didn't pick up, so we don't know whether they do.",
           picks=[{"lead_id": "lead-6", "price_inr": 1350, "road_km": 0.9}])
    r.wait(16)
    r.emit("run.ended", reason="found")
    r.save()


def widen() -> None:
    r = Run("phaltan-widen", "2026-12-25T16:32:40+05:30", seed=2)
    r.emit("run.started", buyer_lang=MR, origin=PHALTAN)
    r.wait(4.2)
    r.emit("brief.set", item="वयस्कर माणसांसाठी वॉकर", item_en="Walker for an elderly person", must_have=["घडी होणारा", "उंची कमी-जास्त होणारा"],
           budget_inr=2500, area={**PHALTAN, "radius_km": 5}, source="voice")
    r.wait(1.0)
    r.lead("lead-1", "Anushka Medical", "अनुष्का मेडिकल", "pharmacy", "Phaltan ST Stand Road", 17.9911, 74.4369,
           "+91 97••• ••485", "map", 0.9)
    r.wait(0.3)
    r.lead("lead-2", "Madhura Medical", "मधुरा मेडिकल", "pharmacy", "Ring Road", 17.9896, 74.4381, "+91 82••• ••950",
           "map", 1.1)
    r.wait(0.3)
    r.lead("lead-3", "Ruturaj Medical & Surgical", "ऋतुराज मेडिकल अँड सर्जिकल", "surgical supplies", "Pandharpur Road", 17.9976, 74.4308,
           "+91 94••• ••726", "buyer", 0.9)

    c = r.call("lead-1")
    c.connect(4.8)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. वयस्कर माणसांसाठी घडीचा वॉकर मिळेल का?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Would you have a folding walker "
            "for an elderly person?")
    c.shop("वॉकर नाही, फक्त काठ्या आहेत आमच्याकडे.", "No walkers, we only have walking sticks.")
    c.agent("कुणाकडे मिळू शकेल?", "Who might have one?")
    c.shop("फलटणमध्ये अवघड आहे. बारामतीला पाटस रोडवर निर्धार सर्जिकल आहे, तिथे विचारा.",
           "Hard to find in Phaltan. There's Nirdhar Surgical on Patas Road in Baramati, ask there.")
    c.referral("Nirdhar Surgical", "पाटस रोड, बारामती")
    c.agent("निर्धार सर्जिकल, पाटस रोड. खूप धन्यवाद!", "Nirdhar Surgical, Patas Road. Thank you so much!",
            tone=("grateful", "Gave a referral"))
    c.end("no", 0.03, "Only walking sticks.")

    r.call("lead-2").no_answer(20)

    c = r.call("lead-3")
    c.connect(3.9)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. घडीचा वॉकर आहे का तुमच्याकडे?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Do you have a folding walker?")
    c.shop("Walker होता, पण मागच्या आठवड्यात संपला. नवीन stock यायला पंधरा दिवस लागतील.",
           "I had one, but it sold out last week. New stock will take fifteen days.")
    c.agent("अच्छा. लवकर हवा असेल तर कुठे मिळेल?", "I see. Where could they get one sooner?")
    c.shop("बारामतीला भिगवण चौकात अन्वय सर्जिकल बघा, त्यांच्याकडे असतो.",
           "Try Anvay Surgical at Bhigwan Chowk in Baramati, they usually have them.")
    c.referral("Anvay Surgical", "भिगवण चौक, बारामती")
    c.agent("अन्वय सर्जिकल, भिगवण चौक. बरं झालं सांगितलंत, धन्यवाद!",
            "Anvay Surgical, Bhigwan Chowk. I'm glad you told me, thank you!",
            tone=("grateful", "Gave a referral"))
    c.end("no", 0.04, "Sold out. New stock in about 15 days.")

    r.wait(1.6)
    r.emit("proposal.raised", proposal_id="prop-1", kind="widen_area",
           message=f"फलटणमध्ये दोन दुकानांत वॉकर नाही आणि एकाने फोन उचलला नाही. बारामती {BARAMATI_KM} किमीवर आहे, "
                   "तिथली दोन दुकानं सुचवली आहेत. तिथे फोन करू का?",
           message_en=f"Two shops in Phaltan don't have a walker, and one didn't pick up. Baramati is {BARAMATI_KM} km "
                      "away by road, and two shops there were recommended. Should I call them?",
           to_area={**BARAMATI, "radius_km": 5}, new_leads=2)
    r.wait(11.3)
    r.emit("proposal.answered", proposal_id="prop-1", accepted=True)
    r.wait(0.6)
    r.lead("lead-4", "Nirdhar Surgical", "निर्धार सर्जिकल", "surgical supplies", "Patas Road, Baramati", 18.1534, 74.5676,
           "+91 90••• ••318", "referral", BARAMATI_KM + 0.8, referred_by="lead-1")
    r.wait(0.3)
    r.lead("lead-5", "Anvay Surgical", "अन्वय सर्जिकल", "surgical supplies", "Bhigwan Chowk, Baramati", 18.1501, 74.5751,
           "+91 95••• ••874", "referral", BARAMATI_KM + 0.3, referred_by="lead-3")

    c = r.call("lead-4")
    c.connect(5.5)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, फलटणच्या एका ग्राहकासाठी. घडीचा वॉकर आहे का?",
            "Hello, this is Reachable's AI assistant, calling for a customer in Phaltan. Do you have a "
            "folding walker?")
    c.shop("वॉकर आहे, पण घडीचा नाही, fixed वाला आहे.", "We have a walker, but not a folding one. It's fixed.")
    c.agent("त्यांना घडीचाच हवा आहे. धन्यवाद, मी कळवते त्यांना.",
            "They need a folding one. Thank you, I'll let them know.")
    c.end("no", 0.12, "Has a fixed walker, not a folding one.")

    c = r.call("lead-5")
    c.connect(4.3)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, फलटणच्या एका ग्राहकासाठी. ऋतुराज मेडिकलने तुमचं नाव सुचवलं. "
            "घडीचा वॉकर आहे का?",
            "Hello, this is Reachable's AI assistant, calling for a customer in Phaltan. Ruturaj Medical "
            "suggested you. Do you have a folding walker?")
    c.shop("हो, आहे. Aluminium चा, folding, height पण adjust होते.",
           "Yes, we do. Aluminium, folding, and the height adjusts too.")
    c.agent("छान. केवढ्याला आहे?", "Great. How much is it?")
    c.shop("अठराशे पन्नास. दोन पीस आहेत सध्या.", "1,850. I have two pieces right now.")
    c.agent("एक हजार आठशे पन्नास रुपये, बरोबर?", "One thousand eight hundred and fifty rupees, is that right?")
    c.shop("हो, बरोबर. रविवार सोडून रोज चालू असतं दुकान.", "Yes, right. The shop is open every day except Sunday.")
    c.agent("ठीक आहे, मी ग्राहकाला कळवते. धन्यवाद!", "All right, I'll let the customer know. Thank you!")
    c.end("yes", 0.96, "2 in stock. Closed on Sundays.", price=1850)

    r.wait(2.8)
    r.emit("summary.ready", lang=MR,
           text="बारामतीत भिगवण चौकातल्या अन्वय सर्जिकलकडे घडीचा वॉकर आहे, ₹1,850 ला. उंचीही कमी-जास्त होते. सध्या "
                "दोन पीस आहेत, आणि दुकान रविवारी बंद असतं. फलटणमध्ये दोन दुकानांत तो नव्हता, आणि मधुरा मेडिकलने फोन "
                "उचलला नाही.",
           text_en="Anvay Surgical at Bhigwan Chowk in Baramati has a folding walker for ₹1,850. The height "
                   "adjusts too. They have two right now, and the shop is closed on Sundays. Two shops in "
                   "Phaltan didn't have one, and Madhura Medical didn't pick up.",
           picks=[{"lead_id": "lead-5", "price_inr": 1850, "road_km": BARAMATI_KM + 0.3}])
    r.wait(14)
    r.emit("run.ended", reason="found")
    r.save()


def declined() -> None:
    r = Run("phaltan-declined", "2026-12-25T18:15:05+05:30", seed=3)
    r.emit("run.started", buyer_lang=HI, origin=PHALTAN)
    r.wait(2.6)
    r.emit("brief.set", item="गीज़र का हीटिंग एलिमेंट, 2 kW", item_en="Geyser heating element, 2 kW", must_have=["15 लीटर गीज़र के लिए"], budget_inr=800,
           area={**PHALTAN, "radius_km": 5}, source="text")
    r.wait(1.0)
    r.lead("lead-1", "Prasanna Electricals", "प्रसन्न इलेक्ट्रिकल्स", "electrical", "Ring Road", 17.9824, 74.4289, "+91 91••• ••660",
           "map", 1.2)
    r.wait(0.3)
    r.lead("lead-2", "Vedant Electric & Hardware", "वेदांत इलेक्ट्रिक अँड हार्डवेअर", "electrical", "Sastewadi Road", 18.0009, 74.4345,
           "+91 86••• ••209", "map", 1.6)
    r.wait(0.3)
    r.lead("lead-3", "Shubhankar Appliance Service", "शुभंकर अप्लायन्स सर्व्हिस", "appliance repair", "Jalmandir Road", 17.9879, 74.4331,
           "+91 73••• ••541", "buyer", 0.6)

    c = r.call("lead-1")
    c.connect(5.0)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. 15 लिटर गीझरचा एलिमेंट मिळेल का, 2 किलोवॅटचा?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Would you have an element for a "
            "15-litre geyser, 2 kilowatt?")
    c.shop("गीझरचा एलिमेंट? नाही, आम्ही फक्त वायरिंगचं सामान ठेवतो.",
           "A geyser element? No, we only keep wiring supplies.")
    c.agent("कुणाकडे मिळेल, काही कल्पना आहे का?", "Any idea who might have one?")
    c.shop("नाही, मला नाही सांगता येणार.", "No, I couldn't say.")
    c.agent("काही हरकत नाही, धन्यवाद.", "No problem, thank you.")
    c.end("no", 0.02, "Only wiring supplies.")

    r.call("lead-2").busy()

    c = r.call("lead-3")
    c.connect(6.3)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. 15 लिटर गीझरचा एलिमेंट आहे का?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Do you have an element for a "
            "15-litre geyser?")
    c.shop("हिंदी में बोलिए, मराठी कम समझ आती है।", "Please speak in Hindi, I don't follow much Marathi.", HI)
    c.agent("जी ज़रूर। 15 लीटर वाले गीज़र का heating element है आपके पास, 2 किलोवाट का?",
            "Of course. Do you have a heating element for a 15-litre geyser, 2 kilowatt?", HI)
    c.shop("नहीं, अभी नहीं है। 3 kilowatt वाला है, वो इसमें नहीं लगेगा।",
           "No, not right now. I have a 3-kilowatt one, but it won't fit this.", HI)
    c.agent("अच्छा। और किसके पास मिल सकता है?", "I see. Who else might have it?", HI)
    c.shop("बारामती में भिगवण रोड पे सुयश स्पेयर्स है, वहाँ मिल जाएगा।",
           "There's Suyash Spares on Bhigwan Road in Baramati, you'll get it there.", HI)
    c.referral("Suyash Spares", "भिगवण रोड, बारामती")
    c.agent("सुयश स्पेयर्स, भिगवण रोड। बहुत शुक्रिया आपका!", "Suyash Spares, Bhigwan Road. Thank you so much!", HI,
            tone=("grateful", "Gave a referral"))
    c.end("no", 0.04, "Has a 3 kW element, which doesn't fit.")

    c = r.call("lead-2", attempt=2)
    c.connect(8.2)
    c.agent("नमस्कार, मी रीचेबलची AI असिस्टंट बोलतेय, एका ग्राहकासाठी. गीझरचा एलिमेंट आहे का तुमच्याकडे?",
            "Hello, this is Reachable's AI assistant, calling for a customer. Do you have a geyser element?")
    c.shop("नाहीये! सकाळपासून नुसते फोन चालू आहेत, ठेवा आता.",
           "No! It's been nothing but calls since morning. Hang up now.")
    c.agent("माफ करा, तुम्हाला त्रास झाला. धन्यवाद.", "I'm sorry to have troubled you. Thank you.",
            tone=("calm_exit", "Annoyed by the call"))
    c.end("no", 0.05, "Said no and asked us to hang up.")

    r.wait(1.5)
    r.emit("proposal.raised", proposal_id="prop-1", kind="widen_area",
           message=f"फलटण की तीनों दुकानों में यह एलिमेंट नहीं है। बारामती {BARAMATI_KM} किमी दूर है, वहाँ की एक दुकान का नाम मिला "
                   "है। क्या वहाँ फ़ोन करूँ?",
           message_en=f"None of the three shops in Phaltan has this element. Baramati is {BARAMATI_KM} km away by road, "
                      "and one shop there was recommended. Should I call it?",
           to_area={**BARAMATI, "radius_km": 5}, new_leads=1)
    r.wait(8.7)
    r.emit("proposal.answered", proposal_id="prop-1", accepted=False)
    r.wait(2.9)
    r.emit("summary.ready", lang=HI,
           text="फलटण की तीनों दुकानों से बात हुई, 2 kW का एलिमेंट किसी के पास नहीं है। शुभंकर अप्लायंस ने बारामती के सुयश "
                "स्पेयर्स का नाम दिया है। आपके कहने पर हमने वहाँ फ़ोन नहीं किया।",
           text_en="We spoke to all three shops in Phaltan, and none has the 2 kW element. Shubhankar "
                   "Appliance suggested Suyash Spares in Baramati. As you asked, we didn't call them.",
           picks=[])
    r.wait(12)
    r.emit("run.ended", reason="declined")
    r.save()


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    net_found()
    widen()
    declined()
