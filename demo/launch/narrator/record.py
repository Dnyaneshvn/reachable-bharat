"""Run from demo/launch. Each attempted request is costed before sending."""
import base64,json,sys,re,wave,urllib.request,urllib.error
from pathlib import Path
lines=[
"You need one thing. A shop nearby has it. Nobody knows which.",
"Here, someone in Narhe, Pune, needs a drill machine.",
"Reachable asks two things: how powerful, and the most they'll pay. Seven hundred and fifty watts, up to three thousand rupees.",
"Then it starts calling shops, in Marathi.",
"The first shop doesn't have it, but names another.",
"That one has it, for four thousand two hundred. Over budget. So it asks before going farther.",
"In Katraj, Dongarmatha Hardware has it. Two thousand six hundred and fifty rupees, five point three kilometres away. Found in about two minutes.",
"Every step runs on Sarvam.",
"Ask once. We call around.",
"We walked to shops. Then we phoned them. Then we ordered online, and now in ten minutes.",
"But for one thing, from a shop nearby, nobody knows which shop has it.",
# One short line per camera move. These replace lines 1 and 2.
"Someone in Narhe, Pune, needs a drill machine.",
"Reachable asks: how powerful?",
"Seven hundred and fifty watts.",
"And the most they'll pay?",
"Up to three thousand rupees.",
# Shorter still, to land between the typing. The film uses 15 to 19 and 21.
"Someone in Pune needs a drill machine.",
"How powerful?",
"Seven-fifty watts.",
"The most they'll pay?",
"Reachable starts calling shops, in Marathi.",
"Reachable starts calling, in Marathi."]
ledger=Path('narrator/attempts.jsonl')
def speak(voice,i):
    brisk='--guide' in sys.argv
    pace=1.12 if brisk else .96
    tag='-guide' if brisk else ''
    out=Path('narrator')/f'{voice}{tag}-{i}.wav' 
    if out.exists():return
    assert voice.split('_')[0] not in ['ritu','ratan','shubh','vaibhav']
    chars=len(lines[i])
    if ledger.exists() and sum(json.loads(l)['chars'] for l in ledger.read_text().splitlines())+chars>5000:raise SystemExit('Budget cap')
    key=next(l.split('=',1)[1].strip().strip('"').strip("'") for l in Path('../../.env').read_text().splitlines() if l.startswith('SARVAM_API_KEY='))
    payload=dict(model='bulbul:v4-flash',text=lines[i],language_code='en-IN',speaker=voice,pace=pace,output_audio_codec='linear16',speech_sample_rate=24000)
    req=urllib.request.Request('https://api.sarvam.ai/text-to-speech',data=json.dumps(payload).encode(),headers={'Content-Type':'application/json','api-subscription-key':key})
    with ledger.open('a') as f: print(json.dumps(dict(voice=voice,line=i,chars=chars,pace=pace)),file=f)
    try:
        with urllib.request.urlopen(req,timeout=45) as response:
            data=base64.b64decode(json.load(response)['audios'][0])
    except urllib.error.HTTPError as exc:
        print('Status',exc.code,sorted(set(re.findall(r'[a-z]+_en_[a-z_]+',exc.read().decode())))[:100])
        return
    except urllib.error.URLError as exc:
        raise SystemExit('Cannot reach audio service '+str(exc.reason))
    if data.startswith(b'RIFF'):out.write_bytes(data)
    else:
        with wave.open(str(out),'wb') as w:
            w.setparams((1,2,24000,0,'NONE','NONE'));w.writeframes(data)
    with wave.open(str(out)) as w:print(out,round(w.getnframes()/w.getframerate(),3))
if __name__=='__main__':
    for i in sys.argv[2:]:
        if i.isdigit():speak(sys.argv[1],int(i))
