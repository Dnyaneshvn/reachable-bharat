"""The opening's groove, carried through the rest of the film. Same instruments as song.py, no samples.

Light under the ask. Only a held pad while a call is on, so the calls sound like calls. A few beats when the
narrator comes back between calls. The full groove returns with the result, turns over on "Built with" and
comes home on the closing mark. Between calls the beat starts afresh, so each return lands on its moment.
"""
import numpy as np
import song
from song import R,BEAT,kick,bass,key,chord_pad,tick,snap,soft
CELLS=[('C2',('E3','G3','D4')),('A1',('E3','G3','C4')),('F1',('F3','A3','C4')),('G1',('F3','A3','D4'))]
TUNE=[[(.75,'G4'),(1.5,'E4')],[(.5,'C5'),(1.25,'A4')],[(.75,'A4'),(1.5,'C5')],[(.5,'D5'),(1.25,'G4')]]
def score(length,ask,calls,gaps,result,built,close):
    """Seconds. ask: start and stop. calls: spans with no beat. gaps: the narrator between calls."""
    size=round(length*R);parts={k:np.zeros((size,2)) for k in ('kick','bass','keys','pad','top')};lean=np.zeros(size)
    def lay(stem,at,x,gain,pan=0.):
        if x.ndim==1:x=np.c_[x*np.sqrt(1-pan),x*np.sqrt(1+pan)]
        k=round(at*R);x=x[:max(0,size-k)];parts[stem][k:k+len(x)]+=x*gain
    def thump(at,w):
        lay('kick',at,kick(w),.59);k=round(at*R);u=np.arange(min(size-k,R))/R
        lean[k:k+len(u)]=np.maximum(lean[k:k+len(u)],w*np.exp(-u/.11))
    def groove(start,beat,count,level,full,first=0):
        """`count` beats, one chord to two beats. `full` adds the backbeat, the quick ticks and the tune."""
        for b in range(count):
            root,chord=CELLS[(first+b//2)%4];at=start+b*beat;odd=b%2
            thump(at,(.9 if full else .62)*level)
            lay('bass',at+.012,bass(root,.8),(.30 if full else .24)*level)
            lay('top',at+beat/2,tick(.022),(.25 if full else .15)*level,.22)
            if odd and full:lay('top',at,snap(),.30*level,-.1)
            if full:
                for q in (.25,.75):lay('top',at+q*beat,tick(.010),.10*level,-.25)
            if odd:continue
            tail=min(2,count-b)
            lay('pad',at,chord_pad(chord,tail+.35,.15,.45 if full else .3),.36*level)
            for j,n in enumerate(chord):
                lay('keys',at,key(n,.8),.20*level,(j-1)*.3)
                if tail>1:lay('keys',at+(1.5 if (b//2)%2 else .5)*beat,key(n,.55,.5),.12*level,(j-1)*.3)
            for q,n in TUNE[(first+b//2)%4]:
                if q<tail:lay('keys',at+q*beat,key(n,1.),(.27 if full else .15)*level,.12)
    # The ask runs on the opening's own beat and stops with the tap on Start.
    n=round((ask[1]-ask[0])/BEAT);groove(ask[0],BEAT,n,.85,False)
    lay('pad',ask[0]+n*BEAT,chord_pad(('F3','G3','C4','D4'),3.4,.05,.3),.34)
    for a,b in calls:
        step=(b-a+.8)/max(1,round((b-a)/4.6))
        for i in range(max(1,round((b-a)/4.6))):
            lay('pad',a+i*step,chord_pad((('A3','C4','E4'),('F3','A3','C4'),('G3','C4','D4'))[i%3],(step+.8)/BEAT,.9,.15),.30)
    for a,b in gaps:groove(a,BEAT,int((b-a)/BEAT),.9,False,2)
    # Whole beats from the result to "Built with", and from there to the mark.
    n=2*round((built-result)/.555/2);groove(result,(built-result)/n,n,1.,True,(-(n//2))%4)
    n=round((close-built)/.555);beat=(close-built)/n;groove(built,beat,n-1,1.08,True)
    lay('pad',close-beat,chord_pad(('G3','C4','D4'),1.1,.05,.5),.36)
    for i,x in enumerate(('G4','A4','C5','D5')):lay('keys',close-beat+i*beat/4,key(x,1.,.6),.18+.02*i,.2)
    # Home, on the chord the petals opened on.
    lay('pad',close,chord_pad(('C3','G3','C4','D4','E4','G4'),(length-close)/BEAT,.05,.7),.62)
    for j,x in enumerate(('C3','G3','C4','E4','G4')):lay('keys',close+j*.012,key(x,1.2,2.4),.28,(j-2)*.2)
    for i,w in enumerate((1.,.75,.6,.45)):thump(close+i*beat,w);lay('bass',close+i*beat+.012,bass('C2',.9),.34*w)
    for q,x,g in ((.75,'E5',.27),(1.5,'D5',.23),(2.25,'G4',.2),(3,'C5',.2)):lay('keys',close+q*beat,key(x,1.,1.6),g,.1)
    for stem,depth in (('bass',.72),('pad',.55),('keys',.22)):parts[stem]*=(1-depth*lean)[:,None]
    keys=soft(parts['keys'],4800);y=keys;wet=np.zeros_like(keys)
    for i in range(1,4):
        y=soft(y,2600/i**.5)[:,::-1]*.42;k=round(i*.75*BEAT*R);wet[k:]+=y[:-k]
    bed=keys+wet+soft(parts['pad'],2000)+parts['top']
    L=size+len(song.walls);room=np.fft.irfft(np.fft.rfft(bed,L,axis=0)*np.fft.rfft(song.walls,L,axis=0),L,axis=0)[:size]
    x=parts['kick']+.8*parts['bass']+bed+.24*room
    x*=np.interp(np.arange(size)/R,[0,length-1.5,length-.05],[1,1,0])[:,None]
    return np.tanh(.8*x/np.percentile(np.abs(x),99.95)).astype('f4')*10**(-1.5/20)
