/* eslint-disable */
// StudyOS new-user flow (app only). Intro with the flame guide, placement exam, streak, gems, profile.
// Ported from the approved design file StudyOS_Final_Design_v14.html.
import { haptic } from "../haptics";
import { translate as tr } from "../i18n";
import zunoUrl from "./assets/alien/p0.webp";
import introUrl from "./assets/intro.mp3";
import clip0Url from "./assets/clip0.mp3";
import lessonUrl from "./assets/lesson.mp3";
import "./flow.css";
import { FLM, flameInner, palOf } from "../design/flameicon.js";
import { znHtml, znInit, znStopAll, znSet, znTalk, znFace } from "./zuno";
import { Capacitor } from "@capacitor/core";
import { saveDraft, fmtMin, TIME_WINDOWS, blocksFor, modeOf, daysUntil, setCustomTime, fmtClock, hhmmMinus, LEAD_MINUTES, HORIZONS, labelDays, recommendStreak, saveStreakGoal, STREAK_REWARDS, examXp, EXAM_XP, gainTexts, fmtMinT, fmtHoursT } from "../profile.js";
import chestBaseRare from "../design/assets/chest_base_rare.png";
import chestBaseMega from "../design/assets/chest_base_mega.png";
import { createStreakFire } from "../design/streakfire.js";
import { streakSoundReady, playStreakSound, preloadStreakSound } from "../design/streakfiresound.js";
import { fileToReal } from "../design/streakpose.js";
import chestGreyUrl from "../design/assets/chest_grey.png";

export function mountNewUserFlow(host, opts = {}) {
host.classList.add('nuf');host.setAttribute('data-own-haptics','');
const stage=document.createElement('div');stage.className='nuf-stage';host.appendChild(stage);
let R=null,RUN=0,CUR=0;const MASC=[zunoUrl];
const SCREENS=[];
const IDX=t=>SCREENS.findIndex(s=>s.t===t);
const HMAP={tick:'tap',light:'tap',medium:'press',heavy:'confirm',success:'success',hard:'welcome',thud:'press',buzz:'error',tap:'tap'};
function hap(k){if(!S.haptics)return;const n=HMAP[k];if(n&&haptic[n])haptic[n]();else if(!n&&typeof haptic[k]==='function')haptic[k]()}
const S={sound:true,haptics:true,unlocked:true};

const timers=[];
const at=(ms,fn)=>{const my=RUN;timers.push(setTimeout(()=>{if(my===RUN)fn()},ms))};
const $=(s,r=document)=>r.querySelector(s);
const rv=(el,a='a-pop')=>{if(typeof el==='string')el=$(el,R);if(!el)return;el.classList.remove('hid');el.classList.add(a);return el};
const $$=(q,r=document)=>[...r.querySelectorAll(q)];
const rnd=(a,b)=>a+Math.random()*(b-a);
const FO='M50 3C54 22 90 38 90 78c0 24-18 40-40 40S10 102 10 78c0-18 9-28 17-38 3 10 9 15 15 15-3-20 0-38 8-52z';
const FI='M50 66c7 10 14 18 14 27 0 9-6 15-14 15s-14-6-14-15c0-9 7-17 14-27z';
let AC=null,master=null,NB=null;
function ctx(force){
  if(!S.sound||!S.unlocked||(S.mute&&!force))return null;
  try{
    if(!AC){AC=new (window.AudioContext||window.webkitAudioContext)();master=AC.createGain();master.gain.value=.75;master.connect(AC.destination);
      NB=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const d=NB.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1}
    if(AC.state==='suspended')AC.resume();return AC;
  }catch(e){return null}
}
function tone(f,d,o={}){const c=ctx();if(!c)return;const{t=0,type='sine',g=.25,f2,a=.008}=o;const s=c.currentTime+t;
  const os=c.createOscillator(),v=c.createGain();os.type=type;os.frequency.setValueAtTime(f,s);if(f2)os.frequency.exponentialRampToValueAtTime(f2,s+d);
  v.gain.setValueAtTime(.0001,s);v.gain.exponentialRampToValueAtTime(g,s+a);v.gain.exponentialRampToValueAtTime(.0001,s+d);
  os.connect(v);v.connect(master);os.start(s);os.stop(s+d+.05)}
function noise(d,o={}){const c=ctx();if(!c)return;const{t=0,f1=300,f2=3000,g=.2,type='bandpass',q=1,rise=false}=o;const s=c.currentTime+t;
  const src=c.createBufferSource();src.buffer=NB;const fl=c.createBiquadFilter();fl.type=type;fl.Q.value=q;fl.frequency.setValueAtTime(f1,s);fl.frequency.exponentialRampToValueAtTime(f2,s+d);
  const v=c.createGain();v.gain.setValueAtTime(.0001,s);
  if(rise){v.gain.linearRampToValueAtTime(g,s+d*.9);v.gain.linearRampToValueAtTime(.0001,s+d)}else{v.gain.linearRampToValueAtTime(g,s+.01);v.gain.exponentialRampToValueAtTime(.0001,s+d)}
  src.connect(fl);fl.connect(v);v.connect(master);src.start(s);src.stop(s+d+.05)}
const sfx={
  tick(i=0){tone(520+i*70,.1,{type:'triangle',g:.2})},
  pop(){tone(280,.14,{f2:780,g:.25})},
  thump(){tone(150,.35,{f2:42,g:.7});noise(.14,{f1:900,f2:200,g:.15,type:'lowpass'})},
  whoosh(d=1){noise(d,{f1:250,f2:5200,g:.3,q:.9,rise:true})},
  whoomp(){tone(110,.6,{f2:36,g:.8});noise(.5,{f1:3200,f2:300,g:.28,type:'lowpass'})},
  sparkle(){[1568,1976,2349,3136].forEach((f,i)=>tone(f,.28,{t:i*.07,g:.1}))},
  chime(){[523,659,784,1047].forEach((f,i)=>tone(f,.55,{t:i*.09,type:'triangle',g:.22}))},
  coin(){tone(988,.08,{type:'square',g:.07});tone(1319,.25,{t:.07,type:'square',g:.07})},
  check(i=0){tone(660+i*60,.15,{g:.24});tone(990+i*90,.1,{t:.05,g:.1})},
  crack(){noise(.16,{f1:2500,f2:7000,g:.3,type:'highpass'})},
  rumble(){tone(70,.5,{f2:55,g:.35,type:'triangle'})}
};

async function loadBuf(url){const c=ctx(true);if(!c)return null;const r=await fetch(url);const ab=await r.arrayBuffer();return await new Promise((ok,no)=>c.decodeAudioData(ab,ok,no))}
let BUF=[],CS=null,CLIPP=null;
function preload(){return CLIPP||(CLIPP=(async()=>{try{BUF=[await loadBuf(clip0Url)]}catch(e){CLIPP=null}})())}
async function playClip(k){const my=RUN;await preload();if(my!==RUN)return;const c=ctx(true);if(!c||!BUF[k])return;try{CS=c.createBufferSource();CS.buffer=BUF[k];CS.connect(master);CS.start(0)}catch(e){}}
const E=(ms,s,h,fn)=>at(ms,()=>{if(s)s();if(h)hap(h);if(fn)fn()});

let IB=null,IS=null,IGN=null,IBP=null;
function introLoad(){const c=ctx(true);if(!c)return Promise.resolve();return IBP||(IBP=(async()=>{try{IB=await loadBuf(introUrl)}catch(e){IBP=null}})())}
function introStop(ms){if(!IS||!AC)return;const g=IGN,s=IS,n=AC.currentTime;IS=null;try{g.gain.cancelScheduledValues(n);g.gain.setValueAtTime(g.gain.value,n);g.gain.linearRampToValueAtTime(0,n+ms/1000);s.stop(n+ms/1000+.05)}catch(e){}}
let IBUSY=false;
async function introPlay(off){if(IS||IBUSY)return;IBUSY=true;const my=RUN;try{await introLoad()}catch(e){}IBUSY=false;if(my!==RUN||!IB||IS)return;const c=ctx(true);if(!c)return;IGN=c.createGain();IGN.gain.value=0;IGN.connect(master);IS=c.createBufferSource();IS.buffer=IB;IS.loop=true;IS.connect(IGN);IS.start(0,off%IB.duration);IGN.gain.linearRampToValueAtTime(.6,c.currentTime+.3)}
function burst(x,y,n,o={}){
  if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  const{colors=['#c9b8c3','#2f8f6a','#4a6fd0','#e8a83a'],speed=260,life=1200,fall=260,size=[6,12],round=false,up=false}=o;
  for(let i=0;i<n;i++){
    const el=document.createElement('i');el.className='p';const w=rnd(size[0],size[1]);
    el.style.cssText=`left:${x}px;top:${y}px;width:${w}px;height:${round?w:w*.5}px;border-radius:${round?'50%':'2px'};background:${colors[i%colors.length]}`;
    R.appendChild(el);
    const ang=up?rnd(-Math.PI*.95,-Math.PI*.05):rnd(0,Math.PI*2),v=speed*rnd(.35,1.05),dx=Math.cos(ang)*v,dy=Math.sin(ang)*v,r=rnd(-540,540);
    const a=el.animate([{transform:'translate(0,0) rotate(0)',opacity:1},{transform:`translate(${dx*.7}px,${dy*.7}px) rotate(${r*.5}deg)`,opacity:1,offset:.4},{transform:`translate(${dx}px,${dy+fall}px) rotate(${r}deg)`,opacity:0}],{duration:life*rnd(.8,1.2),easing:'cubic-bezier(.2,.7,.4,1)',fill:'forwards'});
    a.onfinish=()=>el.remove();
  }
}
const ring=(sz,sw,pct,col,tr)=>{const r=(sz-sw)/2,c=2*Math.PI*r;return `<svg width="${sz}" height="${sz}" viewBox="0 0 ${sz} ${sz}"><circle cx="${sz/2}" cy="${sz/2}" r="${r}" fill="none" stroke="${tr}" stroke-width="${sw}"/><circle class="rp" data-c="${c}" data-p="${pct}" cx="${sz/2}" cy="${sz/2}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${c} ${c}" stroke-dashoffset="${c*(1-pct)}"/></svg>`};

const SP={'Lesson complete':{r:-4,f:0,a:'bob'},'Starting score':{r:5,f:1,a:'sway'},'Streak: day 1':{r:0,f:0,a:'bob'},'Streak goal':{r:-5,f:1,a:'sway'},'Gems reward':{r:4,f:0,a:'bob'},'Save progress':{r:-6,f:0,a:'sway'},'Create profile':{r:0,f:1,a:'bob'},'Find friends':{r:5,f:0,a:'sway'},'Profile created':{r:0,f:0,a:'bob'}};
function poseAll(){const t=SCREENS[CUR]&&SCREENS[CUR].t,ps=SP[t];if(!ps)return;[...R.querySelectorAll('img')].forEach(im=>{if(im.closest('.ipm')&&t==='Intro flow')return;if((im.getAttribute('src')||'')!==MASC[0])return;im.style.setProperty('--r',ps.r+'deg');im.style.setProperty('--fx',ps.f?-1:1);im.classList.add('zp',ps.a)})}
const ZS={'Placement exam':'greet','Lesson complete':'success','Gems reward':'success','Find friends':'greet','Profile created':'success','Save progress':'greet'};
function go(i){znStopAll();introStop(600);try{sdStop()}catch(e){}RUN++;timers.forEach(clearTimeout);timers.length=0;CUR=i;stage.innerHTML=SCREENS[i].html();R=stage.firstElementChild;try{CS&&CS.stop()}catch(e){}S.mute=true;znInit(R);if(SCREENS[i].t!=='Intro flow'&&SCREENS[i].t!=='Starting score'){U.tok++;const tk=U.tok;$$('.xbub',R).forEach(b=>{const zz=(b.closest('.xz')||R).querySelector('.zn')||R.querySelector('.zn');typeIn(b,b.innerHTML,tk,zz)})}
 try{const bg=getComputedStyle(R).backgroundColor;if(bg&&bg!=='rgba(0, 0, 0, 0)')host.style.background=bg}catch(e){}SCREENS[i].play();{const zz=R.querySelector('.zn'),g=ZS[SCREENS[i].t];if(zz&&g)at(500,()=>znSet(zz,g))}}
let K=1,FULLH=0,LASTW=0;
function fit(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;if(w!==LASTW){LASTW=w;FULLH=h}FULLH=Math.max(FULLH,h);
 K=Math.min(w/380,FULLH/700);const sh=h/K;stage.style.height=sh+'px';stage.style.transform='scale('+K+')'}
const ro=new ResizeObserver(fit);ro.observe(host);fit();
host.addEventListener('pointerdown',()=>{ctx(true)},{passive:true});
function finish(){opts.onFinish&&opts.onFinish({x:X,score:X.score,gems:X.gems,friends:(X.addedFriends||[]).map(f=>f.id),intro:{profile:persist(),name:U.name,answers:U.sel,examDate:(U.examDate||(()=>{const j=(U.sel[IPG.findIndex(x=>x.id==='exam')]||[])[0];return j!==undefined&&j<4?isoOf(EXD[j]):''})()),ipg:IPG}})}


let LCB=null;
async function playLC(){const my=RUN;const c=ctx(true);if(!c)return;try{if(!LCB)LCB=await loadBuf(lessonUrl);if(my!==RUN)return;CS=c.createBufferSource();CS.buffer=LCB;CS.connect(master);CS.start(0)}catch(e){}}

const U={i:0,sel:{},name:'',streak:6,done:false,tok:0,dlg:0,customTime:'',horizonDays:0,hzOpen:0};
const HOMEI=()=>SCREENS.findIndex(s=>s.t==='Home'),STRKI=()=>SCREENS.findIndex(s=>s.t==='Streak extended');
const MON=d=>d.toLocaleDateString('en-US',{month:'short',day:'numeric'});
const EXD=[14,30,60,90].map(n=>{const t=new Date();t.setHours(12,0,0,0);t.setDate(t.getDate()+n);return t});
const EXOPTS=EXD.map(MON).concat(['Not sure yet']);
const isoOf=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const CALIC='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:8px;flex:none"><rect x="3.500" y="5" width="17" height="15.500" rx="3"/><path d="M3.500 10h17M8 3v4M16 3v4"/></svg>';
// Exam students are asked about their exam date. College and self-learning students get a goal question instead (no exams).
const EXAMP={k:'chips',m:2,at:56,say:'When is your next exam?',id:'exam',opts:EXOPTS,date:1};
const FOCUSP={k:'list',m:2,at:56,say:'What do you want to move forward?',id:'focus',opts:[['Keep up with classes','Lectures and assignments'],['Finish a course or project','Work toward a finish line'],['Learn a new skill','Build it step by step'],['Remember what I learn','Review before I forget']]};
const NAMED={why:1,heard:1,subj:1,want:1,exam:1,focus:1,goal:1,days:1,time:1,s1:1,s2:1,week:1,gain:1,ready:1};
const IPG=[
{k:'say',m:0,at:0,say:"Hi there! I'm Flame!"},
{k:'say',m:1,at:4,say:'Just 9 quick questions before we plan your first day!'},
{k:'name',m:3,at:8.5,say:'First, what should I call you?',id:'name'},
{k:'list',m:4,at:12.5,say:'What are you studying for?',id:'why',opts:[['School exams','Class 9 to 12'],['College','Degree courses'],['Entrance exams','Competitive tests'],['Self learning','At my own pace']]},
{k:'list',m:5,at:21.5,say:'How did you hear about StudyOS?',id:'heard',opts:[['Friends or family'],['Instagram or TikTok'],['YouTube'],['Google search'],['App store'],['School or teacher'],['Other']]},
{k:'multi',m:1,at:31,say:'Which subjects do you study?',id:'subj',opts:[['Mathematics'],['Physics'],['Chemistry'],['Biology'],['English'],['Computer Science'],['History']]},
{k:'say',m:0,at:38.5,id:'s1',say:"Great, we'll plan every one of them!"},
{k:'multi',m:4,at:46,say:'What do you want from StudyOS?',id:'want',opts:[['Better grades'],['A daily study habit'],['Exam preparation'],['Stay organised'],['Focus without distractions'],['Track my progress']]},
{k:'say',m:5,at:51.5,id:'s2',say:"Let's set up your study routine!"},
EXAMP,
{k:'list',m:3,at:61,say:"What's your daily study goal?",id:'goal',right:1,cta:"I'M COMMITTED",opts:[['30 min / day','Casual'],['60 min / day','Regular'],['90 min / day','Serious'],['2 hours / day','Intense']]},
{k:'list',m:2,at:63.5,say:'How many days a week will you study?',id:'days',right:1,cta:"THAT'S MY PLAN",opts:[['Every day','Daily habit'],['5 days','Weekdays'],['4 days','Balanced'],['3 days','Light'],['2 days','Minimum']]},
{k:'say',m:1,at:66,id:'week',say:"That's 7 hours in your first week!",hl:'7 hours'},
{k:'chips',m:5,at:68,say:'When do you study best?',id:'time',opts:['Morning','Afternoon','Evening','Night']},
{k:'remind',m:2,at:72,say:"I'll remind you to study from your home screen!",cta:"I'M IN"},
{k:'gain',m:0,at:82,id:'gain',say:"Here's what you can achieve in 3 months!"},
{k:'ready',m:1,at:94,id:'ready',say:'Okay! Your study plan is ready.',cta:"LET'S TEST YOU"}
];
const iq=s=>$(s,R);
// A translated sentence with {0}, {1} ... filled in afterwards (so every language can put the words in its own order).
const T=(tpl,...v)=>tr(tpl).replace(/\{(\d)\}/g,(_m,i)=>v[+i]===undefined?'':v[+i]);
let PROF=null;
function gAns(id){const k=IPG.findIndex(x=>x.id===id),p=IPG[k];return k<0?[]:(U.sel[k]||[]).map(j=>j===99?(id==='time'?'Custom':undefined):Array.isArray(p.opts[j])?p.opts[j][0]:p.opts[j]).filter(v=>v!==undefined)}
function rawNow(){
  const dTxt=gAns('days')[0]||'';const studyDays=/every/i.test(dTxt)?7:(parseInt(dTxt,10)||7);
  const goalTxt=gAns('goal')[0]||'';let goalMin=0;if(goalTxt)goalMin=/hour/i.test(goalTxt)?(parseFloat(goalTxt)||2)*60:parseInt(goalTxt,10)||0;
  const exK=IPG.findIndex(x=>x.id==='exam');let examIso='';
  if(exK>=0){const j=(U.sel[exK]||[])[0];if(j===99)examIso=U.examDate||'';else if(j!==undefined&&j<4)examIso=isoOf(EXD[j])}
  return {name:U.name,why:gAns('why')[0]||'',heard:gAns('heard')[0]||'',subjects:gAns('subj'),wants:gAns('want'),examIso,focus:gAns('focus')[0]||'',goalMin,studyDays,bestTime:gAns('time')[0]||'',customTime:U.customTime||'',horizonDays:U.horizonDays||0,accuracy:(typeof X!=='undefined'&&X.accF)||0};
}
// Every answer is saved on the phone the moment it is picked, so the app already knows the student before sign-in.
function persist(){try{PROF=saveDraft(rawNow())}catch(e){}return PROF||{}}
function curMode(){const w=gAns('why')[0];return w?modeOf(w):'exam'}
function syncMode(){const k=IPG.findIndex(x=>x.id==='exam'||x.id==='focus');if(k<0)return;const want=curMode()==='exam'?EXAMP:FOCUSP;if(IPG[k]!==want){IPG[k]=want;delete U.sel[k];U.examDate=''}}
const CLKIC='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right:8px;flex:none"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
function timeNote(){
  const j=(U.sel[U.i]||[])[0];
  if(j===undefined||(j===99&&!U.customTime))return tr('Pick a time, or set your own, and I will remind you.');
  if(j===99)setCustomTime(U.customTime);
  const key=j===99?'custom':['morning','afternoon','evening','night'][j],w=TIME_WINDOWS[key];
  if(!w)return tr('Pick a time, or set your own, and I will remind you.');
  const lad=LEAD_MINUTES.map(m=>`<span><b>${fmtClock(hhmmMinus(w.time,m))}</b><small>${T('{0} min',m)}</small></span>`).join('');
  return `<div class="v2tn">${esc0(T("We'll remind you at {0}.",w.say))}</div><div class="v2tp">${esc0(tr(w.perk))}</div><div class="v2lad">${lad}<span class="go"><b>${w.say}</b><small>${tr('Start')}</small></span></div><div class="v2lan">${tr('Reminders start 30 minutes before and come every 5 minutes, so you are ready on time.')}</div>`;
}
function addSub(){
  const inp=iq('.ipai');if(!inp)return;const v=inp.value.replace(/\s+/g,' ').trim().slice(0,24);if(!v){inp.focus();return}
  const p=IPG[U.i];let j=p.opts.findIndex(o=>String(Array.isArray(o)?o[0]:o).toLowerCase()===v.toLowerCase());
  if(j<0){if(p.opts.length>=24){hap('buzz');return}p.opts.push([v]);j=p.opts.length-1}
  const s=U.sel[U.i]||[];if(!s.includes(j))s.push(j);U.sel[U.i]=s;
  const body=iq('.ipbody');body.innerHTML=iBody(p);iCTA();persist();hap('success');sfx.check();
  const ni=iq('.ipai');if(ni){ni.focus()}body.scrollTop=body.scrollHeight;
}
function wkHtml(){
  const pr=persist(),wk=pr.week||{},sub=wk.perSubject||[];
  if(!pr.goalMin)return '';
  const max=Math.max(1,...sub.map(x=>x.min)),mt=m=>fmtMinT(m,tr);
  return `<div class="v2wk">
   <div class="v2eq">
    <div class="v2eqi"><small>${tr('Daily goal')}</small><b>${esc0(mt(pr.goalMin))}</b><em>${tr((pr.studyDays||7)<7?'on study days':'every day')}</em></div>
    <div class="v2eqx"><i>x</i><b>${pr.studyDays||7}</b><em>${tr('days')}</em></div>
    <div class="v2eqi hot"><small>${tr('First week')}</small><b>${esc0(fmtHoursT(wk.totalMin,tr))}</b><em>${esc0(T('{0} min in total',wk.totalMin))}</em></div>
   </div>
   ${sub.length?`<div class="v2sub"><h4>${tr('Your week by subject')}</h4>${sub.slice(0,5).map((x,i)=>`<div class="v2sr" style="--i:${i}"><span>${esc0(tr(x.name))}</span><div class="v2sbar"><i style="width:${Math.round(x.min/max*100)}%"></i></div><b>${esc0(mt(x.min))}</b></div>`).join('')}${sub.length>5?`<small>${esc0(T('+ {0} more subjects',sub.length-5))}</small>`:''}</div>`:''}
   <p class="v2wn">${(pr.studyDays||7)<7?T('Your week has {0} study days and {1} rest days. You can change this any time in Weekly target.',pr.studyDays,7-pr.studyDays):tr('That is a full week of study. Skip a day and the total drops, so aim for all seven.')}</p>
  </div>`;
}
function readyHtml(){
  const pr=persist(),wk=pr.week||{},rm=pr.reminder,e=esc0;
  const chips=a=>a&&a.length?a.map(x=>`<span class="rch">${e(tr(x))}</span>`).join(''):`<span class="rnone">${tr('Not set')}</span>`;
  let focusLine='';
  if(pr.mode==='exam'){const d=pr.examIso?daysUntil(pr.examIso):null;focusLine=pr.examIso?T('Exam on {0}',MON(new Date(pr.examIso+'T12:00:00')))+(d!==null?' \u00b7 '+(d===0?tr('today'):T(d===1?'{0} day to go':'{0} days to go',d)):''):tr('Add your exam date any time in Settings')}
  else focusLine=pr.focus?T('Main focus: {0}',tr(pr.focus)):(pr.wants&&pr.wants[0]?T('Main goal: {0}',tr(pr.wants[0])):'');
  const blocks=blocksFor(pr.goalMin),tot=blocks.reduce((a,b)=>a+b.min,0)||1;
  const COL={task:'#c9b8c3',cards:'#7fa8ff',review:'#6fcf97'};
  const hrs=wk.totalMin?fmtHoursT(wk.totalMin,tr).replace(/ (hours|hour)$/,' h'):'-';
  return `<div class="v2rd">
   <div class="v2rh"><span class="v2av">${e((pr.name||'S').trim()[0]||'S').toUpperCase()}</span><div><small>${tr(pr.mode==='exam'?'EXAM PLAN':'LEARNING PLAN')}</small><b>${e(pr.name||tr('Your plan'))}</b><span>${e(tr(pr.why||'Studying'))}</span></div></div>
   ${focusLine?`<div class="v2rf">${e(focusLine)}</div>`:''}
   <div class="v2rk"><div><b>${pr.goalMin?e(fmtMinT(pr.goalMin,tr)):'-'}</b><small>${tr('every day')}</small></div><div><b>${e(hrs)}</b><small>${tr('first week')}</small></div><div><b>${rm?rm.say:'-'}</b><small>${tr('reminder')}</small></div></div>
   <div class="v2rs"><h4>${tr('Subjects')}</h4><div class="rch-w">${chips(pr.subjects)}</div></div>
   ${blocks.length?`<div class="v2rdy"><h4>${tr('A study day')}<em>${e(fmtMinT(tot,tr))}</em></h4><div class="v2seg">${blocks.map(b=>`<i style="flex:${b.min};background:${COL[b.kind]||'#c9b8c3'}"></i>`).join('')}</div><div class="v2leg">${blocks.map(b=>`<span><u style="background:${COL[b.kind]||'#c9b8c3'}"></u>${e(tr(b.label))}<b>${b.min}m</b></span>`).join('')}</div></div>`:''}
   ${rm?`<div class="v2rt"><b>${e(tr(TIME_WINDOWS[rm.window].label))} \u00b7 ${rm.say}</b><span>${e(tr(TIME_WINDOWS[rm.window].perk))}</span></div>`:''}
   <small class="rnote">${tr(pr.mode==='exam'?'Exam tools are on. You can change any of this later in Settings.':'Exam tools are off. You can change any of this later in Settings.')}</small>
  </div>`;
}
async function pinWidget(kind){
  try{const W=Capacitor.isNativePlatform()?(Capacitor.Plugins&&Capacitor.Plugins.StudyWidget):null;
    if(!W||!W.requestPinWidget)return{supported:false};
    const r=await W.requestPinWidget({kind});return{supported:!!(r&&r.supported&&r.requested!==false)}}catch(e){return{supported:false}}
}
async function widgetStep(b){
  if(U.pinBusy)return;U.pinBusy=1;hap('light');
  const first=!U.pinStep,r=await pinWidget(first?'streak':'focus');U.pinBusy=0;
  if(!r.supported){U.wdone=1;iDlg();return}
  if(first){U.pinStep=1;if(b)b.textContent='ADD THE DAILY GOAL WIDGET'}else{U.wdone=1;if(b)b.textContent='CONTINUE'}
}
function iData(id){const k=IPG.findIndex(p=>p.id===id),p=IPG[k];if(id==='name')return U.name.trim();return (U.sel[k]||[]).map(j=>Array.isArray(p.opts[j])?p.opts[j][0]:p.opts[j]).join(', ')}
function iOK(){const p=IPG[U.i],s=U.sel[U.i]||[];if(p.k==='name')return U.name.trim().length>0;if(p.k==='list'||p.k==='multi'||p.k==='chips')return s.length>0;return p.k!=='load'}
function iCTA(){const b=iq('[data-a=cta]'),p=IPG[U.i];b.disabled=!iOK();b.textContent=p.cta||'CONTINUE';iq('.bar').style.display=p.k==='load'?'none':'flex'}
const GI=(c,svg)=>`<i style="background:${c}"><svg width="26" height="26" viewBox="0 0 24 24" fill="#fff">${svg}</svg></i>`;
function hzBar(){
  const h=(persist().horizon)||{days:90},cur=h.days,custom=!HORIZONS.includes(cur);
  const chips=HORIZONS.map(dd=>`<button type="button" class="v2hc${cur===dd?' on':''}" data-a="hz" data-d="${dd}">${esc0(tr(labelDays(dd)))}</button>`).join('');
  return `<div class="v2hz"><div class="v2hzt">Pick how far ahead you want to look</div><div class="v2hzr">${chips}<button type="button" class="v2hc${custom?' on':''}" data-a="hzc">${custom?esc0(tr(labelDays(cur))):tr('Custom')}</button></div>${U.hzOpen?`<div class="v2cu"><input class="v2ci" type="number" inputmode="numeric" min="1" max="365" placeholder="Number of days" value="${custom?cur:''}"><button type="button" data-a="hzset">SET</button></div>`:''}</div>`;
}
function bubText(p){
  const sy0=sayOf(p);const sy=sy0.done?{say:sy0.say,hl:sy0.hl}:{say:tr(sy0.say),hl:sy0.hl?tr(sy0.hl):sy0.hl};
  if(U.name.trim()&&NAMED[p.id])sy.say=sy.say.replace(/([?!.])$/,', '+esc0(U.name.trim().split(' ')[0])+'$1');
  return sy.hl?sy.say.replace(sy.hl,'<span style="color:#e8a83a">'+sy.hl+'</span>'):sy.say;
}
function hzRefresh(focus){
  const p=IPG[U.i];persist();const body=iq('.ipbody'),sc=body.scrollTop;body.innerHTML=iBody(p);body.scrollTop=sc;
  const b=iq('.ibub');if(b){b.innerHTML=bubText(p);b.animate([{transform:'scale(.95)'},{transform:'none'}],{duration:240})}
  $$('.igr',R).forEach((el,k)=>el.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:320,delay:k*70,fill:'backwards'}));
  if(focus){const i=iq('.v2ci');i&&i.focus()}
}
function iBody(p){
  const s=U.sel[U.i]||[];
  if(p.k==='list'||p.k==='multi'){
    // "What are you studying for?" quietly sets which daily-goal pace fits best; it only highlights a suggestion, you can still pick any option.
    const rec=p.id==='goal'&&!s.length?[1,2,3,0][(U.sel[IPG.findIndex(x=>x.id==='why')]||[3])[0]]:-1;
    const addRow=p.id==='subj'?'<div class="ipadd"><input class="ipai" placeholder="Add your own subject" maxlength="24" autocomplete="off" enterkeyhint="done"><button class="ipab" type="button" data-a="addsub">ADD</button></div>':'';
    return '<div class="ipl">'+p.opts.map((o,j)=>{const d=o[1]||'';return `<button class="ipo${s.includes(j)?' on':''}" type="button" data-a="opt" data-j="${j}"><span class="ipx">${esc0(o[0])}${d&&!p.right?`<small>${d}</small>`:''}</span>${j===rec?'<i class="iprec">Recommended for you</i>':''}${p.right&&d?`<em>${d}</em>`:''}${p.k==='multi'?'<i class="ipc"></i>':''}</button>`}).join('')+'</div>'+addRow;
  }
  if(p.k==='chips')return '<div class="ipch">'+p.opts.map((o,j)=>`<button class="ipo chip${s.includes(j)?' on':''}" type="button" data-a="opt" data-j="${j}">${o}</button>`).join('')+(p.date?`<button class="ipo chip cal${s.includes(99)?' on':''}" type="button" data-a="cal" data-j="99" style="display:inline-flex;align-items:center">${CALIC}${U.examDate?MON(new Date(U.examDate+'T12:00:00')):'Pick a date'}</button><input class="ipdate" type="date" min="${isoOf(new Date())}" value="${U.examDate||''}" tabindex="-1" aria-hidden="true">`:'')+(p.id==='time'?`<button class="ipo chip cal${s.includes(99)?' on':''}" type="button" data-a="ctime" data-j="99" style="display:inline-flex;align-items:center">${CLKIC}${U.customTime?fmtClock(U.customTime):'Custom time'}</button><input class="iptime" type="time" value="${U.customTime||'19:00'}" tabindex="-1" aria-hidden="true">`:'')+'</div>'+(p.id==='time'?`<div class="ipnote" id="tnote">${timeNote()}</div>`:'');
  if(p.k==='name')return `<input class="ipi" placeholder="Your first name" maxlength="20" autocomplete="off" value="${U.name.replace(/"/g,'')}">`;
  if(p.k==='load')return '<div class="ipld ipld2"><div class="ipor" aria-hidden="true"><span></span><span></span><span></span><b></b></div>'
    +'<ul class="ipsteps">'+[['Saving your answers',0],['Picking your subjects',1],['Planning your first day',2],['Setting up reminders',3]].map(([t,k])=>`<li style="--k:${k}"><i><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l4 4 10-10"/></svg></i><span>${t}</span></li>`).join('')+'</ul>'
    +'<div class="ipbar"><i><em>0%</em></i></div><div class="ipcap">BUILDING YOUR STUDY SPACE<span class="ipdots"><b>.</b><b>.</b><b>.</b></span></div></div>';
  if(p.k==='remind')return `<div class="ipph"><div class="ipwg">${FLM('#c9b8c3','#1b1e25',30,36)}<b>${U.streak}</b><small>day streak</small></div><div class="ipwg g">${ring(66,7,.6,'#1b1e25','#c8c6c8')}<small>${(PROF&&PROF.goalMin)?fmtMin(PROF.goalMin)+' a day':'Daily goal'}</small></div></div><button class="iplater" type="button" data-a="later">Maybe later</button>`;
  if(p.k==='gain'){const G=gainTexts(persist(),tr);return hzBar()+'<div class="ipg">'+[['<svg viewBox="0 0 48 48" width="52" height="52"><path d="M5 9a5 5 0 015-5h18a5 5 0 015 5v12a5 5 0 01-5 5H17l-7 6v-6.4A5 5 0 015 21z" fill="#e2c4fb"/><path d="M17 19a5 5 0 015-5h17a5 5 0 015 5v13a5 5 0 01-5 5h-4v6l-8-6h-5a5 5 0 01-5-5z" fill="#b66dff" stroke="#2a1850" stroke-width="2.4" stroke-linejoin="round"/></svg>',(G[0]||{}).title||'Study with confidence',(G[0]||{}).detail||'A plan for every subject.',(G[0]||{}).metric||''],['<svg viewBox="0 0 48 48" width="52" height="52"><defs><clipPath id="fcc"><rect x="5" y="7" width="26" height="32" rx="5.5"/></clipPath></defs><path d="M30 12.5l9.5-2.2a3.5 3.5 0 014.2 2.6l3 13.800a3.500 3.500 0 01-2.600 4.200L31 37.500z" fill="#1fa4f5" transform="translate(-2 3)"/><rect x="5" y="7" width="26" height="32" rx="5.5" fill="#7fd0f6"/><g clip-path="url(#fcc)"><path d="M3 27L21 5h6L3 34z" fill="#fff" opacity=".38"/><path d="M12 42L34 15v8L18 42z" fill="#fff" opacity=".26"/></g><rect x="5" y="7" width="26" height="32" rx="5.5" fill="none" stroke="#173f66" stroke-width="2.4"/><text x="18" y="30.500" font-size="17" font-weight="800" text-anchor="middle" fill="#14283a" font-family="Space Grotesk,Inter,Arial,sans-serif">A</text></svg>',(G[1]||{}).title||'Remember more',(G[1]||{}).detail||'Notes and flashcards.',(G[1]||{}).metric||''],['<svg viewBox="0 0 48 48" width="52" height="52"><rect x="15" y="2.500" width="18" height="10" rx="3.500" fill="#ffb300"/><rect x="15" y="35.500" width="18" height="10" rx="3.500" fill="#ffb300"/><rect x="38" y="20" width="4.500" height="8" rx="2.200" fill="#ffa000"/><rect x="7" y="8" width="33" height="32" rx="10" fill="#ffb800"/><rect x="11.500" y="12.500" width="24" height="23" rx="6.500" fill="#fff0cc"/><path d="M22 17.500v7.500h5.500" fill="none" stroke="#c46f00" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',(G[2]||{}).title||'Build a daily habit',(G[2]||{}).detail||'Streaks and reminders.',(G[2]||{}).metric||'']].map(([ico,t,d,m])=>`<div class="igr"><div class="igi">${ico}</div><div class="v2gx"><div class="v2gh"><b>${t}</b>${m?`<em class="igm">${esc0(m)}</em>`:''}</div><span>${esc0(d)}</span></div></div>`).join('')+'</div>'}
  if(p.k==='score')return `<div class="ipsc"><svg viewBox="0 0 300 270" width="100%"><path d="M79.3 210.7A100 100 0 1 1 220.7 210.7" fill="none" stroke="#37434c" stroke-width="26" stroke-linecap="round"/><path class="scarc" pathLength="100" d="M79.3 210.7A100 100 0 1 1 220.7 210.7" fill="none" stroke="#c9b8c3" stroke-width="26" stroke-linecap="round" stroke-dasharray="0 100"/><path d="M42 130l23-10 23 10-23 10z" transform="translate(0 0)" fill="none"/><g transform="translate(95 124)"><path d="M20 2L2 10l18 8 18-8z" fill="#c9b8c3"/><path d="M9 15v8c0 3 5 6 11 6s11-3 11-6v-8l-11 5z" fill="#9d8c98"/><path d="M37 11v11" stroke="#c9b8c3" stroke-width="2.400" stroke-linecap="round"/></g><text class="scn" x="188" y="160" text-anchor="middle" font-size="58" font-weight="700" fill="#f4f2f3" font-family="Space Grotesk,Inter,Arial,sans-serif">0</text><text x="79" y="262" text-anchor="middle" font-size="22" font-weight="700" fill="#5d6b75" font-family="Space Grotesk,Inter,Arial,sans-serif">0</text><text x="221" y="262" text-anchor="middle" font-size="22" font-weight="700" fill="#5d6b75" font-family="Space Grotesk,Inter,Arial,sans-serif">160</text></svg></div>`;
  if(p.k==='ready')return readyHtml();
  if(p.id==='week')return wkHtml();
  return '';
}
const POSE=[{r:0,f:0,a:'bob'},{r:-6,f:0,a:'sway'},{r:6,f:1,a:'bob'},{r:-4,f:0,a:'sway'},{r:0,f:0,a:'load'},{r:5,f:1,a:'sway'},{r:-6,f:0,a:'bob'},{r:0,f:1,a:'sway'},{r:6,f:0,a:'bob'},{r:-5,f:1,a:'sway'},{r:0,f:0,a:'bob'},{r:-6,f:1,a:'sway'},{r:5,f:0,a:'bob'},{r:0,f:0,a:'bob'},{r:-4,f:1,a:'sway'},{r:0,f:0,a:'bob'},{r:6,f:0,a:'sway'},{r:0,f:1,a:'bob'}];
const BIG=p=>p.k==='load'||(p.k==='say'&&p.id!=='week')||p.k==='remind';
function sayOf(p){
 if(p.id==='week'){const pr=persist(),t=(pr.week&&pr.goalMin)?fmtHoursT(pr.week.totalMin,tr):fmtHoursT(420,tr);return {say:T("That's {0} in your first week!",t),hl:t,done:1}}
 if(p.id==='gain'){const h=((persist().horizon)||{}).label||'3 months';const t=tr(h);return {say:T("Here's what you can achieve in {0}!",t),hl:t,done:1}}
 return {say:p.say,hl:p.hl}}
// type the text in letter by letter (the space is reserved so nothing jumps)
function typeIn(el,html,tok,z){
 el.innerHTML=html;const chars=[];
 (function wrap(node){[...node.childNodes].forEach(n=>{if(n.nodeType===3){const f=document.createDocumentFragment();[...n.nodeValue].forEach(c=>{const sp=document.createElement('span');sp.textContent=c;sp.style.opacity='0';f.appendChild(sp);chars.push(sp)});n.replaceWith(f)}else wrap(n)})})(el);
 znTalk(z,false);setTimeout(()=>{if(U.tok===tok)znTalk(z,true)},260);
 const t0=performance.now()+260,per=Math.max(16,Math.min(30,900/Math.max(chars.length,1)));let n=0;
 (function step(){if(U.tok!==tok||!el.isConnected){znTalk(z,false);return}const k=Math.floor((performance.now()-t0)/per);while(n<=k&&n<chars.length){chars[n].style.opacity='1';n++}if(n<chars.length)requestAnimationFrame(step);else{setTimeout(()=>znTalk(z,false),180)}})();
}
function iRender(){
  syncMode();const p=IPG[U.i];U.dlg=0;if(p.k==='remind'){U.pinStep=0;U.wdone=0;U.pinBusy=0}const tok=++U.tok,big=BIG(p),first=!U.shown;U.shown=1;
  [iq('.ibub'),iq('.ipbody'),iq('.ipz')].forEach(e=>e&&e.getAnimations().forEach(x=>x.cancel()));
  const m=iq('.ipz'),z=iq('.ipm .zn'),r0=m.getBoundingClientRect();znInit(R);
  iq('.ipp i').style.width=(U.i/(IPG.length-1)*100)+'%';iq('.ipp').style.opacity=big&&U.i<2?0:1;iq('.ipb').style.visibility='visible';
  const wasBig=R.classList.contains('big');R.classList.toggle('big',big);R.classList.toggle('ld',p.k==='load');R.classList.toggle('rdyp',p.k==='ready');R.classList.toggle('v2gp',p.k==='gain');
  const sy0=sayOf(p);const sy=sy0.done?{say:sy0.say,hl:sy0.hl}:{say:tr(sy0.say),hl:sy0.hl?tr(sy0.hl):sy0.hl};
  if(U.name.trim()&&NAMED[p.id])sy.say=sy.say.replace(/([?!.])$/,', '+esc0(U.name.trim().split(' ')[0])+'$1');
  const html=sy.hl?sy.say.replace(sy.hl,'<span style="color:#e8a83a">'+sy.hl+'</span>'):sy.say;
  iq('.ipbody').innerHTML=iBody(p);iCTA();
  // mascot: slide from where it was to where it is now, with a little hop at the end
  const r1=m.getBoundingClientRect();
  if(first){m.animate([{transform:'translateY(-90px) scale(.7)',opacity:0},{transform:'translateY(8px) scale(1.04)',opacity:1,offset:.65},{transform:'none',opacity:1}],{duration:620,easing:'cubic-bezier(.3,.9,.4,1)'})}
  else{const dx=(r0.left-r1.left)/K,dy=(r0.top-r1.top)/K,sc=r0.width/r1.width||1;
   if(wasBig!==big||Math.abs(dx)+Math.abs(dy)>4)m.animate([{transform:`translate(${dx}px,${dy}px) scale(${sc})`},{transform:`translate(${dx*.25}px,${dy*.25-22}px) scale(${1+(sc-1)*.25})`,offset:.55},{transform:'none'}],{duration:640,easing:'cubic-bezier(.3,.8,.35,1)'});
   else m.animate([{transform:'translateY(0) scale(1)'},{transform:'translateY(-14px) scale(1.06)',offset:.4},{transform:'none'}],{duration:420,easing:'ease-out'})}
  const bub=iq('.ibub');typeIn(bub,html,tok,z);
  at(first?900:700,()=>{if(p.k==='ready')znSet(z,'success');else if(p.k==='load')znSet(z,'think');else if(first)znSet(z,'greet');else if(/\?/.test(sy.say))znSet(z,'think');else znSet(z,'explain')});
  bub.animate([{opacity:0,transform:'scale(.8)'},{opacity:1,transform:'scale(1.03)',offset:.6},{opacity:1,transform:'none'}],{duration:380,delay:first?500:120,easing:'ease-out',fill:'backwards'});
  const body=iq('.ipbody');
  if($$('.ipo',R).length)$$('.ipo',R).forEach((el,k)=>el.animate([{opacity:0,transform:'translateY(54px)'},{opacity:1,transform:'translateY(-4px)',offset:.75},{opacity:1,transform:'none'}],{duration:460,delay:(first?500:240)+k*60,easing:'cubic-bezier(.2,.85,.3,1)',fill:'backwards'}));
  else body.animate([{opacity:0,transform:'translateY(40px)'},{opacity:1,transform:'none'}],{duration:440,delay:(first?500:300),easing:'cubic-bezier(.2,.85,.3,1)',fill:'backwards'});
  hap('tick');
  if(S.sound&&!IS)introPlay(0);
  if(p.k==='load'){at(2900,()=>znSet(z,'think'));(function pc(){const i=iq('.ipbar i');if(!i||U.tok!==tok)return;const e=i.querySelector('em'),w=i.getBoundingClientRect().width/(i.parentNode.getBoundingClientRect().width||1);if(e){const v=Math.min(100,Math.round(w*100));e.textContent=v+'%';e.style.opacity=v>16?1:0}requestAnimationFrame(pc)})();iq('.ipbar i').animate([{width:'0%'},{width:'100%'}],{duration:3000,delay:300,easing:'cubic-bezier(.4,.1,.3,1)',fill:'forwards'});[0,1,2,3].forEach(k=>at(700+k*650,()=>{if(U.tok!==tok)return;tone(700+k*120,.09,{type:'triangle',g:.1});hap('tick')}));at(3300,()=>{if(U.tok===tok){tone(1047,.16,{g:.12});tone(1568,.22,{t:.07,g:.1})}});at(3500,()=>{if(U.tok===tok&&IPG[U.i].k==='load'){hap('success');iNext()}})}
  if(p.k==='ready')at(500,()=>{hap('success');burst(190,330,26,{})});
}
// leave the current page (text fades, options drop away), then show the next one
function iGoTo(n){
  if(U.busy||n<0||n>=IPG.length)return;U.busy=1;U.tok++;
  const b=iq('.ibub'),body=iq('.ipbody');
  b&&b.animate([{opacity:1,transform:'none'},{opacity:0,transform:'scale(.92)'}],{duration:170,fill:'forwards'});
  body&&body.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(36px)'}],{duration:210,easing:'ease-in',fill:'forwards'});
  at(220,()=>{U.busy=0;U.i=n;iRender()});
}
function iNext(){iGoTo(U.i+1)}
function iDlg(){U.dlg=1;const d=document.createElement('div');d.className='ipdlg';d.innerHTML=`<div><b>Add to Home screen</b><p>StudyOS streak widget</p><div class="ipw2">${FLM('#c9b8c3','#1b1e25',34,40)}<b>${U.streak}</b></div><div class="ipdb"><button data-a="dno" type="button">CANCEL</button><button data-a="dyes" type="button">ADD</button></div></div>`;R.appendChild(d);d.animate([{opacity:0},{opacity:1}],{duration:200});sfx.pop();hap('light')}
SCREENS.push({t:'Intro flow',d:'After sign in: questions, then Home',next:'Placement exam',
 spec:{m:'After onboarding and sign in, the new user meets Zip, the study guide. Each page slides in with Zip bouncing and a speech bubble popping, options stagger in, the progress bar grows and a building screen fills before the questions continue. The page after the plan summary is a score page: Zip says where the user starts while a gauge fills to 80 and the number counts up, then Continue opens Home. On the first page the top left shows a Back arrow with the word Back, so a user who tapped Get started by mistake can return to the last onboarding page.',h:'A light tick on every page and every option, a light tap on Continue, a success pattern when the building screen finishes and on the final page.',s:'Your intro track plays from the first tap and keeps going until the user reaches Home. On every page it jumps to that page\'s moment in the track (the same order as your video) and crossfades. Small tones play on top: a pop for the speech bubble, a tick for every option, a check on Continue, a whoosh and sparkle for the building screen and a chime on the last page. The music fades out as Home opens.'},
 html:()=>'<div class="scr ip"><div class="ipt"><button class="ipb" type="button" data-a="back" aria-label="Back"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="ipbt">Back</span></button><div class="ipp"><i></i></div></div><div class="ipm"><div class="ipz">'+znHtml(92)+'</div><div class="ibub"></div></div><div class="ipbody"></div><div class="bar"><button class="btn" type="button" data-a="cta">CONTINUE</button></div></div>',
 play(){
  S.mute=false;U.i=0;U.sel={};U.name='';U.customTime='';U.horizonDays=0;U.hzOpen=0;U.tok=0;U.busy=0;U.shown=0;iRender();
  R.onclick=e=>{
    if(!IS&&S.sound&&S.unlocked)introPlay(0);
    const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,p=IPG[U.i];
    if(a==='opt'){const j=+b.dataset.j;let s=U.sel[U.i]||[];s=p.k==='multi'?(s.includes(j)?s.filter(x=>x!==j):s.concat(j)):[j];U.sel[U.i]=s;if(p.date){U.examDate='';const cb=$('.chip.cal',R);if(cb)cb.innerHTML=CALIC+'Pick a date'}if(p.id==='time'){U.customTime='';const cb2=$('.chip.cal',R);if(cb2)cb2.innerHTML=CLKIC+'Custom time'}$$('.ipo',R).forEach((el,k)=>el.classList.toggle('on',s.includes(el.dataset.j==='99'?99:k)));b.animate([{transform:'scale(.96)'},{transform:'none'}],{duration:200});hap('light');if(p.id==='why')syncMode();if(p.id==='time'){const n=iq('#tnote');if(n)n.innerHTML=timeNote()}persist();iCTA();znSet(iq('.ipm .zn'),'nod')}
    else if(a==='addsub'){addSub()}
    else if(a==='later'){hap('light');U.wdone=1;persist();iNext()}
    else if(a==='ctime'){const d=$('.iptime',R);if(d){try{d.showPicker?d.showPicker():d.click()}catch(e){d.click()}}hap('light')}
    else if(a==='hz'){U.horizonDays=+b.dataset.d;U.hzOpen=0;hap('light');hzRefresh()}
    else if(a==='hzc'){U.hzOpen=U.hzOpen?0:1;hap('light');hzRefresh(true)}
    else if(a==='hzset'){const iv=iq('.v2ci'),v=Math.round(parseFloat(iv&&iv.value));if(!(v>=1&&v<=365)){hap('buzz');iv&&iv.focus();return}U.horizonDays=v;U.hzOpen=0;hap('success');hzRefresh()}
    else if(a==='cal'){const d=$('.ipdate',R);if(d){try{d.showPicker?d.showPicker():d.click()}catch(e){d.click()}}hap('light')}
    else if(a==='cta'){if(!iOK())return;if(p.k==='remind'&&!U.wdone){widgetStep(b);return}sfx.check();hap('light');const pr=persist();if(U.i===IPG.length-1){introStop(900);hap('success');try{opts.onIntroDone&&opts.onIntroDone(pr)}catch(e){}at(260,()=>go(IDX('Placement exam')));return}iNext()}
    else if(a==='back'&&U.i>0){hap('tick');iGoTo(U.i-1)}
    else if(a==='back'){sfx.tick();hap('light');opts.onBack&&opts.onBack()}
    else if(a==='dno'||a==='dyes'){const d=iq('.ipdlg');if(d)d.remove();sfx.check();hap('light');iNext()}
  };
  R.oninput=e=>{if(e.target.classList.contains('ipi')){U.name=e.target.value;persist();iCTA()}};
  R.onkeydown=e=>{if(e.key==='Enter'&&e.target.classList&&e.target.classList.contains('ipai')){e.preventDefault();addSub()}if(e.key==='Enter'&&e.target.classList&&e.target.classList.contains('v2ci')){e.preventDefault();const bt=iq('[data-a=hzset]');bt&&bt.click()}};
  R.onchange=e=>{if(e.target.classList.contains('iptime')&&e.target.value){U.customTime=e.target.value;U.sel[U.i]=[99];const b=$('.chip.cal',R);if(b)b.innerHTML=CLKIC+fmtClock(U.customTime);$$('.ipo',R).forEach(el=>el.classList.toggle('on',el.dataset.j==='99'));const n=iq('#tnote');if(n)n.innerHTML=timeNote();hap('success');persist();iCTA();znSet(iq('.ipm .zn'),'nod');return}if(e.target.classList.contains('ipdate')&&e.target.value){U.examDate=e.target.value;U.sel[U.i]=[99];const b=$('.chip.cal',R);if(b){b.lastChild&&0;b.innerHTML=CALIC+MON(new Date(U.examDate+'T12:00:00'))}$$('.ipo',R).forEach(el=>el.classList.toggle('on',el.dataset.j==='99'));hap('success');persist();iCTA();znSet(iq('.ipm .zn'),'nod')}};
 }});



Object.assign(sfx,{
 tick(){},pop(){},check(){},whoosh(){},coin(){},slam(){},
 right(){tone(1047,.1,{g:.2});tone(1568,.32,{t:.09,g:.2});tone(2093,.22,{t:.09,g:.04})},
 wrong(){tone(233,.16,{f2:175,g:.32,type:'triangle'});tone(175,.3,{t:.13,f2:123,g:.32,type:'triangle'})},
 cel(){[1047,1319,1568,2093].forEach((f,i)=>{tone(f,.42,{t:i*.11,g:.15});tone(f*2,.2,{t:i*.11,g:.025})})},
 gem(){tone(1760,.08,{g:.14});tone(2349,.24,{t:.06,g:.14})},
 level(){sfx.cel()}
});
const X={q:-1,queue:[],sel:null,res:{},combo:0,best:0,xp:0,t0:0,ok:0,tot:0,goal:7,age:'',email:'',pw:'',first:'',last:'',st:0,fr:0,friends:2,sheet:null,tries:{}};

const nm=()=>(U.name.trim()||X.first.trim()||'Aisha');
const IC={
 x:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
 back:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
 ok:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#0d2a1c" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
 no:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#2a0d12" stroke-width="3.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
 tk:'<img src="/icons/tick.png" alt="" draggable="false" style="width:22px;height:22px;display:block">',
 g:'<svg viewBox="0 0 24 24" width="20" height="20"><path d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 01-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z" fill="#4285f4"/><path d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.600-4.100H3.100v2.600A10 10 0 0012 22z" fill="#34a853"/><path d="M6.400 14c-.2-.6-.3-1.300-.3-2s.1-1.400.3-2V7.400H3.100a10 10 0 000 9.200z" fill="#fbbc05"/><path d="M12 5.900c1.500 0 2.800.5 3.800 1.500l2.800-2.800A10 10 0 003.100 7.400L6.400 10c.8-2.300 3-4.100 5.600-4.100z" fill="#ea4335"/></svg>',
 mail:'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#c9b8c3" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-6"/></svg>',
 sub:{
  English:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 7.500c4.200-2 8.600-1.800 12 .8v18.200c-3.400-2.400-7.800-2.600-12-.7z" fill="currentColor"/><path d="M29 7.500c-4.200-2-8.600-1.800-12 .8v18.200c3.400-2.400 7.800-2.600 12-.7z" fill="currentColor" opacity=".55"/><path d="M6 11.500c2-.7 4-.6 6 .2M6 15.500c2-.7 4-.6 6 .2" fill="none"/></svg>',
  Physics:'<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="3.600" fill="currentColor"/><g fill="currentColor" opacity=".7" fill-rule="evenodd"><path id="o1" d="M16 6c6.600 0 12 4.500 12 10s-5.400 10-12 10S4 21.500 4 16 9.400 6 16 6zm0 2.600c-5 0-9.200 3.400-9.200 7.400s4.200 7.400 9.200 7.400 9.200-3.400 9.200-7.400S21 8.600 16 8.600z"/><path transform="rotate(60 16 16)" d="M16 6c6.600 0 12 4.500 12 10s-5.400 10-12 10S4 21.500 4 16 9.400 6 16 6zm0 2.600c-5 0-9.200 3.400-9.200 7.400s4.200 7.400 9.200 7.400 9.200-3.400 9.200-7.400S21 8.600 16 8.600z"/><path transform="rotate(120 16 16)" d="M16 6c6.600 0 12 4.500 12 10s-5.400 10-12 10S4 21.500 4 16 9.400 6 16 6zm0 2.600c-5 0-9.200 3.400-9.200 7.400s4.200 7.400 9.200 7.400 9.200-3.400 9.200-7.400S21 8.600 16 8.600z"/></g></svg>',
  Chemistry:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M11.500 3h9a1.300 1.300 0 010 2.600H19.500v7.200l7.100 11.800A3.600 3.600 0 0123.500 30H8.500a3.600 3.600 0 01-3.100-5.400l7.100-11.800V5.600h-1a1.300 1.300 0 010-2.600z" fill="currentColor" opacity=".55"/><path d="M9.600 19h12.800l3.200 5.400A3.600 3.600 0 0123.500 30H8.500a3.600 3.600 0 01-3.100-5.600z" fill="currentColor"/><circle cx="13" cy="23.500" r="1.400" fill="#fff" opacity=".55"/><circle cx="19" cy="25.200" r="1" fill="#fff" opacity=".55"/></svg>',
  Maths:'<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="3" width="26" height="26" rx="7" fill="currentColor" opacity=".35"/><path d="M14 8h4v6h6v4h-6v6h-4v-6H8v-4h6z" fill="currentColor"/></svg>',
  Biology:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M15 29V15h2v14z" fill="currentColor"/><path d="M16 16C7 16 3.500 10 3.500 4c9 0 12.500 5 12.500 12z" fill="currentColor" opacity=".6"/><path d="M16 20c8 0 12.500-5 12.500-11-8.500 0-12.500 4.500-12.500 11z" fill="currentColor"/></svg>',
  'Computer Science':'<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="5" width="26" height="17" rx="4" fill="currentColor"/><path d="M12 11l-3.500 3.500L12 18M20 11l3.500 3.500L20 18" fill="none" stroke="#0f1317" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/><rect x="11" y="24" width="10" height="3" rx="1.500" fill="currentColor" opacity=".6"/></svg>',
  History:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 4h16v3c0 4.500-3 6-4 9 1 3 4 4.500 4 9v3H8v-3c0-4.500 3-6 4-9-1-3-4-4.500-4-9z" fill="currentColor" opacity=".6"/><path d="M12 25h8v3h-8z" fill="currentColor"/></svg>',
  Other:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 5h15a4 4 0 014 4v18H9a4 4 0 01-4-4z" fill="currentColor" opacity=".6"/><path d="M9 21h15v6H9a2 2 0 010-4z" fill="currentColor"/></svg>'
 }
};
/* Placement exam: a big question pool for each subject. Every time the exam starts (each new account,
   each retry) one question per subject is picked at random, and answer options are shuffled. The last
   questions shown on this phone are skipped, so users see different questions. */
const QPOOL={
 English:[
  {k:'blank',h:'Complete the sentence',pre:'Neither of the students',post:'ready for the test.',bank:['were','was','are','be'],a:'was',why:'"Neither" is singular, so it takes "was".'},
  {k:'blank',h:'Complete the sentence',pre:'She has lived here',post:'2019.',bank:['for','since','from','during'],a:'since',why:'Use "since" with a starting point in time.'},
  {k:'blank',h:'Complete the sentence',pre:'If I',post:'you, I would study harder.',bank:['was','am','were','be'],a:'were',why:'The second conditional uses "were" for every person.'},
  {k:'blank',h:'Complete the sentence',pre:'Each of the boys',post:'his own book.',bank:['have','has','having','are'],a:'has',why:'"Each" is singular, so it takes "has".'},
  {k:'mc',h:'Which word is a synonym of "rapid"?',opts:['Slow','Quick','Heavy','Quiet'],a:1,why:'"Rapid" means fast, so "quick" is the synonym.'},
  {k:'mc',h:'Which sentence is correct?',opts:['He don\u2019t like tea.','He doesn\u2019t likes tea.','He doesn\u2019t like tea.','He not like tea.'],a:2,why:'After "doesn\u2019t" the verb stays in its base form: like.'},
  {k:'grid',h:'Choose the antonym of "ancient"',opts:['Old','Modern','Huge','Famous'],a:1,why:'Ancient means very old; the opposite is modern.'},
  {k:'pairs',h:'Match each word to its opposite',L:['Brave','Early','Rich','Wide'],Rt:['Late','Narrow','Poor','Cowardly'],map:{Brave:'Cowardly',Early:'Late',Rich:'Poor',Wide:'Narrow'},why:'Brave–cowardly, early–late, rich–poor, wide–narrow.'},
  {k:'mc',h:'Choose the correctly punctuated sentence',opts:['Its raining, so bring you\u2019re coat.','It\u2019s raining, so bring your coat.','Its\u2019 raining so bring your coat.','It\u2019s raining so, bring you\u2019re coat.'],a:1,why:'\u201cIt\u2019s\u201d = it is; \u201cyour\u201d shows ownership; the comma goes before \u201cso\u201d.'},
  {k:'blank',h:'Complete the sentence',pre:'By the time we arrived, the film',post:'.',bank:['started','has started','had started','was start'],a:'had started',why:'The past perfect shows an action finished before another past action.'},
  {k:'grid',h:'Which word means \u201cto make something less severe\u201d?',opts:['Aggravate','Mitigate','Exaggerate','Fabricate'],a:1,why:'To mitigate is to reduce how bad something is.'}
 ],
 Physics:[
  {k:'mc',h:'A 2 kg trolley accelerates at 3 m/s\u00b2. What net force acts on it?',opts:['1.5 N','5 N','6 N','9 N'],a:2,why:'F = m \u00d7 a = 2 kg \u00d7 3 m/s\u00b2 = 6 N.'},
  {k:'mc',h:'A car travels 120 m in 6 s. What is its average speed?',opts:['20 m/s','18 m/s','72 m/s','26 m/s'],a:0,why:'Speed = distance \u00f7 time = 120 \u00f7 6 = 20 m/s.'},
  {k:'grid',h:'What is the SI unit of power?',opts:['Joule','Newton','Watt','Pascal'],a:2,why:'Power is measured in watts (1 W = 1 J/s).'},
  {k:'mc',h:'A 12 V battery drives 3 A through a resistor. What is its resistance?',opts:['36 \u03a9','4 \u03a9','15 \u03a9','0.25 \u03a9'],a:1,why:'R = V \u00f7 I = 12 \u00f7 3 = 4 \u03a9.'},
  {k:'grid',h:'Which wave needs a medium to travel?',opts:['Light','Radio','Sound','X-ray'],a:2,why:'Sound is a mechanical wave and cannot travel through a vacuum.'},
  {k:'mc',h:'A 5 kg box is lifted 2 m (g = 10 m/s\u00b2). How much energy does it gain?',opts:['10 J','50 J','100 J','25 J'],a:2,why:'Ep = m \u00d7 g \u00d7 h = 5 \u00d7 10 \u00d7 2 = 100 J.'},
  {k:'pairs',h:'Match each quantity to its unit',L:['Force','Energy','Current','Pressure'],Rt:['Ampere','Pascal','Newton','Joule'],map:{Force:'Newton',Energy:'Joule',Current:'Ampere',Pressure:'Pascal'},why:'Force N, energy J, current A, pressure Pa.'},
  {k:'blank',h:'Complete the sentence',pre:'Every action has an equal and opposite',post:'.',bank:['force','reaction','motion','mass'],a:'reaction',why:'This is Newton\u2019s third law.'},
  {k:'mc',h:'A ball is dropped from rest. What is its speed after 3 s? (g = 10 m/s\u00b2)',opts:['3 m/s','10 m/s','30 m/s','45 m/s'],a:2,why:'v = u + gt = 0 + 10 \u00d7 3 = 30 m/s.'},
  {k:'mc',h:'Two 6 \u03a9 resistors are connected in parallel. What is the total resistance?',opts:['12 \u03a9','6 \u03a9','3 \u03a9','0.5 \u03a9'],a:2,why:'1/R = 1/6 + 1/6 = 1/3, so R = 3 \u03a9.'},
  {k:'grid',h:'A wave has frequency 50 Hz and wavelength 4 m. What is its speed?',opts:['12.5 m/s','54 m/s','200 m/s','46 m/s'],a:2,why:'v = f \u00d7 \u03bb = 50 \u00d7 4 = 200 m/s.'}
 ],
 Chemistry:[
  {k:'pairs',h:'Tap the matching pairs',L:['Na','Fe','K','Au'],Rt:['Gold','Sodium','Iron','Potassium'],map:{Na:'Sodium',Fe:'Iron',K:'Potassium',Au:'Gold'},why:'Na is sodium, Fe is iron, K is potassium and Au is gold.'},
  {k:'pairs',h:'Match each formula to its name',L:['H\u2082O','CO\u2082','NaCl','CH\u2084'],Rt:['Methane','Salt','Water','Carbon dioxide'],map:{'H\u2082O':'Water','CO\u2082':'Carbon dioxide','NaCl':'Salt','CH\u2084':'Methane'},why:'H\u2082O water, CO\u2082 carbon dioxide, NaCl salt, CH\u2084 methane.'},
  {k:'mc',h:'What is the pH of pure water at 25 \u00b0C?',opts:['0','7','10','14'],a:1,why:'Pure water is neutral, pH 7.'},
  {k:'grid',h:'Which gas do plants take in for photosynthesis?',opts:['Oxygen','Nitrogen','Carbon dioxide','Hydrogen'],a:2,why:'Plants use carbon dioxide and water to make glucose.'},
  {k:'mc',h:'How many protons does a carbon atom have?',opts:['4','6','8','12'],a:1,why:'Carbon\u2019s atomic number is 6, so it has 6 protons.'},
  {k:'grid',h:'Which of these is a noble gas?',opts:['Chlorine','Neon','Oxygen','Sodium'],a:1,why:'Neon is in group 18, the noble gases.'},
  {k:'blank',h:'Complete the sentence',pre:'An acid reacts with a base to form a salt and',post:'.',bank:['oxygen','water','hydrogen','carbon'],a:'water',why:'Neutralisation: acid + base \u2192 salt + water.'},
  {k:'mc',h:'Which particle has a negative charge?',opts:['Proton','Neutron','Electron','Nucleus'],a:2,why:'Electrons carry a negative charge.'},
  {k:'mc',h:'How many moles are in 22 g of CO\u2082? (C = 12, O = 16)',opts:['0.5 mol','1 mol','2 mol','22 mol'],a:0,why:'Mr of CO\u2082 = 44, so 22 \u00f7 44 = 0.5 mol.'},
  {k:'grid',h:'What type of bond holds the atoms in a water molecule together?',opts:['Ionic','Covalent','Metallic','Hydrogen'],a:1,why:'O and H share electrons: covalent bonds. Hydrogen bonds are between molecules.'},
  {k:'mc',h:'Balance: _H\u2082 + O\u2082 \u2192 _H\u2082O. What are the missing numbers?',opts:['1 and 1','2 and 2','2 and 1','1 and 2'],a:1,why:'2H\u2082 + O\u2082 \u2192 2H\u2082O gives 4 H and 2 O on each side.'}
 ],
 Maths:[
  {k:'grid',h:'Solve for x:  3x + 5 = 20',opts:['x = 3','x = 5','x = 6','x = 15'],a:1,why:'3x = 20 \u2212 5 = 15, so x = 5.'},
  {k:'grid',h:'Solve for x:  2x \u2212 7 = 9',opts:['x = 1','x = 8','x = 6','x = 16'],a:1,why:'2x = 9 + 7 = 16, so x = 8.'},
  {k:'mc',h:'What is 15% of 80?',opts:['8','12','15','20'],a:1,why:'0.15 \u00d7 80 = 12.'},
  {k:'mc',h:'The angles of a triangle are 50\u00b0 and 60\u00b0. What is the third angle?',opts:['70\u00b0','80\u00b0','90\u00b0','110\u00b0'],a:0,why:'180 \u2212 50 \u2212 60 = 70\u00b0.'},
  {k:'grid',h:'What is \u221a144?',opts:['11','12','14','72'],a:1,why:'12 \u00d7 12 = 144.'},
  {k:'mc',h:'Area of a rectangle 7 cm by 4 cm?',opts:['11 cm\u00b2','22 cm\u00b2','28 cm\u00b2','47 cm\u00b2'],a:2,why:'Area = 7 \u00d7 4 = 28 cm\u00b2.'},
  {k:'grid',h:'Simplify:  2\u00b3 \u00d7 2\u00b2',opts:['2\u2075','2\u2076','4\u2075','2\u00b9'],a:0,why:'Add the powers: 3 + 2 = 5.'},
  {k:'mc',h:'What is the mean of 4, 8, 10 and 6?',opts:['6','7','8','28'],a:1,why:'(4 + 8 + 10 + 6) \u00f7 4 = 28 \u00f7 4 = 7.'},
  {k:'grid',h:'Solve:  x\u00b2 \u2212 5x + 6 = 0',opts:['x = 1 or 6','x = 2 or 3','x = \u22122 or \u22123','x = 5 or 6'],a:1,why:'(x \u2212 2)(x \u2212 3) = 0, so x = 2 or 3.'},
  {k:'mc',h:'A price of 200 rises by 10% and then falls by 10%. What is the new price?',opts:['200','198','202','180'],a:1,why:'200 \u00d7 1.1 = 220, then 220 \u00d7 0.9 = 198.'},
  {k:'mc',h:'What is the gradient of the line through (1, 2) and (3, 8)?',opts:['2','3','4','6'],a:1,why:'(8 \u2212 2) \u00f7 (3 \u2212 1) = 6 \u00f7 2 = 3.'}
 ],
 Biology:[
  {k:'mc',h:'Which part of a cell makes most of its ATP?',opts:['Ribosome','Nucleus','Mitochondria','Golgi body'],a:2,why:'Mitochondria release energy from glucose and store it as ATP.'},
  {k:'grid',h:'Which blood cells fight infection?',opts:['Red cells','White cells','Platelets','Plasma'],a:1,why:'White blood cells are part of the immune system.'},
  {k:'mc',h:'Where does photosynthesis take place in a plant cell?',opts:['Chloroplast','Vacuole','Cell wall','Nucleus'],a:0,why:'Chloroplasts contain chlorophyll, which captures light.'},
  {k:'pairs',h:'Match each organ to its job',L:['Heart','Lungs','Kidneys','Stomach'],Rt:['Filter blood','Pump blood','Digest food','Exchange gases'],map:{Heart:'Pump blood',Lungs:'Exchange gases',Kidneys:'Filter blood',Stomach:'Digest food'},why:'Heart pumps, lungs exchange gases, kidneys filter, stomach digests.'},
  {k:'grid',h:'Which molecule carries genetic information?',opts:['ATP','DNA','Glucose','Protein'],a:1,why:'DNA stores the genetic code.'},
  {k:'mc',h:'How many chambers does a human heart have?',opts:['2','3','4','6'],a:2,why:'Two atria and two ventricles.'},
  {k:'blank',h:'Complete the sentence',pre:'Plants release',post:'during photosynthesis.',bank:['carbon dioxide','oxygen','nitrogen','water'],a:'oxygen',why:'Oxygen is the by-product of photosynthesis.'},
  {k:'mc',h:'Which enzyme in saliva starts digesting starch?',opts:['Pepsin','Lipase','Amylase','Trypsin'],a:2,why:'Salivary amylase breaks starch into sugars.'},
  {k:'mc',h:'Two Bb parents have a child. What is the chance it is bb?',opts:['0%','25%','50%','75%'],a:1,why:'Bb \u00d7 Bb gives BB, Bb, Bb, bb: 1 in 4 is bb.'},
  {k:'grid',h:'In which part of the cell does the Krebs cycle happen?',opts:['Cytoplasm','Nucleus','Mitochondrial matrix','Ribosome'],a:2,why:'The Krebs cycle takes place in the matrix of the mitochondria.'},
  {k:'mc',h:'Which hormone lowers blood glucose?',opts:['Glucagon','Adrenaline','Insulin','Thyroxine'],a:2,why:'Insulin makes cells take up glucose and the liver store it as glycogen.'}
 ]
};
const QTOPIC={"English": ["Grammar", "Grammar", "Grammar", "Grammar", "Vocabulary", "Grammar", "Vocabulary", "Vocabulary", "Punctuation", "Tenses", "Vocabulary"], "Physics": ["Forces", "Motion", "Units", "Electricity", "Waves", "Energy", "Units", "Forces", "Motion", "Electricity", "Waves"], "Chemistry": ["Elements", "Compounds", "Acids", "Reactions", "Atoms", "Periodic table", "Acids", "Atoms", "Moles", "Bonding", "Equations"], "Maths": ["Algebra", "Algebra", "Percentages", "Geometry", "Numbers", "Geometry", "Powers", "Statistics", "Quadratics", "Percentages", "Graphs"], "Biology": ["Cells", "Blood", "Plants", "Organs", "Genetics", "Heart", "Plants", "Digestion", "Genetics", "Respiration", "Hormones"]};
const QLEVEL={"English": ["m", "e", "m", "m", "e", "e", "e", "m", "h", "h", "h"], "Physics": ["m", "e", "e", "m", "e", "m", "m", "e", "h", "h", "h"], "Chemistry": ["e", "m", "e", "e", "m", "m", "m", "e", "h", "h", "h"], "Maths": ["e", "m", "m", "e", "e", "e", "m", "m", "h", "h", "h"], "Biology": ["m", "e", "e", "m", "e", "e", "m", "m", "h", "h", "h"]};
const QSUBJ=['English','Physics','Chemistry','Maths','Biology'];
const qRnd=n=>{try{const u=new Uint32Array(1);crypto.getRandomValues(u);return u[0]%n}catch(_){return Math.floor(Math.random()*n)}};
const qShuf=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const k=qRnd(i+1);[a[i],a[k]]=[a[k],a[i]]}return a};
const QSEEN='studyos_exam_seen';
const Q=[];
const QLVNAME={e:'Easy',m:'Medium',h:'Hard'};
let QMODE=(()=>{try{const v=localStorage.getItem('studyos_exam_mode');return /^[emh]$/.test(v||'')?v:'m'}catch(_){return 'm'}})();
function setExamMode(m){if(!/^[emh]$/.test(m))return;QMODE=m;try{localStorage.setItem('studyos_exam_mode',m)}catch(_){}newExam()}
function newExam(){
  let seen={};try{seen=JSON.parse(localStorage.getItem(QSEEN)||'{}')||{}}catch(_){seen={}}
  Q.length=0;
  QSUBJ.forEach(s=>{
    const pool=QPOOL[s],lv=QLEVEL[s]||[],key=s+':'+QMODE;
    // only questions of the chosen level (falls back to the whole pool if a level is empty)
    let cand=pool.map((_,i)=>i).filter(i=>(lv[i]||'m')===QMODE);if(!cand.length)cand=pool.map((_,i)=>i);
    const last=Array.isArray(seen[key])?seen[key]:[];
    let pick=cand.filter(i=>!last.includes(i));if(!pick.length)pick=cand.slice();
    const i=pick[qRnd(pick.length)];seen[key]=[i,...last.filter(x=>x!==i)].slice(0,Math.max(1,cand.length-1));
    const q=Object.assign({s,topic:(QTOPIC[s]&&QTOPIC[s][i])||s,lv:lv[i]||'m'},JSON.parse(JSON.stringify(pool[i])));
    if(q.k==='mc'||q.k==='grid'){const right=q.opts[q.a];q.opts=qShuf(q.opts);q.a=q.opts.indexOf(right)}
    else if(q.k==='blank')q.bank=qShuf(q.bank);
    else if(q.k==='pairs'){q.L=qShuf(q.L);q.Rt=qShuf(q.Rt)}
    Q.push(q);
  });
  try{localStorage.setItem(QSEEN,JSON.stringify(seen))}catch(_){}
}
newExam();
const BKB=(a='back')=>`<button class="xi bk" data-a="${a}" type="button" aria-label="Back">${IC.back}Back</button>`;
const GEM=w=>`<svg viewBox="6 -41 453 548" shape-rendering="geometricPrecision" style="width:${w*385/466}px;height:${w}px;display:block"><path d="M175 5L275 35L395 130L415 335L385 425L215 462L50 250Z" fill="#ff4a6d"/><path d="M275 35L205 205L210 232L285 350L412 335L275 35Z" fill="#ff617f"/><path d="M275 35L395 130L415 335L412 335Z" fill="#f993ac"/><path d="M50 250L210 232L285 350L215 462Z" fill="#ff335f"/><path d="M285 350L412 335L385 425L215 462Z" fill="#ff4a6d"/></svg>`;
const FLAME=(w,h)=>FLM('#f0243a','#ff9a3a',w,h);
const dots='<div class="xdots"><i></i><i></i><i></i></div>';
const MZ=()=>znHtml(92);
const nx=h=>`<div class="scr nx">${h}</div>`;
const btn=(t,a,o='')=>`<button class="xbtn ${o}" type="button" data-a="${a}">${t}</button>`;
const goT=(t,d=0)=>at(d,()=>go(IDX(t)));
const fx=(el,kf,o)=>el&&el.animate(kf,Object.assign({duration:350,easing:'cubic-bezier(.2,.9,.3,1)',fill:'both'},o));
const rise=(sel,d=0,st=60)=>$$(sel,R).forEach((el,i)=>el.animate([{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'none'}],{duration:380,delay:d+i*st,easing:'cubic-bezier(.2,.9,.3,1)',fill:'backwards'}));

/* ================= 1. PLACEMENT EXAM ================= */
function qCur(){return Q[X.queue[X.q]]}
const BOLTIC='<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M13.6 2.6 5.2 13.1c-.5.6-.1 1.5.7 1.5h4.2l-1.3 6.2c-.2.8.8 1.2 1.3.6l8.6-10.6c.5-.6.1-1.5-.7-1.5h-4.2l1.2-5.7c.2-.8-.8-1.2-1.4-.5z" fill="#e8a83a"/></svg>';
const xpNow=()=>examXp(X.log||[],QMODE);
function xTop(){const n=Q.length+Object.keys(X.tries).filter(k=>X.tries[k]>0).length;return `<div class="xt">${BKB('quit')}<div class="xp"><i style="width:${Math.max(4,Math.min(100,X.done/Math.max(n,1)*100))}%"></i></div><div class="v2xpc" id="xpc" aria-label="Exam XP">${BOLTIC}<b>${xpNow().net}</b><small>/ 100 XP</small></div></div>`}
function exHtml(){
 return nx(`<div id="xtop"></div><div class="xb" id="xb"></div><div class="xbar" id="xbar"></div>`);
}
function exModeHtml(){
 const D=[['e','Easy','Warm-up questions','#6fcf97',1],['m','Medium','A balanced mix','#e8a83a',2],['h','Hard','A real challenge','#ff7a85',3]];
 const bars=n=>`<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3" y="14" width="4.5" height="7" rx="1.4" fill="currentColor"/><rect x="9.8" y="9" width="4.5" height="12" rx="1.4" fill="currentColor" opacity="${n>=2?1:.22}"/><rect x="16.5" y="3" width="4.5" height="18" rx="1.4" fill="currentColor" opacity="${n>=3?1:.22}"/></svg>`;
 return `<div class="v2md" role="radiogroup" aria-label="Exam difficulty">${D.map(([k,l,s,c,n])=>`<button type="button" class="xmd v2m${QMODE===k?' on':''}" data-a="lvl" data-l="${k}" role="radio" aria-checked="${QMODE===k}" style="--c:${c}"><i class="v2mi">${bars(n)}</i><b>${l}</b><small>${s}</small><em>${esc0(T('Miss: -{0} XP',EXAM_XP[k].wrong))}</em></button>`).join('')}</div>`;
}
function exListHtml(){
 return Q.map(q=>`<div class="v2sq" style="--sc:${SC[q.s]}"><span class="v2si">${IC.sub[q.s]}</span><div><b>${tr(q.s)}</b><small>${esc0(tr(q.topic))}</small></div><em>+20 XP</em></div>`).join('');
}
function exIntro(){
 $('#xtop').innerHTML=`<div class="xt">${BKB()}</div>`;$('#xbar').style.visibility='visible';
 $('#xb').classList.add('xbi');$('#xbar').classList.add('xbi');$('#xb').scrollTop=0;
 $('#xb').innerHTML=`<div class="xz" style="margin-top:14px">${MZ()}<div class="xbub">Pick a level. You get one question from each subject, worth 20 XP each. Right answers add XP, wrong ones take some away.</div></div>
 <div class="xmlab">Choose your level</div>${exModeHtml()}
 <div class="xmlab" style="margin-top:14px">${tr('Your 5 questions \u00b7 100 XP in total')}</div><div class="xl v2sl" id="xlist">${exListHtml()}</div>`;
 $('#xbar').innerHTML=btn('Start exam','start')+'<div style="text-align:center;font:600 12.5px var(--body);color:#6f7b86;margin-top:10px">Takes about 2 minutes. No pressure.</div>';
 rise('#xb .xz,#xb .xmlab,#xb .xmd,#xb .v2sq',60,55);fx($('#xbar'),[{transform:'translateY(40px)',opacity:0},{transform:'none',opacity:1}],{delay:380});
 hap('tick');
}
function exPickMode(b){
 const m=b.dataset.l;if(!m||m===QMODE)return;setExamMode(m);
 $$('.xmd',R).forEach(el=>{const on=el.dataset.l===m;el.classList.toggle('on',on);el.setAttribute('aria-checked',on)});
 b.animate([{transform:'scale(.92)'},{transform:'scale(1.05)'},{transform:'none'}],{duration:280,easing:'ease-out'});
 sfx.tick(m==='e'?0:m==='m'?2:4);hap('tick');
 const L=$('#xlist');if(L){L.innerHTML=exListHtml();$$('#xlist .v2sq',R).forEach((el,i)=>el.animate([{opacity:0,transform:'translateX(18px)'},{opacity:1,transform:'none'}],{duration:300,delay:i*45,easing:'cubic-bezier(.2,.9,.3,1)',fill:'backwards'}))}
}
function exQ(){
 const q=qCur();X.sel=null;X.sheet=null;X.m=0;X.pm={};X.sl=null;X.sr=null;X.qs=performance.now();
 X.done=X.q;$('#xtop').innerHTML=xTop();
 let b=`<div class="v2qh" style="--sc:${SC[q.s]}"><span class="v2si">${IC.sub[q.s]}</span><div class="v2qt"><b>${tr(q.s)}</b><small>${esc0(tr(q.topic))}${X.tries[X.queue[X.q]]?' \u00b7 '+tr('Second try'):''}</small></div><div class="v2qn"><small>Question</small><b>${X.q+1}<i>/${X.queue.length}</i></b></div></div>`;
 if(q.k==='mc')b+=`<h2 class="xh">${q.h}</h2><div class="xl">${q.opts.map((o,i)=>`<button class="xo" type="button" data-a="pick" data-j="${i}"><span class="xk">${i+1}</span>${o}</button>`).join('')}</div>`;
 if(q.k==='grid')b+=`<h2 class="xh">${q.h}</h2><div class="xg">${q.opts.map((o,i)=>`<button class="xo" type="button" data-a="pick" data-j="${i}">${o}</button>`).join('')}</div>`;
 if(q.k==='blank')b+=`<h2 class="xh">${q.h}</h2><div class="xs">${q.pre} <span class="xslot" id="xslot" data-a="unslot"></span> ${q.post}</div><div class="xbank">${q.bank.map((w,i)=>`<button class="xo" type="button" data-a="word" data-j="${i}">${w}</button>`).join('')}</div>`;
 if(q.k==='pairs')b+=`<h2 class="xh">${q.h}</h2><div class="xpr">${[0,1,2,3].map(i=>`<button class="xo" type="button" data-a="pl" data-v="${q.L[i]}">${q.L[i]}</button><button class="xo" type="button" data-a="pr" data-v="${q.Rt[i]}">${q.Rt[i]}</button>`).join('')}</div>`;
 $('#xb').classList.remove('xbi');$('#xbar').classList.remove('xbi');$('#xb').innerHTML=b;$('#xb').style.setProperty('--sc',SC[q.s]);
 $('#xbar').innerHTML=q.k==='pairs'?'':btn('Check','check').replace('<button','<button disabled');
 rise('#xb > *, #xb .xo',0,50);
}
function exCheck(){
 const q=qCur(),qi=X.queue[X.q];let ok,ans;
 if(q.k==='blank'){ok=X.sel===q.a;ans=q.pre+' '+q.a+' '+q.post}
 else if(q.k==='pairs'){ok=X.m<=1;ans=''}
 else{ok=X.sel===q.a;ans=q.opts[q.a]}
 X.tries[qi]=X.tries[qi]||0;
 if(q.k==='mc'||q.k==='grid'){$$('.xo',R).forEach((el,i)=>{el.style.pointerEvents='none';el.classList.remove('on');if(i===q.a)el.classList.add('ok');else if(i===X.sel)el.classList.add('bad')})}
 if(q.k==='blank'){$('#xslot').style.borderColor=ok?'#6fcf97':'#f0707a';$('#xslot').style.color=ok?'#8fe3b2':'#ff9aa2'}
 if(ok){X.combo++;X.best=Math.max(X.best,X.combo);if(X.res[q.s]===undefined)X.res[q.s]=1;X.ok++;sfx.right();hap(X.combo>=3?'hard':'success');if(X.combo>=3)at(180,()=>{sfx.cel();hap('heavy')})}
 else{X.combo=0;if(X.res[q.s]===undefined)X.res[q.s]=0;sfx.wrong();hap('buzz');
  if(!X.tries[qi]){X.tries[qi]=1;X.queue.push(qi)}}
 X.tot++;
 X.log=X.log||[];X.log.push({subject:q.s,ok:!!ok});X.qt=X.qt||{};X.qt[q.s]=(X.qt[q.s]||0)+Math.max(0,(performance.now()-(X.qs||performance.now()))/1000);
 const xr=EXAM_XP[QMODE]||EXAM_XP.m;X.xp=xpNow().net;
 const P=['Great job!','Excellent!','Nice work!','Perfect!'];
 const ttl=ok?(X.combo>=3?X.combo+' in a row!':P[X.q%P.length]):'Not quite';
 const sh=document.createElement('div');sh.className='xsh '+(ok?'ok':'bad');
 sh.innerHTML=`<h3><span class="xc" style="background:${ok?'#6fcf97':'#f0707a'}">${ok?IC.ok:IC.no}</span>${ttl}<em class="v2xpf ${ok?'ok':'bad'}">${ok?'+'+xr.right:'\u2212'+xr.wrong} XP</em></h3><p>${ok?q.why:(ans?'Correct answer: <b>'+ans+'</b><br>':'')+q.why}</p>${btn(X.q>=X.queue.length-1?'Finish':'Continue','next',ok?'g':'r')}`;
 R.appendChild(sh);$('#xbar').style.visibility='hidden';
 sh.animate([{transform:'translateY(100%)'},{transform:'translateY(-6px)',offset:.7},{transform:'none'}],{duration:380,easing:'ease-out'});
 X.done=X.q+1;$('#xtop').innerHTML=xTop();{const xc=$('#xpc');if(xc)xc.animate([{transform:'scale(1)'},{transform:'scale(1.25)'},{transform:'scale(1)'}],{duration:480,easing:'ease-out'})}
 if(ok)burst(190,690,X.combo>=3?26:12,{up:true,colors:['#6fcf97','#c9b8c3','#e8a83a'],speed:300,fall:200,life:1000});
}
function exPlay(){
 Object.assign(X,{q:-1,queue:[0,1,2,3,4],sel:null,res:{},combo:0,best:0,xp:0,ok:0,tot:0,done:0,tries:{},t0:0,log:[],qt:{}});
 S.mute=false;exIntro();
 R.onclick=e=>{
  const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
  if(a==='back'){sfx.tick();hap('light');go(IDX('Intro flow'));return}
  if(a==='quit'){hap('medium');newExam();Object.assign(X,{q:-1,queue:[0,1,2,3,4],sel:null,res:{},combo:0,best:0,xp:0,ok:0,tot:0,done:0,tries:{},log:[],qt:{}});const o=$('.xsh',R);if(o)o.remove();exIntro();return}
  if(a==='lvl'){exPickMode(b);return}
  if(a==='start'){X.q=0;X.t0=performance.now();sfx.whoosh(.4);hap('medium');exQ();return}
  const q=X.q>=0&&qCur();
  if(a==='pick'){const j=+b.dataset.j;X.sel=j;$$('.xo',R).forEach((el,i)=>el.classList.toggle('on',i===j));const c=$('[data-a=check]');c.disabled=false;sfx.tick(j);hap('tick');b.animate([{transform:'scale(.97)'},{transform:'none'}],{duration:160})}
  else if(a==='word'){const w=q.bank[+b.dataset.j];if(b.classList.contains('gh'))return;$$('.xbank .xo',R).forEach(el=>el.classList.remove('gh'));b.classList.add('gh');X.sel=w;const s=$('#xslot');s.textContent=w;s.classList.add('f');s.animate([{transform:'scale(.7)'},{transform:'scale(1.1)'},{transform:'none'}],{duration:240});$('[data-a=check]').disabled=false;sfx.pop();hap('light')}
  else if(a==='unslot'){if(X.sel==null)return;X.sel=null;const s=$('#xslot');s.textContent='';s.classList.remove('f');$$('.xbank .xo',R).forEach(el=>el.classList.remove('gh'));$('[data-a=check]').disabled=true;sfx.tick();hap('tick')}
  else if(a==='pl'){X.sl=b.dataset.v;$$('[data-a=pl]',R).forEach(el=>el.classList.toggle('on',el===b));sfx.tick();hap('tick')}
  else if(a==='pr'){if(!X.sl){sfx.tick(2);hap('tick');return}
   const l=$(`[data-a=pl][data-v="${X.sl}"]`,R);
   if(q.map[X.sl]===b.dataset.v){[l,b].forEach(el=>{el.classList.remove('on');el.classList.add('ok');at(380,()=>el.classList.add('dn'))});X.pm.n=(X.pm.n||0)+1;sfx.check(X.pm.n);hap('medium');X.sl=null;if(X.pm.n===4)at(520,exCheck)}
   else{X.m++;[l,b].forEach(el=>{el.classList.add('bad');at(420,()=>el.classList.remove('bad','on'))});X.sl=null;sfx.wrong();hap('buzz');b.animate([{transform:'translateX(-6px)'},{transform:'translateX(6px)'},{transform:'none'}],{duration:240})}}
  else if(a==='check'){hap('medium');exCheck()}
  else if(a==='next'){
   const sh=$('.xsh',R);sh.animate([{transform:'none'},{transform:'translateY(100%)'}],{duration:240,fill:'forwards'});sfx.tick();hap('medium');
   if(X.q>=X.queue.length-1){at(220,()=>{sfx.whoosh(.5);go(IDX('Lesson complete'))});return}
   at(220,()=>{sh.remove();$('#xbar').style.visibility='visible';X.q++;exQ()})}
 };
}

/* ================= 2. LESSON COMPLETE ================= */
const SC={English:'#e8a83a',Physics:'#7fa8ff',Chemistry:'#6fcf97',Maths:'#c9b8c3',Biology:'#ff9aa2'};
const TIPS={English:'Read for 10 minutes a day and note 5 new words. Start with {0}.',
 Physics:'Solve 5 short problems on {0} and write each formula once.',
 Chemistry:'Make 10 flashcards on {0} and review them tonight.',
 Maths:'Do 8 practice questions on {0}, then check every step.',
 Biology:'Draw and label one diagram on {0}, then test yourself.'};
function esc0(s){return String(s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function lcRows(){
 const rule=EXAM_XP[QMODE]||EXAM_XP.m;
 return Q.map(q=>{const L=(X.log||[]).filter(l=>l.subject===q.s),solved=L.some(l=>l.ok),wrong=L.filter(l=>!l.ok).length,gain=solved?rule.right:0,loss=Math.min(wrong*rule.wrong,20);
  return {q,first:!!(L[0]&&L[0].ok),solved,wrong,gain,loss,net:gain-loss,sec:Math.round((X.qt||{})[q.s]||0)}});
}
function lcStats(){
 const acc=X.tot?Math.round(X.ok/X.tot*100):0,sec=Math.max(1,Math.round((performance.now()-X.t0)/1000)),tm=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
 const per=lcRows(),first=per.filter(r=>r.first).length,miss=Math.max(0,X.tot-X.ok),xp=xpNow();
 X.accF=first/Math.max(1,Q.length);
 const sorted=per.slice().sort((a,b)=>b.net-a.net||a.sec-b.sec),best=sorted[0],weak=sorted[sorted.length-1];
 const bs=tr(best.q.s),ws=tr(weak.q.s),me=nm();
 let head,line;
 if(first===Q.length){head='Perfect run!';line=T('Flawless, {0}. All five right on the first try.',me)}
 else if(xp.net>=80){head='Excellent work!';line=T('Very strong, {0}. {1} was your best subject. Keep {2} warm.',me,bs,ws)}
 else if(xp.net>=60){head='Great job!';line=T('A solid result. {0} is a clear strength, and {1} has room to grow.',bs,ws)}
 else if(xp.net>=40){head='Good start!';line=T('You know more than you think. {0} looks good, and we will build up {1} together.',bs,ws)}
 else if(xp.net>=20){head='Nice effort!';line=T('Everyone starts somewhere. Your plan begins with {0}, one small step a day.',ws)}
 else{head='A fresh start!';line=T('This shows us exactly where to begin. Start with {0} and you will see progress fast.',ws)}
 return {acc,sec,tm,first,miss,head,line,xp:xp.net,gained:xp.gained,lost:xp.lost,ok:X.ok,tot:X.tot,per,best,weak,avg:Math.round(sec/Math.max(1,X.tot))};
}
function lcHtml(){
 const R0=lcStats(),md=QLVNAME[QMODE]||'Medium',mc=QMODE==='e'?'#6fcf97':QMODE==='h'?'#ff7a85':'#e8a83a';
 const C=2*Math.PI*52,acc=R0.acc;
 const rows=R0.per.map((r,i)=>{const tag=tr(r.first?'Right on the first try':r.solved?'Right on the second try':'Missed this time'),cls=r.net>=20?'good':r.net>=10?'mid':'low';
  return `<div class="v2lr ${cls}" style="--sc:${SC[r.q.s]}"><span class="v2si">${IC.sub[r.q.s]}</span><div class="v2lt"><div class="v2l1"><b>${tr(r.q.s)}</b><em>${r.net>=0?'+':'\u2212'}${Math.abs(r.net)} XP</em></div><small>${esc0(tr(r.q.topic))} \u00b7 ${tr(QLVNAME[r.q.lv]||'Medium')}${r.sec?' \u00b7 '+r.sec+'s':''}</small><div class="v2lb"><i data-w="${Math.max(0,r.net)/20*100}"></i></div><p>${tag}</p></div></div>`}).join('');
 const seg=(X.log||[]).map(l=>`<i class="${l.ok?'g':'r'}" title="${esc0(l.subject)}">${l.ok?'\u2713':'\u2715'}<small>${esc0(l.subject[0])}</small></i>`).join('');
 const b=R0.best,w=R0.weak;
 const ins=R0.first===Q.length?`<div class="v2tip"><b>You are ready</b><p>A perfect score. We will start you on harder questions in every subject.</p></div>`
  :`<div class="v2in"><div><small>${tr('STRONGEST')}</small><b style="color:${SC[b.q.s]}">${tr(b.q.s)}</b><p>${esc0(tr(b.q.topic))}</p></div><div><small>${tr('FOCUS ON')}</small><b style="color:${SC[w.q.s]}">${tr(w.q.s)}</b><p>${esc0(tr(w.q.topic))}</p></div></div><div class="v2tip"><b>Your first step</b><p>${esc0(TIPS[w.q.s]?T(TIPS[w.q.s],tr(w.q.topic).toLowerCase()):tr('Spend 15 minutes on your weakest topic today.'))}</p></div>`;
 return nx(`<div class="xt">${BKB()}</div><div class="lc-glow"></div>
 <div class="xb lcb" style="top:64px;bottom:104px">
  <div class="lc-hero">${znHtml(104,'lcz')}
   <div class="lc-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="lc-tr"/><circle cx="60" cy="60" r="52" class="lc-pr" id="lcr" style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${C.toFixed(1)}" data-c="${C.toFixed(1)}" data-p="${acc}"/></svg><div class="lc-rc"><b id="lac">0%</b><small>accuracy</small></div></div>
  </div>
  <div id="lct" class="lc-h">${tr(R0.head)}</div>
  <div class="lc-s v2ls">${esc0(R0.line)}</div>
  <div class="v2lm"><span class="lc-md" style="--mc:${mc}">${esc0(T('{0} mode',tr(md)))}</span></div>
  <div class="v2xpk"><div class="v2xph"><small>YOUR EXAM XP</small><b><u id="lxp">+0</u><i> / 100</i></b></div><div class="v2xpb"><i class="g" data-w="${R0.xp}"></i><i class="r" data-w="${Math.min(R0.lost,100-R0.xp)}"></i></div><div class="v2xpl"><span><i class="g"></i>Gained <b>+${R0.gained}</b></span><span><i class="r"></i>Lost <b>\u2212${R0.lost}</b></span></div></div>
  <div class="xstat lc-stat">
   <div style="--c:#6fcf97"><small>FIRST TRY</small><b>${R0.first}/${Q.length}</b></div>
   <div style="--c:#7fa8ff"><small>TIME</small><b>${R0.tm}</b></div>
   <div style="--c:#e8a83a"><small>PER QUESTION</small><b>${R0.avg}s</b></div>
  </div>
  <div class="v2ans"><div class="v2ah"><span><i class="g"></i>${R0.ok} correct</span><span><i class="r"></i>${R0.miss} wrong</span></div><div class="v2ap">${seg}</div><small>A wrong answer comes back once, so you can answer more than five times.</small></div>
  <div class="lc-sec">Your starting point</div>
  <div class="v2lrs">${rows}</div>
  ${ins}
 </div>
 <div class="xbar">${btn('Claim XP','claim')}</div>`);
}
function lcPlay(){
 S.mute=false;const R0=lcStats(),acc=R0.acc,xp=R0.xp,good=xp>=40;
 savePending();
 fx($('#lcz'),[{transform:'translateY(30px) scale(.6)',opacity:0},{transform:'translateY(-10px) scale(1.1)',offset:.6,opacity:1},{transform:'none',opacity:1}],{duration:600});
 fx($('.lc-ring'),[{transform:'scale(.4) rotate(-90deg)',opacity:0},{transform:'scale(1.06) rotate(8deg)',offset:.7,opacity:1},{transform:'none',opacity:1}],{duration:700,delay:120,easing:'cubic-bezier(.2,.9,.3,1)'});
 fx($('#lct'),[{transform:'translateY(16px) scale(.9)',opacity:0,filter:'blur(6px)'},{transform:'none',opacity:1,filter:'blur(0)'}],{duration:520,delay:380});
 fx($('.lc-s'),[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:420,delay:520});
 rise('.v2lm,.v2xpk,.lc-stat>div,.v2ans,.lc-sec,.v2lr,.v2in,.v2tip',620,90);
 E(0,null,'hard',playLC);sfx.whoosh(.5);
 const rc=$('#lcr');if(rc){const C=+rc.dataset.c;rc.animate([{strokeDashoffset:C},{strokeDashoffset:C*(1-acc/100)}],{duration:1100,delay:450,easing:'cubic-bezier(.3,.8,.25,1)',fill:'forwards'})}
 at(500,()=>burst(190,150,good?40:16,{up:true,speed:340,fall:300,life:1500,colors:['#c9b8c3','#e8a83a','#7fa8ff','#6fcf97']}));
 if(R0.first===Q.length)at(1700,()=>burst(190,320,30,{up:true,speed:300,fall:260,life:1400,colors:['#ffd76a','#ffffff','#e8a83a']}));
 const t0=performance.now()+600;let last=-1;(function c(){const k=Math.min(1,(performance.now()-t0)/1100);if(k<0){requestAnimationFrame(c);return}const ek=1-Math.pow(1-k,3),n=Math.round(xp*ek),a=Math.round(acc*ek);const e=$('#lxp');if(!e)return;e.textContent='+'+n;const la=$('#lac');if(la)la.textContent=a+'%';if(n!==last&&n%10===0){hap('tick');tone(600+n*3,.05,{type:'triangle',g:.06});last=n}if(k<1)requestAnimationFrame(c);else{hap('thud');e.animate([{transform:'scale(1.3)'},{transform:'none'}],{duration:320,easing:'ease-out'})}})();
 $$('.v2xpb i',R).forEach((el,i)=>el.animate([{width:'0%'},{width:el.dataset.w+'%'}],{duration:900,delay:900+i*220,easing:'cubic-bezier(.3,.8,.3,1)',fill:'forwards'}));
 $$('.v2ap i',R).forEach((el,i)=>el.animate([{transform:'scale(.2)',opacity:0},{transform:'scale(1.15)',opacity:1,offset:.6},{transform:'none',opacity:1}],{duration:380,delay:1150+i*110,easing:'ease-out',fill:'backwards'}));
 $$('.v2lr',R).forEach((row,i)=>{const ok=row.classList.contains('good'),bar=row.querySelector('.v2lb i');
  if(bar)bar.animate([{width:'0%'},{width:bar.dataset.w+'%'}],{duration:700,delay:1350+i*110,easing:'cubic-bezier(.3,.8,.3,1)',fill:'forwards'});
  at(1350+i*110,()=>{ok?tone(660+i*90,.14,{type:'sine',g:.12}):tone(300,.12,{type:'triangle',g:.08});hap(ok?'tick':'light')})});
 at(1350+Q.length*110+150,()=>{good?(sfx.chime?sfx.chime():sfx.sparkle&&sfx.sparkle()):(sfx.pop&&sfx.pop())});
 R.onclick=e=>{if(e.target.closest('[data-a=back]')){hap('light');go(IDX('Placement exam'));return}if(!e.target.closest('[data-a=claim]'))return;hap('heavy');sfx.coin&&sfx.coin();go(IDX('Starting score'))};
}
function savePending(){try{localStorage.setItem('studyos_newuser_pending',JSON.stringify({at:Date.now(),score:X.score??null,gems:X.gems||0,goal:X.goal,placement:X.res||{},xp:xpNow().net,level:QMODE,examDate:(persist()||{}).examIso||''}))}catch(e){}}

/* ================= 3. STREAK DAY 1 ================= */
let SDF=null,SDS=null;
function sdInfo(){const now=new Date(),dow=(now.getDay()+6)%7,days=[],dates=[];for(let i=0;i<7;i++){const d=new Date(now);d.setDate(now.getDate()+i-dow);dates.push(d.getDate());days.push(i===dow)}return{n:1,dow,days,dates}}
const SDCHK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 12.5l4.5 4.5L18.5 7.5"/></svg>';
function sdHtml(){
 const I=sdInfo(),L=['Mo','Tu','We','Th','Fr','Sa','Su'];
 const digits=s=>[...s].map(()=>`<span class="sc-d"><span class="sc-c">${'0123456789'.split('').map(x=>`<b>${x}</b>`).join('')}</span></span>`).join('');
 return `<div class="scr nx sdp"><div class="scx"><div class="xt">${BKB()}</div>
 <div class="sdq">Can you practice every day?</div>
 <div class="sc-stage"><div class="sc-arc"></div><div class="sc-sh"></div><div class="sc-fw"></div><div class="sc-pill"></div><div class="sc-emb"></div></div>
 <div class="sc-num" aria-label="1 day streak">${digits('1')}</div><div class="sc-lb">day streak</div>
 <div class="sc-wk"><div class="sc-wl">${L.map((d,i)=>`<span class="${i===I.dow?'t':''}">${d}</span>`).join('')}</div>
 <div class="sc-wr"><i class="sc-cap" style="--lo:${I.dow};--hi:${I.dow}"></i>${L.map((d,i)=>`<span class="sc-dot${I.days[i]?' on':''}${i===I.dow?' t':''}${i>I.dow?' fu':''}" style="--k:${i}">${i===6&&!I.days[i]?`<img class="sc-chest" src="${chestGreyUrl}" alt="" draggable="false" decoding="async">`:I.days[i]?SDCHK:''}</span>`).join('')}</div>
 <div class="sc-wn">${I.dates.map((d,i)=>`<span class="${I.days[i]?'on':''}${i===I.dow?' t':''}${i>I.dow?' fu':''}">${d}</span>`).join('')}</div></div>
 <p class="sc-msg">Come back tomorrow to keep your streak alive, ${esc0(nm())}.</p>
 <div class="sc-bt" id="sb"><button class="xbtn" type="button" data-a="go">I'M COMMITTED</button></div></div></div>`;
}
const SDSND={
 ignite(){noise(.35,{f1:600,f2:4000,type:'bandpass',g:.35});tone(220,.3,{f2:660,type:'triangle',g:.12})},
 whoosh(){noise(.45,{f1:400,f2:2600,type:'bandpass',g:.3});tone(330,.4,{f2:990,g:.08})},
 slam(){tone(110,.45,{f2:38,g:.7});noise(.25,{f1:900,f2:120,g:.45,type:'lowpass'})},
 count(i){tone(740+i*60,.08,{type:'triangle',g:.12})},
 day(i){tone(880+i*70,.1,{type:'triangle',g:.13});tone(1760+i*140,.06,{t:.03,g:.05})},
 win(){[784,988,1175,1568].forEach((f,i)=>{tone(f,.28,{t:i*.09,type:'triangle',g:.14});tone(f*2,.16,{t:i*.09,g:.03})})}
};
function sdStop(){if(SDF){try{SDF.destroy()}catch(e){}SDF=null}if(SDS){try{SDS.stop(.08)}catch(e){}SDS=null}}
function sdPlay(){
 S.mute=false;sdStop();try{preloadStreakSound()}catch(e){}
 const I=sdInfo(),reduce=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
 const to=['1'],from=['0'];
 const cols=$$('.sc-c',R),set=(c,ch)=>{c.style.transform=`translateY(${-(+ch)*10}%)`};
 const root=$('.scx',R),fw=$('.sc-fw',R),num=$('.sc-num',R),pill=$('.sc-pill',R),sh=$('.sc-sh',R);
 let fire=null;try{fire=root&&fw?(SDF=createStreakFire({host:fw,root,reduce,shadow:sh})):null}catch(e){fire=null}
 R.onclick=e=>{
  if(e.target.closest('[data-a=back]')){hap('light');sdStop();go(IDX('Starting score'));return}
  if(e.target.closest('[data-a=go]')){hap('heavy');sdStop();go(IDX('Streak goal'));return}
  if(e.target.closest('.sc-fw')&&fire){hap('streakIgnite');fire.burst(18)}};
 const wk=$('.sc-wk',R),lb=$('.sc-lb',R),msg=$('.sc-msg',R),bt=$('.sc-bt',R),cap=$('.sc-cap',R),dots=$$('.sc-dot.on',R),td=$('.sc-dot.t',R);
 if(!fw||!num||!fire||reduce){
  cols.forEach((c,i)=>set(c,to[i]));if(root)root.classList.add('lit','done');if(fire)fire.still();if(sh)sh.style.opacity=.95;
  [num,lb,wk,msg,bt].forEach((el,i)=>el&&el.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:420,delay:200+i*90,fill:'backwards'}));return}
 cols.forEach((c,i)=>set(c,from[i]));
 const A=(el,k,o)=>el&&el.animate(k,Object.assign({fill:'both',easing:'cubic-bezier(.2,.9,.3,1)'},o));
 [wk,lb,msg,bt,sh,pill].forEach(el=>{if(el)el.style.opacity=0});dots.forEach(d=>{d.style.opacity=0});if(cap)cap.style.clipPath='inset(0 100% 0 0 round 99px)';
 A(fw,[{transform:'scale(.6)',opacity:0},{transform:'none',opacity:1}],{duration:380,fill:'backwards'});
 A(num,[{opacity:0,transform:'translateY(16px)'},{opacity:1,transform:'none'}],{duration:380,delay:120});
 let sqA=null;const alive=()=>R&&R.isConnected&&SCREENS[CUR]&&SCREENS[CUR].t==='Streak: day 1';
 const SKIP=.28,MS=t=>Math.max(0,Math.round((t-SKIP)*1000));
 const run=snd=>{
  const lead=snd?snd.lead:0,ev=(t,fn)=>at(MS(fileToReal(t))+lead,()=>{if(alive())fn()});
  ev(.30,()=>hap('streakBuild'));
  ev(.40,()=>{sqA=A(fw,[{transform:'none',opacity:1},{transform:'scaleY(.4) scaleX(1.2) translateY(34px)',opacity:0}],{duration:290,easing:'ease-in'});A(pill,[{opacity:0,transform:'scale(.5)'},{opacity:1,transform:'scale(1)'}],{duration:240,delay:70})});
  ev(.55,()=>A(pill,[{transform:'scale(1)'},{transform:'scale(1.07,.94)'},{transform:'scale(1)'}],{duration:170,iterations:2,fill:'none'}));
  ev(.72,()=>{pill.classList.add('hot');hap('streakIgnite');fire.ignite();if(!snd)SDSND.ignite()});
  ev(.82,()=>{if(sqA){sqA.cancel();sqA=null}if(!snd)SDSND.whoosh();
   A(pill,[{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(1.5,.35)'}],{duration:260});
   A(sh,[{opacity:0},{opacity:.95}],{duration:300});
   fire.jump({
    onApex:()=>{root.classList.add('lit');hap('celebrate');A(num,[{transform:'scale(1)'},{transform:'scale(1.16)',offset:.4},{transform:'scale(1)'}],{duration:520,fill:'none'})},
    onLand:()=>{if(!snd)SDSND.slam();hap('streakLand');setTimeout(()=>hap('heavy'),60);A(root,[{transform:'translateY(0)'},{transform:'translateY(7px)'},{transform:'translateY(-4px)'},{transform:'translateY(2px)'},{transform:'none'}],{duration:340,fill:'none'})}})});
  ev(1.05,()=>{hap('streakRoll');cols.forEach((c,i)=>{c.animate([{transform:`translateY(${-(+from[i])*10}%)`},{transform:`translateY(${-(+to[i])*10}%)`}],{duration:640,delay:i*70,easing:'cubic-bezier(.3,1.5,.45,1)',fill:'forwards'});if(!snd)setTimeout(()=>SDSND.count(i),i*70+300)});
   A(lb,[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:400,delay:200})});
  ev(2.88,()=>A(wk,[{opacity:0,transform:'translateY(28px)'},{opacity:1,transform:'none'}],{duration:420}));
  const lo=I.dow,hi=I.dow,tdOn=!!(td&&td.classList.contains('on'));
  const early=dots.filter(d=>d!==td),nE=early.length,iv=Math.min(.14,Math.max(.05,.42/Math.max(1,nE)));
  const pre=0;
  const clip=f=>`inset(0 ${((1-f)*100).toFixed(2)}% 0 0 round 99px)`;
  const popKF=[{transform:'scale(.3)',opacity:0},{transform:'scale(1.3)',opacity:1,offset:.6},{transform:'scale(1)',opacity:1}];
  early.forEach((d,i)=>ev(3.10+i*iv,()=>{A(d,popKF,{duration:340});const q=fire.at(d);fire.wisp(q.x,q.y+2,4);hap('tick');if(!snd)SDSND.day(i)}));
  const lick=()=>{
   if(!cap||!cap.parentNode)return;const wr=cap.parentNode,w=cap.offsetWidth;
   const el=document.createElement('div');el.className='sc-lick';el.style.left=cap.offsetLeft+'px';el.style.width=w+'px';
   el.innerHTML='<svg viewBox="0 0 160 30" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="sclk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9a2b"/><stop offset="1" stop-color="#ff3b1f"/></linearGradient></defs><path fill="url(#sclk)" d="M0 30V25C8 23 10 13 16 4C19 14 24 16 27 22C30 11 36 3 45 0C44 12 52 16 57 22C62 12 67 8 75 6C74 16 80 19 85 25C90 14 97 8 107 4C106 14 112 18 117 22C123 14 131 12 139 14C143 19 151 21 160 25V30Z"/><path fill="#ffd25a" opacity=".85" d="M0 30V27C12 25 14 20 20 15C22 21 27 23 30 27C34 19 38 15 45 14C46 21 52 24 58 28C63 21 68 18 74 17C74 23 80 26 86 29V30Z"/></svg>';
   wr.appendChild(el);
   el.animate([{transform:'translateX(-62%)',opacity:0},{opacity:1,offset:.22},{opacity:1,offset:.7},{transform:'translateX(62%)',opacity:0}],{duration:950,easing:'cubic-bezier(.4,0,.3,1)',fill:'forwards'}).onfinish=()=>el.remove();
  };
  const coinDrop=(slot)=>{
   const wr=slot.parentNode,cr=wr.getBoundingClientRect(),sr=slot.getBoundingClientRect();
   const Ks=(cr.width/(wr.offsetWidth||cr.width))||1;
   const x=(sr.left-cr.left+sr.width/2)/Ks,y=(sr.top-cr.top+sr.height/2)/Ks;
   const coin=document.createElement('div');coin.className='sc-coin';coin.style.left=x+'px';coin.style.top=y+'px';
   coin.innerHTML='<i class="sc-cd"></i><i class="sc-cf"></i>';wr.appendChild(coin);
   const cf=coin.querySelector('.sc-cf'),cd=coin.querySelector('.sc-cd'),dur=620,TT='translate(-50%,-50%) ';
   coin.animate([{transform:TT+'translateY(-4px) scale(.5)',opacity:0},{transform:TT+'translateY(-30px) scale(1.3)',opacity:1,offset:.16},{transform:TT+'translateY(-38px) scale(1.3)',offset:.34},{transform:TT+'translateY(-31px) scale(1.25)',offset:.58},{transform:TT+'translateY(-12px) scale(1.12)',offset:.8},{transform:TT+'translateY(0) scale(.96)',opacity:1}],{duration:dur,easing:'cubic-bezier(.3,.7,.4,1)',fill:'both'});
   cf.animate([{transform:'scaleY(1)'},{transform:'scaleY(1)',offset:.16},{transform:'scaleY(.26)',offset:.36},{transform:'scaleY(.58)',offset:.5},{transform:'scaleY(1)',offset:.7},{transform:'scaleY(1)'}],{duration:dur,fill:'both'});
   cd.animate([{opacity:0},{opacity:0,offset:.16},{opacity:1,offset:.34},{opacity:1,offset:.52},{opacity:0,offset:.7},{opacity:0}],{duration:dur,fill:'both'});
   setTimeout(()=>{
    if(!alive())return;
    coin.animate([{opacity:1},{opacity:0}],{duration:140,fill:'forwards'}).onfinish=()=>coin.remove();
    hap('streakLand');
    if(cap)A(cap,[{clipPath:clip(pre)},{clipPath:clip(1)}],{duration:260,easing:'cubic-bezier(.4,0,.2,1)'});
    A(slot,popKF,{duration:380});
    const q=fire.at(slot);fire.wisp(q.x,q.y,12);fire.burst(10);lick();
    const ch=$('.sc-chest',R);if(ch)A(ch,[{transform:'rotate(0)'},{transform:'rotate(-9deg) translateY(-3px)'},{transform:'rotate(6deg)'},{transform:'rotate(-3deg)'},{transform:'none'}],{duration:520,fill:'none'});
   },dur-40);
  };
  if(tdOn)ev(3.27,()=>coinDrop(td));
  ev(3.85,()=>{if(!snd)SDSND.win();hap('celebrate');if(!tdOn&&td){const q=fire.at(td);fire.wisp(q.x,q.y,8)}fire.burst(12)});
  ev(3.90,()=>A(msg,[{opacity:0},{opacity:1}],{duration:420}));
  ev(3.95,()=>A(bt,[{opacity:0,transform:'translateY(40px)'},{opacity:1,transform:'none'}],{duration:480}));
  ev(4.40,()=>root.classList.add('done'));
 };
 let started=false;const start=snd=>{if(started)return;started=true;SDS=snd;run(snd);
  const chk=setInterval(()=>{if(!alive()){if(SDS){SDS.stop(.1);SDS=null}clearInterval(chk)}},200);setTimeout(()=>clearInterval(chk),7000)};
 streakSoundReady(420).then(ok=>{if(started||!alive())return;start(ok?playStreakSound(SKIP):null)}).catch(()=>{if(!started&&alive())start(null)});
 at(900,()=>{if(!started&&alive())start(null)});
}
/* ================= 4. STREAK GOAL ================= */
const REC=()=>recommendStreak(persist(),{accuracy:X.accF});
const GOALS=[[3,'Casual','3 days in a row'],[7,'Regular','Every day for a week'],[14,'Serious','Two weeks, no breaks'],[30,'Intense','A full month of study']];
const GC={3:{c:'#ffc42e',h:'#fff1a8',s:'#ffc42e',d:'#c4952a',g:'255,196,46'},7:{c:'url(#gf7)',h:'#ff9ac0',s:'#ff4f86',d:'#b8315c',g:'244,63,110'},14:{c:'#ff6fc0',h:'#ffc8ea',s:'#ff6fc0',d:'#b8448c',g:'255,111,192'},30:{c:'#ff8a1f',h:'#ffd27a',s:'#ff8a1f',d:'#c25f0a',g:'255,138,31'}};
const FLC=(n,w,h)=>{const o=GC[n];return `<svg viewBox="0 0 100 120" style="width:${w}px;height:${h}px;display:block" aria-hidden="true">${flameInner(palOf(o.s),null,{shadow:w>=60})}</svg>`};
function sgHtml(){
 const rec=REC();if(!X.goalUser)X.goal=rec.days;X.rec=rec;
 return nx(`<div class="xt">${BKB()}</div><div class="xgl2" id="gg"></div>
 <div class="xflw" id="gfw">${[3,7,14,30].map(n=>`<div class="gfl" data-n="${n}" style="opacity:${n===X.goal?1:0}">${FLC(n,96,115)}</div>`).join('')}</div>
 <div class="v2gst">
  <div class="xgt v2gt"><b id="gtt">${X.goal}-day streak goal</b><small>Pick a goal. You can change it any time.</small></div>
  <div class="v2why"><span class="v2wi"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M12 18v3M4.2 7.5l2.600 1.500M17.200 15l2.600 1.500M4.200 16.500l2.600-1.500M17.200 9l2.600-1.500"/><circle cx="12" cy="12" r="3.200"/></svg></span><div><b>${esc0(T('Best for you: {0} days',rec.days))}</b><small>${esc0(T(rec.reasonTpl,fmtMinT(rec.goal,tr),rec.days))}</small><small>${esc0(T('Estimated chance to study on any day: {0}%.',rec.chance))}</small></div></div>
  <div class="xl v2gls">${GOALS.map(([n,t,d])=>{const rw=STREAK_REWARDS[n];return `<button class="xo xgo${n===X.goal?' on':''}${n===rec.days?' rec':''}" type="button" data-a="goal" data-n="${n}"><span class="xgn">${n}</span><span class="v2gtx"><b>${t}</b><small>${d}</small><i class="v2rw"><img src="${rw.tier==='mega'?chestBaseMega:chestBaseRare}" alt="" draggable="false">${tr(rw.chest+' chest')} \u00b7 ${tr('Surprise prize')}</i></span>${n===rec.days?'<em class="best">Best for you</em>':n===7?'<em>Popular</em>':''}</button>`}).join('')}</div>
 </div>
 <div class="xbar">${btn(tr('Commit to '+X.goal+' days'),'go','fc')}</div>`);
}
function setFlame(n,anim){
 const o=GC[n];X.goal=n;
 $$('.gfl',R).forEach(el=>{const on=+el.dataset.n===n;fx(el,[{opacity:on?0:1},{opacity:on?1:0}],{duration:anim?280:0})});
 $('#gg').style.background=`radial-gradient(circle,rgba(${o.g},.32),transparent 65%)`;
 R.style.setProperty('--gc',o.s);R.style.setProperty('--gd',o.d);
 $('#gtt').style.color=o.s;$('#gtt').textContent=n+'-day streak goal';
 if(anim){fx($('#gfw'),[{transform:'scale(1,1)'},{transform:'scale(1.35,.6)',offset:.18},{transform:'translateY(-22px) scale(.82,1.3)',offset:.45},{transform:'scale(1.1,.92)',offset:.72},{transform:'none'}],{duration:640,easing:'ease-out'});
  fx($('#gg'),[{transform:'scale(.7)',opacity:.4},{transform:'scale(1.1)',opacity:1,offset:.5},{transform:'none',opacity:1}],{duration:640});
  burst(190,130,16,{colors:[o.s,o.h],round:true,size:[3,6],speed:200,fall:60,life:900});hap('heavy')}
}
function sgPlay(){
 S.mute=false;setFlame(X.goal,false);rise('.v2gt,.v2why,.v2gls .xo',100,70);
 fx($('#gfw'),[{opacity:0,transform:'translateY(30px) scale(.7)'},{opacity:1,transform:'none'}],{duration:480});hap('light');
 R.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
  if(a==='back'){hap('light');go(IDX('Streak: day 1'))}
  else if(a==='goal'){const n=+b.dataset.n;X.goalUser=1;$$('.xgo',R).forEach(el=>el.classList.toggle('on',el===b));$('[data-a=go]').textContent=tr('Commit to '+n+' days');b.animate([{transform:'scale(.96)'},{transform:'none'}],{duration:180});setFlame(n,true)}
  else if(a==='go'){hap('hard');try{saveStreakGoal(X.goal,X.goal===(X.rec&&X.rec.days)?'auto':'user')}catch(err){}savePending();burst(190,700,16,{up:true,colors:[GC[X.goal].s,GC[X.goal].h],speed:300,fall:200});at(260,()=>go(IDX('Gems reward')))}};
}
/* ----- gems reward ----- */
function calcGems(){
 const xp=xpNow().net,acc=X.tot?X.ok/X.tot:0,lvl={e:0,m:6,h:12}[QMODE]||0;
 const sec=X.t0?(performance.now()-X.t0)/1000:120,speed=Math.max(0,Math.min(6,Math.round((90-sec)/15)));
 return Math.max(10,Math.min(120,Math.round((12+xp*.5+lvl+speed+(acc>=.9?10:acc>=.7?5:0)+(X.goal>=14?5:0))/5)*5));
}
function gmHtml(){
 X.gems=calcGems();
 return nx(`<div class="xt">${BKB()}</div>
 <div class="gmc" id="gmc" style="opacity:0"><small>+${X.gems}</small><span><i id="gmi">${GEM(24)}</i><b id="gmn">0</b></span></div>
 <div class="xbub nob xtl v2gb" id="gmb">${T(X.gems>=60?'Great exam! Here are {0} gems to start you off!':'Here are {0} gems to start you off!',X.gems).replace(String(X.gems),'<b style="color:#ff4a6d">'+X.gems+'</b>')}</div>
 <div class="v2gstage"><div class="v2duo" id="gmp"><div class="v2fire" id="gmf">${FLC(X.goal,112,134)}</div><div class="v2char" id="gmch">${znHtml(132,'gmzu')}</div></div><i class="v2gsh"></i></div>`);
}
function rel(el){const r=R.getBoundingClientRect(),t=el.getBoundingClientRect(),k=r.width/R.offsetWidth;return[(t.left-r.left+t.width/2)/k,(t.top-r.top+t.height/2)/k]}
const eIO=k=>k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
function gmPlay(){
 S.mute=false;const N=12,my=RUN;
 fx($('#gmf'),[{opacity:0,transform:'translateY(40px) scale(.7)'},{opacity:1,transform:'none'}],{duration:520,delay:100});
 fx($('#gmch'),[{opacity:0,transform:'translateY(50px) rotate(0) scale(.6)'},{opacity:1,transform:'translateY(-12px) rotate(9deg) scale(1.06)',offset:.65},{opacity:1,transform:'rotate(9deg)'}],{duration:620,delay:250});
 fx($('#gmb'),[{opacity:0,transform:'scale(.6)'},{opacity:1,transform:'scale(1.05)',offset:.7},{opacity:1,transform:'none'}],{duration:480,delay:650});
 at(300,()=>hap('light'));at(700,()=>hap('medium'));
 at(1500,()=>{fx($('#gmc'),[{opacity:0,transform:'translateY(-12px)'},{opacity:1,transform:'none'}],{duration:320});hap('tick');
  const z=$('#gmzu');if(z)znSet(z,'success');
  const[tx,ty]=rel($('#gmi')),[sx,sy0]=rel($('#gmch'));const sy=sy0-34;
  // the gems leave the flame character one after another and flow through the air in a smooth S-curve to the counter
  for(let k=0;k<N;k++){const g=document.createElement('i');g.className='gmg';g.innerHTML=GEM(24);R.appendChild(g);
   const side=k%2?1:-1,x0=sx+rnd(-8,8),y0=sy+rnd(-6,6);
   const c1x=x0+side*rnd(50,110),c1y=y0-rnd(90,150),c2x=tx-rnd(40,90)*side*.6-rnd(10,50),c2y=ty+rnd(70,150);
   const P=[],M=16;
   for(let s=0;s<=M;s++){const u=s/M,e=eIO(u),w=1-e;
    const x=w*w*w*x0+3*w*w*e*c1x+3*w*e*e*c2x+e*e*e*tx,y=w*w*w*y0+3*w*w*e*c1y+3*w*e*e*c2y+e*e*e*ty;
    const sc=u<.12?.3+u/.12*.9:u>.82?1.2-(u-.82)/.18*.62:1.2+Math.sin(u*Math.PI)*.12;
    P.push({transform:`translate(${(x-12).toFixed(1)}px,${(y-14).toFixed(1)}px) scale(${sc.toFixed(2)}) rotate(${(k*40+u*(200+k*25)).toFixed(0)}deg)`,opacity:u<.06?u/.06:1,offset:u})}
   const a=g.animate(P,{duration:1500,delay:k*115,easing:'linear',fill:'both'});
   at(k*115,()=>{if(k%3===0)hap('tick')});
   a.onfinish=()=>{g.remove();if(my!==RUN||!$('#gmn'))return;const v=Math.round((k+1)/N*X.gems);$('#gmn').textContent=v;sfx.gem();hap('light');$('#gmi').animate([{transform:'scale(1.4)'},{transform:'none'}],{duration:200});if(k===N-1){hap('success');savePending();at(500,()=>{hap('heavy');fx($('#gmc'),[{opacity:1},{opacity:0,transform:'translateY(-10px)'}],{duration:400});at(1000,()=>go(IDX('Save progress')))})}}}
 });
 R.onclick=e=>{if(e.target.closest('[data-a=back]')){hap('light');go(IDX('Streak goal'))}};
}
/* ----- save progress ----- */
function spHtml(){
 return nx(`<div class="xt">${BKB()}</div><div style="position:absolute;left:0;right:0;top:225px;text-align:center"><div class="xbub nob xtl" id="spb" style="display:inline-block;margin:0 34px;font-size:19px;line-height:1.5;text-align:left">Don't lose your progress! Let's create a profile.</div><div style="height:28px"></div>${znHtml(160,'spz').replace('data-fm="idle"','data-fm="write"').replace('zn|160|spz','zn|160|spz|write')}</div><div class="xbar">${btn('Continue','go')}</div>`);
}
function spPlay(){
 S.mute=false;
 fx($('#spz'),[{opacity:0,transform:'translateY(60px) scale(.5)'},{opacity:1,transform:'translateY(-14px) scale(1.1)',offset:.65},{opacity:1,transform:'none'}],{duration:620});
 fx($('#spb'),[{opacity:0,transform:'scale(.6)'},{opacity:1,transform:'scale(1.05)',offset:.7},{opacity:1,transform:'none'}],{duration:480,delay:300});
 fx($('.xbar',R),[{opacity:0,transform:'translateY(40px)'},{opacity:1,transform:'none'}],{duration:420,delay:600});
 at(250,()=>hap('medium'));at(650,()=>hap('light'));
 R.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;if(b.dataset.a==='back'){hap('light');go(IDX('Gems reward'))}else{hap('heavy');go(IDX('Study space ready'))}};
}

/* ================= STUDY SPACE READY: the very last page, right before sign-in ================= */
// Turns the student's own answers into the checklist, so this page is never generic: it names their
// subjects, their daily goal and their study time, and only the steps that really apply are shown.
function srSteps(){
  const pr=persist(),why=iData('why')||'your goals',subj=(pr.subjects||[]).map(s=>tr(s)).join(', '),goal=iData('goal');
  const rm=pr.reminder,rows=[];
  rows.push(['Answers',tr('Saved on this phone')]);
  rows.push(['Study mode',tr(why)]);
  rows.push(['Exams',pr.mode==='exam'?(pr.examIso?tr('On')+' \u00b7 '+MON(new Date(pr.examIso+'T12:00:00')):tr('On')):tr('Off')+' \u00b7 '+tr('weekly targets')]);
  rows.push(['Subjects',subj?(subj.length>34?subj.slice(0,31)+'...':subj):tr('Add any time')]);
  rows.push(['Daily goal',goal&&pr.week?tr(goal)+' \u00b7 '+T('{0} a week',fmtHoursT(pr.week.totalMin,tr)):tr('Not set')]);
  rows.push(['Reminders',rm?tr(TIME_WINDOWS[rm.window].label)+' \u00b7 '+rm.say+' \u00b7 '+tr('from 30 min before'):tr('Not set')]);
  rows.push(['Streak goal',T('{0} days',X.goal)+(STREAK_REWARDS[X.goal]?' \u00b7 '+tr(STREAK_REWARDS[X.goal].chest+' chest'):'')]);
  if(X.score)rows.push(['Starting score',X.score+' \u00b7 '+tr(scTier(X.score)[0])]);
  return rows;
}
const SRCK='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l4 4 10-10"/></svg>';
function srHtml(){
  const steps=srSteps();
  return '<div class="scr ip v2sp"><div class="ipm"><div class="ipz">'+znHtml(84)+'</div><div class="ibub"></div></div>'
    +'<div class="v2sbody">'
    +'<div class="v2rg" id="sror"><svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="srg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9b8c3"/><stop offset=".55" stop-color="#e8a83a"/><stop offset="1" stop-color="#6fcf97"/></linearGradient></defs><circle cx="50" cy="50" r="42" class="tr"/><circle cx="50" cy="50" r="42" class="pr" id="srring" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 50 50)"/></svg><b id="srpc">0%</b></div>'
    +'<ul class="v2sl2" id="srsteps">'+steps.map(([t,v],k)=>`<li style="--k:${k}"><i>${SRCK}</i><span>${tr(t)}</span><em>${esc0(v)}</em></li>`).join('')+'</ul>'
    +'<div class="v2pbw"><div class="v2pb" id="srbar"><i></i><em>0%</em></div><div class="v2cap" id="srcap">GETTING YOUR STUDY SPACE READY<span class="ipdots"><b>.</b><b>.</b><b>.</b></span></div></div>'
    +'</div></div>';
}
function srPlay(){
  S.mute=false;znInit(R);persist();
  const z=$('.ipm .zn',R),bub=$('.ibub',R);
  fx($('.ipz',R),[{opacity:0,transform:'translateY(40px) scale(.6)'},{opacity:1,transform:'translateY(-10px) scale(1.06)',offset:.6},{opacity:1,transform:'none'}],{duration:560});
  bub.innerHTML="Give me a moment, I'm getting everything ready for you!";fx(bub,[{opacity:0,transform:'scale(.8)'},{opacity:1,transform:'scale(1.03)',offset:.6},{opacity:1,transform:'none'}],{duration:400,delay:260});
  at(120,()=>hap('medium'));at(140,()=>znSet(z,'think'));
  fx($('.v2sbody',R),[{opacity:0,transform:'translateY(18px)'},{opacity:1,transform:'none'}],{duration:420,delay:200});
  const rows=$$('#srsteps li',R),n=rows.length,bar=$('#srbar i',R),lab=$('#srbar em',R),pc=$('#srpc',R),ring=$('#srring',R),cap=$('#srcap',R),box=$('#sror',R);
  const tok=++U.tok;
  const setPct=p=>{if(bar)bar.style.clipPath=`inset(0 ${100-p}% 0 0 round 15px)`;if(lab)lab.textContent=p+'%';if(pc)pc.textContent=p+'%';if(ring)ring.setAttribute('stroke-dasharray',p+' 100')};
  setPct(0);
  const step=i=>{
    if(U.tok!==tok)return;
    const li=rows[i];
    if(li){li.classList.add('on');li.animate([{transform:'translateX(-10px)',opacity:.4},{transform:'none',opacity:1}],{duration:320,easing:'ease-out'});hap('tick');sfx.tick(i);tone(560+i*70,.08,{type:'triangle',g:.08})}
    setPct(Math.round(((i+1)/n)*100));
    if(i<n-1)at(620,()=>step(i+1));
    else at(520,()=>{
      if(U.tok!==tok)return;
      hap('success');sfx.chime&&sfx.chime();znSet(z,'success');
      if(box)box.classList.add('done');
      if(cap)cap.innerHTML='YOUR STUDY SPACE IS READY!';
      bub.innerHTML="You're all set. Let's save your profile!";
      burst(190,300,26,{up:true,speed:300,fall:240,life:1300,colors:['#c9b8c3','#e8a83a','#6fcf97','#7fa8ff']});
      at(1300,()=>{if(U.tok===tok)go(IDX('Create profile'))});
    });
  };
  at(750,()=>step(0));
  R.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;if(b.dataset.a==='back'){hap('light');go(IDX('Save progress'))}};
}
/* ================= 5. CREATE PROFILE ================= */
const EYE_ON='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#8a8f99" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#8a8f99" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg>';
function cpRender(){
 const s=X.st;$('#cpbar').style.width=((s+1)/5*100)+'%';
 let b='',bar='';
 if(s===0){b=`<h2 class="xh">How old are you?</h2><input class="xin" id="cin" inputmode="numeric" maxlength="2" placeholder="Age" value="${X.age}" style="font:700 28px var(--display);text-align:center;height:68px"><div class="xnote" style="position:static;margin-top:10px">We use your age to keep StudyOS right for you. It never appears on your profile.</div>`;bar=btn('Continue','n').replace('<button','<button id="cnx"')}
 if(s===1){b=`<h2 class="xh">Create your profile to save your progress</h2><button class="xg1" type="button" data-a="goog">${IC.g}CONTINUE WITH GOOGLE</button><button class="xg1" type="button" data-a="mail">${IC.mail}CONTINUE WITH EMAIL</button>${opts.startAt?'':'<div class="xor">OR</div><button class="xbtn sec" type="button" data-a="skip" style="margin:0">Maybe later</button>'}`}
 if(s===2){b=`<h2 class="xh">What's your email?</h2><input class="xin" id="cin" type="email" placeholder="Email" autocomplete="off" value="${X.email}">`;bar=btn('Continue','n').replace('<button','<button id="cnx"')}
 if(s===3){b=`<h2 class="xh">Create a password</h2><div style="position:relative"><input class="xin" id="cin" type="password" placeholder="Password" autocomplete="new-password" value="${X.pw}" style="padding-right:52px"><button type="button" id="cpeye" aria-label="Show password" onpointerdown="event.preventDefault()" style="position:absolute;right:8px;top:7px;width:40px;height:40px;border:0;background:none;padding:0;cursor:pointer;display:grid;place-items:center">${EYE_OFF}</button></div><div class="xrule" id="r1"><i></i>At least 8 characters</div><div class="xrule" id="r2"><i></i>Contains a number</div>`;bar=btn('Continue','n').replace('<button','<button id="cnx"')}
 if(s===4){b=`<h2 class="xh">What is your name?</h2><input class="xin" id="cin" placeholder="First name" autocomplete="off" value="${X.first||U.name}"><input class="xin" id="cin2" placeholder="Last name (optional)" autocomplete="off" value="${X.last}">`;bar=btn('Create profile','n').replace('<button','<button id="cnx"')}
 const body=$('#cpb');body.innerHTML=b;$('#cpbar2').innerHTML=bar;
 body.animate([{opacity:0,transform:'translateX(24px)'},{opacity:1,transform:'none'}],{duration:300,easing:'ease-out'});
 cpOK();const i=$('#cin');if(i&&s!==1&&s!==0)setTimeout(()=>i.focus&&i.focus({preventScroll:true}),320);
}
function cpOK(){const b=$('#cnx');if(!b)return;const s=X.st;let ok=false;
 if(s===0){const v=+($('#cin').value);ok=v>=5&&v<=99;X.age=$('#cin').value}
 if(s===2){X.email=$('#cin').value.trim();ok=/^\S+@\S+\.\S+$/.test(X.email)}
 if(s===3){X.pw=$('#cin').value;const a=X.pw.length>=8,c=/\d/.test(X.pw);[['r1',a],['r2',c]].forEach(([id,v])=>{const e=$('#'+id);e.classList.toggle('y',v);e.firstChild.innerHTML=v?IC.tk:''});ok=a&&c}
 if(s===4){X.first=$('#cin').value;X.last=$('#cin2').value;ok=X.first.trim().length>0}
 b.disabled=!ok}
function cpHtml(){return nx(`<div class="xt">${BKB()}<div class="xp"><i id="cpbar" style="width:20%"></i></div></div><div class="xb" id="cpb"></div><div class="xbar" id="cpbar2" style="padding-bottom:54px"></div><div class="xerr" id="cperr"></div><div class="xnote">By continuing, you agree to our Terms and Privacy Policy.</div>`)}
function cpPlay(){
 S.mute=false;X.st=0;
 // the name typed in the first questions is already there, so they are called by it everywhere
 if(!X.first){let nm=U.name;if(!nm){try{nm=JSON.parse(localStorage.getItem('studyos_profile')||'{}').name||''}catch(e){}}X.first=String(nm||'').trim().split(' ')[0]}
 cpRender();hap('light');
 R.oninput=e=>{if(e.target.matches('.xin')){cpOK();hap('tick')}};
 R.onclick=e=>{const ey=e.target.closest('#cpeye');if(ey){const i=$('#cin'),show=i.type==='password';i.type=show?'text':'password';ey.innerHTML=show?EYE_ON:EYE_OFF;ey.setAttribute('aria-label',show?'Hide password':'Show password');i.focus();return}const b=e.target.closest('[data-a],#cnx');if(!b)return;const a=b.dataset.a||'n';
  if(a==='back'){sfx.tick();hap('light');if(X.st===0){if(opts.startAt)opts.onBack&&opts.onBack();else go(IDX('Save progress'))}else{X.st=(X.st===4&&X.google)?1:X.st-1;cpRender()}}
  else if(a==='goog'){hap('medium');if(X.busy)return;X.busy=1;b.style.opacity=.6;Promise.resolve(opts.google&&opts.google()).then(r=>{X.busy=0;b.style.opacity=1;if(r&&r.ok){X.google=1;X.email=r.email||'';if(r.name)X.first=r.name.split(' ')[0];hap('success');go(IDX('Find friends'))}else if(r&&r.error){const e=$('#cperr');if(e)e.textContent=r.error}}).catch(()=>{X.busy=0;b.style.opacity=1})}
  else if(a==='mail'){sfx.pop();hap('medium');X.google=0;X.st=2;cpRender()}
  else if(a==='skip'){hap('light');if(opts.guest)opts.guest({x:X,score:X.score,gems:X.gems,intro:{profile:persist(),name:U.name,answers:U.sel,examDate:(persist().examIso||'')}});else{X.google=0;X.st=2;cpRender()}}
  else if(a==='gpick'){sfx.check();hap('heavy');$('.xscr',R).remove();$('.xdlg',R).remove();X.st=4;cpRender()}
  else if(a==='n'){if(b.disabled)return;sfx.check();hap('medium');
   if(X.st===4){const lbl=b.textContent;const ee=$('#cperr');if(ee)ee.textContent='';b.innerHTML='<span class="xdots" style="height:20px;gap:8px"><i style="background:#8d7c88"></i><i style="background:#8d7c88"></i><i style="background:#8d7c88"></i></span>';b.disabled=true;b.style.background='#c9b8c3';hap('light');const t0=performance.now();
    Promise.resolve(opts.register({name:(X.first.trim()+' '+X.last.trim()).trim(),email:X.email,password:X.pw,age:X.age})).then(r=>{const w=Math.max(0,900-(performance.now()-t0));at(w,()=>{if(r&&r.ok){hap('success');go(IDX('Find friends'))}else{hap('buzz');b.disabled=false;b.textContent=lbl;b.style.background='';const e2=$('#cperr');if(e2)e2.textContent=(r&&r.error)||'Could not create your profile. Please try again.';if(r&&/email|account/i.test(r.error||'')){X.st=2;cpRender();const e3=$('#cperr');if(e3)e3.textContent=r.error}}})}).catch(()=>{b.disabled=false;b.textContent=lbl;b.style.background='';const e2=$('#cperr');if(e2)e2.textContent='Network problem. Please try again.'});return}
   X.st++;cpRender()}};
}
function gSheet(){
 const s=document.createElement('div');s.className='xscr';const d=document.createElement('div');d.className='xdlg';d.style.top='290px';
 d.innerHTML=`<h4>Choose an account</h4><p>to continue to StudyOS</p><div class="xfr" style="padding:10px 18px;text-align:left"><span class="av" style="background:#c9b8c3">A</span><span><b>${nm()}</b><small>aisha.study@gmail.com</small></span></div><button type="button" data-a="gpick">Continue as ${nm()}</button>`;
 R.appendChild(s);R.appendChild(d);d.animate([{opacity:0,transform:'scale(.9)'},{opacity:1,transform:'none'}],{duration:240});
}

/* ================= 5b. STARTING SCORE (from the exam) ================= */
function calcScore(){const xp=xpNow().net,acc=X.tot?X.ok/X.tot:0,lvl={e:0,m:12,h:25}[QMODE]||0;return Math.max(20,Math.min(160,Math.round(30+xp*.55+acc*25+lvl+(X.best>=3?5:0))))}
function scTier(sc){return sc>=130?['Expert','#ffcc4d']:sc>=110?['Strong','#6fcf97']:sc>=80?['Rising','#7fa8ff']:sc>=50?['Building','#e8a83a']:['Starter','#c9b8c3']}
const CAPSVG='<svg class="sg-cap" viewBox="0 0 64 50" width="46" height="36" aria-hidden="true"><defs><linearGradient id="capg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6ecf1"/><stop offset="1" stop-color="#c9b8c3"/></linearGradient></defs><path d="M14 26v10c0 4.500 8 8.500 18 8.500s18-4 18-8.500V26L32 34z" fill="#9d8c98"/><path d="M32 4 3 17.500 32 31l29-13.500z" fill="url(#capg)"/><path d="M32 31v13" stroke="#7d6c78" stroke-width="1.400" opacity=".45"/><path d="M57 20v15" stroke="#e8a83a" stroke-width="2.800" stroke-linecap="round"/><circle cx="57" cy="38" r="3.600" fill="#e8a83a"/></svg>';
function scHtml(){
 const sc=calcScore(),[tier,tc]=scTier(sc),ok=X.ok||0,tot=X.tot||0,acc=tot?Math.round(ok/tot*100):0,md=QLVNAME[QMODE]||'Medium';
 const per=lcRows(),first=per.filter(r=>r.first).length;
 const sorted=per.slice().sort((a,b)=>b.net-a.net||a.sec-b.sec),best=sorted[0],weak=sorted[sorted.length-1];
 const goals=[50,80,110,130,160],nxt=goals.find(g=>g>sc)||160,prev=[0,...goals].filter(g=>g<=sc).pop()||0,np=Math.round((sc-prev)/Math.max(1,nxt-prev)*100);
 const mk=[50,80,110,130].map(v=>{const a=(135+270*v/160)*Math.PI/180;return `<circle cx="${(150+118*Math.cos(a)).toFixed(1)}" cy="${(150+118*Math.sin(a)).toFixed(1)}" r="3.200" class="sg-mk${sc>=v?' on':''}"/>`}).join('');
 return `<div class="scr ip sgx rdyp"><div class="ipt"><button class="ipb" type="button" data-a="back" aria-label="Back" style="visibility:visible"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="ipbt">Back</span></button></div><div class="ipm"><div class="ipz">${znHtml(92)}</div><div class="ibub" id="scb"></div></div>
 <div class="ipbody sgb"><div class="sgw" style="--tc:${tc}">
  <div class="sg-halo"></div>
  <svg class="sg-g" viewBox="20 20 260 240" aria-hidden="true"><defs><linearGradient id="scgr" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#7fa8ff"/><stop offset=".5" stop-color="#c9b8c3"/><stop offset="1" stop-color="${tc}"/></linearGradient></defs>
   <path d="M66.600 233.400A118 118 0 1 1 233.400 233.400" fill="none" class="sg-tr" stroke-width="18" stroke-linecap="round"/>
   <path d="M66.600 233.400A118 118 0 1 1 233.400 233.400" fill="none" stroke="url(#scgr)" stroke-width="18" stroke-linecap="round" class="sgarc" pathLength="100" stroke-dasharray="0 100"/>
   ${mk}<circle r="9" class="sg-dot" cx="66.600" cy="233.400"/></svg>
  <div class="sg-c">${CAPSVG}<b class="sgn">0</b><small>out of 160</small><span class="sg-tier">${tier}</span></div>
 </div>
 <div class="sg-chips"><div style="--c:#6fcf97"><b>${first}/${per.length||5}</b><small>First try</small></div><div style="--c:#7fa8ff"><b>${acc}%</b><small>Accuracy</small></div><div style="--c:#e8a83a"><b>${tr(md)}</b><small>${tr('Level')}</small></div></div>
 <div class="sg-in"><div><small>${tr('STRONG IN')}</small><b style="color:${SC[best.q.s]}">${tr(best.q.s)}</b></div><div><small>${tr('WORK ON')}</small><b style="color:${SC[weak.q.s]}">${first===per.length?tr('Keep going'):tr(weak.q.s)}</b></div></div>
 <div class="sg-nx"><div class="sg-nxh"><span>${tr('Next goal')}</span><b>${esc0(T('Score {0}',nxt))}</b></div><div class="sg-nxb"><i data-w="${Math.max(4,Math.min(100,np))}"></i></div><small>${esc0(sc>=160?tr('Top score! Keep it up every day.'):T('{0} points to go. Study daily to climb.',nxt-sc))}</small></div>
 </div><div class="bar" style="display:flex"><button class="btn" type="button" data-a="cta">CONTINUE</button></div></div>`}
function scPlay(){
 S.mute=false;const sc=calcScore();X.score=sc;const my=RUN;persist();savePending();
 const say=sc>=110?`You're starting strong at Score ${sc}!`:sc>=70?`Based on your exam, you start at Score ${sc}!`:`Your exam shows you start at Score ${sc}. Let's grow it together!`;
 U.tok++;typeIn($('#scb',R),tr(say).replace(String(sc),'<b style="color:#fff">'+sc+'</b>'),U.tok,$('.zn',R));at(900,()=>znSet($('.zn',R),sc>=110?'success':sc>=70?'greet':'explain'));
 const m=$('.ipm .zn',R);fx(m,[{transform:'translateY(16px) scale(.8)',opacity:.4},{transform:'translateY(-6px) scale(1.05)',opacity:1,offset:.6},{transform:'none',opacity:1}],{duration:520});
 fx($('#scb',R),[{opacity:0,transform:'scale(.7)'},{opacity:1,transform:'none'}],{duration:420,delay:120});
 fx($('.sgw',R),[{opacity:0,transform:'scale(.7)'},{opacity:1,transform:'scale(1.03)',offset:.7},{opacity:1,transform:'none'}],{duration:700,delay:200,easing:'cubic-bezier(.2,.9,.3,1)'});
 $$('.sg-chips>div,.sg-in>div',R).forEach((el,i)=>fx(el,[{opacity:0,transform:'translateY(24px) scale(.94)'},{opacity:1,transform:'none'}],{duration:460,delay:1500+i*100}));
 fx($('.sg-nx',R),[{opacity:0,transform:'translateY(20px)'},{opacity:1,transform:'none'}],{duration:460,delay:2000});
 sfx.whoosh&&sfx.whoosh(.4);
 const arc=$('.sgarc',R),n=$('.sgn',R),dot=$('.sg-dot',R),k1=sc/160,D0=1600;
 arc.animate([{strokeDasharray:'0 100'},{strokeDasharray:(k1*100)+' 100'}],{duration:D0,delay:450,easing:'cubic-bezier(.3,.1,.2,1)',fill:'forwards'});
 const t0=performance.now()+450;let lastT=-1;(function cnt(t){if(my!==RUN||!n.isConnected)return;const k=Math.min(1,Math.max(0,(t-t0)/D0)),e=1-Math.pow(1-k,3),v=e*k1;
  n.textContent=Math.round(sc*e);
  const ang=(135+v*270)*Math.PI/180;if(dot){dot.setAttribute('cx',(150+118*Math.cos(ang)).toFixed(1));dot.setAttribute('cy',(150+118*Math.sin(ang)).toFixed(1));dot.style.opacity=k>0?1:0}
  const stp=Math.floor(v*16);if(stp>lastT){lastT=stp;if(stp%2===0){tone(420+stp*45,.06,{type:'triangle',g:.08});hap('tick')}}
  if(k<1)requestAnimationFrame(cnt);
  else{sfx.chime&&sfx.chime();hap('success');const w=$('.sgw',R);if(w)w.classList.add('done');
   n.animate([{transform:'scale(1.25)'},{transform:'scale(.96)'},{transform:'none'}],{duration:480,easing:'ease-out'});
   const tr0=$('.sg-tier',R);if(tr0)tr0.animate([{opacity:0,transform:'translateY(8px) scale(.6)'},{opacity:1,transform:'scale(1.15)',offset:.6},{opacity:1,transform:'none'}],{duration:480,fill:'forwards'});
   try{const bb=$('.sgw',R).getBoundingClientRect(),hb=R.getBoundingClientRect(),K2=(hb.width||360)/380;burst((bb.left-hb.left+bb.width/2)/K2,(bb.top-hb.top+bb.height/2)/K2,sc>=110?40:22,{up:true,speed:320,fall:260,life:1400,colors:['#c9b8c3','#e8a83a','#7fa8ff','#6fcf97','#ffcc4d']})}catch(_){}
   const nb=$('.sg-nxb i',R);if(nb)nb.animate([{width:'0%'},{width:nb.dataset.w+'%'}],{duration:900,delay:300,easing:'cubic-bezier(.3,.8,.3,1)',fill:'forwards'});
  }})(performance.now());
 R.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;if(b.dataset.a==='back'){hap('light');go(IDX('Lesson complete'))}else{hap('heavy');sfx.pop&&sfx.pop();go(IDX('Streak: day 1'))}};
}
SCREENS.push({t:'Starting score',d:'Score from the exam',next:'Streak: day 1',spec:{m:'Gauge fills to the score worked out from the exam.',h:'Success when the number lands.',s:'Chime.'},html:scHtml,play:scPlay});

/* ================= 6. FIND FRIENDS ================= */
const FCOL=['#e8a83a','#7fa8ff','#6fcf97','#ff9aa2','#c9b8c3'];
const esc=t=>String(t||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function ffHtml(){return nx(`<div id="ffb" class="xhm"></div>`)}
function ffRender(){
 const el=$('#ffb',R),F=X.ff;
 const bubble=t=>`<div class="xz" style="margin:70px 18px 0">${MZ()}<div class="xbub">${t}</div></div>`;
 const err=F.err?`<div class="xerr" style="bottom:250px;left:20px;right:20px;text-align:center">${esc(F.err)}</div>`:'';
 if(F.st==='home')el.innerHTML=bubble('Study is better with friends! See who you know is already here, or invite someone.')+`<div class="v2ff"><div class="v2fav"><i style="--c:#e8a83a">A</i><i style="--c:#7fa8ff">S</i><i style="--c:#6fcf97">M</i><i style="--c:#ff9aa2">R</i><i class="p">+</i></div>
<ul class="v2fp"><li><span class="v2fi f"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M12 2c.6 3.600 4.500 5.500 4.500 10a4.500 4.500 0 11-9 0c0-2 1-3.200 2-4.200.3 1.400.9 2 1.700 2.300C11 8 11 5 12 2z"/></svg></span><div><b>Friend streaks</b><small>Keep each other going every day</small></div></li>
<li><span class="v2fi t"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4v1a3 3 0 003 3M17 6h3v1a3 3 0 01-3 3"/></svg></span><div><b>Weekly league</b><small>Climb the board together</small></div></li>
<li><span class="v2fi n"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0112 0c0 7 3 8 3 8H3s3-1 3-8M10.300 21a1.900 1.900 0 003.400 0"/></svg></span><div><b>Friendly nudges</b><small>A little push when you need it</small></div></li></ul></div>`+err+`<div class="xbar v2ffb"><button class="xbtn v2fb1" type="button" data-a="contacts"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M21 21v-2a4 4 0 00-3-3.870M16 3.130a4 4 0 010 7.750"/></svg><span>Find friends from contacts</span></button><button class="xbtn sec v2fb2" type="button" data-a="invite"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M7.500 7.500L12 3l4.500 4.500M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/></svg><span>Invite friends</span></button><button class="v2fb3" type="button" data-a="later">${F.shared?'Continue':'Maybe later'}</button></div>`;
 else if(F.st==='load')el.innerHTML=bubble('Looking through your contacts...')+`<div style="position:absolute;left:0;right:0;top:300px;text-align:center">${dots}</div>`;
 else if(F.st==='none')el.innerHTML=bubble(F.denied?'Contacts access is off. You can turn it on in your phone settings, or invite friends with a link.':'None of your contacts are on StudyOS yet. Invite them and study together!')+err+`<div class="xbar v2ffb"><button class="xbtn v2fb1" type="button" data-a="invite"><span>Invite friends</span></button><button class="v2fb3" type="button" data-a="later">${F.shared?'Continue':'Maybe later'}</button></div>`;
 else if(F.st==='list'){const sent=F.list.filter(f=>f.relation==='sent'||f.relation==='friends').length;el.innerHTML=`<div class="xb xlist"><h2 class="xh" style="margin-top:56px">These friends are already on StudyOS</h2>${F.list.map((f,i)=>{const rel=F.busyIds&&F.busyIds.has(f.id)?'busy':(f.relation||'none');const lbl=rel==='friends'?'Friends':rel==='sent'?'Requested':rel==='incoming'?'Accept':'+ Send Request';return `<div class="xfr"><span class="av" style="background:${FCOL[i%5]}">${f.picture?`<img src="${esc(f.picture)}" alt="" referrerpolicy="no-referrer">`:esc((f.name||'?')[0].toUpperCase())}</span><span class="xfn"><b>${esc(f.name)}</b><small>${esc(f.email)}</small></span><button type="button" class="xrq${rel==='sent'||rel==='friends'?' done':''}" data-a="req" data-i="${i}" ${rel==='busy'||rel==='sent'||rel==='friends'?'disabled':''}>${rel==='busy'?'<span class="xdots" style="height:14px;gap:5px"><i style="background:currentColor"></i><i style="background:currentColor"></i><i style="background:currentColor"></i></span>':lbl}</button></div>`}).join('')}</div>${err}<div class="xbar"><button class="xbtn" type="button" data-a="add">${sent?'Done':'Skip for now'}</button><button class="xbtn sec" type="button" data-a="invite">Invite more friends</button></div>`}
}
function ffPlay(){
 S.mute=false;X.ff={st:'home',list:[],sel:new Set(),shared:false,err:'',denied:false};ffRender();rise('.xz',100);rise('.xbar',300);
 fx($('.xz img',R),[{transform:'translateY(14px) scale(.8)'},{transform:'none'}],{duration:480});hap('tick');
 const my=RUN,F=X.ff;
 R.onclick=async e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a;
  if(a==='later'){hap('light');go(IDX('Profile created'))}
  else if(a==='req'){const i=+b.dataset.i,f=F.list[i];if(!f||b.disabled)return;hap('medium');
   F.busyIds=F.busyIds||new Set();F.busyIds.add(f.id);F.err='';ffRender();
   let r;try{r=await (opts.sendRequest&&opts.sendRequest(f.id))}catch(err){r={ok:false,error:'Could not send the request.'}}
   F.busyIds.delete(f.id);if(my!==RUN)return;
   if(r&&r.ok){f.relation=r.status==='friends'?'friends':'sent';hap('success')}else{F.err=(r&&r.error)||'Could not send the request.';hap('buzz')}
   ffRender()}
  else if(a==='add'){hap('heavy');X.addedFriends=[];go(IDX('Profile created'))}
  else if(a==='invite'){hap('medium');if(F.busy)return;F.busy=1;F.err='';
   let r;try{r=await (opts.invite&&opts.invite())}catch(err){r={ok:false,error:'Could not open sharing.'}}
   F.busy=0;if(my!==RUN)return;
   if(r&&r.ok){F.shared=true;hap('success')}else if(r&&r.error){F.err=r.error}
   ffRender()}
  else if(a==='contacts'){hap('medium');if(F.busy)return;F.busy=1;F.err='';F.st='load';ffRender();
   let r;try{r=await (opts.contacts&&opts.contacts())}catch(err){r={ok:false,error:'Could not read your contacts.'}}
   F.busy=0;if(my!==RUN)return;
   if(r&&r.ok&&r.matches&&r.matches.length){F.list=r.matches;F.sel=new Set();F.st='list';hap('success');ffRender();rise('.xfr',0,90)}
   else if(r&&r.ok){F.st='none';ffRender();rise('.xz',0)}
   else{F.denied=!!(r&&r.denied);F.err=(r&&r.error)||'';F.st=(F.denied||!F.err)?'none':'home';ffRender();rise('.xz',0)}}
 };
}

/* ================= 7. WELCOME ================= */
function wcHtml(){return nx(`<div style="position:absolute;left:0;right:0;top:210px;text-align:center"><div class="xbub" id="wb" style="display:inline-block;margin:0 28px;text-align:center;font-size:17px">${tr('Welcome, '+nm()+'! Your profile has been successfully created.')}</div><div style="height:30px"></div>${znHtml(196,'wz')}</div><div class="xbar">${btn('Continue','go')}</div>`).replace('class="xbub"','class="xbub nob"')}
function wcPlay(){
 S.mute=false;const b=$('#wb');b.style.setProperty('--x','0');
 fx($('#wz'),[{transform:'translateY(60px) scale(.5)',opacity:0},{transform:'translateY(-24px) scale(1.12)',offset:.6,opacity:1},{transform:'none',opacity:1}],{duration:700});
 fx(b,[{opacity:0,transform:'scale(.6)'},{opacity:1,transform:'scale(1.06)',offset:.7},{opacity:1,transform:'none'}],{duration:480,delay:300});
 E(250,sfx.cel,'hard');
 at(450,()=>{burst(190,330,44,{up:true,speed:380,fall:320,life:1800,colors:['#c9b8c3','#e8a83a','#7fa8ff','#6fcf97','#ff9aa2']});hap('success')});
 at(1000,()=>{burst(70,300,16,{up:true,speed:260,fall:260,life:1500});burst(310,300,16,{up:true,speed:260,fall:260,life:1500});hap('heavy')});
 R.onclick=e=>{if(e.target.closest('[data-a=back]')){hap('light');go(IDX('Find friends'));return}if(!e.target.closest('[data-a=go]'))return;hap('hard');at(120,()=>finish())};
}

const S1=[
 {t:'Placement exam',d:'One medium question each: English, Physics, Chemistry, Maths, Biology',next:'Lesson complete',spec:{m:'Zip introduces five quick questions. A progress bar fills as you go, answers lift on tap, the Check button wakes up, and a feedback sheet springs up in green or red. Wrong answers come back at the end for a second try. Matching pairs fade out one by one as they are matched.',h:'Light tick on every tap, medium on Check, success on correct (hard slam from 3 in a row), error buzz on wrong.',s:'Rising two-note ding for correct, low buzz for wrong, chime on a streak of three.'},html:exHtml,play:exPlay},
 {t:'Lesson complete',d:'XP, accuracy and time, subject strengths',next:'Streak: day 1',spec:{m:'Zip hops in, confetti bursts, XP and accuracy count up, three stat cards rise and subject bars fill to show your starting point.',h:'Hard hit on arrival, light ticks while counting, heavy thud when the numbers land.',s:'Your combined audio file plays once.'},html:lcHtml,play:lcPlay},
 {t:'Streak: day 1',d:'Grey flame lights up, 0 to 1 day',next:'Streak goal',spec:{m:'The grey flame squashes, turns red and leaps with embers. The number 1 pops in, the flame slams back down with a shockwave, the week strip rises and Monday gets its first tick.',h:'Medium on squash, hard on ignite, success on the number, heavy thud on the slam, heavy on the tick.',s:'One streak sound only (the supplied ignite clip).'},html:sdHtml,play:sdPlay},
 {t:'Streak goal',d:'Pick 3, 7, 14 or 30 days',next:'Gems reward',spec:{m:'The streak flame changes colour with the goal you tap: yellow for 3 days, pink with a touch of red for 7, pink for 14 and orange for 30. It squashes, stretches and bounces on every change with embers in the new colour.',h:'Heavy thump on every goal change, hard on commit.',s:'No tap sounds.'},html:sgHtml,play:sgPlay},
 {t:'Gems reward',d:'20 gems fly into the counter, then disappear',next:'Save progress',spec:{m:'Zip and the flame in your goal colour pop up, the bubble says Here are 20 gems to start you off, and eight gems burst out and fly into the counter in the top right, which counts to 20 and then fades away.',h:'Light tap for every gem that lands, success when the count finishes, heavy as the counter leaves.',s:'A soft gem ping for each gem.'},html:gmHtml,play:gmPlay},
 {t:'Save progress',d:"Don't lose your progress, create a profile",next:'Study space ready',spec:{m:'Zip bounces up with a pencil, the bubble pops and the Continue button slides in.',h:'Medium on arrival, heavy on Continue.',s:'No tap sounds.'},html:spHtml,play:spPlay},
 {t:'Study space ready',d:'Builds the study space from what you answered, right before sign-in',next:'Create profile',spec:{m:'A big flame mascot, a progress ring and a checklist that names your own answers (subjects, goal, reminder time). Finishes on a cheer, then moves on by itself.',h:'A light tick per finished step, success at 100%.',s:'A soft chime per step, a chime on completion.'},html:srHtml,play:srPlay},
 {t:'Create profile',d:'Age, sign-up option, email, password, name',next:'Find friends',spec:{m:'Five single-question steps slide in from the right with a progress bar. Google opens an account chooser, email goes through email and password with live rules, and Create profile shows loading dots.',h:'Light tick while typing, medium on Continue, heavy on account pick, success when the profile is created.',s:'Check chime per step, whoosh while creating, sparkle when done.'},html:cpHtml,play:cpPlay},
 {t:'Find friends',d:'Contacts permission, add friends',next:'Profile created',spec:{m:'Zip asks to sync contacts. An iOS-style permission dialog scales in, loading dots follow and a contact list appears with checkboxes and an Add button that counts.',h:'Medium on sync, heavy on Allow, medium on each checkbox.',s:'Ticks, check chime and sparkle when contacts load.'},html:ffHtml,play:ffPlay},
 {t:'Profile created',d:'Profile created, confetti',next:'Finish',spec:{m:'Zip bounces up, the speech bubble pops with the welcome line and confetti bursts from three points.',h:'Hard on arrival, success with the confetti, heavy on the side bursts.',s:'Fanfare with the supplied sound clip.'},html:wcHtml,play:wcPlay},
];
S1.forEach(s=>s.g='New user flow');
SCREENS.push(...S1);


go(opts.startAt&&IDX(opts.startAt)>=0?IDX(opts.startAt):0);
return {jump(t){go(IDX(t))},titles:()=>SCREENS.map(s=>s.t),destroy(){RUN++;timers.forEach(clearTimeout);try{introStop(100)}catch(e){}try{CS&&CS.stop()}catch(e){}ro.disconnect();znStopAll();stage.remove();host.classList.remove('nuf');host.removeAttribute('data-own-haptics')}};
}
