<script>
"use strict";
/* ===== Config (edit here) ===== */
const CFG={
  priority:{low:20,medium:30,high:50},
  overrunLimit:0.30,
  // completion rate (%) -> score; first row whose min is met wins
  completionScale:[[95,6],[85,5],[75,4],[60,3],[40,2],[0,1]],
  criteria:[
    ["accuracy","Accuracy and correctness"],
    ["completeness","Completeness against the brief"],
    ["compliance","Compliance with policy and procedure"],
    ["presentation","Clarity and presentation"],
    ["independence","Independence (little rework or follow-up)"]
  ],
  taskWeights:{timeliness:0.5,quality:0.5},   // task score = weighted average of the elements that are tracked
  overall:{tasks:0.5,completion:0.5},         // overall = average task score + completion score
  likert:["Very poor","Poor","Fair","Good","Very good","Excellent"],
  users:{},
  work:{on:true,weekend:[5,6],start:8,end:17,lunchStart:13,lunchHours:1,holidays:[],holidaySet:{}},
  monthly:{enabled:false,tasks:50,soft:50},
  window:{enabled:false,open:1,close:7},
  approval:{days:3}
};
const HOUR=36e5,DAY=864e5;
const UNIT={hours:HOUR,days:DAY,weeks:7*DAY,months:30*DAY};

/* ===== Dates ===== */
const startOfDay=t=>{const d=new Date(t);d.setHours(0,0,0,0);return d.getTime()};
const endOfDay=t=>startOfDay(t)+DAY-1000;
const dayDiff=(a,b)=>Math.round((startOfDay(b)-startOfDay(a))/DAY);
const isHourly=t=>t.unit==="hours";
/* Working calendar: weekends, holidays and working hours come from the Settings tab. */
const dkey=t=>{const d=new Date(t);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const isWorkDay=t=>{const W=CFG.work;if(!W.on)return true;return !W.weekend.includes(new Date(t).getDay())&&!W.holidaySet[dkey(t)]};
const nextDay=t=>{const d=new Date(t);d.setDate(d.getDate()+1);d.setHours(0,0,0,0);return d.getTime()};
const WDPW=()=>CFG.work.on?Math.max(1,7-CFG.work.weekend.length):7;           // working days in a week
const WHPD=()=>CFG.work.on?CFG.work.end-CFG.work.start-CFG.work.lunchHours:24;  // working hours in a day
function addWorkDays(start,n){let d=startOfDay(start),c=0,g=0;while(c<n&&g++<4000){d=nextDay(d);if(isWorkDay(d))c++}return d}
function workDiff(a,b){
  if(!CFG.work.on)return dayDiff(a,b);
  if(b<a)return -workDiff(b,a);
  let d=startOfDay(a),end=startOfDay(b),c=0;while(d<end){d=nextDay(d);if(isWorkDay(d))c++}return c;
}
const segsOf=day=>{const W=CFG.work,at=h=>startOfDay(day)+h*HOUR;return[[at(W.start),at(W.lunchStart)],[at(W.lunchStart+W.lunchHours),at(W.end)]]};
function addWorkHours(start,h){
  if(!CFG.work.on)return start+h*HOUR;
  let cur=start,rem=h*HOUR,day=startOfDay(start),g=0;
  while(rem>0&&g++<2000){
    if(isWorkDay(day))for(const[s,e]of segsOf(day)){const from=Math.max(cur,s);if(from>=e)continue;const av=e-from;if(rem<=av)return from+rem;rem-=av;cur=e}
    day=nextDay(day);cur=Math.max(cur,day);
  }
  return cur;
}
function workMs(a,b){
  if(!CFG.work.on)return b-a;
  if(b<a)return -workMs(b,a);
  let day=startOfDay(a),sum=0;
  while(day<=b){if(isWorkDay(day))for(const[s,e]of segsOf(day)){const lo=Math.max(s,a),hi=Math.min(e,b);if(hi>lo)sum+=hi-lo}day=nextDay(day)}
  return sum;
}
function calcDeadline(start,amount,unit){
  if(unit==="hours")return addWorkHours(start,amount);
  if(!CFG.work.on)return endOfDay(startOfDay(start)+Math.round(amount*UNIT[unit]/DAY)*DAY+DAY/2);
  if(unit==="days")return endOfDay(addWorkDays(start,Math.max(1,Math.round(amount))));
  if(unit==="weeks")return endOfDay(addWorkDays(start,Math.max(1,Math.round(amount*WDPW()))));
  const d=new Date(startOfDay(start));d.setMonth(d.getMonth()+Math.round(amount));let t=d.getTime();let g=0;while(!isWorkDay(t)&&g++<30)t=nextDay(t);
  return endOfDay(t);
}
function applySettings(rows){
  (rows||[]).forEach(r=>{
    if(r.key==="work"){const w={...CFG.work,...r.value};w.holidays=r.value.holidays||[];w.holidaySet=Object.fromEntries(w.holidays.map(h=>[h.d,h.n||"Holiday"]));CFG.work=w}
    if(r.key==="monthly")CFG.monthly={...CFG.monthly,...r.value};
    if(r.key==="window")CFG.window={...CFG.window,...r.value};
    if(r.key==="approval")CFG.approval={...CFG.approval,...r.value};
  });
}
const fmtDT=t=>new Date(t).toLocaleString([],{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"});
const fmtD=t=>new Date(t).toLocaleDateString([],{day:"numeric",month:"short",year:"numeric"});
const fmtDue=t=>isHourly(t)?fmtDT(t.deadlineAt):fmtD(t.deadlineAt);

/* ===== Scoring engine ===== */
// ratio = time used / time allotted (1 = on the deadline)
function ratioAt(t,at){
  if(isHourly(t))return workMs(t.startAt,at)/Math.max(1,workMs(t.startAt,t.deadlineAt));
  return workDiff(t.startAt,at)/Math.max(1,workDiff(t.startAt,t.deadlineAt));
}
function timelinessFromRatio(r){
  if(r-1>CFG.overrunLimit+1e-9)return 0;
  const a=Math.round((2-r)*100*1e4)/1e4;   // achievement %
  if(a>=120)return 6;
  if(a>=110)return 5;
  if(a>100)return 4;
  if(a===100)return 3;
  if(a>=90)return 2;
  return 1;
}
// Timeliness for a task: final submission time if accepted; auto 0 if open and past the overrun cut-off; else null
function timeliness(t,now){
  if(t.blocked&&!isAccepted(t))return null;
  if(isAccepted(t))return timelinessFromRatio(ratioAt(t,t.submittedAt));
  const at=t.status==="submitted"?t.submittedAt:now;
  const r=ratioAt(t,at);
  return r-1>CFG.overrunLimit+1e-9?0:null;
}
const isAccepted=t=>t.status==="completed"||t.status==="partial";
const credit=t=>t.status==="completed"?1:t.status==="partial"?.5:0;
const pw=t=>CFG.priority[t.priority];
function isLate(t,now){
  if(isAccepted(t)||t.blocked)return false;
  if(t.status==="submitted")return t.submittedAt>t.deadlineAt;
  return now>t.deadlineAt;
}
function qualityAvg(t){
  if(!t.qualityOn||!t.ratings)return null;
  const v=CFG.criteria.map(c=>t.ratings[c[0]]).filter(x=>x);
  return v.length?v.reduce((a,b)=>a+b,0)/v.length:null;
}
function completionScore(rate){for(const[m,s]of CFG.completionScale)if(rate>=m)return s;return 1}
const wavg=(items)=>{ // items: [value, weight]
  const w=items.reduce((a,x)=>a+x[1],0);
  return w?items.reduce((a,x)=>a+x[0]*x[1],0)/w:null;
};
// Task score for one person on one task: average of timeliness and quality; if only one is tracked, that one
function taskScore(t,now){
  const tl=timeliness(t,now);
  const q=isAccepted(t)?qualityAvg(t):null;
  const parts=[];
  if(tl!==null)parts.push([tl,CFG.taskWeights.timeliness]);
  if(q!==null)parts.push([q,CFG.taskWeights.quality]);
  return wavg(parts);
}
/* ----- KPI scoring -----
   A KPI tracks any of: time (timeliness of its tasks), quality (quality ratings), quantity (completion rate).
   KPI score = average of the parts it tracks that have data. A person's overall = KPI scores weighted by KPI weight.
   A task linked to several KPIs counts once in each. Tasks linked to no KPI are "other work": scored on time only, outside the overall. */
function kpiResult(k,its,now){
  const mine=its.filter(t=>(t.kpis||[]).includes(k.id));
  const counted=mine.filter(t=>isAccepted(t)||isLate(t,now));
  const den=counted.reduce((a,t)=>a+pw(t),0),num=counted.reduce((a,t)=>a+pw(t)*credit(t),0);
  const rate=den?num/den*100:null;
  const tl=[],ql=[];
  mine.forEach(t=>{const s=timeliness(t,now);if(s!==null)tl.push([s,pw(t)]);const q=qualityAvg(t);if(q!==null&&isAccepted(t))ql.push([q,pw(t)])});
  const time=k.time?wavg(tl):null,quality=k.quality?wavg(ql):null,quantity=k.quantity&&rate!==null?completionScore(rate):null;
  const parts=[time,quality,quantity].filter(x=>x!==null);
  return{k,n:mine.length,done:mine.filter(isAccepted).length,rate,time,quality,quantity,score:parts.length?parts.reduce((a,b)=>a+b,0)/parts.length:null};
}
// Member summary over their assignments (priority-weighted). kpis: the person's active KPIs (optional)
function memberScores(items,now,kpis){
  const sc=memberScoresBase(items,now);
  if(!kpis||!kpis.length)return sc;
  const ids=new Set(kpis.map(k=>k.id));
  const rows=kpis.map(k=>kpiResult(k,items,now));
  const kpiOverall=wavg(rows.filter(r=>r.score!==null).map(r=>[r.score,r.k.weight]));
  const other=items.filter(t=>!(t.kpis||[]).some(id=>ids.has(id)));
  const otl=other.map(t=>[timeliness(t,now),pw(t)]).filter(x=>x[0]!==null);
  return{...sc,legacyOverall:sc.overall,overall:kpiOverall!==null?kpiOverall:sc.overall,kpiOverall,kpiRows:rows,otherN:other.length,otherDone:other.filter(isAccepted).length,otherTime:wavg(otl)};
}
function memberScoresBase(items,now){
  const counted=items.filter(t=>isAccepted(t)||isLate(t,now));
  const den=counted.reduce((a,t)=>a+pw(t),0);
  const num=counted.reduce((a,t)=>a+pw(t)*credit(t),0);
  const rate=den?num/den*100:null;
  const rateScore=rate===null?null:completionScore(rate);
  const tl=[],ql=[],ts=[];
  items.forEach(t=>{
    const s=timeliness(t,now);
    if(s!==null)tl.push([s,pw(t)]);
    const q=qualityAvg(t);
    if(q!==null&&isAccepted(t))ql.push([q,pw(t)]);
    const k=taskScore(t,now);
    if(k!==null)ts.push([k,pw(t)]);
  });
  const taskAvg=wavg(ts);
  const parts=[];
  if(taskAvg!==null)parts.push([taskAvg,CFG.overall.tasks]);
  if(rateScore!==null)parts.push([rateScore,CFG.overall.completion]);
  return{rate,rateScore,timeliness:wavg(tl),quality:wavg(ql),taskAvg,overall:wavg(parts),
    counted:counted.length,accepted:items.filter(isAccepted).length};
}
const f1=x=>x===null||x===undefined?"n/a":(Math.round(x*10)/10).toFixed(1);
</script>
