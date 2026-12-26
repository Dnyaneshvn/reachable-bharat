import {mkdirSync, copyFileSync, existsSync, writeFileSync, readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import shots from './src/shots.json' with {type:'json'};

const dir = '.cache/public';
mkdirSync(dir, {recursive:true});
for (const font of ['anek-latin','anek-devanagari','newsreader-latin','plex-mono-500','plex-mono-500-rupee','tiro-devanagari-marathi']) {
  copyFileSync('../../apps/web/public/fonts/'+font+'.woff2',dir+'/'+font+'.woff2');
}
// Seek once per source. A grid frame then needs only the visible JPEGs, even during a speed ramp.
for (const [key,shot] of Object.entries(shots)) {
  const [asset,start,length,width] = shot;
  const src = 'footage/'+asset+'.mp4';
  const to = dir+'/'+key;
  const record = '.cache/'+key+'.json';
  if (existsSync(record) && readFileSync(record,'utf8') === JSON.stringify(shot) &&
      existsSync(to+'/'+(Math.floor(length*30)-1)+'.jpg')) continue;
  const dims = execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',src]).toString().trim().split(',').map(Number);
  if(Math.min(...dims)<1080) throw Error(src+' is below HD');
  mkdirSync(to, {recursive:true});
  console.log(key, dims);
  execFileSync('ffmpeg',['-y','-v','error','-ss',String(start),'-i',src,'-an','-vf',
    'fps=30,scale='+width+':-2:flags=lanczos','-frames:v',String(Math.floor(length*30)),
    '-start_number','0','-q:v','2',to+'/%d.jpg'],{stdio:'inherit'});
  writeFileSync(record, JSON.stringify(shot));
}
