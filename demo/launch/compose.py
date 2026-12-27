"""Restore all call turns on the unmodified screen recording's time axis.

The production cut uses the 60 fps capture directly. This optional longer cut
repeats its frames where the capture sped up a call. Work in decoded YUV so
every source pixel outside the editorial subtitle strip passes through. The
camera at the start of the recording comes from zoom.py, under the subtitles.
"""
import json,subprocess as sp
from pathlib import Path
import numpy as np
import zoom

root=Path('.cache/r3')
tl=json.loads((root/'long.json').read_text())
src='../../design/review/film-budget-16x9.mp4'
plates=root/'plates'
ff=['ffmpeg','-nostdin','-v','error','-xerror','-y']
raw=['-f','rawvideo','-pix_fmt','yuv420p']
data=sp.check_output(ff+['-start_number','5160','-i',plates/'%d.png','-vf',
    'crop=1270:262:0:762,scale=out_color_matrix=bt709,format=yuv420p',*raw,'-'])
def planes(buf,w,h):
    a=np.frombuffer(buf,'u1')
    return (a[:w*h].reshape(h,w),*a[w*h:].reshape(2,h//2,w//2))
def caption(n,f):
    t=n/60
    if f<720 or f>=3540:return None
    for span in tl['spans']:
        if span['rate']==4 and span['t']<=t<span['end']:return 23
    for j,v in enumerate(tl['turns']):
        if v['start']<=t<v['end']:
            if j in [6,12]:
                i=v['i']
                delta=t-tl['calls'][i]
                if delta<2.25:return 20
                if delta<[0,4.06,4.18][i]:return 19
                o=tl['overlaps'][i-1]
                if o['start']<=t<=o['end']:return 20+i
            return j+1
    return 19
tiles=[planes(a,1270,262) for a in np.frombuffer(data,'u1').reshape(24,-1)]
reel=range(744,round(tl['built']*60))
reader=zoom.film(src,[(tl['frames'][n],tl['clock60'][n]) for n in reel])
writer=sp.Popen(ff+[*raw,'-s','1920x1080','-framerate','60','-color_range','tv','-colorspace','bt709','-i','-','-i',plates/'5160.png',
    '-filter_complex',"[1:v]crop=768:60:264:16[a];[0:v][a]overlay=264:16:enable='between(n,770,6100)'",
    '-c:v','libx264','-preset','veryfast','-crf','15','-colorspace','bt709','-color_trc','bt709',
    '-color_primaries','bt709','-video_track_timescale','60000',root/'all/demo.mp4'],stdin=sp.PIPE)
buf=bytearray(1920*1080*3//2)
view=planes(buf,1920,1080)
for n,frame in zip(reel,reader):
    f=tl['frames'][n]
    buf[:]=frame
    plate=caption(n,f)
    if plate is not None:
        for k,(dst,tile) in enumerate(zip(view,tiles[plate])):
            y=762 if k==0 else 381
            h,w=tile.shape
            dst[y:y+h,:w]=tile
    writer.stdin.write(buf)
    if n%1200==0:print(n,flush=True)
writer.stdin.close()
assert next(reader,None) is None and writer.wait()==0
