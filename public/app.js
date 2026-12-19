const $=id=>document.getElementById(id);
const money=n=>'$'+Number(n||0).toLocaleString(undefined,{maximumFractionDigits:2});
function render(){
 const cost=+$('cost').value,income=+$('income').value,hours=+$('hours').value,daily=+$('daily').value;
 $('dailyOut').textContent=money(daily)+'/day';
 const net=income-cost, hourly=hours?net/hours:0;
 const days=t=>daily>0?Math.max(0,Math.ceil((t-net)/daily)):'∞';
 $('metrics').innerHTML=[['Received',money(income)],['Net',money(net)],['$/hour',money(hourly)],['Days to $50',days(50)],['Days to $1,000',days(1000)]].map(x=>`<div class="card"><span>${x[0]}</span><b>${x[1]}</b></div>`).join('');
 $('bar50').style.width=Math.min(100,Math.max(0,net/50*100))+'%';
 $('eta').textContent=daily>0?`At ${money(daily)}/day: $50 in ${days(50)} days, $1,000 in ${days(1000)} days.`:'Move the slider — zero daily income never breaks even.';
 draw(net,daily);
}
function draw(net,daily){const c=$('chart'),x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);x.strokeStyle='#ec5f9e';x.lineWidth=3;x.beginPath();for(let d=0;d<=90;d++){const v=net+daily*d;const px=d/90*c.width,py=c.height-Math.min(c.height,v/1000*c.height);d?x.lineTo(px,py):x.moveTo(px,py);}x.stroke();x.fillStyle='#7a5a6d';x.fillText('90-day projection to $1,000',10,18);}
async function scan(){
 $('oppNote').textContent='scanning…';
 const r=await fetch('/api/opportunities',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'AI side hustle trending opportunities'})});
 const j=await r.json();
 const list=Array.isArray(j.data)?j.data:[];
 $('oppNote').textContent=j.demo?'(demo data — Monid key not connected yet)':'(live Monid discover)';
 $('opps').innerHTML=list.map(o=>`<button class="card opp" data-daily="${o.estDaily||10}"><b style="font-size:19px">${o.title||o.name||'Opportunity'}</b><p>${o.signal||o.description||''}</p><p>Est. ${money(o.estDaily||10)}/day · <span class="price">Monid call ${money(o.pricePerCall||0)}</span></p></button>`).join('')||'<div class="card">No cards yet.</div>';
 document.querySelectorAll('.opp').forEach(b=>b.onclick=()=>{$('daily').value=b.dataset.daily;render();});
}
['cost','income','hours','daily'].forEach(id=>$(id).addEventListener('input',render));
$('scan').onclick=scan;
fetch('/api/health').then(r=>r.json()).then(h=>$('mode').textContent=h.monid&&h.openui?'LIVE keys connected':'DEMO mode — keys pending');
render();scan();
