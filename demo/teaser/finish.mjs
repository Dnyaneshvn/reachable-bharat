import {execFileSync} from 'node:child_process';
import {mkdirSync,existsSync} from 'node:fs';
import sharp from 'sharp';

const ffmpeg=(...args)=>execFileSync('ffmpeg',['-loglevel','error','-y',...args],{stdio:'inherit'});
const film='out/teaser-v4-draft.mp4';
mkdirSync('out',{recursive:true});
for(let n=0;n<900;n++) if(!existsSync('.cache/v4/frames/'+n+'.jpg')) throw Error('Missing frame '+n);
ffmpeg('-framerate','30','-start_number','0','-i','.cache/v4/frames/%d.jpg','-i','.cache/v4/sound.wav',
  '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
  '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-c:v','libx264','-preset','fast',
  '-crf','18','-maxrate','10M','-bufsize','15M','-c:a','aac','-b:a','192k','-ar','48000',
  '-t','30','-movflags','+faststart',film);

// Decode the review file itself. The half-second offset avoids title changes on the cut.
ffmpeg('-i',film,'-vf',"select='eq(mod(n,30),15)',scale=448:252:flags=lanczos",'-fps_mode','vfr',
  '-start_number','0','.cache/v4/shot-%02d.png');
const pad=(n)=>String(n).padStart(2,'0');
const layers=[];
for(let s=0;s<30;s++){
  const left=24+(s%5)*460,top=24+Math.floor(s/5)*294;
  layers.push({input:'.cache/v4/shot-'+pad(s)+'.png',left,top});
  const text='<svg width="448" height="34" xmlns="http://www.w3.org/2000/svg"><text x="0" y="23" fill="#B9AE9C" font-size="17" font-family="monospace">00:'+pad(s)+'.50</text></svg>';
  layers.push({input:Buffer.from(text),left,top:top+252});
}
await sharp({create:{width:2336,height:1784,channels:3,background:'#211c18'}})
  .composite(layers).png().toFile('out/contact-sheet-v4.png');
