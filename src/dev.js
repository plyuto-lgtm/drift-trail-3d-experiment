// Private test harness: reports real-GPU results to the owner's own artifact database.
// Removed from the final release.
let db=null,assets=null; const handlers={};
export const dev={on(n,f){handlers[n]=f},log:[],get db(){return db}};
const cap=(k)=>{const o=console[k].bind(console);console[k]=(...a)=>{o(...a);if(dev.log.length<200)dev.log.push(k[0]+': '+a.map(x=>x?.stack||x?.message||(typeof x==='object'?JSON.stringify(x)?.slice(0,300):String(x))).join(' ').slice(0,600))}};
['warn','error'].forEach(cap);
addEventListener('error',e=>dev.log.push('E: '+e.message+' @'+e.filename+':'+e.lineno));
addEventListener('unhandledrejection',e=>dev.log.push('R: '+(e.reason?.stack||e.reason)));
export async function shoot(canvas,q=.86,maxW=1600){let c=canvas;if(canvas.width>maxW){c=new OffscreenCanvas(maxW,Math.round(canvas.height*maxW/canvas.width));c.getContext('2d').drawImage(canvas,0,0,c.width,c.height);const b=await c.convertToBlob({type:'image/jpeg',quality:q});return upload(b)}
 return upload(await new Promise(r=>canvas.toBlob(r,'image/jpeg',q)))}
export async function upload(blob){if(!assets)return null;const r=await assets.upload(blob);return r.id}
export async function start(build){
 db=await claude.use('db');assets=await claude.use('assets');if(!db)return;
 const sess=Math.random().toString(36).slice(2,8);
 const hb=()=>db.doc('dev/hb').set({t:Date.now(),sess,build,vis:document.visibilityState,focus:document.hasFocus(),inner:[innerWidth,innerHeight],dpr:devicePixelRatio,ua:navigator.userAgent.slice(-80),ready:!!globalThis.__ready,fail:globalThis.__fail||'',fps:globalThis.__game?.fps||0,gpu:globalThis.__game?.ctx?.gpuMs||{},px:[globalThis.__game?.ctx?.w||0,globalThis.__game?.ctx?.h||0],log:dev.log.slice(-25)}).catch(()=>{});
 hb();setInterval(hb,15000);setTimeout(hb,4000);
 let last=null,first=true;
 db.doc('dev/cmd').onSnapshot(async s=>{if(!s.exists)return;const c=s.data();if(c.id===last)return;for(let i=0;i<120&&!handlers[c.name];i++)await new Promise(r=>setTimeout(r,1000));if(c.id===last)return;last=c.id;if(c.build&&c.build!==build)return;
  const prev=await db.doc('dev/res-'+c.id).get().catch(()=>null);if(prev?.exists)return;
  let out;try{out={ok:true,r:(await handlers[c.name]?.(c.args||{}))??'no result'}}catch(e){out={ok:false,e:String(e?.stack||e)}}
  await db.doc('dev/res-'+c.id).set({...JSON.parse(JSON.stringify(out)),t:Date.now(),build,log:dev.log.slice(-25)});
 });
}
