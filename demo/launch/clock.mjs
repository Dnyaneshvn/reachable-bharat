import {readFileSync as read,writeFileSync as write} from 'node:fs';
import {withVoices} from '../../apps/web/lib/run/voices.ts';
const source='../../design/review/film-budget';
const json=p=>JSON.parse(read(p,'utf8'));
const input=read('../../fixtures/runs/pune-budget.jsonl','utf8').trim().split('\n').map(JSON.parse);
const cue=json(source+'/cues.json'),cut=json(source+'/cut.json');
const {events,voices}=withVoices(input,cue,source);
const zero=Date.parse(events[8].at),duration=Date.parse(events.at(-1).at)-zero;
const event=type=>events.find(e=>e.type===type);
const start=e=>Date.parse(e.at)-zero;
const consent=start(event('proposal.raised')),answer=start(event('proposal.answered'));
const stuff=[...voices.turns].map(([id,t])=>({id,a:t.from-zero,b:t.to-zero,heard:cut.heard.includes(id)}));
let a=0,parts=[],total=0;
function part(b,rate,extra=0){if(b>a){parts.push({a,b,rate,f:total});total+=(b-a)/rate+extra;a=b;}}
function quiet(b){
 if(a===0)part(3400,2);
 if(a<consent&&b>=answer){quiet(consent);part(answer,1,1600)}
 part(b,stuff.some(t=>!t.heard&&t.a<b&&t.b>a)?8:b-a>500?4:1);
}
for(const t of stuff)if(t.heard){quiet(t.a-100);part(t.b+140,1)}
quiet(duration);
const open=Math.round((61433.333-2100-total)*.06)/60;
function frame(r){const p=parts.find(k=>r<k.b)||parts.at(-1);return open+(p.f+(r-p.a)/p.rate)/1000}
const spans=Object.values(cue.calls).map((c,i)=>{
 const at=voices.calls.get('call-'+(i+1)).from-zero;
 return [frame(at),frame(at+c.duration_ms),at];
});
console.log({spans,consent:frame(consent),answer:frame(answer),duration,open});
console.log(stuff.filter(t=>t.heard).map(t=>[t.id,frame(t.a)]));
write('.cache/r3/clock.json',JSON.stringify({spans,parts,open,consent:frame(consent),answer:frame(answer)}));
