import React from 'react';
import {Easing} from 'remotion';

export const paper='#ECE4D6',gold='#F2A33A',ink='#14110F',ash='#B9AE9C';
export const clamp=(p:number)=>Math.max(0,Math.min(1,p));
export const go=(t:number,a:number,b:number)=>Easing.bezier(.4,0,.2,1)(clamp((t-a)/(b-a)));
export const push=(t:number,a:number,b:number)=>Easing.bezier(.3,0,.1,1)(clamp((t-a)/(b-a)));
export const mono:React.CSSProperties={fontFamily:'Plex, Currency',letterSpacing:1.4,lineHeight:1.3,fontSize:22};
export const center:React.CSSProperties={alignItems:'center',justifyContent:'center',textAlign:'center'};
// Same petal, ring, point, drawing order and one-eighth turn as components/Logo.
export function Logo({age,size,color,turn=0,speed=1}:{age:number,size:number,color:string,turn?:number,speed?:number}){
 const s=age*speed;
 return <svg viewBox="-1.04 -1.04 2.08 2.08" width={size} height={size} fill="none" stroke={color} strokeWidth={.058} style={{display:'block',overflow:'visible',transform:'rotate('+turn+'deg)'}}>
 {Array.from({length:8},(_,i)=><path key={i} transform={'rotate('+i*45+')'} pathLength={1} strokeDasharray={1} strokeDashoffset={1-go(s,i*.085,i*.085+.62)} d="M0-.13C-.56-.48-.35-.87 0-1C.35-.87 .56-.48 0-.13Z"/>)}
 <g opacity={clamp((s-.7)/.4)}><circle r=".175"/><circle r=".05" fill={color} stroke="none"/></g>
 </svg>
}
export function Type({a,line,size=130,delay=.044}:{a:number,line:string,size?:number,delay?:number}){
 return <div style={{fontSize:size,lineHeight:1,letterSpacing:'-.05em',perspective:1050,whiteSpace:'nowrap'}}>
 {line.split(' ').map((word,i)=>{
   const t=a-i*delay,k=1-push(t,0,.35);
   return <React.Fragment key={i}>{i?' ':''}<span style={{color:word.startsWith('~')?gold:undefined,display:'inline-block',opacity:clamp(t/.11),transformOrigin:'50% 100%',transform:'translateY('+k*.58+'em) rotateX('+k*42+'deg)',filter:k>.05?'blur('+k*7+'px)':undefined}}>{word.replace(/^~/,'')}</span></React.Fragment>
 })}
 </div>
}
