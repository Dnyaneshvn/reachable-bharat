import {bundle} from '@remotion/bundler';
import {renderFrames, selectComposition} from '@remotion/renderer';
import {resolve} from 'node:path';
import {globSync,mkdirSync,writeFileSync,existsSync,lstatSync,unlinkSync} from 'node:fs';

const stills=process.argv.includes('--proof');
const link='.cache/render-site/public';
if (existsSync(link) && lstatSync(link).isSymbolicLink()) unlinkSync(link);
const serveUrl=await bundle({entryPoint:resolve('src/index.tsx'),publicDir:resolve('.cache/public'),
  outDir:resolve('.cache/render-site'),symlinkPublicDir:true});
const base={serveUrl,chromiumOptions:{flags:{"disable-gpu":true,"disable-gpu-rasterization":true,"window-size":"1920,1920"}},inputProps:{},browserExecutable:process.env.CHROME || globSync(process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-*/chrome-headless-shell').at(-1) || null};
const id=process.argv.includes('--tall')?'Tall':process.argv.includes('--square')?'Square':'Wide';
const template=await selectComposition({...base,id});
const folder=stills?'.cache/v4/proof'+id:'.cache/v4/frames';
mkdirSync(folder,{recursive:true});
const selection=process.argv.find(arg=>arg.startsWith('--frames='))?.slice(9).split(',').flatMap(span=>{
  const [start,end=start]=span.split('-').map(Number);
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>=900)throw Error('Invalid range '+span);
  return Array.from({length:end-start+1},(_,i)=>start+i);
});
const frames=[0,24,58,93,133,163,193,218,251,286,320,352,376,411,447,474,509,559,587,621,646,671,676,713,744,784,851];
await renderFrames({...base,composition:{...template,fps:30,durationInFrames:900},scale:stills?2/3:1,muted:true,
  frames:stills?frames:selection,
  frameRange:!stills&&process.argv.includes('--town')?[353,759]:undefined,outputDir:null,concurrency:3,imageFormat:'jpeg',jpegQuality:94,
  onFrameBuffer:(bytes,n)=>writeFileSync(folder+'/'+n+'.jpg',bytes),
  onStart:()=>console.log('Rendering',id,folder),onFrameUpdate:(n)=>{if(n%90===0) console.log(n)}});
