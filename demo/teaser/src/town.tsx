import React, {useLayoutEffect, useRef} from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';

export const ink='#14110E', paper='#ECE4D6', amber='#F2A33A', green='#7FC48A';
export const unit=(x:number)=>Math.max(0,Math.min(1,x));
export function ease(x:number){const v=unit(x); return v*v*(3-2*v)}
type Point = [number,number];

// A fictional town. Cut a street plan into wards, blocks and narrow shop plots.
// Bake the static drawing once per render tab, so the camera can move independently.
function drawTown(canvas: HTMLCanvasElement){
  const c=canvas.getContext('2d')!;
  const W=canvas.width,H=canvas.height;
  let seed=19462;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  c.fillStyle=ink;c.fillRect(0,0,W,H);
  function glow(x:number,y:number,r:number,a:number){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'rgba(255,169,74,'+a+')');g.addColorStop(1,'rgba(235,137,43,0)');
    c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
  }
  function line(p:Path2D,w:number,color:string){
    c.lineWidth=w;c.strokeStyle=color;c.stroke(p);
  }
  c.translate(W/2,H*.62);c.scale(1,.82);c.rotate(-.25);
  function plot(x:number,y:number,w:number,h:number,depth:number){
    if (w>118 || h>92){
      const split=.34+rand()*.32;
      const gap=depth<2?11:5;
      if(w>h*1.18) {
        plot(x,y,w*split-gap/2,h,depth+1);
        plot(x+w*split+gap/2,y,w*(1-split)-gap/2,h,depth+1);
      } else {
        plot(x,y,w,h*split-gap/2,depth+1);
        plot(x,y+h*split+gap/2,w,h*(1-split)-gap/2,depth+1);
      }
      return;
    }
    if(rand()<.088) return;
    const n=Math.ceil(w/(11+rand()*18)),m=Math.ceil(h/(15+rand()*24));
    const road=new Path2D();road.rect(x-2,y-2,w+4,h+4);
    line(road,1,rand()<.18?'#594536':'#3a3026');
    for(let i=0;i<n;i++) for(let j=0;j<m;j++){
      if (rand()<.13) continue;
      const X=x+i*w/n, Y=y+j*h/m, a=w/n-2-rand()*3, b=h/m-2-rand()*4;
      c.fillStyle='#0f0d0c';c.fillRect(X+1,Y+3,a,b);
      c.fillStyle=['#241f1b','#28201a','#34291f','#201c18','#302820'][Math.floor(rand()*5)];
      c.fillRect(X,Y,a,b);
      c.fillStyle='#524435';c.fillRect(X,Y,a,.82);
      if(rand()<.25){c.fillStyle='#191511';c.fillRect(X+2,Y+2,a*.45,b*.42)}
      if(rand()<.1) {
        glow(X,Y,12,.24);
        c.fillStyle=rand()<.4?'#deb27b':'#90643b';c.fillRect(X,Y,2+rand()*3,1.6);
      }
    }
  }
  for(let x=-2000;x<1750;x+=468) for(let y=-2200;y<1800;y+=332){
    c.save();c.translate(x,y);c.rotate(.025*Math.sin(x*.02+y*.01));
    plot(0,0,450,315,0);c.restore();
  }
  // A river, two bridges and the arterial roads through the old centre.
  const river=new Path2D('M-1680 990 C-840 848 -1220 90 -585 188 S 50 575 495 196 S 990 -510 1640 -76');
  line(river,117,'#493624');line(river,112,'#201913');line(river,98,'#392a1d');line(river,96,'#110f0e');
  for(let i=0;i<8;i++){
    c.save();c.translate(0,(i-4)*9);line(river,.9,'#211b15');c.restore();
  }
  const roads=[
    'M-1460 -400 Q-950 -40 -625 -95 T-96 -34 L154 -32 Q615 -196 1200 -48',
    'M-760 -1080 L-566 -540 Q-510 -373 -565 120 L-618 548 L-515 1300',
    'M-130 1140 L22 434 Q30 360 -52 225 L-96 -34 L119 -610 L203 -1200',
    'M150 -32 Q308 67 559 47 L1215 418',
    'M-1273 543 L-618 548 L22 434 L639 668 L1358 759',
    'M560 47 L465 -510 L618 -1130'
  ];
  for(const d of roads){
    const path=new Path2D(d);
    line(path,21,'#17130f');line(path,15,'#745234');line(path,13,'#251d16');
    line(path,1.3,'#8a5c32');
    c.setLineDash([2,32]);line(path,3,'#f2bd79');c.setLineDash([]);
  }
  for(let i=0;i<210;i++){
    const x=(rand()-.5)*2350,y=(rand()-.5)*1580;
    glow(x,y,30+rand()*85,rand()*.08);
  }
}
export function Rosette({at,r,p,color,star=false}:{at:Point,r:number,p:number,color:string,star?:boolean}){
  const petal=star?'M0 -9 Q-9 -31 -16 -39 Q-3 -42 0 -64 Q4 -42 16 -39 Q10 -31 0 -9':
    'M0 -10 C-36 -46 -5 -50 0 -65 C6 -50 36 -46 0 -10';
  return <g transform={`translate(${at}) scale(${r/65})`} stroke={color} fill="none" strokeWidth={2.4} strokeLinecap="round">
    <circle r={73} strokeWidth={.8} opacity={p*.7}/>
    {Array.from({length:8},(_,i)=><g key={i} transform={`rotate(${45*i})`}>
      <path d={petal} pathLength={1} strokeDasharray={1} strokeDashoffset={1-unit(p*1.4-i*.05)}/>
      <path transform="rotate(22.5)" d="M0 -19 Q-15 -38 0 -56 Q15 -38 0 -19" strokeWidth={1.45} opacity={p}/>
      <circle cy={-42} r={2} opacity={p}/>
    </g>)}
    <circle r={10}/><circle r={3}/>
  </g>
}
function Thread({a,b,progress,dim,up}:{a:Point,b:Point,progress:number,dim:number,up:number}){
  const p=unit(progress), x=(a[0]+b[0])/2,y=Math.min(a[1],b[1])-up;
  const d=`M${a} Q${x} ${y} ${b}`;
  const at=(u:number,v:number,w:number)=>(1-p)**2*u+2*p*(1-p)*v+p*p*w;
  return <g opacity={dim}>
    {[22,8,3].map((s,i)=><path key={s} d={d} pathLength={1} strokeDasharray={1} strokeDashoffset={1-p}
       fill="none" stroke={amber} opacity={[.055,.21,1][i]} strokeWidth={s} strokeLinecap="round"/>)}
    {p>0 && p<1 && <circle cx={at(a[0],x,b[0])} cy={at(a[1],y,b[1])} r={6} fill="#ffe5af"/>}
  </g>
}
export function Town({t}:{t:number}){
  const {width:w,height:h}=useVideoConfig(),portrait=h>w,wide=w>h;
  const canvas=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{drawTown(canvas.current!)},[]);
  const from:Point=[w*.17,h*.715],first:Point=[w*.48,h*.63],second:Point=[w*.81,h*.69];
  const lead=ease((t-20.85)/1.25),call=ease((t-22.15)/1.05),found=ease((t-23.7)/.3);
  const start=ease((t-16.05)/.87), no=ease((t-20.25)/.6);
  const scale=1.12-.12*ease((t-16)/1.65)+.065*call;
  const shift=w*(.095*(1-start)-.055*call);
  const r=wide?78:61;
  const label=(a:Point,text:string,dy:number,col=paper)=><text x={a[0]} y={a[1]+dy} fill={col} stroke={ink}
    strokeWidth={7} paintOrder="stroke" textAnchor="middle" fontFamily="Plex" fontSize={wide?29:25} letterSpacing="2">{text}</text>;
  return <AbsoluteFill style={{background:ink,transform:`translateX(${shift}px) scale(${scale})`,transformOrigin:'50% 65%'}}>
    <canvas ref={canvas} width={Math.ceil(w*1.35)} height={Math.ceil(h*1.25)} style={{position:'absolute',left:'-17.5%',top:'-12.5%'}}/>
    <AbsoluteFill style={{left:'-12%',width:'124%',background:'linear-gradient(#14110efc 3%,#14110eea 28%,#14110eb0 40%,#14110e15 61%,#14110e15 77%,#14110ed9 99%),radial-gradient(ellipse at 50% 60%,transparent 31%,#14110e88)'}}/>
    <svg width={w} height={h} style={{position:'absolute'}}>
      <defs>{[amber,green].map((col,i)=><radialGradient id={'pool'+i} key={col}>
        <stop stopColor={col} stopOpacity={.34}/><stop offset="1" stopColor={col} stopOpacity="0"/>
      </radialGradient>)}</defs>
      <Thread a={from} b={first} progress={start} dim={1-no*.65} up={portrait?165:162}/>
      <Thread a={first} b={second} progress={lead} dim={.5} up={portrait?142:118}/>
      <Thread a={from} b={second} progress={call} dim={1} up={portrait?552:435}/>
      {[first,second].map(([x,y],i)=>{
        const p=i?lead:start;
        const pulse=(t*1.15)%1;
        const color=i?(found>.4?green:amber):(no>.65?'#B9AE9C':amber);
        return <g key={i} opacity={p*(i?1:1-.38*no)}>
          <circle cx={x} cy={y} r={r*2.75} fill={'url(#pool'+(i&&found>.4?1:0)+')'}/>
          <circle cx={x} cy={y} r={r*1.24} fill={ink} stroke={color} strokeWidth={1.4}/>
          {((!i&&t<17.5)||(i&&call>0&&t<24.6))&&<circle cx={x} cy={y} r={r*(1.24+pulse*.88)} stroke={color} strokeWidth={2.7} fill="none" opacity={1-pulse}/>}
          <Rosette at={[x,y]} p={unit((p-.45)*2)} r={r} color={color} star={!!i}/>
          {label([x,y],i?'SHINDE TRADERS':'FIRST SHOP',r*1.89,color)}
        </g>
      })}
      <circle cx={from[0]} cy={from[1]} r={23} stroke={amber} fill={ink} strokeWidth={2.5}/>
      <circle cx={from[0]} cy={from[1]} r={10} fill={amber}/>
      {label(from,'YOU',70)}
    </svg>
  </AbsoluteFill>
}
