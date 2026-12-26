import {spawnSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';

mkdirSync('.cache/v4',{recursive:true});
const run=(args)=>{
  const r=spawnSync('ffmpeg',['-hide_banner','-nostats','-y',...args],{encoding:'utf8'});
  if(r.status) throw Error(r.stderr);
  return r.stderr;
};
// Time on the picture, source, in-point, length, gain (dB), rate, stereo
// balance, end fade. Only the isolated effects in the second half of scenes
// are used. The source sound of every stock shot stays muted.
const cues=[
  [0, 'score',0,30,0,1,0,.60],
  [0, 'room',0,30,-5,1,0,1.3],
  [.28,'signal',0,1.7,-2.4,1.02,.04,.12],
  [.47,'stamp',0,.28,-10,1.31],
  [1.78,'signal',4.47,.98,8,1.75,.12,.2],
  [1.92,'walk',.48,2.35,20,1.04,-.05,.18],
  [4,'ringback',0,1.02,-6.8],
  [5.05,'pickup',0,.12,-1],
  [5.14,'signal',.75,1.12,3,1.34,-.13,.12],
  [6,'scenes',6.01,1.41,4,1.13,-.12,.085],
  [7.18,'scenes',7.7,1.26,7,1.44,.06,.15],
  [7.58,'scenes',10.12,3.6,0,1.47,.09,.25],
  [8.60,'pickup',0,.12,-2,1.1],
  [9.98,'stamp',0,.34,-5,.91],
  [10.5,'stamp',0,.32,1,1.15],
  [10.93,'signal',1.99,2.29,1.7,.84,0,.36],
  [12.43,'signal',4.46,1.55,7,.88,.18,.22],
  [14.41,'line',0,10.9,-2,1,0,.3],
  [15.13,'pickup',0,.12,1.5],
  [15.52,'signal',4.46,1.6,6,1.11,.18,.2],
  [16.42,'signal',7,1.6,-2,1.18,.18,.3],
  [18,'pickup',0,.12,0,.76],
  [18.88,'signal',4.45,1.48,6,.78,-.10,.36],
  [19.89,'signal',.44,1.12,-.8,1.22,-.05,.13],
  [20.09,'stamp',0,.34,-3,1.05],
  [21.91,'pickup',0,.12,1,1.1,.12],
  [23.47,'scenes',15.17,1.79,-1,.90,.06,.25],
  [23.56,'stamp',0,.33,-1,1.06],
  [25.32,'scenes',14.02,1.15,7,.77,-.1,.15],
  [27.64,'signal',6.94,2.97,-1,1,0,.55],
];
const graph=cues.map(([at,name,start,dur,db,speed=1,pan=0,tail=.018],i)=>{
  const level=name==='score'
    ? "volume='if(lt(t,11),1.38,if(lt(t,15),0.86,if(lt(t,22),0.83,0.69)))':eval=frame"
    : 'volume='+db+'dB';
  return '['+i+']atrim=start='+start+':duration='+dur+',asetpts=PTS-STARTPTS,aformat=channel_layouts=stereo,'+
    'afade=t=in:d=0.003,afade=t=out:st='+Math.max(.005,dur-tail)+':d='+tail+
    ',asetrate='+Math.round(48000*speed)+',aresample=48000,'+level+
    ',pan=stereo|c0='+(1-Math.max(0,pan))+'*c0|c1='+(1+Math.min(0,pan))+'*c1,adelay='+Math.round(1000*at)+':all=1[s'+i+']';
}).join(';')+';'+cues.map((_,i)=>'[s'+i+']').join('')+'amix=inputs='+cues.length+':normalize=0,atrim=duration=30';
const source=(s)=>['stamp','pickup','room','line','ringback'].includes(s)?'../edit/sfx/':'sound/';
const premix='.cache/v4/premix.wav',master='.cache/v4/sound.wav';
run([...cues.flatMap(([,s])=>['-i',source(s)+s+'.wav']),'-filter_complex',graph,'-c:a','pcm_f32le',premix]);
let gain=0;
for(let i=0;i<4;i++){
  run(['-i',premix,'-af','volume='+gain+'dB,alimiter=limit=.77:attack=5:release=78:level=false:latency=true','-c:a','pcm_s24le',master]);
  const log=run(['-i',master,'-af','ebur128=peak=true','-f','null','-']);
  const summary=log.slice(log.lastIndexOf('Integrated loudness:'));
  console.log(summary.slice(0,263));
  const delta=-16-Number(summary.match(/I:\s*(-?[.0-9]+) LUFS/)[1]);
  if(Math.abs(delta)<.17) break;
  gain+=delta;
}
