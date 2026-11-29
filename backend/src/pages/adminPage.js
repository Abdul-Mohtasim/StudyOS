"use strict";

// Developer dashboard at /admin. The page itself holds no data: it asks for the admin key, then calls
// /api/onboarding/admin/summary. The key stays in this browser tab only (sessionStorage).
function adminPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>StudyOS admin</title>
<style>
body{margin:0;background:#0f1317;color:#ebe8ea;font:16px/1.5 system-ui,sans-serif;padding:20px;max-width:760px;margin:auto}
h1{font-size:24px}h2{font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:#8f9ca8;margin:26px 0 8px}
input,button{font:inherit;padding:12px 14px;border-radius:12px;border:2px solid #2f3a44;background:#1c232b;color:#ebe8ea}
button{background:#c9b8c3;color:#1b1e25;font-weight:700;border:0;cursor:pointer}
.row{display:flex;align-items:center;gap:10px;margin:6px 0}.row span{width:190px;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar{flex:1;height:10px;background:#1c232b;border-radius:6px;overflow:hidden}.bar i{display:block;height:100%;background:#c9b8c3}
.n{width:44px;text-align:right;color:#e8a83a;font-weight:700}.big{display:flex;gap:12px}.big div{flex:1;background:#1c232b;border-radius:14px;padding:14px}.big b{display:block;font-size:26px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:6px 4px;border-bottom:1px solid #2a333c;text-align:left}
</style></head><body><h1>StudyOS onboarding</h1>
<div id="login"><p>Enter your ADMIN_KEY.</p><input id="k" type="password" autocomplete="off"> <button id="go">Show</button><p id="err" style="color:#ff7a85"></p></div>
<div id="out"></div>
<script>
var out=document.getElementById('out'),err=document.getElementById('err');
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function block(title,rows,total){var h='<h2>'+esc(title)+'</h2>';rows.forEach(function(r){var p=total?Math.round(r.count/total*100):0;h+='<div class="row"><span>'+esc(r.name)+'</span><div class="bar"><i style="width:'+p+'%"></i></div><b class="n">'+r.count+'</b></div>'});return h}
function load(key){fetch('/api/onboarding/admin/summary',{headers:{'x-admin-key':key}}).then(function(r){if(!r.ok)throw new Error('Wrong admin key');return r.json()}).then(function(d){
sessionStorage.setItem('k',key);document.getElementById('login').style.display='none';
var h='<div class="big"><div><b>'+d.total+'</b>users answered</div><div><b>'+d.last7Days+'</b>last 7 days</div><div><b>'+d.withExamDate+'</b>set an exam date</div></div>';
h+=block('How they heard about StudyOS',d.heard,d.total)+block('Studying for',d.studyFor,d.total)+block('Subjects',d.subjects,d.total)+block('What they want',d.wants,d.total)+block('Daily goal',d.goalMin,d.total)+block('Best time to study',d.bestTime,d.total);
h+='<h2>Latest sign-ups</h2><table><tr><th>When</th><th>Heard</th><th>For</th><th>Goal</th><th>Time</th></tr>';
d.recent.forEach(function(r){h+='<tr><td>'+esc(new Date(r.at).toLocaleDateString())+'</td><td>'+esc(r.heard||'-')+'</td><td>'+esc(r.studyFor||'-')+'</td><td>'+(r.goalMin||'-')+'</td><td>'+esc(r.bestTime||'-')+'</td></tr>'});
out.innerHTML=h+'</table>'}).catch(function(e){err.textContent=e.message})}
document.getElementById('go').onclick=function(){load(document.getElementById('k').value)};
var s=sessionStorage.getItem('k');if(s)load(s);
</script></body></html>`;
}

module.exports = { adminPage };
