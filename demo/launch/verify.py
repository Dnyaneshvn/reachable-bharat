"""Audit the delivery file, then make the sheet from its decoded frames."""
import json, re, subprocess as sp
from pathlib import Path

import numpy as np
from PIL import Image, ImageFont, ImageDraw

import sys,shutil
import zoom
full='--all' in sys.argv
name='launch-all-turns' if full else 'launch'
base=Path('.cache/r3')
cache=base/('all' if full else 'launch')
movie=cache/(name+'-16x9.mp4')
subs=cache/(name+'-en.srt')
tl=json.loads((base/'long.json').read_text())
run = [json.loads(row) for row in Path('../../fixtures/runs/pune-budget.jsonl').read_text().splitlines()]
root = Path('../../design/review/film-budget')
cues = json.loads((root/'cues.json').read_text())['calls']
events = {e['turn_id']:e for e in run if e.get('final') and e['type']=='call.turn'}
srt=' '.join(subs.read_text().split())
normalize=lambda s:s.replace('Raanvata','Ranvata').replace('Nare','Narhe')
assert len(events)==len(tl['turns'])==18
heard=json.loads((root/'cut.json').read_text())['heard']
assert all(normalize(e['gloss_en']) in srt for k,e in events.items() if full or k in heard)
assert [t['id'] for t in tl['turns']]==list(events)
assert [t['line'] for t in tl['turns']]==[normalize(e['gloss_en']) for e in events.values()]
assert [t['shop'] for t in tl['turns']]==[e['speaker']=='shop' for e in events.values()]
assert all(abs(v['end']-v['start']-v['to']+v['from'])<1e-5 for v in tl['turns'])
fast=[s for s in tl['spans'] if s['rate']>1]
assert len(fast)==12 and all(s['rate']==4 for s in fast)
assert all(min(s['end'],t['end'])<=max(s['t'],t['start']) for s in fast for t in tl['turns'])
products=Path('BUILT-WITH.md').read_text().split('\n## ')[1:]
assert [re.findall('^- (.+?):',g,re.M) for g in products]==tl['groups']
assert sorted(x for step,*names in tl['flow'] for x in names)==sorted(x for g in tl['groups'] for x in g)
assert [s['name'] for s in tl['cast']]==['Bhakkam Hardware','Ranvata Hardware','Dongarmatha Hardware']
assert [s['distance'] for s in tl['cast']]==[4.7,1,5.3]
assert [s.get('price') for s in tl['cast']]==[None,4200,2650]
assert '5.4 km' in tl['proposal'] and '2 more calls' in tl['proposal']
assert round(100*next(e['p_yes'] for e in run if e['type']=='verdict.set' and e['call_id']=='call-3'))==97
if full:assert all(v['line'] in srt for v in tl['overlaps'])
assert '3 pieces' in tl['summary'] and '2 pieces' in tl['summary']
from datetime import datetime
assert (datetime.fromisoformat(run[-1]['at'])-datetime.fromisoformat(run[0]['at'])).total_seconds()==113.209
segs = json.loads((cache/'speech.json').read_text())
assert len(segs)==(16 if full else 21) and all(a[1]<=b[0] for a,b in zip(segs,segs[1:]))
info = json.loads(sp.check_output(['ffprobe','-v','error','-of','json','-show_streams',movie]))
v,a=info['streams']
assert (v['width'],v['height'],v['r_frame_rate'],int(v['nb_frames']))==(1920,1080,'60/1',7770 if full else 5160)
assert int(a['sample_rate'])==48000 and a['channels']==2
assert abs(float(v['duration'])-float(a['duration']))<.025
print(v['codec_name'],v['duration'],v['nb_frames'],a['codec_name'],a['duration'])
meter = sp.run(['ffmpeg','-nostats','-i',movie,'-vn','-af','ebur128=peak=true','-f','null','-'],capture_output=True,check=True)
stats = meter.stderr.decode().split('Integrated loudness:')[-1]
lu,peak = [float(re.search(name+r':\s*(-?[\d.]+)',stats)[1]) for name in ('I','Peak')]
print(lu,'LUFS,',peak,'dBTP')
assert abs(lu+16)<=.2 and peak< -1
def audio(path):
    buf=sp.check_output(['ffmpeg','-v','error','-i',str(path),'-vn','-ac','1','-ar','48000','-f','f32le','-'])
    return np.frombuffer(buf,'<f4')
track=audio(movie)
master=audio(cache/'master.wav')
assert np.corrcoef(track[:len(master)],master)[0,1]>.998

for i,call in enumerate(cues.values()):
    raw = audio(root/call['file'])
    scores=[]
    for cue in call['turns']:
        t=next(v for v in tl['turns'] if v['id']==cue['turn_id'])
        start=cue['start_ms']*48
        end=cue['end_ms']*48
        if not full and t['id'] not in heard:continue
        where=t['start']-3 if full else next(x[0] for x in segs if x[2]==t['id'])
        first=round(48000*where)
        scores.append(float(np.corrcoef(raw[start:end],track[first:first+end-start])[0,1]))
    print(call['file'], len(raw)/48000,'s, lowest turn correlation', round(min(scores),5))
    assert min(scores)>(.97 if full else .92)
# Compare the entire native app pane throughout the demo against its source.
def sample(f,first=0,stop=3686):
    vf=f'trim=start_frame={first}:end_frame={stop},setpts=PTS-STARTPTS,crop=634:1080:1286:0,scale=48:80:flags=area,format=yuv420p,extractplanes=y'
    data=sp.check_output(['ffmpeg','-v','error','-i',f,'-an','-vf',vf,'-f','rawvideo','-'])
    return np.frombuffer(data,'u1').reshape(-1,3840)
index=tl['frames'][744:7362] if full else list(range(3686))
original=sample('../../design/review/film-budget-16x9.mp4')[index]
delivery=sample(movie,564,564+len(index))
err=np.abs(original.astype('i2')-delivery).mean(axis=1)
# The camera: zoomed frames are compared below against the capture under the same crop.
index=[(tl['frames'][n],tl['clock60'][n]) for n in range(744,7362)] if full else [(n,n/60) for n in range(3686)]
moving=[k for k,(f,t) in enumerate(index) if zoom.camera(t)[0]>1+1e-6]
wide=[k for k in range(len(index)) if k not in set(moving)]
print('Compared product pane across',len(wide),'full frames. Mean and maximum frame error',err[wide].mean(),err[wide].max())
assert err[wide].max()<1.5
assert moving[-1]-moving[0]+1==len(moving) and index[moving[-1]][0]<zoom.EVENTS['start']
assert max(zoom.camera(index[k][1])[0] for k in moving)<=1.6+1e-9
first,stop=564+moving[0],565+moving[-1]
small='scale=192:108:flags=area,format=yuv420p,extractplanes=y'
seen=sp.check_output(['ffmpeg','-v','error','-i',movie,'-an','-vf',f'trim=start_frame={first}:end_frame={stop},setpts=PTS-STARTPTS,'+small,'-f','rawvideo','-'])
scaler=sp.Popen(['ffmpeg','-v','error','-f','rawvideo','-pix_fmt','yuv420p','-s','1920x1080','-i','-','-vf',small,'-f','rawvideo','-'],stdin=sp.PIPE,stdout=sp.PIPE)
import threading
def feed():
    for f in zoom.film('../../design/review/film-budget-16x9.mp4',[index[k] for k in moving]):scaler.stdin.write(f)
    scaler.stdin.close()
threading.Thread(target=feed).start()
due=np.frombuffer(scaler.stdout.read(),'u1').reshape(len(moving),-1).astype('i2')
gap=np.abs(due-np.frombuffer(seen,'u1').reshape(len(moving),-1)).mean(axis=1)
print('Compared the whole picture across',len(moving),'zoomed frames with the same capture frames. Mean and maximum frame error',gap.mean(),gap.max(),'Largest zoom',max(zoom.camera(index[k][1])[0] for k in moving))
assert gap.max()<1.5
shots=[(.5,'Visit'),(1.63,'Call'),(2.82,'Online'),(4.34,'10 minutes'),
 (5.57,'The question'),(6.92,'Nearby'),(8.39,'Reachable'),(8.97,'Into the product')]
if not full:
    shots+=[(10.96,'Drill machine'),(14.4,'Power'),(18.4,'Budget'),(19.9,'Search plan'),
    (22.89,'Descent'),(24.98,'Bhakkam Hardware'),(29.53,'Referral'),(34.66,'Calling Ranvata'),
    (39.52,'Above budget'),(44.82,'Checking the price'),(47.42,'Confirmed'),(51.7,'Asking permission'),
    (54.42,'Katraj'),(58.97,'Dongarmatha Hardware'),(63.32,'Confirmation'),(69.53,'Found')]
else:
    shots+=[(10.96,'Drill machine'),(14.4,'Power'),(18.4,'Budget'),(19.9,'Search plan'),
     (22.4,'Descent'),(27.1,'Bhakkam Hardware'),(37.2,'Referral'),(42.8,'Phone number'),
     (51.28,'Calling Ranvata'),(66.2,'Above budget'),(73.55,'Confirmed'),(81.67,'Asking permission'),
     (84.3,'Katraj'),(100.5,'Dongarmatha Hardware'),(107.82,'Confirmation'),(115.91,'Found')]
shots+=[(x+(43.5 if full else 0),label) for x,label in [(77.35,'Ask and questions'),(78.58,'Listen'),(80.15,'Built with Sarvam'),(85.16,'Close')]]
w,h,cols,gap=512,288,4,22
paper='#F9F7F3'
sheet=Image.new('RGB',(cols*(w+gap)+gap,108+(h+68)*7),paper)
draw=ImageDraw.Draw(sheet)
font=ImageFont.truetype('.cache/r3/public/plex-mono-500.woff2',19)
title=ImageFont.truetype('.cache/r3/public/newsreader-latin.woff2',54)
draw.text((gap,31),'reachable',font=title,fill='#14110E')
draw.text((sheet.width-gap,45),'LAUNCH FILM    /    '+('02:09.50' if full else '01:26.00')+'    /    1920 × 1080    /    60 FPS',font=font,anchor='ra',fill='#605950')
for i,(t,name) in enumerate(shots):
    buf=sp.check_output(['ffmpeg','-loglevel','error','-ss',str(t),'-i',movie,'-vframes','1','-vf',f'scale={w}:{h}:flags=lanczos','-pix_fmt','rgb24','-f','rawvideo','-'])
    image=Image.frombytes('RGB',(w,h),buf)
    x=gap+(w+gap)*(i%cols)
    y=108+(h+68)*(i//cols)
    sheet.paste(image,(x,y))
    draw.text((x,y+h+12),f'{int(t//60):02d}:{t%60:05.2f}',font=font,fill='#805116')
    draw.text((x+122,y+h+12),name,font=font,fill='#211E1A')
sheet.save('out/contact-sheet-all.jpg' if full else 'out/contact-sheet.jpg',quality=94,subsampling=0)
print('Review sheet saved.')
for f in [movie,subs]:shutil.copyfile(f,Path('out')/f.name)
