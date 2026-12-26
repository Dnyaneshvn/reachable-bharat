import React from 'react';
import {AbsoluteFill,Composition,delayRender,continueRender,registerRoot,staticFile,useCurrentFrame,useVideoConfig} from 'remotion';
import {Clip,tiles,mono,middle,settle} from './first';
import {amber,ink,green,paper,unit,ease} from './town';
import {Print,printLayout,Stock,Rise,display,news} from './print';
import {Streets} from './streets';

const hold=delayRender('Set type');
Promise.all([['Anek','anek-latin'],['Hindi','anek-devanagari']].map(async ([face,path])=>{
  const f=new FontFace(face,'url('+staticFile(path+'.woff2')+')');
  document.fonts.add(await f.load());
})).then(()=>continueRender(hold));

function History({t}:{t:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  const stage=Math.floor((t-2)/2), age=t-2-stage*2;
  const n=stage+1, gap=10;
  const W=(w+gap)/n,H=(h+gap)/n;
  // Start each era inside one new detail. Pull out to see it join the others.
  const [col,row]=[[0,0],[1,1],[2,0],[0,3]][stage];
  const pull=1-ease((age-(stage===3?.34:.55))/.54);
  const z=1+pull*(Math.max(w/(W-gap),h/(H-gap))-1);
  const X=col*W+((W-gap)-w/z)/2, Y=row*H+((H-gap)-h/z)/2;
  const dx=Math.min(w*(z-1),Math.max(0,X*z*pull));
  const dy=Math.min(h*(z-1),Math.max(0,Y*z*pull));
  const lineLength=(wide?1:.69)*[685,520,627,848][stage];
  const lineX=w*.5+(stage===3?-lineLength*.34:lineLength*.32);
  const title=['We walked.','We called.','We clicked.','10-minute delivery.'][stage];
  return <AbsoluteFill style={{background:ink,overflow:'hidden'}}>
    <AbsoluteFill style={{transformOrigin:'0 0',transform:`translate(${-dx}px,${-dy}px) scale(${z})`}}>
      {tiles.map(([name,x,y,rate,crop,cx,cy])=>{
        const group=Math.max(x,y);
        if(group>stage)return null;
        const elapsed=t-2-2*group;
        const dt=elapsed*rate+.32*ease(elapsed/.6);
        return <div key={name} style={{position:'absolute',left:x*W,top:y*H,width:W-gap,height:H-gap,overflow:'hidden',
          filter:stage===0?'grayscale(.75) sepia(.28) contrast(1.15)':stage===1?'sepia(.25) contrast(1.13)':'contrast(1.08)'}}>
          <Clip name={name} time={dt} zoom={name==='visit'?1.12-.12*ease(elapsed/2):name==='wheel'?1.36:name==='rider'?1.36:crop} x={name==='wheel'?.398:cx} y={cy}/>
        </div>;
      })}
    </AbsoluteFill>
    <AbsoluteFill style={{background:'radial-gradient(ellipse at 50% 50%,#14110e9e, #14110e26 66%),linear-gradient(0deg,#14110e80,transparent 30%)'}}/>
    <AbsoluteFill style={{...middle,opacity:1-ease((age-1.85)/.15),transform:`scale(${1+.032*age})`}}>
      <div style={{...news,fontSize:stage===3?(wide?192:112):(wide?235:165),textShadow:'0 4px 34px #14110e61'}}>
        <Rise age={age+.08}>{title}</Rise>
      </div>
    </AbsoluteFill>
    <svg width={w} height={h} style={{position:'absolute'}}>
      <g transform={`translate(${lineX-lineLength/2} ${h/2+(wide?106:78)}) scale(${lineLength/600} 1)`}>
        <path d="M0 23 Q132 -1 371 4 T593 9 Q526 11 447 21"
          stroke={amber} strokeWidth={9} strokeLinecap="round" fill="none" pathLength={1} strokeDasharray={1}
          strokeDashoffset={1-ease((age-.20)/.44)-ease((age-1.6)/.33)}/>
      </g>
    </svg>
    <AbsoluteFill style={{background:ink,opacity:ease((age-1.81)/.19)*(stage===3?.7:.19)}}/>
  </AbsoluteFill>
}
function Demo({t}:{t:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  const intro=t<14.55;
  const phone=unit((t-14.37)*6)*(1-ease((t-15.41)/.32));
  const start=t-14.37;
  const rise=1-ease((t-12)/.49);
  const at=t<18?15.48:t<20?18:t<21.94?20:t<23.47?21.94:23.47;
  const age=t-at;
  const found=at===23.47;
  return <AbsoluteFill>
    <Streets t={t}/>
    {intro&&<AbsoluteFill style={{...middle,height:wide?'60%':'66%',color:paper,opacity:1-ease((t-14.24)/.29)}}>
      <div style={{...news,fontSize:wide?306:201,transform:`translateY(${rise*75}px) scale(${1+rise*.35})`,opacity:unit((t-12)*7)}}>reachable</div>
      <div style={{...news,fontSize:wide?78:58,letterSpacing:'-.027em'}}>
        <Rise age={t-12.25}>It calls local shops for you.</Rise>
      </div>
    </AbsoluteFill>}
    {phone>0&&<AbsoluteFill style={{opacity:phone}}>
      <Clip name="pickup" time={1.02+start*1.1} zoom={1.82} x={wide?.346-.03*ease(start):.427-.14*ease((start-.25)/.53)} y={.72-.315*ease((start-.29)/.51)}/>
      <AbsoluteFill style={{background:'linear-gradient(0deg,#14110ec9,transparent 50%)'}}/>
    </AbsoluteFill>}
    {t>=15.48&&<AbsoluteFill style={{...middle,height:wide?'40%':'45%',paddingTop:wide?'1%':'7%',...news}}>
      {at===20?<div style={{...middle,display:'flex',flexDirection:'column',...settle(age)}}>
        <div style={{...mono,color:amber,fontSize:wide?39:32}}>SPEECH RECOGNITION IN</div>
        <div style={{display:'flex',flexDirection:wide?'row':'column',alignItems:'center',gap:wide?45:14,marginTop:16}}>
          <span style={{...display,lineHeight:.91,color:amber,fontSize:wide?244:207}}>20+</span>
          <span style={{fontSize:wide?126:92,letterSpacing:'-.05em'}}>Indian languages</span>
        </div>
      </div>:<>
        <div style={{...mono,...settle(age),marginBottom:wide?32:28,fontSize:wide?30:24,color:found?green:amber}}>
          {at===15.48?'REACHABLE　/　ENGLISH':at===18?'FIRST SHOP　/　ENGLISH':found?'SHINDE TRADERS　/　HINDI':'REACHABLE　/　HINDI'}
        </div>
        {at<20?<div style={{fontSize:wide?111:80,lineHeight:1.01,letterSpacing:'-.04em'}}>
          <Rise age={age}>{at===15.48?'Hi, I’m Reachable’s AI.':'We’re sold out.'}</Rise>
          <Rise age={age-.21}>{at===15.48?'Black high-tops in size 9?':'Try Shinde Traders.'}</Rise>
        </div>:<>
          <div lang="hi" style={{fontFamily:'Hindi,Rupee',fontVariationSettings:'"wght" 550',fontSize:wide?128:103,lineHeight:1.16,letterSpacing:0,color:found?green:paper,...settle(age)}}>
            {found?'हाँ, तेरह सौ पचास में।':'नौ नंबर है?'}
          </div>
          <div style={{fontSize:wide?80:70,letterSpacing:'-.033em',...settle(age-.08)}}>
            {found?<>Yes, for <span style={{color:green}}>₹1,350.</span></>:'Do you have size 9?'}
          </div>
        </>}
      </>}
    </AbsoluteFill>}
    {t>=14.51&&<div style={{...mono,position:'absolute',bottom:'4.3%',textAlign:'center',width:'100%',fontSize:wide?23:22,letterSpacing:2,color:'#D6C9B6',textShadow:'1px 2px 6px #0b0806'}}>ILLUSTRATIVE CALLS　/　FICTIONAL SHOPS</div>}
  </AbsoluteFill>
}
function Payoff({s}:{s:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  return <AbsoluteFill>
    <Clip name="handoff" time={.52+1.42*s+.33*ease(s/.51)} x={.512+.095*ease(s/2.3)} y={.682-.03*ease(s/1.2)} zoom={wide?2.06:1.44}/>
    <AbsoluteFill style={{background:'linear-gradient(0deg,#14110efa,#14110ecd 20%, transparent 65%)'}}/>
    <div style={{position:'absolute',bottom:'9%',left:'6%',...news,fontSize:wide?141:112}}>
      <div style={{...mono,color:green,fontSize:wide?34:27,marginBottom:32}}>SHINDE TRADERS　/　SIZE 9　/　₹1,350</div>
      <Rise age={s+.04}>One trip.{wide?' ':<br/>}900 m away.</Rise>
    </div>
  </AbsoluteFill>;
}
function Close({s}:{s:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  return <AbsoluteFill style={{...middle,background:paper,color:ink}}>
    <div style={{...news,fontSize:wide?307:198,letterSpacing:'-.07em',...settle(s+.06)}}>reachable</div>
    <div style={{...news,fontSize:wide?91:68,letterSpacing:'-.03em'}}>
      <Rise age={s-.05}>Ask once. We call around.</Rise>
    </div>
    <Stock/>
  </AbsoluteFill>
}
function Second(){
  const {fps,width,height}=useVideoConfig(),t=useCurrentFrame()/fps;
  const {badgeX,badgeY}=printLayout(width,height);
  const iris=1-ease((t-11.73)/.53);
  return <AbsoluteFill style={{background:ink,color:paper,overflow:'hidden',fontFamily:'News, Rupee'}}>
    {t<2?<Print t={t}/>:t<10?<History t={t}/>:t<11.74?<Print question t={t}/>:t<25.32?<Demo t={t}/>:t<27.64?<Payoff s={t-25.32}/>:<Close s={t-27.64}/>}
    {t>=11.74&&iris>0&&<AbsoluteFill style={{clipPath:`circle(${iris*Math.max(width,height)*1.14}px at ${badgeX+103.5}px ${badgeY+103.5}px)`}}><Print t={t} question/></AbsoluteFill>}
  </AbsoluteFill>
}
function Film(){
  return <>{([['Wide',1920,1080],['Square',1080,1080],['Tall',1080,1920]] as const).map(([id,w,h])=>
    <Composition key={id} id={id} component={Second} width={w} height={h} durationInFrames={1800} fps={60}/>
  )}</>;
}
registerRoot(Film);
