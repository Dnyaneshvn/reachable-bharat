"""The opening's music: a warm, steady groove. Written for this film, every sound made here, no samples.

106 BPM, C major. A soft kick on the beat, a round bass that breathes around it, mellow keys with an echo.
The groove is there from the first frame and gains one part on each cut. It thins out for the question,
opens up through bar 4, and settles on the home chord at 9.05 as the petals open onto the app.
"""
import subprocess as sp
import numpy as np
R=48000
BEAT=9.05/16
SIZE=round(12.2*R)
seed=np.random.default_rng(21)
SEMI=dict(C=0,D=2,E=4,F=5,G=7,A=9,B=11)
pitch=lambda n:440*2**((SEMI[n[0]]+12*int(n[1])-57)/12)
clock=lambda sec:np.arange(round(sec*R))/R
stems={k:np.zeros((SIZE,2)) for k in ('kick','bass','keys','pad','top')}
def lay(stem,beat,x,gain,pan=0.):
    if x.ndim==1:x=np.c_[x*np.sqrt(1-pan),x*np.sqrt(1+pan)]
    k=round(beat*BEAT*R);x=x[:SIZE-k];stems[stem][k:k+len(x)]+=x*gain
def soft(x,cut,order=2):
    """Roll off everything above `cut`."""
    n=len(x)+4800;f=np.fft.rfftfreq(n,1/R);g=1/np.sqrt(1+(f/cut)**(2*order))
    return np.fft.irfft(np.fft.rfft(x,n,axis=0)*(g if x.ndim==1 else g[:,None]),n,axis=0)[:len(x)]
def shape(t,rise,fall):return np.clip(t/rise,0,1)*np.clip((t[-1]-t)/fall,0,1)
def kick(weight=1.):
    t=clock(.36);turn=2*np.pi*(49*t+58*.024*(1-np.exp(-t/.024)))
    thump=np.sin(turn)*np.exp(-(t/.17)**1.4)
    knock=np.sin(2*np.pi*185*t)*np.exp(-t/.016)*.22
    return (thump+knock)*shape(t,.002,.05)*weight
def bass(note,beats):
    t=clock(beats*BEAT);f=pitch(note)
    # The upper partials carry the line on a phone or a laptop.
    x=.72*np.sin(2*np.pi*f*t)+.62*np.sin(4*np.pi*f*t+.4)+.40*np.sin(6*np.pi*f*t)+.20*np.sin(8*np.pi*f*t)+.09*np.sin(10*np.pi*f*t)
    return np.tanh(1.1*x)*shape(t,.012,.07)*np.exp(-t/1.6)
def key(note,warm,sec=1.1):
    """An electric-piano sort of tone: a sine, bent a little by a second one that fades first."""
    t=clock(sec);f=pitch(note);out=0
    for cents,g in ((-3,.5),(3,.5)):
        w=2*np.pi*f*2**(cents/1200)*t
        out=out+g*np.sin(w+warm*np.exp(-t/.16)*np.sin(w)+.10*warm*np.exp(-t/.03)*np.sin(7*w))
    return out*np.exp(-t/.42)*shape(t,.005,.12)
def chord_pad(notes,beats,rise,warm):
    t=clock(beats*BEAT);out=np.zeros((len(t),2))
    for i,n in enumerate(notes):
        for side in (0,1):
            for c in (-5,1,6):
                w=2*np.pi*pitch(n)*2**((c+(side*2-1)*1.5)/1200)*t+seed.uniform(0,6.28)
                out[:,side]+=np.sin(w)+warm*.5*np.sin(2*w)+warm*.22*np.sin(3*w)+warm*.1*np.sin(4*w)
    return out/(3*len(notes))*shape(t,rise,.45)[:,None]
def tick(sec):
    t=clock(.09);x=seed.normal(0,1,len(t));x=x-soft(x,6000);return soft(x,10500)*np.exp(-t/sec)*np.clip(t/.002,0,1)
def snap():
    """The soft backbeat: fingers, not a clap."""
    t=clock(.16);x=seed.normal(0,1,len(t));x=soft(x-soft(x,900),2600)
    return (x*np.exp(-t/.022)+.35*np.sin(2*np.pi*410*t)*np.exp(-t/.018))*np.clip(t/.0015,0,1)

# Two beats to a shot. The keys leave the first beat to the cut and answer after it.
shots=[('A1',('E3','G3','C4'),[(.0,'E4'),(.75,'G4'),(1.5,'A4')]),
       ('F1',('F3','A3','C4'),[(.0,'C5'),(.75,'A4'),(1.5,'G4')]),
       ('C2',('E3','G3','D4'),[(.0,'E4'),(.75,'G4'),(1.25,'A4'),(1.75,'C5')]),
       ('G1',('F3','A3','D4'),[(.0,'D5'),(.75,'C5'),(1.25,'A4'),(1.75,'G4')])]
hits=[]
def beat_kick(b,w=1.):lay('kick',b,kick(w),.80);hits.append((b,w))
for i,(root,chord,line) in enumerate(shots):
    at=2*i
    beat_kick(at);beat_kick(at+1,.86)
    lay('bass',at+.02,bass(root,.92),.40);lay('bass',at+1.02,bass(root,.70),.34)
    if i%2:lay('bass',at+1.75,bass(root,.22),.28)
    for j,n in enumerate(chord):
        lay('keys',at,key(n,.85),.150,(j-1)*.3)
        lay('keys',at+(1.5 if i%2 else .5),key(n,.6,.5),.085,(j-1)*.3)
    for b,n in line:lay('keys',at+b,key(n,1.0+.12*i),.20,.12)
    lay('pad',at,chord_pad(chord,2.35,.18,.25+.1*i),.17+.02*i)
    if i>=1:lay('top',at+1,snap(),.16,-.1)
    if i>=1:
        for b in (.5,1.5):lay('top',at+b,tick(.022),.12,.22)
    if i>=2:
        for b in (.25,.75,1.25,1.75):lay('top',at+b,tick(.010),.055,-.25)
# The question: the beat falls away, a held chord, three notes going up and not arriving.
beat_kick(8)
lay('bass',8.02,bass('D2',2.6),.36)
lay('pad',8,chord_pad(('D3','A3','C4','E4'),4.3,.12,.3),.27)
for j,n in enumerate(('F3','A3','C4','E4')):lay('keys',8+j*.03,key(n,.8,2.),.14,(j-1.5)*.25)
for b,n in ((9.5,'E4'),(10.25,'G4'),(11,'A4')):lay('keys',b,key(n,.8,1.6),.17,.1)
# Bar 4: the beat walks back in and the sound opens up.
for i,(root,chord) in enumerate((('F1',('F3','A3','C4','G4')),('G1',('G3','C4','D4','A4')))):
    at=12+2*i
    lay('pad',at,chord_pad(chord,2.2,.3,.45+.45*i),.24+.06*i)
    for b in (0,1):
        beat_kick(at+b,.80+.08*(2*i+b));lay('bass',at+b+.02,bass(root,.9 if at+b<15 else .5),.36+.03*i)
        lay('top',at+b+.5,tick(.02),.09+.03*i,.22)
    lay('top',at+1,snap(),.13+.05*i,-.1)
for i,n in enumerate(('C4','F4','G4','A4','C5','D5','E5')):lay('keys',12+i/2,key(n,.8+.09*i,.9),.13+.013*i,.25*(-1)**i)
# Home. The groove stays for one bar under the app, then leaves the room to the score.
lay('pad',16,chord_pad(('C3','G3','C4','D4','E4','G4'),5.2,.05,.7),.36)
for j,n in enumerate(('C3','G3','C4','E4','G4')):lay('keys',16+j*.02,key(n,1.2,2.2),.17,(j-2)*.2)
for b,w in ((16,1.),(17,.8),(18,.62),(19,.45)):beat_kick(b,w);lay('bass',b+.02,bass('C2',.9),.42*w)
for b,n,g in ((16.75,'E5',.19),(17.5,'D5',.16),(18.25,'G4',.13)):lay('keys',b,key(n,1.,1.6),g,.1)
for b,g in ((16.5,.10),(17.5,.08),(18.5,.05)):lay('top',b,tick(.022),g,.22)
lay('top',17,snap(),.13,-.1);lay('top',19,snap(),.07,-.1)

# The bass, pad and keys lean back for a moment on every kick.
t=np.arange(SIZE)/R;lean=np.zeros(SIZE)
for b,w in hits:
    u=t-b*BEAT;lean=np.maximum(lean,w*np.where(u<0,0,np.exp(-np.maximum(u,0)/.11)))
for stem,depth in (('bass',.72),('pad',.55),('keys',.22)):stems[stem]*=(1-depth*lean)[:,None]
def echo(x,gap,keep,times):
    """Repeats that cross from side to side, each one darker than the last."""
    out=np.zeros_like(x);y=x
    for i in range(1,times+1):
        y=soft(y,2600/i**.5)[:,::-1]*keep;k=round(i*gap*BEAT*R);out[k:]+=y[:SIZE-k]
    return out
keys=soft(1.65*stems['keys'],4800);keys=keys+echo(keys,.75,.42,3)
pad=soft(1.7*stems['pad'],2000)
bed=keys+pad+2.1*stems['top']
n=round(1.1*R);u=np.arange(n)/R
walls=np.c_[tuple(soft(seed.normal(0,1,n),2400)*np.exp(-u/.22)*np.clip(u/.02,0,1) for _ in 'LR')];walls/=np.sqrt((walls**2).sum(0))
L=SIZE+n;room=np.fft.irfft(np.fft.rfft(bed,L,axis=0)*np.fft.rfft(walls,L,axis=0),L,axis=0)[:SIZE]
x=.74*stems['kick']+.80*stems['bass']+bed+.24*room
x*=np.interp(t,[0,10.4,12.2],[1,1,0])[:,None]
x=np.tanh(.8*x/np.percentile(np.abs(x),99.9))
if __name__=='__main__':
    sp.run(['ffmpeg','-y','-v','error','-f','f64le','-ar',str(R),'-ac','2','-i','-','-af','volume=-1.5dB','-c:a','pcm_s24le','sound/song.wav'],input=x.tobytes(),check=True)
