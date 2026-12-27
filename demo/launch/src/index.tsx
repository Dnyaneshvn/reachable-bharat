import React from 'react';
import {AbsoluteFill,Composition,registerRoot,useCurrentFrame,delayRender,continueRender} from 'remotion';
import {History,Tail} from './chapters';
import {ink,paper,gold,ash,mono} from './motion';
import tl from '../.cache/r3/timeline.json';
import long from '../.cache/r3/long.json';
import {staticFile} from 'remotion';
const wait=delayRender('Type');
Promise.all([['News','newsreader-latin'],['Plex','plex-mono-500'],['Currency','plex-mono-500-rupee'],['Latin','anek-latin'],['Marathi','anek-devanagari']].map(async([name,file])=>{
 const face=new FontFace(name,'url('+staticFile(file+'.woff2')+')');document.fonts.add(await face.load())
})).then(()=>continueRender(wait));
// These are subtitle plates only. No product component is rendered.
function Plate({index}:{index:number}){
 if(index===0)return <div style={{position:'absolute',top:21,left:269,width:761,height:48,display:'flex',alignItems:'center',justifyContent:'center',background:'#14110fbc',borderRadius:24,...mono,letterSpacing:0,fontSize:24,color:paper}}>The shopkeepers are simulated. The agent is real.</div>;
 const turn=long.turns[index-1];
 const restart=index===20,overlap=index===21||index===22;
 const v=overlap?long.turns[index===21?6:12]:turn;
 const text=overlap?v.line+'   /   Shop: '+long.overlaps[index-21].line:restart?'Hello…':v?.line;
 return <div style={{position:'absolute',top:762,left:0,width:1270,height:262,padding:'15px 30px 0 32px',background:'#15110f',color:paper}}>
  {v||restart?<><div style={{...mono,fontSize:21,letterSpacing:0,color:ash,marginBottom:9}}>Call {restart?'':(v.i+1)+' · '}{v?.shop?long.cast[v.i].name:'Reachable'}</div>
  <div style={{fontFamily:'Latin,Marathi,Currency',fontSize:39,letterSpacing:-.4,lineHeight:1.24,color:v?.shop?gold:paper,textWrap:'balance'}}>{restart?'नमस्कार…':v.mr}</div>
  <div style={{fontFamily:'Latin,Currency',marginTop:8,color:'#d0c5b5',fontSize:overlap?26:28,lineHeight:1.26,textWrap:'balance'}}>{text}</div>
  </>:index===23?<div style={{...mono,color:gold,fontSize:24}}>Sped up 4×</div>:null}
 </div>
}
function Launch(){
 const n=useCurrentFrame(),t=n/tl.fps;
 if(n>=5160)return <Plate index={n-5160}/>;
 return <AbsoluteFill style={{background:ink,fontFamily:'News,Currency',color:paper,overflow:'hidden'}}>
 {t<tl.intro?<History t={t}/>:<Tail t={t}/>}
 </AbsoluteFill>
}
registerRoot(()=> <Composition id="Launch" component={Launch} width={1920} height={1080} fps={tl.fps} durationInFrames={5184}/>);
