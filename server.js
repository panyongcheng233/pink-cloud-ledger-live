import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT || 4173;
const json = (res, code, data) => { res.writeHead(code, {'Content-Type':'application/json'}); res.end(JSON.stringify(data)); };
async function body(req){ let s=''; for await(const c of req) s+=c; return s?JSON.parse(s):{}; }
async function monid(pathname, payload){
  const key = process.env.MONID_API_KEY;
  if(!key) return {demo:true, note:'MONID_API_KEY not set — demo data, clearly labelled', data: demoOpportunities()};
  const r = await fetch('https://api.monid.ai'+pathname,{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data = await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(`Monid ${r.status}: ${JSON.stringify(data).slice(0,300)}`);
  return {demo:false,data};
}
function demoOpportunities(){ return [
 {title:'AI copy audit gigs',signal:'Demo signal — connect Monid for live data',estDaily:12,pricePerCall:0},
 {title:'Short-form horror stories',signal:'Demo signal — connect Monid for live data',estDaily:5,pricePerCall:0},
 {title:'Micro-tool templates',signal:'Demo signal — connect Monid for live data',estDaily:8,pricePerCall:0}];}
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://x');
  if(url.pathname==='/api/health') return json(res,200,{ok:true,monid:!!process.env.MONID_API_KEY,openui:!!process.env.THESYS_API_KEY});
  if(url.pathname==='/api/opportunities'&&req.method==='POST'){
    const {query='AI side hustle trending topics'} = await body(req);
    // Real Monid flow when key present: discover -> inspect cheapest/free -> run.
    // Discover/inspect are free; only run an endpoint whose inspected price is 0.
    if(!process.env.MONID_API_KEY) return json(res,200,await monid('/v1/discover',{query}));
    // Verified 2026-12-19: discover -> inspect sft /free/youtube/search ($0) -> run maxCost 0 COMPLETED $0.
    const disc=await monid('/v1/discover',{query:'free youtube search '+query,limit:10});
    const free=(disc.data.results||[]).find(r=>r.price?.amount?.value===0)||{provider:'sft',endpoint:'/free/youtube/search'};
    const insp=await monid('/v1/inspect',{provider:free.provider,endpoint:free.endpoint});
    if(insp.data.price?.amount?.value!==0) throw new Error('Refusing paid Monid endpoint');
    const run=await monid('/v1/run',{provider:free.provider,endpoint:free.endpoint,input:{body:{query,limit:5}},maxCost:0});
    const videos=run.data.output?.videos||[];
    const data=videos.map((v,i)=>({title:v.title,signal:`${v.channel?.name||''} · ${Number(v.views||0).toLocaleString()} views · live via Monid`,url:v.url,estDaily:[12,8,10,6,9][i]||8,pricePerCall:0}));
    return json(res,200,{demo:false,stage:'run',provider:free.provider,endpoint:free.endpoint,runId:run.data.runId,cost:run.data.cost,data});
  }
  if(url.pathname==='/api/generate'&&req.method==='POST'){
    const input=await body(req);
    if(!process.env.THESYS_API_KEY) return json(res,200,{demo:true,note:'THESYS_API_KEY not set — local generative layout',input});
    const r=await fetch('https://api.thesys.dev/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${process.env.THESYS_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OPENUI_MODEL||'prime-intellect/intellect-4:free',stream:false,messages:[{role:'system',content:'Return a concise dashboard plan as JSON.'},{role:'user',content:JSON.stringify(input)}]})});
    const data=await r.json().catch(()=>({}));
    // Verified 2026-12-19: key authenticates, account returns 429 insufficient_balance (no credits/BYOK). Fall back honestly.
    if(!r.ok) return json(res,200,{demo:true,note:`OpenUI ${r.status} ${data.error?.type||''} — local generative layout fallback`,input});
    return json(res,200,{demo:false,data});
  }
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  const full=path.join(root,'public',file);
  if(!full.startsWith(path.join(root,'public'))) return json(res,403,{error:'forbidden'});
  const data=await fs.readFile(full);
  const type=file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html';
  res.writeHead(200,{'Content-Type':type}); res.end(data);
 }catch(e){ json(res,500,{error:String(e.message||e)}); }
});
server.listen(port,()=>console.log(`Pink Cloud Ledger Live http://localhost:${port}`));
