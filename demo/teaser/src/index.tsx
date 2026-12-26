import React from 'react';
import {AbsoluteFill,Composition,delayRender,continueRender,registerRoot,staticFile,useCurrentFrame,useVideoConfig} from 'remotion';
import {Clip,tiles,mono,middle,settle} from './first';
import {amber,ink,green,paper,unit,ease} from './town';
import {Rise,news} from './print';
import {Streets} from './night';
import {Studio} from './studio';

const hold=delayRender('Set type');
Promise.all([['Anek','anek-latin'],['Hindi','anek-devanagari']].map(async ([face,path])=>{
  const f=new FontFace(face,'url('+staticFile(path+'.woff2')+')');
  document.fonts.add(await f.load());
})).then(()=>continueRender(hold));

function History({t}:{t:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  const stage=Math.max(0,Math.floor((t-2)/2)), age=t-2-stage*2;
  const n=stage+1, gap=10;
  const W=(w+gap)/n,H=(h+gap)/n;
  // Start each era inside one new detail. Pull out to see it join the others.
  const [col,row]=[[0,0],[1,1],[2,0],[0,3]][stage];
  const pull=1-ease((age-(stage===3?.28:.55))/.54)+(stage===3?ease((age-1.63)/.37):0);
  const z=1+pull*(Math.max(w/(W-gap),h/(H-gap))-1);
  const X=col*W+((W-gap)-w/z)/2, Y=row*H+((H-gap)-h/z)/2;
  const dx=Math.min(w*(z-1),Math.max(0,X*z*pull));
  const dy=Math.min(h*(z-1),Math.max(0,Y*z*pull));
  const title=['We walked.','We called.','We clicked.','10-minute delivery.'][stage];
  return <AbsoluteFill style={{background:ink,overflow:'hidden'}}>
    <AbsoluteFill style={{transformOrigin:'0 0',transform:`translate(${-dx}px,${-dy}px) scale(${z})`}}>
      {tiles.map(([name,x,y,rate,crop,cx,cy])=>{
        const group=Math.max(x,y);
        if(group>stage)return null;
        const elapsed=t-2-2*group+(group===0?.34:0);
        const dt=elapsed*rate+.32*ease(elapsed/.6);
        return <div key={name} style={{position:'absolute',left:x*W,top:y*H,width:W-gap,height:H-gap,overflow:'hidden',
          filter:stage===0?'grayscale(.75) sepia(.28) contrast(1.15)':stage===1?'sepia(.25) contrast(1.13)':'contrast(1.08)'}}>
          <Clip name={name} time={dt} zoom={name==='order'?2.09:name==='visit'?1.12-.12*ease(elapsed/2):name==='wheel'?1.36:name==='rider'?1.36:crop} x={name==='order'?.333:name==='wheel'?.398:cx} y={cy}/>
        </div>;
      })}
    </AbsoluteFill>
    <AbsoluteFill style={{background:'radial-gradient(ellipse at 50% 50%,#0c0b0ac0,#0c0b0a61 72%)'}}/>
    <AbsoluteFill style={{...middle,opacity:1-ease((age-1.69)/.24),transform:`scale(${1+.009*age})`}}>
      <div style={{...news,color:'#fff',fontSize:stage===3?(wide?162:105):(wide?192:144)}}>
        <Rise age={age+.08}>{title}</Rise>
      </div>
    </AbsoluteFill>
    <AbsoluteFill style={{background:ink,opacity:ease((age-1.81)/.19)*(stage===3?.84:.19)}}/>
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
    {intro&&<AbsoluteFill style={{...middle,height:wide?'60%':'66%',color:'#fff',opacity:1-ease((t-14.24)/.29)}}>
      <div style={{...news,fontSize:wide?260:185,transform:`translateY(${rise*75}px) scale(${1+rise*.11})`,opacity:unit((t-12)*7)}}>reachable</div>
      <div style={{...news,fontSize:wide?70:54,letterSpacing:'-.027em'}}>
        <Rise age={t-12.25}>It calls local shops for you.</Rise>
      </div>
    </AbsoluteFill>}
    {phone>0&&<AbsoluteFill style={{opacity:phone}}>
      <Clip name="pickup" time={1.02+start*1.1} zoom={wide?2.27:1.82} x={wide?.347-.08*ease(start):.427-.14*ease((start-.25)/.53)} y={.72-.315*ease((start-.29)/.51)}/>
      <AbsoluteFill style={{background:'linear-gradient(0deg,#14110ec9,transparent 50%)'}}/>
    </AbsoluteFill>}
    {t>=15.48&&<AbsoluteFill style={{...middle,height:wide?'40%':'45%',paddingTop:wide?'2%':w===h?'2%':'7%',color:'#fff',...news}}>
      {at===20?<div style={{...middle,display:'flex',flexDirection:'column',...settle(age)}}>
        <div style={{...mono,letterSpacing:0,color:'#ddd8d2',fontSize:wide?39:33,marginBottom:wide?40:30}}>Speech recognition in</div>
        <div style={{fontSize:wide?159:96,letterSpacing:'-.05em'}}>
          <span style={{color:amber}}>20+</span>{wide?' ':<br/>}Indian languages
        </div>
      </div>:<>
        <div style={{...mono,...settle(age),marginBottom:wide?32:28,letterSpacing:0,fontSize:wide?36:30,color:found?green:amber}}>
          {at===15.48?'Reachable · English':at===18?'First shop · English':found?'Royal Traders · Hindi':'Reachable · Hindi'}
        </div>
        {at<20?<div style={{fontSize:wide?106:80,lineHeight:1.01,letterSpacing:'-.04em'}}>
          <Rise age={age}>{at===15.48?'Hi, I’m Reachable’s AI.':'We’re sold out.'}</Rise>
          <Rise age={age-.21}>{at===15.48?'Got a 6203 bearing?':'Try Royal Traders.'}</Rise>
        </div>:<>
          <div lang="hi" style={{fontFamily:'Hindi,Rupee',fontVariationSettings:'"wght" 550',fontSize:wide?119:100,lineHeight:1.16,letterSpacing:0,color:found?green:paper,...settle(age)}}>
            {found?'हाँ, तीन सौ पचास में।':'6203 बेयरिंग है?'}
          </div>
          <div style={{fontSize:wide?70:63,letterSpacing:'-.033em',...settle(age-.08)}}>
            {found?<>Yes, for <span style={{color:green}}>₹350.</span></>:'Do you have a 6203 bearing?'}
          </div>
        </>}
      </>}
    </AbsoluteFill>}
    {t>=14.51&&<div style={{...mono,position:'absolute',bottom:'4.3%',textAlign:'center',width:'100%',fontSize:wide?26:22,letterSpacing:0,color:'#D6D2CE',textShadow:'1px 2px 6px #0b0806'}}>Illustrative calls · Fictional shops</div>}
  </AbsoluteFill>
}
function Payoff({s}:{s:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  return <AbsoluteFill>
    <Clip name="handoff" time={.52+1.42*s+.33*ease(s/.51)} x={.512+.095*ease(s/2.3)} y={.682-.03*ease(s/1.2)} zoom={wide?2.06:1.44}/>
    <AbsoluteFill style={{background:'linear-gradient(0deg,#0b0b0bfd,#101010e0 24%, transparent 64%)'}}/>
    <div style={{position:'absolute',bottom:'9%',left:'6%',...news,color:'#fff',fontSize:wide?134:112}}>
      <div style={{...mono,letterSpacing:0,color:green,fontSize:wide?39:32,marginBottom:34}}>Royal Traders · 6203 bearing · ₹350</div>
      <Rise age={s+.04}>Found it.{wide?' ':<br/>}900 m away.</Rise>
    </div>
  </AbsoluteFill>;
}
function Close({s}:{s:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  return <AbsoluteFill style={{...middle,background:'#fff',color:'#151515'}}>
    <div style={{...news,fontSize:wide?260:185,letterSpacing:'-.07em',...settle(s+.06)}}>reachable</div>
    <div style={{...news,fontSize:wide?76:60,letterSpacing:'-.03em',color:'#454545'}}>
      <Rise age={s-.05}>Ask once. We call around.</Rise>
    </div>

  </AbsoluteFill>
}
function Fourth(){
  const {fps}=useVideoConfig(),t=useCurrentFrame()/fps;
  return <AbsoluteFill style={{background:ink,color:paper,overflow:'hidden',fontFamily:'News, Rupee'}}>
    {t<1.66?null:t<10?<History t={t}/>:t<11.54?null:t<25.32?<Demo t={t}/>:t<27.64?<Payoff s={t-25.32}/>:<Close s={t-27.64}/>}
    {t<2.03&&<Studio s={t}/>}
    {t>=10&&t<12.09&&<Studio second s={t-10}/>}
  </AbsoluteFill>
}
function Film(){
  return <>{([['Wide',1920,1080],['Square',1080,1080],['Tall',1080,1920]] as const).map(([id,w,h])=>
    <Composition key={id} id={id} component={Fourth} width={w} height={h} durationInFrames={1800} fps={60}/>
  )}</>;
}
registerRoot(Film);
