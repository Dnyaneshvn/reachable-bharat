import React, {useLayoutEffect,useRef} from 'react';
import {AbsoluteFill,useVideoConfig} from 'remotion';
import {ease,unit,ink,amber,paper} from './town';
import {mono} from './first';

export const display: React.CSSProperties={fontFamily:'Anek',fontVariationSettings:'"wght" 650, "wdth" 88',lineHeight:.93,letterSpacing:'-.047em'};
export const news: React.CSSProperties={fontFamily:'News,Rupee',letterSpacing:'-.057em',lineHeight:1};
export const lift=(s:number)=>{
  const p=1-(1-unit(s/.38))**4;
  return {transform:'translateY('+(1-p)*110+'%)',opacity:unit(s*9)};
};
export function Rise({age,children}:{age:number,children:React.ReactNode}){
  return <div style={{overflow:'hidden',marginBottom:'-.16em',paddingBottom:'.16em'}}><div style={lift(age)}>{children}</div></div>;
}

export function Stock(){
  const ref=useRef<HTMLCanvasElement>(null);
  useLayoutEffect(()=>{
    const ctx=ref.current!.getContext('2d')!, img=ctx.createImageData(960,960);
    let seed=841;
    for(let i=0;i<img.data.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const k=(seed>>>24);
      img.data[i]=img.data[i+1]=img.data[i+2]=k;
      img.data[i+3]=k<3?55:20;
    }
    ctx.putImageData(img,0,0);
  },[]);
  return <canvas ref={ref} width="960" height="960" style={{position:'absolute',inset:0,width:'100%',height:'100%',mixBlendMode:'multiply',pointerEvents:'none'}}/>;
}

// The eyelets, two seams, heel binding and individual sole ridges are in the
// same local coordinates so that the whole shoe can tip onto its toe.
export function Shoe({age}:{age:number}){
  const eyes=[[277,98],[286,142],[301,182],[326,219],[360,248],[401,271],[448,289],[495,302]];
  return <svg viewBox="0 0 810 510" width="100%" style={{display:'block',overflow:'visible'}}>
    <defs>
      <pattern id="canvas-weave" width="4" height="5" patternUnits="userSpaceOnUse">
        <path d="M1 0L0 1M4 1L0 5M4 4L3 5" stroke={paper} opacity=".29" strokeWidth=".8"/>
      </pattern>
      <pattern id="rib" width="5" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(24)">
        <rect width="1.8" height="10" fill={ink}/>
      </pattern>
    </defs>
    <g stroke={ink} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
      <path d="M100 139Q63 112 66 72Q76 60 86 72L110 127" fill={paper}/>
      <path d="M264 138L269 42Q279 28 313 42Q308 90 324 116C349 220 478 261 565 281L589 374L204 392Z" fill="#302b26"/>
      <path id="upper" d="M88 381C60 327 92 288 83 244L76 134Q74 108 93 105C151 112 215 76 256 61Q287 54 291 90Q302 180 382 232Q421 258 529 285C553 286 629 305 675 336L673 394L95 404Z" fill={ink}/>
      <use href="#upper" fill="url(#canvas-weave)" stroke="none"/>
      <path d="M82 139Q161 145 256 93M101 136Q99 230 123 269L119 370M78 313Q101 296 153 310L197 384M498 387Q511 334 556 296" fill="none" stroke={paper} strokeWidth="2.4" strokeDasharray="4 6"/>
      <path id="seam" d="M260 78Q249 232 453 318 Q478 325 458 383" fill="none" stroke={paper} strokeWidth="2.2" strokeDasharray="5 6"/>
      <use href="#seam" transform="translate(-9,8)"/>
      <path d="M98 121Q178 125 258 81M100 300Q116 289 170 302L215 382M412 306Q347 302 311 342Q299 357 295 388" stroke={paper} fill="none" strokeWidth="2"/>
      {[220,260].map(x=><g key={x}><circle cx={x} cy="336" r="11" fill={paper}/><circle cx={x} cy="336" r="4.5" fill={ink}/></g>)}
      {eyes.map(([x,y],i)=><g key={x}>
        <circle cx={x} cy={y} r="13" fill={paper} strokeWidth="2.5"/>
        <circle cx={x} cy={y} r="7" fill={ink}/>
        <path d={`M${x} ${y} q ${8+i} -18 ${37+i*1.4} -29`} fill="none" stroke={ink} strokeWidth="18"/>
        <path d={`M${x} ${y} q ${8+i} -18 ${37+i*1.4} -29`} fill="none" stroke={paper} strokeWidth="10"/>
      </g>)}
      <path d="M526 370Q565 282 600 301C649 315 729 304 753 365L637 387Z" fill={paper}/>
      <path d="M77 360C266 361 396 382 538 365Q604 351 679 350Q756 344 762 370L755 415Q680 457 569 459L92 452Q70 448 70 413Z" fill={paper}/>
      <path d="M75 377Q390 397 547 382L738 361M76 429L538 438Q653 437 750 403" fill="none" strokeWidth="8"/>
      <path d="M77 444Q385 450 557 451Q687 449 757 412" fill="none" strokeWidth="10"/>
      <path d="M566 373Q626 353 742 350Q771 354 759 404Q694 434 565 440Z" fill={paper}/>
      <path d="M574 379Q716 355 751 361L750 398Q699 422 575 431Z" fill="url(#rib)" strokeWidth="1"/>
      <path d="M72 383H140V424H71Z" fill={ink}/>
      <path d="M205 201Q242 231 249 272L240 304M199 194L178 204M186 267L196 293" fill="none" stroke={paper} strokeWidth="1.5" opacity=".45"/>
      <path d={`M277 98 C338 -28 477 ${50+Math.sin(age*8)*19} 379 96 S206 54 326 87 C396 104 385 ${172+Math.cos(age*9)*12} 453 153`} fill="none" strokeWidth="10"/>
      <path d={`M308 82Q382 ${-26+Math.sin(age*10)*13} 475 42T605 ${61+27*Math.cos(age*8)}`} fill="none" strokeWidth="9"/>
    </g>
  </svg>;
}
export function printLayout(w:number,h:number){
  const wide=w>h;
  const size=wide?970:w===h?750:850;
  const cx=w*(wide?.73:.53);
  const cy=h*(wide?.495:w===h?.685:.645);
  return {cx,cy,size,badgeX:cx+size*.22,badgeY:cy+size*.04};
}
export function Print({t,question=false}:{t:number,question?:boolean}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  const s=question?t-10:t, u=ease(s/.43),exit=question?0:ease((s-1.79)/.22);
  const {cx,cy,size,badgeX,badgeY}=printLayout(w,h);
  const travel=(1-u)*w*.012+exit*w*.74;
  const tilt=(question?-9:-18)+(1-u)*20+Math.sin(s*6)*2.7+exit*25;
  return <AbsoluteFill style={{background:paper,color:ink,overflow:'hidden'}}>
    <svg width={w} height={h} style={{position:'absolute'}}>
      <circle cx={cx+size*.023+travel} cy={cy} r={size*(.322+.03*u)} fill={amber}/>
      <ellipse cx={cx} cy={cy+size*.323} rx={size*(.32+.02*Math.sin(s*6))} ry={size*.013} fill={ink} opacity={.19*(1-exit)}/>
      {!question&&Array.from({length:21},(_,i)=>{
        const x=cx-size*(.04+((s*1.3+i*.31)%1)*.52), y=cy+(i-8)*size*.017;
        return <path key={i} d={`M${x} ${y}l${-Math.min(55+i%7*39,Math.max(0,x-w*(wide?.463:.025)))} 0`} stroke={ink} strokeWidth={1+i%4} opacity={.23+i%5*.1}/>;
      })}
    </svg>
    <div style={{position:'absolute',width:size,left:cx-size/2,top:cy-size*.329,transform:`translate(${travel}px,${(1-u)*(w===h?-25:-160)-20*Math.sin(s*6)}px) rotate(${tilt}deg)`}}><Shoe age={s}/></div>
    <div style={{position:'absolute',left:'6.1%',top:wide?'50%':'9%',transform:wide?'translateY(-46%)':'',fontSize:wide?187:146,...news}}>
      {question&&<div style={{...mono,color:ink,marginBottom:32,letterSpacing:5,fontSize:wide?37:34}}>SOLD OUT ONLINE</div>}
      <Rise age={s+.19}>{question?'Who has':'Shopping'}</Rise>
      {question?<Rise age={s-.12}>my size?</Rise>:<div style={{display:'flex',gap:'.2em'}}>
        <Rise age={s-.12}>got</Rise><div style={{transform:'skew(-11deg)'}}><Rise age={s-.36}>faster.</Rise></div>
      </div>}
    </div>
    {question&&<div style={{position:'absolute',left:badgeX,top:badgeY,transform:`scale(${1+.7*(1-ease((s-.49)/.16))}) rotate(-12deg)`,opacity:unit((s-.49)*30)}}>
      <div style={{borderRadius:'50%',background:paper,width:207,height:207,border:'8px double '+ink,textAlign:'center',...display,fontSize:156,paddingTop:10}}>
        <div style={{...mono,fontSize:25,letterSpacing:5,marginTop:9}}>SIZE</div>9
      </div>
    </div>}
    <Stock/>
  </AbsoluteFill>
}
