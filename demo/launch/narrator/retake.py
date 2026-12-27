"""Livelier takes of five lines, three settings each. Same voice as the rest. Keeps what is already recorded."""
import base64,json,urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
VOICE='girish_en_documentary'
LINES={'power':'How powerful?','budget':'And the budget?','budget-b':'And… the budget?',
       'found':'Found it! Dongarmatha Hardware, in Katraj. Two thousand six hundred and fifty rupees. In about two minutes.',
       'sarvam':'Every step runs on Sarvam.','close':'Ask once. We call around.','sarvam-b':'Every step runs on Sarvam!'}
LIVELY=[(1.0,.08,1.10),(.9,.05,1.06),(1.0,.04,1.0)]
# The short question stays flat at ordinary settings, so it gets more room.
SLOWER=[(1.0,.12,.92),(1.0,.05,.88),(1.0,.18,1.0)]
CALMER=[(.9,.05,1.0),(.8,.05,1.05),(1.0,.08,1.05)]
ledger=Path('narrator/attempts.jsonl')
def path(name,n):return Path(f'narrator/retake-{name}-{n}.wav')
def speak(job):
    name,n=job;temperature,pitch,pace=([(.8,.12,1.0),(.7,.10,1.03),(.9,.14,1.02)] if name=='sarvam-b' else CALMER if name in('sarvam','close') else SLOWER if name.startswith('budget-') else LIVELY)[n]
    key=next(l.split('=',1)[1].strip().strip('"').strip("'") for l in Path('../../.env').read_text().splitlines() if l.startswith('SARVAM_API_KEY='))
    body=dict(model='bulbul:v4-flash',text=LINES[name],language_code='en-IN',speaker=VOICE,pace=pace,pitch=pitch,temperature=temperature,output_audio_codec='wav',speech_sample_rate=48000)
    req=urllib.request.Request('https://api.sarvam.ai/text-to-speech',data=json.dumps(body).encode(),headers={'Content-Type':'application/json','api-subscription-key':key})
    with urllib.request.urlopen(req,timeout=45) as r:path(name,n).write_bytes(base64.b64decode(json.load(r)['audios'][0]))
    return f'{path(name,n)} recorded'
if __name__=='__main__':
    jobs=[(k,n) for k in LINES for n in range(3) if not path(k,n).exists()]
    spent=sum(json.loads(l)['chars'] for l in ledger.read_text().splitlines())
    assert spent+sum(len(LINES[k]) for k,_ in jobs)<=4000,'Budget cap'
    with ledger.open('a') as f:
        for k,n in jobs:print(json.dumps(dict(voice=VOICE,line='retake-'+k,chars=len(LINES[k]))),file=f)
    with ThreadPoolExecutor(4) as pool:print(*pool.map(speak,jobs),sep='\n')
