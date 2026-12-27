"""Camera for the start of the app recording. Crop and scale only.

Every output pixel is resampled from the same frame of the 1080p capture. The
clock is the capture's own, so nothing is re-timed. Where the zoom is 1.0 the
frame passes through byte for byte. Overlays go on afterwards, unzoomed.
"""
import json,subprocess as sp,sys
from multiprocessing.pool import ThreadPool
import numpy as np
from PIL import Image

W,H,FPS=1920,1080,60
MAX=1.6
# What happens in the capture, in frames, read from the pixels of the app pane.
EVENTS=dict(
    ask=[27,30,34,37,41,44,48,52,55,58,62,66,71],       # d r i l l _ m a c h i n e
    sent=106,                                           # the ask is sent
    question1=186,
    size=[276,280,283,287,291,294,297,301],             # 7 5 0 _ w a t t
    answer1=323,
    question2=403,
    budget=[492,495,499,503,507,511,514,517,521,525,529,533], # U p _ t o _ rupee 3 , 0 0 0
    answer2=554,
    plan=619,
    start=727)                                          # Start, and the first shop is dialled
# Move start, move end, zoom, centre x, centre y. Between moves the camera rests.
# In fast on each box as it is typed in, out again once the answer lands.
MOVES=[
    (0.05,0.60,1.60,1290,411,'In on the ask box'),
    (0.60,1.25,1.60,1320,411,'Follows the caret'),
    (1.72,2.30,1.12,1062,556,'Out as the ask is sent'),
    (3.00,3.55,1.30,1181,570,'In on question 1'),
    (4.12,4.62,1.60,1290,700,'In on the answer box'),
    (4.62,5.12,1.60,1320,700,'Follows the caret'),
    (5.36,5.94,1.12,1062,556,'Out as answer 1 is set'),
    (6.60,7.15,1.30,1181,570,'In on question 2'),
    (7.72,8.22,1.60,1290,717,'In on the limit box'),
    (8.22,8.95,1.60,1320,717,'Follows the caret'),
    (9.22,9.80,1.12,1062,556,'Out to the plan'),
    (10.85,11.35,1.60,1320,676,'In on Start'),
    (11.55,12.00,1.00,960,540,'Back to full frame before the first call'),
]
REST=(1.0,960.0,540.0)

def ease(p):
    """Cubic bezier .45 0 .12 1: a gentle start, a quick middle, a long soft landing."""
    p=min(1.0,max(0.0,p))
    if p in (0,1):return p
    lo,hi=0.0,1.0
    for _ in range(40):
        s=(lo+hi)/2;x=3*s*(1-s)**2*.45+3*s*s*(1-s)*.12+s**3
        if x<p:lo=s
        else:hi=s
    return 3*s*s*(1-s)+s**3
def camera(t):
    """Zoom and top left corner at capture time t, always inside the frame."""
    z,x,y=REST
    for a,b,tz,tx,ty,_ in MOVES:
        if t<=a:break
        k=ease((t-a)/(b-a))
        # Interpolate the width of the view, so the speed looks even.
        z=1/((1-k)/z+k/tz);x+=(tx-x)*k;y+=(ty-y)*k
    assert 1<=z<=MAX+1e-9
    w,h=W/z,H/z
    return z,min(max(x-w/2,0),W-w),min(max(y-h/2,0),H-h)
def planes(buf):
    a=np.frombuffer(buf,'u1')
    return a[:W*H].reshape(H,W),*a[W*H:].reshape(2,H//2,W//2)
def reframe(job):
    buf,t=job
    z,x,y=camera(t)
    if z<1+1e-6:return buf
    out=[]
    for k,p in enumerate(planes(buf)):
        h,w=p.shape
        # Chroma samples sit on the left luma sample of each pair.
        px,py=(x,y) if k==0 else (x/2+.25-.25/z,y/2)
        px=min(px,w-w/z)
        out.append(np.asarray(Image.fromarray(p).resize((w,h),Image.LANCZOS,box=(px,py,px+w/z,py+h/z))).tobytes())
    return b''.join(out)
def film(src,shots):
    """Reframe capture frames. Each shot is (capture frame, capture time), in order."""
    reader=sp.Popen(['ffmpeg','-nostdin','-v','error','-i',src,'-an','-f','rawvideo','-pix_fmt','yuv420p','-'],stdout=sp.PIPE)
    size=W*H*3//2
    def jobs():
        pos,buf=-1,b''
        for f,t in shots:
            assert f>=pos
            while pos<f:
                buf=reader.stdout.read(size);pos+=1
                assert len(buf)==size
            yield buf,t
    end=MOVES[-1][1]
    source=jobs();batch=[]
    with ThreadPool(4) as pool:
        for job in source:
            batch.append(job)
            if len(batch)==48 or job[1]>end:
                yield from pool.imap(reframe,batch,4);batch=[]
            if job[1]>end:break
        yield from pool.imap(reframe,batch,4)
    for buf,_ in source:yield buf
    while reader.stdout.read(size):pass
    reader.stdout.close();assert reader.wait()==0

if __name__=='__main__':
    if sys.argv[1:]==['list']:
        for a,b,z,x,y,name in MOVES:print(f'{a:5.2f} to {b:5.2f}  {z:.2f}x  {name}')
        print(json.dumps(EVENTS))
    else:
        # Raw YUV on stdout for ffmpeg: zoom.py <capture> <frames>
        for f in film(sys.argv[1],[(n,n/FPS) for n in range(int(sys.argv[2]))]):sys.stdout.buffer.write(f)
