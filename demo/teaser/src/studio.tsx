import React from 'react';
import {AbsoluteFill,Img,staticFile,useVideoConfig} from 'remotion';
import {mono} from './first';
import {Rise,news} from './print';
import {ease} from './town';

// Fly through the physical opening in the rendered part. The next scene
// is already moving behind the race as the lens comes up to the opening.
export function Studio({s,second=false}:{s:number,second?:boolean}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h,square=w===h;
  const close=ease((s-(second?1.52:1.64))/(second?.57:.39));
  const intro=1-ease(s/(second?.50:.53));
  const side=Math.min(w,h);
  const scale=wide?.94:square?.69:.99;
  const diameter=side*scale*(1+intro*(second?1.15:.115)-s*.022);
  const size=diameter*(1+8.2*close**3);
  const x=w*(.5+(1-close)*(wide?.209+(second?.225*intro:-.051*intro):0));
  const y=h*(.5+(1-close)*(wide?0:square?.166+(second?.314:0)*intro:.153+(second?.1:0)*intro));
  const opacity=1-ease((s-1.52)/.28);
  const frame=Math.max(0,Math.min(second?63:59,Math.round(s*30)));
  return <AbsoluteFill style={{overflow:'hidden',opacity:1-ease((close-.80)/.19)}}>
    <AbsoluteFill style={{background:'#fff',maskImage:'radial-gradient(circle at '+x+'px '+y+'px,transparent '+(size*.17*ease(close/.34))+'px,black '+(size*.17*ease(close/.34)+1)+'px)',opacity:1-ease((close-.46)/.23)}}/>
    <div style={{position:'absolute',left:x-side*.32,top:y+side*(square?.254:.36),width:side*.64,height:side*.08,
      background:'radial-gradient(ellipse closest-side,rgba(26,24,20,.13),transparent)',opacity:opacity*(1-intro)}}/>
    <Img src={staticFile('bearing/'+(second?1:0)+'-'+frame+'.png')} style={{position:'absolute',width:size,height:size,left:x-size/2,top:y-size/2,filter:"saturate(.66)"}}/>
    <div style={{position:'absolute',opacity,left:wide?'8%':0,top:wide?'50%':square?'5.5%':'9%',transform:wide?'translateY(-49%)':'',
      width:wide?'46%':'100%',textAlign:wide?'left':'center',...news,fontSize:wide?160:square?119:149,color:'#151515'}}>
      <div style={{...mono,fontSize:wide?39:32,letterSpacing:.1,marginBottom:wide?41:21,color:'#626262'}}>
        <Rise age={s+.25}>{second?'Sold out online':'6203 ball bearing'}</Rise>
      </div>
      <Rise age={s+.16}>{second?'Who has it':'Need this'}</Rise>
      <Rise age={s-(second?.13:.17)}>{second?'nearby?':'part today?'}</Rise>
    </div>
  </AbsoluteFill>;
}
