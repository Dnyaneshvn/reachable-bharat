import React from 'react';
import {AbsoluteFill,Img,staticFile} from 'remotion';
import {Logo,Type,clamp,center,go,push,mono,paper,ink,ash,gold} from './motion';
import tl from '../.cache/r3/timeline.json';
// Every cut is on a beat of song.py: 16 beats end at 9.05, as the petals open.
const beat=9.05/16;
const cuts=[0,2*beat,4*beat,6*beat,8*beat+.09];
const eras=['Visit','Call','Online','10 minutes'];
// The greeting wheel on the landing page turns a cylinder of lines.
// The camera changes at the midpoint between the outgoing and incoming word.
function Wheel({t}:{t:number}){
 const i=cuts.slice(1,4).filter(s=>t>=s).length;
 const p=clamp((t-cuts[i])/(cuts[i+1]-cuts[i]));
 const z=Math.pow(2*p-1,3);
 const frame=Math.round((.68*p+.32*(.5+.5*z))*[58,92,90,78][i]);
 const turn=cuts.slice(1,4).reduce((v,s)=>v+go(t,s-.118,s+.22),0)+go(t,8*beat-.1,8*beat+.24);
 const impact=Math.max(0,...cuts.slice(1,4).map(s=>1-Math.abs(t-s)/.18));
 return <AbsoluteFill style={{...center,overflow:'hidden',background:ink}}>
  <Img src={staticFile('era'+i+'/'+frame+'.jpg')} style={{position:'absolute',width:1920,transform:'scale('+(1.016+.067*p+.064*impact)+')',filter:impact>.1?'blur('+impact*4.5+'px)':undefined}}/>
  <AbsoluteFill style={{background:'radial-gradient(ellipse,#120b054c,#110d0a91)'}}/>
  <div style={{position:'absolute',top:590,left:960,perspective:1050}}>
   {eras.map((word,j)=>{
     const d=j-turn,dist=Math.abs(d),arrival=j===0?1-push(t,-.12,.22):0;
     if(dist>1)return null;
     return <div key={word} style={{position:'absolute',fontSize:j===3?257:327,letterSpacing:'-.064em',whiteSpace:'nowrap',color:'#fffaf0',opacity:1-go(dist,.26,.73),transform:'translate(-50%,-50%) translateY('+(d*404+arrival*102)+'px) rotateX('+(-d*35+arrival*24)+'deg) scale('+(1-.20*dist+.046*p)+')',filter:dist>.075?'blur('+dist*12+'px)':undefined}}>{word}</div>
   })}
  </div>
 </AbsoluteFill>
}
function Question({t}:{t:number}){
 const a=(t-8*beat)*4.54/(9.4-8*beat),arrive=go(a,0,.43),meet=push(a,2.46,3.24),zoom=go(a,3.32,4.46);
 const radius=Math.pow(18,zoom);
 const turn=45*(push(a,1.57,2.31)+push(a,2.51,3.24)+zoom);
 const rise=go(a,.58,1.06);
 const x=960+501*rise*(1-meet),y=540+(86*rise-38)*(1-meet);
 return <AbsoluteFill style={{...center,background:'#FCFBF7',clipPath:arrive<1?'circle('+(arrive*1180)+'px at 50% 50%)':undefined}}>
   <div style={{position:'absolute',top:423-116*rise,opacity:1-go(a,2.44,2.79),transform:'scale('+(1-.11*meet)+')'}}>
    <Type a={a-.18} line="Who has it" size={218} delay={.066}/>
    <div style={{width:923,margin:'0 auto',paddingRight:136}}><Type a={a-.68} line="nearby?" size={239}/></div>
   </div>
   {a>.76&&a<2.91&&<svg width={1060} height={75} style={{position:'absolute',top:762,left:420,opacity:1-go(a,2.37,2.8)}}>
    <path d="M98 20 Q432 6 843 16 Q1041 19 1041 -57" fill="none" stroke="#DD830E" strokeWidth={5} pathLength={1} strokeDasharray={1} strokeDashoffset={1-go(a,.89,1.56)}/>
   </svg>}
   {a>.92&&<div style={{position:'absolute',left:x-105,top:y-105,transform:'scale('+((1+.87*meet)*radius)+')'}}>
      <Logo age={a-.95} size={210} color={ink} turn={turn} speed={1.45}/>
   </div>}
   {a>3.6&&<AbsoluteFill style={{clipPath:'circle('+(go(a,3.6,4.54)*1170)+'px at 50% 50%)'}}><Img src={staticFile('first.png')}/></AbsoluteFill>}
 </AbsoluteFill>
}
export function History({t}:{t:number}){
 return <AbsoluteFill style={{...center,color:ink,overflow:'hidden'}}>
  {t<8*beat+.5&&<Wheel t={Math.min(t,cuts[4])}/>}
  {t>=8*beat&&<Question t={t}/>}
 </AbsoluteFill>
}
export function Tail({t}:{t:number}){
 const s=t-tl.built,close=t-tl.close;
 if(close>=0){
   const k=push(close,.27,1.02);
   return <AbsoluteFill style={{...center,background:'#fff',color:ink}}>
     <div style={{position:'absolute',left:845-k*491,top:371}}><Logo age={close+.1} size={230} color={ink} speed={1.27} turn={45*push(close,.83,1.53)}/></div>
     <div style={{position:'absolute',left:1122-k*491,top:401,clipPath:'inset(0 '+(100-100*k)+'% 0 0)'}}><Type line="reachable" a={close-.26} size={225}/></div>
     <div style={{position:'absolute',top:639,display:'flex',gap:17,color:'#474138'}}><Type a={close-.86} line="Ask once." size={76}/><Type a={close-1.67} line="We call around." size={76}/></div>
   </AbsoluteFill>
 }
 const head=145+1450*go(s,.24,2.98);
 return <AbsoluteFill style={{...center,background:ink,color:paper}}>
  <div style={{position:'absolute',top:149}}><Type line="Built with ~Sarvam" a={s+.03} size={140} delay={.075}/></div>
  <div style={{position:'absolute',width:1740,top:404,display:'flex'}}>
   <div style={{position:'absolute',left:145,top:12,height:2,width:head-145,background:gold,boxShadow:'0 0 9px #f2a33a64'}}/>
   {tl.flow.map(([step,...names],i)=>{
     const a=s-[.26,.89,1.14,1.35,1.66,2.61][i];
     const ring=1-(1-clamp(a/.72))**3;
     return <div key={step} style={{width:290,opacity:clamp(a/.09),position:'relative'}}>
      <div style={{position:'absolute',left:124,top:-8,width:42,height:42,border:'1.6px solid '+gold,borderRadius:'50%',transform:'scale('+(.32+ring*2.2)+')',opacity:1-ring}}/>
      <div style={{width:25,height:25,background:gold,border:'6px solid '+ink,borderRadius:'50%',boxShadow:'0 0 0 1px '+gold,margin:'0 auto 44px'}}/>
      <Type line={step} a={a} size={58}/>
      {names.map((name,j)=>{
        const group=tl.groups.findIndex(g=>g.includes(name));
        const age=a+.04-.18-j*.135,p=push(age,0,.51);
        return <div key={name} style={{...mono,fontSize:26,letterSpacing:0,color:group===2?'#aaa39b':paper,margin:'18px 10px 0',padding:'15px 4px',borderRadius:13,border:'1.5px solid '+['#826b51','#765b38','#534e47'][group],background:['#33291f','#261d14','#211f1c'][group],opacity:clamp(age/.17),transform:'perspective(850px) translate3d('+(i-2.5)*(p-1)*38+'px,'+(1-p)*117+'px,'+(p-1)*190+'px) rotateX('+(p-1)*50+'deg)'}}>
         {name}{group>0&&<div style={{fontSize:20,marginTop:5,color:group===1?gold:'#aca49a'}}>{group===1?'built':'next'}</div>}
        </div>
      })}
     </div>
    })}
  </div>
  <div style={{position:'absolute',bottom:41,...mono,color:ash,fontSize:18,letterSpacing:0}}>© OpenStreetMap contributors · Buildings © Microsoft, ODbL · Night lights NASA Black Marble</div>
 </AbsoluteFill>
}
