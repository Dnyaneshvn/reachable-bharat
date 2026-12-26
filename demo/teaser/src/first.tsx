import React from 'react';
import {AbsoluteFill, Composition, Img, continueRender, delayRender, registerRoot, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import shots from './shots.json';
import {Town, ink, paper, amber, green, ease, unit} from './town';

const face = (name:string,file:string)=>new FontFace(name,'url('+staticFile(file+'.woff2')+')');
const fonts = [face('News','newsreader-latin'), face('Plex','plex-mono-500'),
  face('Rupee','plex-mono-500-rupee'),face('Tiro','tiro-devanagari-marathi')];
const lock=delayRender('Loading display type');
Promise.all(fonts.map(async f=>document.fonts.add(await f.load()))).then(()=>continueRender(lock));

const mono:React.CSSProperties={fontFamily:'Plex,Rupee',fontSize:28,letterSpacing:3,lineHeight:1.25};
const middle:React.CSSProperties={alignItems:'center',justifyContent:'center',textAlign:'center'};
const settle=(age:number):React.CSSProperties=>{
  const a=unit(age/.32), p=1-(1-a)**4;
  return {transform:`translateY(${(1-p)*45}px)`,opacity:unit(a*2.7)};
};
type Shot=keyof typeof shots;
function Clip({name,time,zoom=1,x=.5,y=.5}:{name:Shot,time:number,zoom?:number,x?:number,y?:number}){
  const {width,height}=useVideoConfig();
  const i=Math.min(Math.floor(Number(shots[name][2])*30)-1,Math.max(0,Math.round(time*30)));
  const scaled=zoom*16/9*height/width;
  return <Img src={staticFile(name+'/'+i+'.jpg')} style={{position:'absolute',width:scaled*100+'%',height:zoom*100+'%',
    left:Math.max(1-scaled,Math.min(0,.5-x*scaled))*100+'%',top:Math.max(1-zoom,Math.min(0,.5-y*zoom))*100+'%',
    filter:'sepia(.22) saturate(.82) brightness(.92) contrast(1.06)'}}/>;
}
function Handoff({t}:{t:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  return <>
    <Clip name="handoff" time={.58+1.08*t+.22*ease(t/.94)+.61*ease((t-1.75)/1.25)}
      x={.52+.092*ease(t/2.8)} y={.693-.049*ease(t/1.2)} zoom={(wide?1.94:1.37)+.08*ease(t/3)}/>
    <AbsoluteFill style={{background:'linear-gradient(0deg,#14110ef7 0%,#14110ede 20%,transparent 59%)'}}/>
    <div style={{position:'absolute',left:'6.5%',bottom:'9%',letterSpacing:'-.04em',fontSize:wide?113:88,lineHeight:1.1}}>
      <div style={{...mono,fontSize:wide?28:25,marginBottom:28}}>SIZE 9 SHOES　/　EXAMPLE</div>
      <span style={{color:green}}>Found it. </span>{!wide&&<br/>}
      <span style={{display:'inline-block',...settle(t-.21)}}>₹1,350, 900 m away.</span>
    </div>
  </>;
}

// Each expansion keeps the preceding group alive in the upper left.
const tiles:[Shot,number,number,number,number?,number?,number?][]=[
  ['visit',0,0,.99],
  ['receiver',1,0,.82,1.18,.45,.56],['order',0,1,.84,1.38,.488,.54],['dial',1,1,.83,1,.624],
  ['keys',2,0,.71,1.43,.71],['pack',2,1,1.07],['sort',2,2,1.24],
  ['open',0,2,1.16,1.15,.48],['search',1,2,1.02,1.32,.52],
  ['rider',3,0,1.53],['street',3,1,1.55,1.23,.46,.69],['bag',3,2,1.33],
  ['wheel',0,3,1.18],['walk',1,3,1.5,1.26,.55,.62],['scooter',2,3,.92,1.4,.49,.62],['door',3,3,1.66],
];
function Montage({t}:{t:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  const age=t-3, era=Math.min(3,Math.floor(age/2.25));
  const local=age-2.25*era;
  const n=era+1-(era?1-ease(local/.35):0);
  const sizeX=(w+10)/n, sizeY=(h+10)/n;
  const zoom=ease((t-14.19)/.77);
  const z=1+zoom*(Math.max(w/(sizeX-10),h/(sizeY-10))-1);
  const dim=ease((t-12)/.24)*(1-zoom);
  return <>
    <AbsoluteFill style={{transformOrigin:'0 0',transform:`translate(${-sizeX*zoom*z}px,${-sizeY*zoom*z}px) scale(${z})`}}>
      {tiles.map(([name,x,y,rate,crop,cx,cy])=>{
        const group=Math.max(x,y);
        if(group>era) return null;
        const dt=Math.min(12,t)-3-group*2.25;
        const time=dt*rate+.13*ease(dt/.35);
        return <div key={name} style={{position:'absolute',overflow:'hidden',left:x*sizeX,top:y*sizeY,width:sizeX-10,height:sizeY-10}}>
          <Clip name={name} time={time} zoom={crop} x={cx} y={cy}/>
        </div>;
      })}
    </AbsoluteFill>
    <AbsoluteFill style={{background:`rgba(20,17,14,${.235+.55*dim-.17*zoom})`}}/>
    {t<12&&<AbsoluteFill style={{...middle,textShadow:'0 4px 36px #14110eaa',opacity:1-ease((local-2.07)/.17)}}>
      <div style={{fontSize:wide?195:150,letterSpacing:'-.06em',lineHeight:1,...settle(local+.065)}}>
        {['Visit','Call','Online','10 minutes'][era]}
      </div>
    </AbsoluteFill>}
    {t>=12&&<AbsoluteFill style={{...middle,opacity:1-ease((t-14.04)/.32)}}>
      <div style={{fontSize:wide?98:88,letterSpacing:'-.044em',lineHeight:1.13,...settle(t-12)}}>
        What if the shop{wide?' ':<br/>}isn’t on any app?
      </div>
    </AbsoluteFill>}
    {zoom>.86&&<svg width={w} height={h} style={{position:'absolute'}}>
      {[0,.14].map((delay,i)=>{
        const p=unit((t-14.66-delay)/.37);
        return <circle key={i} cx={((sizeX-10)*.5+Math.max(0,(sizeX-10)*.5-.376*(sizeY-10)*16/9)+sizeX*(1-zoom))*z} cy={((sizeY-10)*.637+sizeY*(1-zoom))*z} r={h*(.119+p*.17)} fill="none" stroke={amber} strokeWidth={5} opacity={Math.sin(p*Math.PI)}/>;
      })}
    </svg>}
    {zoom>.94&&<AbsoluteFill style={{opacity:unit((zoom-.94)/.06),background:'radial-gradient(circle at 62% 63%,transparent 10%,#14110e55 70%)'}}/>}
  </>;
}
function Conversation({t}:{t:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  const lines=[
    [16.24,'नमस्कार, मी रीचेबलची AI असिस्टंट…','Hello, I’m Reachable’s AI assistant…','REACHABLE'],
    [18.58,'नऊ नंबरचे बूट आहेत का?','Do you have these shoes in size 9?','REACHABLE'],
    [20.32,'नाही, पण शिंदे ट्रेडर्सला विचारा.','No, but try Shinde Traders.','FIRST SHOP'],
    [23.7,'हो, आहेत.','Yes, we have them.','SHINDE TRADERS']
  ] as const;
  const index=t<18.58?0:t<20.32?1:t<23.7?2:3;
  const [at,mr,en,speaker]=lines[index];
  const age=t-at,yes=index===3;
  const transition=ease((t-16.08)/.45);
  return <>
    {t>=16&&<Town t={t}/>}
    {transition<1&&<AbsoluteFill style={{opacity:1-transition}}>
      <Clip name="pickup" time={1.11+(t-15)*.96} zoom={1.82} x={wide?.347-.032*ease(t-15):.427-.14*ease((t-15.28)/.6)} y={.732-.302*ease((t-15.28)/.6)}/>
      <AbsoluteFill style={{background:'linear-gradient(0deg,#14110eaf,transparent 45%)'}}/>
    </AbsoluteFill>}
    <div style={{position:'absolute',bottom:'5.5%',width:'100%',textAlign:'center',...mono,color:'#B9AE9C',fontSize:wide?26:23,letterSpacing:2}}>
      ILLUSTRATIVE CALLS　/　FICTIONAL SHOPS
    </div>
    {age>=0&&<AbsoluteFill style={{...middle,height:'43%',paddingTop:'3%',opacity:1-ease((t-25.8)/.2)}}>
      <div style={{...mono,marginBottom:34,color:yes?green:amber,...settle(age)}}>{speaker}</div>
      <div lang="mr" style={{fontFamily:'Tiro, News',lineHeight:1.35,fontSize:yes?120:wide?92:64, color:yes?green:paper,...settle(age)}}>
        {mr}
      </div>
      <div style={{fontSize:wide?58:48,letterSpacing:'-.025em',color:paper,lineHeight:1.2,...settle(age-.06)}}>
        {en}
        {yes&&<span style={{color:green,display:'inline-block',...settle(age-.26)}}>　₹1,350</span>}
      </div>
    </AbsoluteFill>}
    <AbsoluteFill style={{background:ink,opacity:ease((t-25.76)/.24)}}/>
  </>;
}
function End({age}:{age:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  return <AbsoluteFill style={{...middle}}>
    <div style={{fontSize:wide?234:193,lineHeight:1.1,letterSpacing:'-.065em',...settle(age)}}>reachable</div>
    <div style={{fontSize:wide?66:58,letterSpacing:'-.028em',lineHeight:1.18,...settle(age-.13)}}>
      It makes the calls for you,{wide?' ':<br/>}in the shopkeeper’s language.
    </div>
  </AbsoluteFill>
}
function Teaser(){
  const t=useCurrentFrame()/useVideoConfig().fps;
  return <AbsoluteFill style={{overflow:'hidden',fontFamily:'News, Rupee',background:ink,color:paper}}>
    {t<3?<Handoff t={t}/>:t<15?<Montage t={t}/>:t<26?<Conversation t={t}/>:<End age={t-26}/>}
  </AbsoluteFill>
}
function Film(){
  return <>{([['Wide',1920,1080],['Square',1080,1080],['Tall',1080,1920]] as const).map(([id,w,h])=>
    <Composition key={id} id={id} component={Teaser} width={w} height={h} durationInFrames={1800} fps={60}/>
  )}</>
}
export {Film, Clip, tiles, mono, middle, settle};
