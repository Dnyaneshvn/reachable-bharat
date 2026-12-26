import {execFileSync as run,spawn} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {once} from 'node:events';
mkdirSync('.cache/v3',{recursive:true});
const dest='.cache/public/bearing';
mkdirSync(dest,{recursive:true});
run('clang++',['-O3','-std=c++17','art/bearing.cpp','-o','.cache/v3/lathe']);
run('ffmpeg',['-v','error','-y','-i','art/strip-light.png','-vf','scale=1024:512','-pix_fmt','rgb24','-f','rawvideo','.cache/v3/light.rgb']);
const test=process.argv.includes('--test');
const N=test?720:1440;
for (const [shot,end] of [[0,59],[1,63]]) {
 const source=spawn('.cache/v3/lathe',[N,shot,0,test?4:end,test?2:30],{stdio:['ignore','pipe','inherit']});
 const output=spawn('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',N+'x'+N,'-i','-','-compression_level','2','-start_number', '0',(test?'.cache/v3':dest)+'/'+shot+'-%d.png'],{stdio:['pipe','inherit','inherit']});
 source.stdout.pipe(output.stdin);
 const status=await Promise.all([once(source,'exit'),once(output,'exit')]);
 if(status.some(([code])=>code!==0))throw Error('Studio render failed');
 console.log('Shot',shot,'ready');
}
