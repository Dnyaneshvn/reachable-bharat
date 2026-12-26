import {spawnSync} from 'node:child_process';

// The montage adds one new band of tiles every 2.25 seconds.
// Mechanical transients mark the cuts, then leave space for the referral.
const cues=[
  ['room',0,30,.23],['stamp',.23,.35,.68],
  ['stamp',3,.35,.46],['pickup',3.75,.12,.23],['pickup',4.5,.12,.28],
  ['ringback',5.267,1.05,.18],['pickup',6.3,.12,.68],
  ['stamp',7.5,.35,.5],['pickup',8.25,.12,.43],['pickup',8.4375,.12,.26],['pickup',9,.12,.29],
  ['stamp',9.767,.35,.65],['pickup',10.5,.12,.36],['pickup',10.875,.12,.27],
  ['pickup',11.25,.12,.45],['pickup',11.625,.12,.26],['stamp',12,.35,.6],
  ['pickup',14.93,.12,.29],['pickup',15.77,.12,.77],['line',15.8,10,.25],
  ['pickup',16.94,.12,.4],['pickup',20.33,.12,.34],['pickup',22.13,.12,.5],
  ['pickup',23.18,.12,.48],['stamp',23.96,.35,.84],['pickup',26,.12,.55]
];
const run=(args)=>{
  const result=spawnSync('ffmpeg',['-hide_banner','-y',...args],{encoding:'utf8'});
  if(result.status) throw Error(result.stderr);
  return result.stderr;
};
const graph=cues.map(([name,at,len,level],i)=>{
  const fades=name==='line'?',afade=in:d=0.16,afade=out:st=9.6:d=0.4':
    name==='room'?',afade=out:st=28.5:d=1.5':'';
  return '['+i+']atrim=duration='+len+fades+',volume='+level+',adelay='+Math.round(at*1000)+'[s'+i+']';
}).join(';')+';'+cues.map((_,i)=>'[s'+i+']').join('')+'amix=inputs='+cues.length+':normalize=0,pan=stereo|c0=c0|c1=c0';
run([...cues.flatMap(([name])=>['-i','../edit/sfx/'+name+'.wav']),'-filter_complex',graph,'-c:a','pcm_f32le','.cache/mix.wav']);
// Apply constant gain to preserve the quiet gaps. Dynamic normalisation would
// bring the line hiss up to the same level as the ring between transients.
const meter = (path) => {
  const log=run(['-i',path,'-af','ebur128=peak=true','-f','null','-']);
  const summary=log.slice(log.lastIndexOf('Integrated loudness:'));
  console.log(summary);
  return Number(summary.match(/I:\s*(-?[.0-9]+) LUFS/)[1]);
};
let gain=4;
for (let i=0; i<5; i++){
  run(['-i','.cache/mix.wav','-af','volume='+gain+'dB,alimiter=limit=0.78:attack=4:release=65:level=false:latency=true','-ar','48000','-c:a','pcm_s24le','.cache/sound.wav']);
  const delta=-16-meter('.cache/sound.wav');
  if (Math.abs(delta)<.25) break;
  gain+=delta;
}
