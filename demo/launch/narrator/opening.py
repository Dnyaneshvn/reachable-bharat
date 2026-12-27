"""Takes for the opening. Style, temperature, pitch and pace per take, as Sarvam's best-practice page suggests."""
import base64,json,sys,urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
TEXT={'eras':'We walked for it. We called for it. We clicked for it. Now? Ten minutes!',
      'gap':'But who has it nearby? Nobody knows.'}
TAKES={'girish-a':('girish_en_documentary',.9,0,1.1),'girish-b':('girish_en_documentary',1.0,.08,1.15),
       'nachiket':('nachiket_en_ads',.8,0,1.05),'varun':('varun_en_ads',.8,0,1.05)}
ledger=Path('narrator/attempts.jsonl')
def speak(job):
    take,part=job
    voice,temperature,pitch,pace=TAKES[take]
    out=Path(f'narrator/opening-{take}-{part}.wav')
    if out.exists():return f'{out} kept'
    key=next(l.split('=',1)[1].strip().strip('"').strip("'") for l in Path('../../.env').read_text().splitlines() if l.startswith('SARVAM_API_KEY='))
    body=dict(model='bulbul:v4-flash',text=TEXT[part],language_code='en-IN',speaker=voice,pace=pace,pitch=pitch,temperature=temperature,output_audio_codec='wav',speech_sample_rate=48000)
    req=urllib.request.Request('https://api.sarvam.ai/text-to-speech',data=json.dumps(body).encode(),headers={'Content-Type':'application/json','api-subscription-key':key})
    with urllib.request.urlopen(req,timeout=45) as r:out.write_bytes(base64.b64decode(json.load(r)['audios'][0]))
    return f'{out} recorded'
if __name__=='__main__':
    jobs=[(t,p) for t in (sys.argv[1:] or TAKES) for p in TEXT]
    new=[j for j in jobs if not Path(f'narrator/opening-{j[0]}-{j[1]}.wav').exists()]
    spent=sum(json.loads(l)['chars'] for l in ledger.read_text().splitlines())
    assert spent+sum(len(TEXT[p]) for _,p in new)<=4000,'Budget cap'
    with ledger.open('a') as f:
        for t,p in new:print(json.dumps(dict(voice=TAKES[t][0],line='opening-'+p,chars=len(TEXT[p]),pace=TAKES[t][3])),file=f)
    with ThreadPoolExecutor(4) as pool:print(*pool.map(speak,jobs),sep='\n')
