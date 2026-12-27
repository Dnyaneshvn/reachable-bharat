"""Play all original speech at 1x. Only speed up labelled inter-turn silence. Use one gain per recording before the master limiter."""
from pathlib import Path
import json,re,subprocess as sp,textwrap
import numpy as np
from narrator.record import lines
import sys
import zoom
from score import score
root=Path('.cache/r3')
full='--all' in sys.argv
# --under also plays the keys and taps that land under the narrator, 9 dB lower.
under='--under' in sys.argv
tl=json.loads((root/'long.json').read_text())
short=json.loads((root/'timeline.json').read_text())
cut='all' if full else 'launch'
# --trial keeps a listening mix apart from the build.
cache=root/(cut+('-trial' if '--trial' in sys.argv else ''))
cache.mkdir(exist_ok=True)
intro=short['intro']
shift=intro-12.4
built,close,length=[tl[k]+shift if full else short[k] for k in ['built','close','length']]
R=48000
N=round(length*R)
def audio(path,channels=1,tempo=1):
    data=sp.check_output(['ffmpeg','-v','error','-i',str(path),'-vn',*(['-af','atempo='+str(tempo)] if tempo!=1 else []),'-ar',str(R),'-ac',str(channels),'-f','f32le','-'])
    return np.frombuffer(data,dtype='<f4').reshape(-1,channels)
def loud(path):
    r=sp.run(['ffmpeg','-nostats','-i',str(path),'-af','ebur128=peak=true','-f','null','-'],capture_output=True,check=True)
    log=r.stderr.decode().split('Integrated loudness:')[-1]
    return tuple(float(re.search(name+r':\s*(-?[\d.]+)',log)[1]) for name in ('I','Peak'))
mix=np.zeros((N,2),dtype=np.float32)
db=lambda v:10**(v/20)
def add(a,x,vol):
    k=round(a*R);l=min(len(x),N-k)
    mix[k:k+l]+=x[:l]*db(vol)
def env(l,attack,release):
    return np.interp(np.arange(l),[0,int(attack*R),l-int(release*R),l],[0,1,1,0]).astype('f4')[:,None]
# How far the score drops while a call is on. Only its held pad plays there, about 30 dB under the voices.
CALL=-22.5
subs=[];segments=[]
# The launch song's gain, and how much lower it plays under a word.
SONG,SONG_UNDER=-0.8,10.5
SCORE,SCORE_UNDER=-4.5,8.5
# Where somebody is speaking, in 10 ms steps. Pauses of 60 ms and more count as silence.
words=np.zeros(N//480+1,bool)
def speaks(a,raw):
    h=480;r=20*np.log10(np.sqrt((raw[:len(raw)//h*h,0].reshape(-1,h)**2).mean(1))+1e-7)
    on=r>=np.percentile(r,95)-26
    edge=np.flatnonzero(np.diff(np.r_[1,on,1]))
    for i,j in zip(edge[::2],edge[1::2]):
        if j-i<6:on[i:j]=True
    k=round(a*100);m=min(len(on),len(words)-k);words[k:k+m]|=on[:m]
def clear(a,b):return not words[round(a*100):max(round(a*100)+1,round(b*100))].any()
if full:
    for i,a in enumerate(tl['calls']):
        file=Path('../../design/review/film-budget')/f'call-{i+1}.webm'
        raw=audio(file)
        level=-19-loud(file)[0]
        spans=[s for s in tl['spans'] if s['i']==i]
        for span in spans:
            lo,hi=[round(span[v]*R) for v in ('a','b')]
            src=raw[lo:hi]
            if span['rate']==4:
                assert np.max(np.abs(src))<.012
                src=src[::4]
            if span==spans[-1]:src=raw[lo:]
            add(span['t']+shift,src,level)
        b=tl['ends'][i]
        segments.append((a+shift,b+shift,'Call '+str(i+1)))
        for v in tl['turns']:
            if v['i']!=i:continue
            start=v['start']
            title=('Shop' if v['shop'] else 'Reachable')+' — '+v['line']
            if i and v['id'].endswith('t1'):
                subs.append((start+shift,a+2.25+shift,'Reachable — Hello…'))
                start=a+[0,4.06,4.18][i]
                title+='\nShop (overlapping) — '+tl['overlaps'][i-1]['line']
            subs.append((start+shift,v['end']+shift,title))
else:
    # Every sample of the original capture, on its own clock, at one gain.
    film='../../design/review/film-budget-16x9.mp4'
    raw=audio(film)
    add(intro,raw,-19-loud(film)[0])
    for v,at in zip([tl['turns'][j] for j in [1,2,8,9,10,14,15,16]],
                    [14.529,18.179,27.161,34.251,37.461,46.851,52.781,56.541]):
        a=intro+at;b=a+v['to']-v['from']
        segments.append((a,b,v['id']))
        subs.append((a,b,('Shop' if v['shop'] else 'Reachable')+' — '+v['line']))
# In the ask, one short line per camera move: the box, question 1, its answer, question 2, its answer, Start.
# The typing and the taps fall between them.
ask=[10.66,12.95,14.88,16.55,18.75,21.58]
# The stamp on the result falls in the breath after "Found it!", or just before it in the extended cut.
stamp_at=tl['ends'][2]+shift+.12 if full else intro+59.30
times=[.12,4.86]+ask+([a+shift for a in tl['vo'][5:7]]+[stamp_at+.35]+[a+shift for a in tl['vo'][8:]] if full else [32.78,48.84,68.14,built+3.23,close+.54])
# The opening take, cut at its own pauses so each phrase starts just after its cut. The words keep their speed.
def phrases(name,parts,_):
    raw=audio(f'narrator/opening-{name}.wav')
    out=np.zeros((round(max(at+hi-lo for at,lo,hi in parts)*R),1),np.float32)
    for at,lo,hi in parts:
        x=raw[round(lo*R):round(hi*R)];k=round(at*R);x=x[:len(out)-k]
        out[k:k+len(x)]+=x*env(len(x),.004,.02)
    return out
# Livelier takes of five lines. The silence at the end of a file is left out.
retakes={17:('power-1','How powerful?'),19:('budget-b-1','And the budget?'),
         6:('found-1','Found it! Dongarmatha Hardware, in Katraj. Two thousand six hundred and fifty rupees. In about two minutes.'),
         7:('sarvam-b-1','Every step runs on Sarvam.'),8:('close-1','Ask once. We call around.')}
def trimmed(name):
    raw=audio(f'narrator/retake-{name}.wav');h=480
    r=20*np.log10(np.sqrt((raw[:len(raw)//h*h,0].reshape(-1,h)**2).mean(1))+1e-7)
    raw=raw[:(np.flatnonzero(r>np.percentile(r,95)-34)[-1]+4)*h]
    return raw*env(len(raw),.003,.03)
opening={9:('girish-b-eras',[(0,0,.97),(1.04,1.05,1.95),(2.18,1.98,3.14),(3.32,3.21,3.70),(3.84,3.79,4.62)],
            'We walked for it. We called for it. We clicked for it. Now? Ten minutes!'),
         10:('girish-b-gap',[(0,0,1.40),(1.75,1.54,2.42)],'But who has it nearby? Nobody knows.')}
for i,a in zip([9,10,16,17,18,19,15,21,4,5,6,7,8],times):
    tag='-guide' if 1<=i<=6 or i>10 else ''
    file=Path('narrator')/f'girish_en_documentary{tag}-{i}.wav'
    tempo=1 if full else {21:1.06}.get(i,1)
    if i in opening:raw=phrases(*opening[i])
    elif i in retakes:file=Path('narrator')/f'retake-{retakes[i][0]}.wav';raw=trimmed(retakes[i][0])
    else:raw=audio(file,tempo=tempo)
    b=a+len(raw)/R
    add(a,raw,-19.2-loud(Path('narrator')/f'opening-{opening[i][0]}.wav' if i in opening else file)[0]);speaks(a,raw)
    segments.append((a,b,'Narration '+str(i)))
    spoken=(opening[i][2] if i in opening else retakes[i][1] if i in retakes else lines[i]).replace("they'll","they will").replace("doesn't","does not")
    subs.append((a,b,spoken))
segments.sort()
print([(round(a,2),round(b,2),name) for a,b,name in segments],flush=True)
assert all(x[1]<=y[0] for x,y in zip(segments,segments[1:]))
narrator=words.copy()
for a,b,name in segments:
    if not name.startswith('Narration'):words[round(a*100):round(b*100)]=True
(cache/'speech.json').write_text(json.dumps(segments,indent=1))
def stamp(t):
    ms=round(t*1000);m,ms=divmod(ms,60000);s,ms=divmod(ms,1000)
    return f'00:{m:02}:{s:02},{ms:03}'
srt='launch-all-turns-en.srt' if full else 'launch-en.srt'
(cache/srt).write_text('\n'.join(f'{n}\n{stamp(a)} --> {stamp(b)}\n'+'\n'.join(textwrap.fill(row,62,break_long_words=False) for row in s.splitlines())+'\n' for n,(a,b,s) in enumerate(sorted(subs),1)))
calls=[t+shift for t in tl['calls']] if full else [intro+t for t in [13.76,25.20,44.90]]
def shown(frame):
    """When a frame of the capture is first on screen."""
    return next(n for n,f in enumerate(tl['frames']) if f>=frame)/60+shift if full else intro+frame/60
# A call runs from its ringback to its last word. Between two of them the groove comes back if there is room for it.
spans=[(t-.93,max(b for a,b,name in segments if name.lower().replace(' ','-').startswith(f'call-{n+1}'))) for n,t in enumerate(calls)]
gaps=[(a[1]+.05,b[0]-.1) for a,b in zip(spans,spans[1:]) if b[0]-a[1]>2.4]
music=score(length,(20*9.05/16,shown(zoom.EVENTS['start'])),spans,gaps,stamp_at,built,close)
duck=np.ones(len(music),np.float32)
def follow(n,fall):
    """How much the narrator is speaking, 0 to 1. Rises in 50 ms, falls back slower."""
    level=np.zeros(n//480+1);v=0
    for k in range(1,len(level)):
        goal=float(narrator[min(len(narrator)-1,k+3)]);v+=(goal-v)*(.2 if goal>v else fall);level[k]=v
    return np.interp(np.arange(n),np.arange(len(level))*480,level).astype('f4')[:,None]
for a,b in spans:
    k=np.arange(len(music))/R
    duck=np.minimum(duck,np.interp(k,[a-.35,a,b,b+.12],[1,db(CALL),db(CALL),1])).astype('f4')
before=mix.copy()
add(0,music*duck[:,None]*10**(-SCORE_UNDER*follow(len(music),.03)/20),SCORE)
song=audio('sound/song.wav',2)
add(0,song*10**(-SONG_UNDER*follow(len(song),.06)/20),SONG)
(mix-before).tofile(cache/'music.f32')
del before
fx=Path('../edit/sfx')
if full:
    room=audio(fx/'room.wav')
    add(0,np.tile(room,(6,1))[:N]*env(N,.15,1),-11)
for t in calls:
    ring=audio(fx/'ringback.wav')[:int(.71*R)]
    add(t-.93,ring*env(len(ring),.01,.065),-19)
    add(t-.08,audio(fx/'pickup.wav'),-16)
add(stamp_at,audio(fx/'stamp.wav'),-13)
# Recorded effects. One per moment, and a moment without a clear gap stays silent.
sounds=Path('sound/effects')
effects=[]
def cue(name,at,peak,skip,hold,fade,why,tail=0):
    """Start `skip` seconds into the file, keep `hold` seconds, fade out over `fade`. `tail` ducks what rings on under a word."""
    raw=audio(sounds/(name+'.wav'),2)
    x=raw[round(skip*R):round((skip+hold+fade)*R)].copy()
    x*=db(peak)/np.abs(x).max()
    n=len(x);x*=np.interp(np.arange(n)/R,[0,.003,n/R-fade,n/R],[0,1,1,0]).astype('f4')[:,None]
    if tail:
        gap=next((g for g in np.arange(0,n/R,.01) if not clear(at+g,at+g+.01)),n/R)
        x*=np.interp(np.arange(n)/R,[max(0,gap-.06),gap+.03],[1,db(tail)]).astype('f4')[:,None]
    add(at,x,0);effects.append((round(at,3),name,peak,why))
# The opening has no effects of its own: the song plays the cuts.
pull=shown(round(60*zoom.MOVES[-1][0]))
if clear(pull+.1,pull+.52):cue('whoosh',pull+.1,-22,.06,.22,.20,'Pull back to full frame')
# Single presses cut from one recording of a keyboard, one after another, on the frames where the letters appear.
raw=audio(sounds/'keys.wav')[:,0]
level=np.sqrt((raw[:len(raw)//240*240].reshape(-1,240)**2).mean(1))
loudest=np.percentile(level,99)
presses=[i for i in range(20,len(level)-20) if level[i]>.25*loudest and level[i-12:i-1].max()<.12*loudest]
assert len(presses)>=20
count=0
for frame in zoom.EVENTS['ask']+zoom.EVENTS['size']+zoom.EVENTS['budget']:
    at=shown(frame);free=clear(at,at+.04)
    press=presses[count%len(presses)];count+=1
    if not free and not under:continue
    x=raw[press*240-240:press*240+3120].copy()
    x*=np.interp(np.arange(len(x)),[0,120,len(x)-1440,len(x)],[0,1,1,0]).astype('f4')
    add(at-.005,x[:,None]/np.abs(x).max(),(-25 if free else -34)+1.5*np.sin(count*2.4))
    effects.append((round(at,3),'keys',-25 if free else -34,'Key'))
for frame,why in [('answer1','750 watt is set'),('answer2','Up to 3,000 is set'),('start','Start')]:
    at=shown(zoom.EVENTS[frame]);free=clear(at,at+.04)
    if free or under:cue('tap',at,-18 if free else -27,.165,.05,.05,why)
effects.sort()
for e in effects:print(*e,sep='  ')
(cache/'effects.json').write_text(json.dumps(effects,indent=1))
mix.tofile(cache/'premix.f32')
gain=0
for i in range(4):
    sp.run(['ffmpeg','-y','-v','error','-f','f32le','-ar','48000','-ac','2','-i',cache/'premix.f32','-af',f'volume={gain}dB,alimiter=limit=.73:attack=5:release=80:level=false:latency=true','-c:a','pcm_s24le',cache/'master.wav'],check=True)
    level,peak=loud(cache/'master.wav');print('LUFS, true peak',level,peak)
    if abs(level+16)<.11:break
    gain+=-16-level
