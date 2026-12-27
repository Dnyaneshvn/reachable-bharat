import {bundle} from '@remotion/bundler';
import {renderFrames,selectComposition} from '@remotion/renderer';
import {globSync,existsSync,lstatSync,unlinkSync,mkdirSync,writeFileSync,readFileSync,renameSync} from 'node:fs';
import {resolve} from 'node:path';
const root='.cache/r3/',mode=process.argv[2]||'film',plate=mode==='plates';
const site=root+'site-'+mode,link=site+'/public';
if(existsSync(link)&&lstatSync(link).isSymbolicLink())unlinkSync(link);
const serveUrl=await bundle({entryPoint:resolve('src/index.tsx'),publicDir:resolve(root+'public'),outDir:resolve(site),symlinkPublicDir:true});
const base={serveUrl,chromiumOptions:{flags:{'disable-gpu':true,'disable-gpu-rasterization':true}},inputProps:{},browserExecutable:process.env.CHROME||globSync(process.env.HOME+'/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-*/chrome-headless-shell').at(-1)||null};
const composition=await selectComposition({...base,id:'Launch'});
const tl=JSON.parse(readFileSync(root+'timeline.json'));
const dir=root+(plate?'plates':mode==='proof'?'test':'frames');
mkdirSync(dir,{recursive:true});
const out=n=>dir+'/'+n+(plate?'.png':'.jpg');
let frames=Array.from({length:5184},(_,i)=>i).filter(n=>plate?n>=5160:n<564||(n>=4572&&n<5160));
if(process.argv[3])frames=process.argv[3].split(',').map(s=>Math.round(Number(s)*tl.fps));
else frames=frames.filter(n=>!existsSync(out(n)));
console.log(mode,frames.length,new Date().toISOString());
if(frames.length)await renderFrames({...base,composition,outputDir:null,frames,muted:true,concurrency:3,...(plate?{imageFormat:'png'}:{imageFormat:'jpeg',jpegQuality:96}),timeoutInMilliseconds:90000,
 onFrameBuffer:(buf,n)=>{writeFileSync(out(n)+'.part',buf);renameSync(out(n)+'.part',out(n))},
 onFrameUpdate:n=>{if(n%120===0)console.log(n,new Date().toISOString())}});
