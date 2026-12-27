// Source film time and speech time refer to different edits. Invert the
// screen capture clock, keeping every turn on its original recorded clock.
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {mark} from '../../apps/web/lib/mark/index.ts';
import './clock.mjs';
const root='.cache/r3/',source='../../design/review/film-budget';
const json=f=>JSON.parse(read(f,'utf8'));
const log=read('../../fixtures/runs/pune-budget.jsonl','utf8').trim().split('\n').map(JSON.parse);
const one=type=>log.find(e=>e.type===type), all=type=>log.filter(e=>e.type===type);
const clock=json(root+'clock.json'), cues=json(source+'/cues.json');
const first=one('brief.set'),proposal=one('proposal.raised'),summary=one('summary.ready');
if(!one('proposal.answered').accepted||first.budget_inr!==3000||first.area.name!=='Narhe'||first.item_en!=='750 watt drill machine'||!proposal.message_en.includes('5.4 km')||all('call.started').length!==3)throw Error('Recheck story');
const cast=all('call.started').map(e=>{
 const lead=all('lead.added').find(l=>l.lead_id===e.lead_id);
 const v=all('verdict.set').find(v=>v.call_id===e.call_id);
 return {name:lead.shop.name,place:lead.shop.place.name,distance:lead.road_km,price:v.price_inr,note:v.note,strokes:mark(e.run+'/'+lead.shop.id).strokes.map(p=>p.d)};
});
if(cast[1].price!==4200||cast[2].price!==2650||cast[2].distance!==5.3||!cast[2].note.startsWith('3 pieces')||cast[0].price)throw Error('Review results');
const groups=read('BUILT-WITH.md','utf8').split(/^## /m).slice(1).map(s=>[...s.matchAll(/^- ([^:]+):/gm)].map(m=>m[1]));
const flow=[['Ask','Dictate','Document AI','Cowork'],['Questions','Sarvam 105B','Token Factory'],['Plan','Sarvam Prism'],['Call','Bulbul','Content Studio','Voice Agents'],['Listen','Saaras'],['Result','Mayura']];
if(groups.length!==3||groups.flat().sort().join()!==flow.flatMap(s=>s.slice(1)).sort().join())throw Error('Product groups changed');
const fps=60, frames=[],turns=[],spans=[],calls=[],ends=[],rings=[],vo=[.32,6.91,12.67,16.64,24.96];
const nextFrame=t=>Math.ceil(t*30)/30;
let t=28.1;
for(const [id,c] of Object.entries(cues.calls)){
 const i=calls.length;
 const at=t;
 calls.push(at);rings.push(at-1.6);
 let a=0;
 function part(b,rate){
   if(b<=a)return;
   const end=t+(b-a)/rate;
   spans.push({i,a,b,t,end,rate});t=end;a=b;
 }
 for(const [j,v] of c.turns.entries()){
    const line=all('call.turn').find(e=>e.turn_id===v.turn_id&&e.final);
    const from=v.start_ms/1000,to=v.end_ms/1000;
    // The margins keep codec tails and plosives at normal speed.
    if(j>0 && from-a>1){part(a+.11,1);part(from-.11,4)}
    part(from,1);
    let start=t;part(to,1);
    turns.push({id:v.turn_id,i,start,end:t,shop:v.speaker==='shop',from,to,
       mr:line.text.replaceAll("Nare","Narhe"),line:line.gloss_en.replaceAll('Raanvata','Ranvata').replaceAll('Nare','Narhe')});
 }
 part(c.duration_ms/1000,1);ends.push(t);
 vo.push(nextFrame(t+.23));
 t=nextFrame(vo.at(-1)+[4.06,7.38,8.59][i]);t=Math.ceil(t*30)/30;
}
const built=t,close=built+6.15,length=close+3.65;
vo.push(built+3.22,close+.55);
function between(t,markers){
 for(let n=1;n<markers.length;n++){
   const [b,y]=markers[n],[a,x]=markers[n-1];
   if(t<=b)return x+(y-x)*(t-a)/(b-a);
 }return markers.at(-1)[1];
}
function position(t){
 if(t<12.4||t>=built)return -1;
 const s=spans.find(s=>s.t<=t&&t<s.end);
 if(s){
   const x=clock.spans[s.i][2]+1000*(s.a+(t-s.t)*s.rate);
   const p=clock.parts.find(p=>p.b>x);
   return clock.open+(p.f+(x-p.a)/p.rate)/1000-.008;
 }
 const o=i=>clock.spans[i][0]-.008,e=i=>clock.spans[i][1]-.008;
 if(t<calls[0])return between(t,[[12.4,.001],[25.73,13.331],[calls[0],o(0)]]);
 if(t<calls[1])return between(t,[[ends[0],e(0)],[ends[0]+.47,24.79],[rings[1],24.81],[calls[1],o(1)]]);
 if(t<calls[2])return between(t,[[ends[1],e(1)],[ends[1]+1.5,39.87],[ends[1]+2.7,40.32],[rings[2]-.86,clock.answer+.01],[rings[2],44.57],[calls[2],o(2)]]);
 return between(t,[[ends[2],e(2)],[ends[2]+.95,59.75],[ends[2]+3,61.4],[built,61.4]]);
}
for(let n=0;n<Math.round(length*fps);n++){
 const time=position(n/fps),frame=time<0?-1:Math.min(3685,Math.floor(time*60));
 if(frame>=0&&frame<frames.at(-1))throw Error('Out of order at '+n);
 frames.push(frame);
}
// The two overlapping greetings are audible in the WebMs but have no
// separate final turn. Translate them without changing either recording.
const overlaps=[
 {start:57.06,end:58.76,i:1,line:'Hello. What do you need?'},
 {start:91.94,end:95.04,i:2,line:'Hello. Go ahead. Who’s calling? Tell me who you are first.'},
];
// The same clock before rounding to frames, so the camera moves smoothly over repeated frames.
const clock60=frames.map((_,n)=>+position(n/fps).toFixed(5));
const data={overlaps,frames,clock60,turns,spans,calls,ends,rings,vo,built,close,length,fps,cast,groups,flow,proposal:proposal.message_en,summary:summary.text_en};
write(root+'long.json',JSON.stringify(data));
const intro=9.4;
const brief={intro,built:76.2,close:82.35,length:86,fps,groups,flow};
write(root+'timeline.json',JSON.stringify(brief));
console.log({calls,ends,rings,vo,built,close,length});
