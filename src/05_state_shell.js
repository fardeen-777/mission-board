<script>
/* ===== State and helpers ===== */
let db={tasks:[],items:[],requests:[],assess:[],allTasks:[],bin:{tasks:[],requests:[],assess:[]},activity:[],recurrences:[],decisions:[],teams:[],kpis:[],taskTitle:{}};
let S={user:null,tab:"tasks",member:null,msub:"tasks",amonth:null,pmonth:null,hist:null,hq:"",af:"all",aq:"",draft:null,dirty:false,drawer:null,err:"",booting:true,banner:"",astep:"a",info:{},tq:"",tsort:{k:"name",dir:1},tf:"all",tmonth:null,oview:null,restore:null};
const $app=document.getElementById("app");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const taskById=id=>db.tasks.find(t=>t.id===id)||db.requests.find(t=>t.id===id);
const itemById=id=>db.items.find(i=>i.id===id);
const myItem=taskId=>db.items.find(i=>i.taskId===taskId&&i.assignee===S.user);
const members=()=>Object.entries(CFG.users).filter(([,u])=>u.member&&u.team===VT).sort((a,b)=>a[1].name.localeCompare(b[1].name));
const nm=u=>CFG.users[u]?CFG.users[u].name:u;
const isSup=()=>S.user&&CFG.users[S.user]&&(CFG.users[S.user].role==="supervisor"||CFG.users[S.user].role==="superadmin");
const isAdmin=()=>S.user&&CFG.users[S.user]&&CFG.users[S.user].role==="superadmin";
const isMem=()=>S.user&&CFG.users[S.user]&&CFG.users[S.user].member;
const short=u=>{const n=nm(u).trim().split(/\s+/);return n[0]};
const ROLE={superadmin:"Superadmin",supervisor:"Supervisor",member:"Team member"};
const AVP=["#4B5B7A","#2F6F6B","#3A5FB0","#7A5A8C","#8A5A3C","#3F7A4A","#6B5B2F","#2F6A8A","#8A3F5A","#5A6B3F"];
const hue=u=>{let h=0;for(const c of String(u))h=(h*31+c.charCodeAt(0))>>>0;return AVP[h%AVP.length]};
const av=u=>`<span class="av" style="--c:${hue(u)}" title="${esc(nm(u))}">${esc(nm(u)[0])}</span>`;
const EMB=`<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8"/><path d="M9 22v-5M16 22v-9M23 22v-13" stroke-width="3" stroke-linecap="round"/></svg>`;
const pips=v=>`<div class="pips" aria-hidden="true">`+[1,2,3,4,5,6].map(i=>`<span class="${v!==null&&v!==undefined&&i<=Math.round(v)?"on":""}"></span>`).join("")+`</div>`;
let NAV="";
const prioLabel=p=>p[0].toUpperCase()+p.slice(1)+" · "+CFG.priority[p];
const timeText=t=>`${t.amount} ${t.unit}`;
const ownTeam=()=>!!S.user&&!!CFG.users[S.user]&&CFG.users[S.user].team===VT;
/* Supervisor response clock: every request has a "respond by" time set by the database (working days). */
const dayShort=ms=>new Date(ms).toLocaleDateString([],{weekday:"short",day:"numeric",month:"short"});
const decsOf=t=>db.decisions.filter(d=>d.taskId===t.id);
const decOpen=t=>{for(let i=db.decisions.length-1;i>=0;i--){const d=db.decisions[i];if(d.taskId===t.id&&!d.outcome)return d}return null};
const sentAt=t=>{const d=decOpen(t);return d?d.submittedAt:t.createdAt};
function clockOf(d,now){
  if(!d)return null;
  if(now>d.respondBy){const n=workDiff(d.respondBy,now);return{late:true,warn:false,short:"Overdue",long:"Overdue"+(n>0?" by "+n+" working day"+(n>1?"s":""):"")+", was due "+dayShort(d.respondBy)}}
  const n=workDiff(now,d.respondBy);
  return{late:false,warn:n<=1,short:n===0?"due today":n+" working day"+(n>1?"s":"")+" left",long:"Respond by "+dayShort(d.respondBy)+(n===0?" (today)":" ("+n+" working day"+(n>1?"s":"")+" left)")};
}
const teamSwitch=()=>isAdmin()&&db.teams.length>1?`<label class="teamsel" for="teamsel">Team<select id="teamsel">${db.teams.map(t=>`<option value="${t.id}"${t.id===VT?" selected":""}>${esc(t.name)}</option>`).join("")}</select></label>`:"";
const ago2=t=>{const d=Math.floor((Date.now()-t)/864e5);return d<1?"today":d===1?"1 day":d+" days"};

function stateOf(t,now){
  if(t.blocked)return{l:"Waiting for an earlier task",c:"rev"};
  const late=isLate(t,now);
  if(t.status==="completed")return{l:"Completed"+(t.submittedAt>t.deadlineAt?" (late)":""),c:"done"};
  if(t.status==="partial")return{l:"Partially done"+(t.submittedAt>t.deadlineAt?" (late)":""),c:"part"};
  if(t.status==="submitted")return{l:late?"Awaiting review (late)":"Awaiting review",c:late?"late":""};
  if(t.status==="revision")return{l:late?"Revision requested (late)":"Revision requested",c:late?"late":"rev"};
  return late?{l:"Late",c:"late"}:{l:"In progress",c:""};
}
function taskState(task,now){
  if(task.items.length===1)return stateOf(task.items[0],now);
  const sub=task.items.filter(i=>i.status==="submitted").length;
  if(sub)return{l:`${sub} awaiting review`,c:"rev"};
  if(task.items.every(isAccepted))return{l:"Completed",c:"done"};
  const late=task.items.filter(i=>isLate(i,now)).length;
  if(late)return{l:`${late} late`,c:"late"};
  return{l:"In progress",c:""};
}
/* One row per person on a task (member views and a member's page) */
function itemRow(it){
  const s=stateOf(it,Date.now());
  return `<button class="row" data-act="open" data-id="${it.taskId}"><span class="stripe ${it.priority}"></span>
  <span><span class="t">${esc(it.title)}</span><span class="meta"><span>${prioLabel(it.priority)}</span><span>${it.blocked?"Starts after "+esc(((db.tasks.find(x=>x.id===it.taskId)||{after:[]}).after.filter(p=>!p.done).map(p=>p.title)).join(", ")):"Due "+fmtDue(it)}</span>${it.team.length?`<span>With ${esc(it.team.join(", "))}</span>`:""}${it.qualityOn?"<span>Quality scored</span>":""}</span></span>
  <span class="pill ${s.c}">${s.l}</span></button>`;
}
/* One row per task (supervisor) */
function taskRow(t){
  const s=taskState(t,Date.now()),due=t.items.length?Math.min(...t.items.map(i=>i.deadlineAt)):0;
  return `<button class="row" data-act="open" data-id="${t.id}"><span class="stripe ${t.priority}"></span>
  <span><span class="t">${esc(t.title)}</span><span class="meta"><span class="avs">${t.items.map(i=>av(i.assignee)).join("")}${esc(t.items.map(i=>nm(i.assignee)).join(", "))}</span><span>${prioLabel(t.priority)}</span>${t.items.every(i=>i.blocked)?`<span>Waiting for ${esc(t.after.filter(p=>!p.done).map(p=>p.title).join(", ")||"an earlier task")}</span>`:due?`<span>Due ${fmtDue({unit:t.items[0].unit,deadlineAt:due})}</span>`:""}${t.recurrenceId?"<span>Repeats</span>":""}</span></span>
  <span class="pill ${s.c}">${s.l}</span></button>`;
}
function requestRow(t,showWho){
  const declined=t.proposal==="declined",st=declined?{l:"Rejected",c:"late"}:{l:"Awaiting approval",c:"rev"};
  const ck=declined?null:clockOf(decOpen(t),Date.now());
  const clock=ck?`<span class="age ${ck.late?"bad":ck.warn?"warn":""}">${isSup()?"Respond":"Supervisor responds"}: ${ck.short}</span>`:"";
  const why=declined&&t.declineReason?`<span>Reason: ${esc(t.declineReason)}</span>`:"";
  return `<button class="row" data-act="openreq" data-id="${t.id}"><span class="stripe"></span>
  <span><span class="t">${esc(t.title)}</span><span class="meta">${showWho?`<span>${av(t.proposedBy)}${esc(nm(t.proposedBy))}</span>`:""}<span>Suggested time ${timeText(t)}</span>${clock}${why}</span></span>
  <span class="pill ${st.c}">${st.l}</span></button>`;
}
const kpisOf=u=>db.kpis.filter(k=>k.owner===u&&k.active);
const scoresFor=(items,now,u)=>memberScores(items,now,kpisOf(u));
const itemsOfUser=u=>db.items.filter(i=>i.assignee===u);
/* Supervisor KPI: score = average of the scores of the KPIs that feed it, weighted by their weights. */
function rollupOf(sk){
  const now=Date.now(),parts=[];
  db.kpis.filter(k=>k.parent===sk.id&&k.active).forEach(k=>{
    const sc=scoresFor(itemsOfUser(k.owner),now,k.owner),r=(sc.kpiRows||[]).find(x=>x.k.id===k.id);
    parts.push({owner:k.owner,name:k.name,weight:k.weight,score:r?r.score:null});
  });
  return{k:sk,parts,score:wavg(parts.filter(p=>p.score!==null).map(p=>[p.score,p.weight]))};
}
const isSupKpi=k=>{const u=CFG.users[k.owner];return !!u&&!u.member&&(u.role==="supervisor"||u.role==="superadmin")};
const kpiTracks=k=>isSupKpi(k)?"Team result":[k.time?"Time":"",k.quantity?"Quantity":"",k.quality?"Quality":""].filter(Boolean).join(", ")||"Nothing";
function kpiTable(sc){
  if(!sc.kpiRows)return "";
  const tw=sc.kpiRows.reduce((a,r)=>a+r.k.weight,0);
  const c=(v,txt)=>v===null||v===undefined?'<span class="hint">not tracked</span>':(txt||f1(v));
  return `<h2 class="sec">KPI scores</h2><div class="tblwrap"><table class="team rcards"><thead><tr><th>KPI</th><th>Share</th><th>Tasks done</th><th>Time</th><th>Quality</th><th>Quantity</th><th>KPI score</th></tr></thead><tbody>${sc.kpiRows.map(r=>`<tr><td data-l="KPI"><b>${esc(r.k.name)}</b><br><span class="hint">Tracks ${esc(kpiTracks(r.k))}</span></td><td data-l="Share">${Math.round(r.k.weight/tw*100)}%</td><td data-l="Tasks done">${r.done} of ${r.n}</td><td data-l="Time">${r.k.time?c(r.time):'<span class="hint">not tracked</span>'}</td><td data-l="Quality">${r.k.quality?c(r.quality):'<span class="hint">not tracked</span>'}</td><td data-l="Quantity">${r.k.quantity?c(r.quantity,r.rate===null?"n/a":Math.round(r.rate)+"% · "+r.quantity):'<span class="hint">not tracked</span>'}</td><td data-l="KPI score"><b>${f1(r.score)}</b></td></tr>`).join("")}${sc.otherN?`<tr><td data-l="KPI"><b>Other work</b><br><span class="hint">Tasks not linked to a KPI. Time only, not in the overall.</span></td><td data-l="Share">-</td><td data-l="Tasks done">${sc.otherDone} of ${sc.otherN}</td><td data-l="Time">${f1(sc.otherTime)}</td><td data-l="Quality">-</td><td data-l="Quantity">-</td><td data-l="KPI score">-</td></tr>`:""}</tbody></table></div>`;
}
function summaryTiles(sc){
  return `<div class="sum">
  <div class="tile"><div class="k">Overall score</div><div class="v">${f1(sc.overall)}</div>${pips(sc.overall)}<div class="s">${sc.kpiRows?(sc.kpiOverall===null?"No KPI has a score yet, so the task and completion average is shown":"KPI scores, weighted by each KPI's share"):"Average of task score and completion score"}</div></div>
  <div class="tile"><div class="k">Task score</div><div class="v">${f1(sc.taskAvg)}</div>${pips(sc.taskAvg)}<div class="s">Timeliness ${f1(sc.timeliness)} · Quality ${f1(sc.quality)}</div></div>
  <div class="tile"><div class="k">Completion</div><div class="v">${sc.rate===null?"n/a":Math.round(sc.rate)+"%"}</div>${pips(sc.rateScore)}<div class="s">Completion score ${sc.rateScore===null?"n/a":sc.rateScore+" of 6"}</div></div></div>`+kpiTable(sc);
}
function scoreTable(items){
  const now=Date.now();
  const rows=items.filter(t=>isAccepted(t)||timeliness(t,now)===0).sort((a,b)=>b.deadlineAt-a.deadlineAt);
  if(!rows.length)return `<div class="empty">No scored tasks yet. Scores appear here once the supervisor accepts a task.</div>`;
  return `<div class="tblwrap"><table><thead><tr><th>Task</th><th>Priority</th><th>Result</th><th>Finished</th><th>Timeliness</th><th>Quality</th><th>Task score</th></tr></thead><tbody>`+
  rows.map(t=>{const acc=isAccepted(t);
    return `<tr><td>${esc(t.title)}</td><td>${prioLabel(t.priority)}</td><td>${acc?(t.status==="completed"?"Full credit":"Half credit"):"Open, overrun"}</td>
    <td>${acc?fmtD(t.submittedAt):"Not finished"}</td><td>${timeliness(t,now)}${acc?"":" (auto)"}</td><td>${acc&&t.qualityOn?f1(qualityAvg(t)):"n/a"}</td><td><b>${f1(taskScore(t,now))}</b></td></tr>`}).join("")+`</tbody></table></div>
  <p class="hint">Task score = average of timeliness and quality (timeliness alone when quality is not scored). Overall = average of the priority-weighted task score and the completion score. Completion counts accepted and overdue tasks (full = 1, partial = 0.5). Late work is penalised only in timeliness.</p>`;
}

/* ===== Shell ===== */
const TITLES={tasks:"Tasks",requests:"Approvals",members:"Team",pending:"Pending",history:"Task history",activity:"Activity",bin:"Rejected and deleted",responses:"Supervisor responses",logins:"Logins",kpis:"KPIs",mywork:"My work",myasm:"My assessment",current:"Current tasks",late:"Late tasks",completed:"Completed tasks",myreq:"My requests",score:"My scores",asm:"Monthly assessment",rubric:"Rubric",overview:"Overview",settings:"Settings"};
function render(){
  if(S.booting){$app.innerHTML=`<div class="login"><div class="login-card">${EMB}<h1>Performance Tracker</h1><p class="hint">Loading...</p></div></div>`;return}
  if(!S.user){$app.innerHTML=loginView();return}
  const u=CFG.users[S.user],sup=isSup();
  NAV="";
  const body=sup?supView():memView();
  const key=S.tab;
  let title=TITLES[key]||"Tasks";
  if(sup&&key==="members"&&S.member)title=nm(S.member);
  const bn=(S.banner?`<div class="msg bad">${esc(S.banner)}</div>`:"")+reminderHtml();
  $app.innerHTML=`<div class="shell"><aside class="side"><div class="brandrow">${EMB}<span>Performance Tracker</span></div>${teamSwitch()}<nav class="nav" role="tablist">${NAV}</nav>
  <div class="usercard">${av(S.user)}<div><div class="un">${esc(u.name)}</div><div class="ur">${ROLE[u.role]}${ME&&ME.teamName?" · "+esc(ME.teamName):""}</div></div><div class="uact"><button class="btn sm" data-act="chpw">Change password</button><button class="btn sm" data-act="logout">Log out</button></div></div></aside>
  <main class="main"><div class="pagehead"><h1>${esc(title)}</h1><button class="btn sm" data-act="refresh">Refresh</button></div>${bn}${body}</main></div>${S.drawer?drawerView():""}`;
}
function loginView(){
  return `<div class="login"><form class="login-card" id="loginForm">${EMB}<div><h1>Performance Tracker</h1><p class="hint" style="margin:4px 0 0">Sign in with your staff ID and password.</p></div>
  <label for="lu">Staff ID<input id="lu" type="text" autocomplete="username" autocapitalize="none"></label>
  <label for="lp">Password<input id="lp" type="password" autocomplete="current-password"></label>
  <div class="err" id="lerr">${esc(S.err)}</div><button class="btn primary" type="submit">Sign in</button></form></div>`;
}
</script>
