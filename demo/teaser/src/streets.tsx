import React,{useLayoutEffect,useRef} from 'react';
import {AbsoluteFill,useVideoConfig} from 'remotion';
import {amber,green,paper,ink,Rosette,unit,ease} from './town';

type XY=[number,number];
type Project=(x:number,y:number,z?:number)=>XY;
const mix=(a:number,b:number,u:number)=>a+(b-a)*u;
const approach=(t:number,a:number,b:number)=>ease((t-a)/(b-a));
function world(){
  let seed=949;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const list=[];
  for(let row=-14;row<=8;row++){
    for(let col=-9;col<=10;col++){
      const bx=col*226, by=row*154;
      const gapX=col%3===0?34:16;
      for(let i=0;i<4;i++)for(let j=0;j<2;j++){
        if(rand()<.10)continue;
        const x=bx+gapX+i*46+rand()*3,y=by+19+j*62+rand()*6;
        const dx=30+rand()*14, dy=39+rand()*20;
        const tall=Math.floor(1+rand()**2*3);
        const z=10+13*tall;
        const lit=Math.floor(rand()*32);
        list.push({x,y,dx,dy,z,lit,tall,roof:Math.floor(rand()*5),tank:rand()>.65});
      }
    }
  }
  return list;
}
const blocks=world();

// Rotate the ground plane under a pitched pinhole camera. The beams and the
// shop signs use the same world coordinates as the roofs throughout the move.
function lens(t:number,w:number,h:number):Project{
  const flight=approach(t,12,14.6),relay=approach(t,18.6,21.94),settle=approach(t,22.7,25.8);
  const cameraX=-100+735*relay+settle*118+20*(t-16);
  const angle=-.33+.58*approach(t,12,20)-.56*relay+.20*settle;
  const pitch=.51+.25*flight+.13*relay-.25*settle;
  const d=1850-540*flight-175*relay-185*settle;
  const f=Math.min(w*1.03,h*1.79);
  const c=Math.cos(angle),s=Math.sin(angle),a=Math.cos(pitch),b=Math.sin(pitch);
  return (X,Y,Z=0)=>{
    const x=(X-cameraX)*c-(Y-15)*s, y=(X-cameraX)*s+(Y-15)*c;
    const k=f/Math.max(50,d-y*a-Z*b);
    return [w*.50+x*k,h*(.755-.055*relay)+k*(y*b-Z*a)];
  };
}

function draw(ctx:CanvasRenderingContext2D,p:Project,w:number,h:number,t:number){
  ctx.fillStyle=ink;ctx.fillRect(0,0,w,h);
  function poly(pts:XY[],fill:string,outline?:string){
    ctx.beginPath();ctx.moveTo(...pts[0]);
    for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);
    ctx.closePath();ctx.fillStyle=fill;ctx.fill();
    if(outline){ctx.strokeStyle=outline;ctx.lineWidth=1;ctx.stroke()}
  }
  function path(a:XY,b:XY,col:string,width:number){
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);
    ctx.lineWidth=width;ctx.strokeStyle=col;ctx.stroke();
  }
  function pool([x,y]:XY,r:number,color:string){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,'transparent');
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  for(let i=-12;i<=10;i++){
    for(const across of [true,false]){
      const axis=across?154*i+5:226*i+9;
      const pos=(k:number,o=0)=>across?p(k,axis+o):p(axis+o,k);
      path(pos(-2210),pos(2200),'#34291e',across?10:6);
      for(const offset of [-7,7])path(pos(-2210,offset),pos(2200,offset),'#745436',.9);
      path(pos(-2210),pos(2200),'#ae764229',3);
      for(let j=-14;j<9;j++){
        const at=pos(j*153+((t*65+23*i+62*j)%153),2);
        if(at[1]>h*.37 && at[0]>0 && at[0]<w && at[1]<h) {
          pool(at,9,'#ffb2508c');ctx.fillStyle='#f8c88b';ctx.fillRect(...at,2,1.6);
        }
      }
    }
  }
  const roofs=['#3e3125','#302921','#352c25','#241f1c','#4a3b2d'];
  const visible=blocks.map(b=>({b,at:p(b.x,b.y)})).filter(({at:[x,y]})=>x>-200&&x<w+200&&y>0&&y<h+320);
  visible.sort((a,b)=>a.at[1]-b.at[1]);
  for(const {b,at} of visible){
    const {x,y,dx,dy,z,tall,lit,tank,roof}=b;
    const X=x+dx,Y=y+dy;
    const a=p(x,y,z),m=p(X,y,z),q=p(X,Y,z),r=p(x,Y,z);
    const left=a[0]>r[0];
    const near=at[1]>h*.4;
    poly(left?[at,a,r,p(x,Y)]:[p(X,y),m,q,p(X,Y)],left?'#191614':'#211b17');
    poly([p(x,Y),r,q,p(X,Y)],lit%3===0?'#302219':'#211b17');
    if(near) {
      for(let i=0;i<tall;i++){
        for(let j=0;j<3;j++){
          const u=x+dx*(.10+j*.302),v=z-8-13*i;
          const bright=(lit>>((j+i)%5))&1;
          poly([p(u,Y,v),p(u+dx*.16,Y,v),p(u+dx*.16,Y,v-6),p(u,Y,v-6)],bright?(lit%7===0?'#ffca80':'#865632'):'#14110e');
        }
      }
      if(lit%4===1) {
        const site=p(x+8,Y,10);
        path(site,p(X-8,Y,10),'#ffcf84',2.6);pool(site,33,'#ff972659');
      }
    }
    poly([a,m,q,r],roofs[roof],near?'#584836':undefined);
    if(near){
      path(r,q,'#896344',1.2);
      poly([p(x+5,y+5,z+2),p(X-6,y+5,z+2),p(X-6,Y-5,z+2),p(x+5,Y-5,z+2)],'#17141059');
      if(tank){
        const [u,v]=p(x+12,y+14,z+5);
        ctx.fillStyle='#161311';ctx.fillRect(u-5,v,10,6);
        ctx.beginPath();ctx.ellipse(u,v,5,3.8,0,0,Math.PI*2);ctx.fillStyle='#665340';ctx.fill();
      }
    }
  }
  const fade=ctx.createLinearGradient(0,0,0,h);
  for(const [stop,col] of [[0,ink],[.22,'#14110ef9'],[.36,'#14110ed2'],[.54,'#14110e61'],[.77,'#14110e1c'],[1,'#14110eab']] as const) fade.addColorStop(stop,col);
  ctx.fillStyle=fade;ctx.fillRect(0,0,w,h);
  const vignette=ctx.createRadialGradient(w/2,h*.63,w*.19,w/2,h*.63,w*.66);
  vignette.addColorStop(0,'transparent');vignette.addColorStop(1,'#100e0ae3');
  ctx.fillStyle=vignette;ctx.fillRect(0,0,w,h);
}
function beam(a:XY,b:XY,k:number,high:number,shade:number){
  const [sx,sy]=a,[ex,ey]=b;
  const control:XY=[mix(sx,ex,.47),Math.min(sy,ey)-high];
  const d='M'+a+' Q'+control+' '+b;
  const dot=a.map((x,i)=>mix(mix(x,control[i],k),mix(control[i],b[i],k),k));
  return <g opacity={k?shade:0}>
    {[46,24,12,6,2].map((s,i)=><path key={s} d={d} fill="none" stroke={s===2?'#fff5cb':amber}
      pathLength={1} strokeDasharray={1} strokeDashoffset={1-k} strokeLinecap="round"
      strokeWidth={s} opacity={[.045,.09,.22,.9,1][i]}/>)}
    <circle cx={dot[0]} cy={dot[1]} r={12} fill="#fff1be"/><circle cx={dot[0]} cy={dot[1]} r={60} fill="url(#sodium)"/>
  </g>
}
export function Streets({t}:{t:number}){
  const {width:w,height:h}=useVideoConfig(),wide=w>h;
  const canvas=useRef<HTMLCanvasElement>(null);
  const p=lens(t,w,h);
  useLayoutEffect(()=>{draw(canvas.current!.getContext('2d')!,p,w,h,t)},[t,w,h]);
  const buyer=p(-419,4,25),shop=p(225,4,14),next=p(910,32,12);
  const first=approach(t,14.95,16.5),referral=approach(t,18.84,21.93),no=approach(t,18,18.5),yes=approach(t,23.44,23.74);
  function sign(point:XY,i:number,progress:number,label:string){
    const [x,y]=point,r=(i===2?82:66)*(wide?1:.84);
    const color=i===1&&no>.6?'#b9ae9c':i===2&&yes>.5?'#7fc48a':amber;
    const a=unit((progress-.68)/.32),pulse=(t*1.47)%1;
    const cy=y-r*1.1;
    const dim=i===1?(1-.42*no)*unit((x-115)/120):1;
    return <g key={i} opacity={dim*a}>
      {i===2&&yes>0&&<circle cx={x} cy={cy} r={r*(1.45+1.4*approach(t,23.45,24.34))} stroke={green} fill="none" strokeWidth={3} opacity={1-approach(t,23.45,24.34)}/>}
      <ellipse cx={x} cy={y} rx={r*2.1} ry={r*.8} fill={color==='#7fc48a'?'url(#leaf)':'url(#sodium)'}/>
      <circle cx={x} cy={cy} r={r*1.42} fill={ink} stroke={color} strokeWidth="2"/>
      {color===amber&&<circle cx={x} cy={cy} r={r*(1.42+.9*pulse)} fill="none" stroke={amber} strokeWidth="3" opacity={1-pulse}/>}
      <Rosette at={[x,cy]} p={a} color={color} r={r} star={i===2}/>
      <text x={x} y={y+72} fontFamily="Plex" textAnchor="middle" stroke={ink} strokeWidth={7} paintOrder="stroke" fill={paper} fontSize={wide?30:23} letterSpacing={2}>{label}</text>
    </g>
  }
  const top:XY=[shop[0],shop[1]-73],end:XY=[next[0],next[1]-90];
  const launch=approach(t,12.08,13.9);
  return <AbsoluteFill>
    <canvas ref={canvas} width={w} height={h} style={{position:'absolute'}}/>
    <svg width={w} height={h} style={{position:'absolute',overflow:'hidden'}}>
      <defs>{['sodium','leaf'].map((id,i)=><radialGradient key={id} id={id}>
        <stop stopColor={i?green:amber}/><stop offset="1" stopColor={i?green:amber} stopOpacity="0"/>
      </radialGradient>)}</defs>
      {t<15&&beam([-.1*w,.88*h],[1.12*w,.68*h],launch,h*.22,1-approach(t,13.9,14.55))}
      {t>=14.9&&<>
        {beam(buyer,top,first,h*.32,1-no*.7)}
        {beam(top,end,referral,h*.36,1-.25*yes)}
        <g opacity={unit((t-14.95)*3)*unit((buyer[0]-60)/90)}>
          <circle cx={buyer[0]} cy={buyer[1]} r={32} fill={ink} stroke={amber} strokeWidth={3}/>
          <circle cx={buyer[0]} cy={buyer[1]} r={13} fill={paper}/>
          <text x={buyer[0]} y={buyer[1]+82} fontFamily="Plex" fontSize={29} fill={paper} textAnchor="middle" stroke={ink} strokeWidth="6" paintOrder="stroke">YOU</text>
        </g>
        {sign(shop,1,first,'FIRST SHOP')}
        {sign(next,2,referral,'SHINDE TRADERS')}
      </>}
    </svg>
  </AbsoluteFill>
}
