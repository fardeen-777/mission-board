<script>
/* ===== Supervisor and superadmin views ===== */
function tabsHtml(list,cur){NAV=list.map(([k,l,n])=>`<button class="nav-item" role="tab" aria-selected="${k===cur}" data-act="tab" data-k="${k}"><span>${l}</span>${n===undefined||n===0&&k!=="tasks"?"":`<span class="n">${n}</span>`}</button>`).join("");return ""}
const pendingReqs=()=>db.requests.filter(r=>r.proposal==="pending");
const awaitingReview=()=>db.items.filter(i=>i.status==="submitted");
const ago=t=>{const m=Math.max(0,Math.round((Date.now()-t)/6e4));if(m<60)return m+" min";const h=Math.round(m/60);if(h<48)return h+" h";return Math.round(h/24)+" days"};
const monthsBack=n=>{const out=[];let d=new Date(),y=d.getFullYear(),m=d.getMonth();for(let i=0;i<n;i++){out.push(y+"-"+String(m+1).padStart(2,"0"));m--;if(m<0){m=11;y--}}return out};
const ymd=ms=>{const d=new Date(ms);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const dayHead=ms=>new Date(ms).toLocaleDateString([],{weekday:"long",day:"numeric",month:"long",year:"numeric"});
const tm=ms=>new Date(ms).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
const rejectedReqs=()=>db.requests.filter(r=>r.proposal==="declined");
function binCount(){return db.bin.tasks.length+db.bin.requests.length+db.bin.assess.length+rejectedReqs().length}
function pendCount(){return pendingReqs().length+awaitingReview().length}
function supTabs(k){
  if(isAdmin()){
    const l=[["pending","Pending",pendCount()],["overview","Overview"],["tasks","Tasks",db.tasks.length],["requests","Approvals",pendingReqs().length],["members","Team",members().length],["kpis","KPIs",db.kpis.length]];
    if(isMem()&&ownTeam()){l.push(["mywork","My work"],["myasm","My assessment"])}
    l.push(["history","Task history"],["activity","Activity"],["bin","Rejected and deleted",binCount()],["responses","Supervisor responses"],["logins","Logins"],["rubric","Rubric"],["settings","Settings"]);
    return tabsHtml(l,k);
  }
  return tabsHtml([["tasks","Tasks",db.tasks.length],["requests","Approvals",pendingReqs().length],["members","Team",members().length],["kpis","KPIs",db.kpis.length],["bin","Rejected and deleted",binCount()],["rubric","Rubric"]],k);
}
function supView(){
  const now=Date.now(),admin=isAdmin();
  const ok=admin?["pending","overview","tasks","requests","members","kpis",...(ownTeam()?["mywork","myasm"]:[]),"history","activity","bin","responses","logins","rubric","settings"]:["tasks","requests","members","kpis","bin","rubric"];
  const k=ok.includes(S.tab)?S.tab:(admin?"pending":"tasks");
  const tabs=supTabs(k);
  if(k==="rubric")return tabs+rubricView();
  if(k==="overview")return tabs+overviewView();
  if(k==="settings")return tabs+settingsView();
  if(k==="pending")return tabs+pendingView();
  if(k==="history")return tabs+historyView();
  if(k==="activity")return tabs+activityView();
  if(k==="bin")return tabs+binView();
  if(k==="responses")return tabs+responsesView();
  if(k==="kpis")return tabs+kpisView();
  if(k==="logins")return tabs+loginsView();
  if(k==="myasm")return tabs+asmView(S.user);
  if(k==="mywork"){
    const mine=db.items.filter(t=>t.assignee===S.user).sort((a,b)=>a.deadlineAt-b.deadlineAt);
    return tabs+summaryTiles(scoresFor(mine,now,S.user))+`<h2 class="sec">My tasks</h2><div class="list">${mine.length?mine.map(itemRow).join(""):'<div class="empty">No tasks assigned to you.</div>'}</div><h2 class="sec">My scores</h2>${scoreTable(mine)}`;
  }
  if(k==="members"){
    if(S.member){
      const its=db.items.filter(t=>t.assignee===S.member).sort((a,b)=>a.deadlineAt-b.deadlineAt);
      const sub=`<div class="subtabs"><button data-act="msub" data-k="tasks" aria-pressed="${S.msub!=="asm"}">Tasks and scores</button><button data-act="msub" data-k="asm" aria-pressed="${S.msub==="asm"}">Monthly assessment</button></div>`;
      const back=`<button class="back" data-act="backm">Back to team</button>`;
      if(S.msub==="asm")return tabs+back+sub+asmView(S.member);
      const pw=admin?`<h2 class="sec">Account</h2><div class="box"><h3>Reset password</h3><p class="hint" style="margin:0">Staff ID (username): <b>${esc(S.member)}</b>. The new password works immediately. ${esc(short(S.member))} is not asked to change it.</p>
        <div class="two"><label for="npw">New password<input id="npw" type="text" autocomplete="off"></label><span></span></div><div class="err" id="pwerr"></div><button class="btn" data-act="setpw" data-k="${esc(S.member)}">Set password</button></div>`:"";
      return tabs+back+sub+summaryTiles(scoresFor(its,now,S.member))+
        `<h2 class="sec">Tasks</h2><div class="list">${its.length?its.map(itemRow).join(""):'<div class="empty">No tasks assigned.</div>'}</div><h2 class="sec">Scores</h2>${scoreTable(its)}`+pw;
    }
    return tabs+teamView(now);
  }
  if(k==="requests")return tabs+approvalsView();
  const ts=[...db.tasks].sort((a,b)=>Math.min(...a.items.map(i=>i.deadlineAt),Infinity)-Math.min(...b.items.map(i=>i.deadlineAt),Infinity));
  const rec=db.recurrences.filter(r=>r.active);
  const recHtml=rec.length?`<h2 class="sec">Repeating tasks</h2><div class="list">${rec.map(r=>{const t=db.allTasks.find(x=>x.id===r.templateId);
    return `<div class="row static"><span class="stripe ${t?t.priority:""}"></span><span><span class="t">${esc(t?t.title:"Deleted task")}</span><span class="meta"><span>Every ${r.every} ${r.every===1?r.unit.replace(/s$/,""):r.unit}</span><span>Next on ${fmtD(Date.parse(r.nextOn+"T00:00:00"))}</span>${r.endsOn?`<span>Until ${fmtD(Date.parse(r.endsOn+"T00:00:00"))}</span>`:""}</span></span><span class="bin-act"><button class="btn sm danger" data-act="stoprec" data-id="${r.id}">Stop repeating</button></span></div>`}).join("")}</div>`:"";
  return tabs+`<div class="bar"><button class="btn primary" data-act="new">New task</button></div><div class="list">${ts.length?ts.map(taskRow).join(""):'<div class="empty">No tasks yet. Create the first task and assign it to one or more members.</div>'}</div>`+recHtml;
}
/* ----- Team table: search, sort, filter, month ----- */
function teamRows(month,now){
  return members().map(([m,u])=>{
    const its=db.items.filter(t=>t.assignee===m),sc=scoresFor(its,now,m);
    const a=asmFor(m,month),as=asmStatus(a),ms=monthScores(m,month);
    return{m,u,name:u.name,des:u.designation,prog:its.filter(t=>!t.blocked&&!isAccepted(t)&&!isLate(t,now)).length,late:its.filter(t=>isLate(t,now)).length,done:its.filter(isAccepted).length,
      overall:sc.overall,rate:sc.rate,as,a,soft:ms.soft,prov:ms.prov,total:ms.total,mtask:ms.task,diff:a?supDiffKs(a).length:0,pw:!!u.pwChanged};
  });
}
function teamView(now){
  const month=S.tmonth||curMonth();S.tmonth=month;
  let rows=teamRows(month,now);
  const q=S.tq.trim().toLowerCase();
  if(q)rows=rows.filter(r=>(r.name+" "+r.des+" "+r.m).toLowerCase().includes(q));
  const F={all:["Everyone",()=>true],late:["Has late tasks",r=>r.late>0],open:["Assessment not complete",r=>r.as.c!=="done"],diff:["Supervisors differ",r=>r.diff>0],pw:["Password not changed",r=>!r.pw]};
  const tf=F[S.tf]?S.tf:"all";
  const counts=Object.fromEntries(Object.entries(F).map(([k,[,fn]])=>[k,rows.filter(fn).length]));
  rows=rows.filter(F[tf][1]);
  const sk=S.tsort.k,dir=S.tsort.dir;
  const key=r=>({name:r.name,prog:r.prog,late:r.late,done:r.done,overall:r.overall,rate:r.rate,soft:r.soft,total:r.total,as:r.as.l,pw:r.pw?1:0})[sk];
  rows.sort((a,b)=>{const x=key(a),y=key(b);if(x===null||x===undefined)return 1;if(y===null||y===undefined)return -1;return(typeof x==="string"?x.localeCompare(y):x-y)*dir});
  const M=CFG.monthly.enabled,adm=isAdmin();
  const th=(k,l,c)=>`<th class="${c||""}"><button class="sortb" data-act="tsort" data-k="${k}" aria-sort="${sk===k?(dir>0?"ascending":"descending"):"none"}">${l}${sk===k?(dir>0?" ▲":" ▼"):""}</button></th>`;
  return `<div class="bar"><label class="grow">Search<input id="tq" type="search" value="${esc(S.tq)}" placeholder="Name, designation or staff ID"></label>
  <label class="as-month">Assessment month<select id="tmonth">${monthsBack(12).map(m=>`<option value="${m}"${m===month?" selected":""}>${monthLabel(m)}</option>`).join("")}</select></label></div>
  <div class="subtabs wrap">${Object.entries(F).filter(([k])=>k!=="pw"||adm).map(([k,[l]])=>`<button data-act="tf" data-k="${k}" aria-pressed="${tf===k}">${l} · ${counts[k]}</button>`).join("")}</div>
  <p class="hint" style="margin:0 0 10px">Task scores cover all tasks. Assessment columns show ${monthLabel(month)}: the final average appears once both supervisors have finalised.</p>
  <div class="tblwrap"><table class="team rcards"><thead><tr>${th("name","Member")}<th>Designation</th>${th("prog","In progress","c")}${th("late","Late","c")}${th("done","Done","c")}${th("overall","Task score","c")}${th("rate","Completion","c")}${th("as","Assessment")}${th("soft","Final avg","c")}${M?th("total","Monthly total","c"):""}${adm?th("pw","Password"):""}</tr></thead><tbody>`+
  (rows.length?rows.map(r=>`<tr class="clk" data-act="member" data-k="${r.m}" tabindex="0"><td data-l="Member"><span class="who-line">${av(r.m)}<b>${esc(r.name)}</b></span></td><td class="hint" data-l="Designation">${esc(r.des)}</td><td class="c" data-l="In progress">${r.prog}</td><td class="c${r.late?" bad":""}" data-l="Late">${r.late}</td><td class="c" data-l="Done">${r.done}</td><td class="c" data-l="Task score"><b>${f1(r.overall)}</b></td><td class="c" data-l="Completion">${r.rate===null?"n/a":Math.round(r.rate)+"%"}</td>
  <td data-l="Assessment"><span class="pill ${r.as.c}">${r.as.l}</span>${r.diff?` <span class="tag warn">${r.diff} differ</span>`:""}</td><td class="c" data-l="Final avg">${r.soft===null?"–":f1(r.soft)+(r.prov?"*":"")}</td>${M?`<td class="c" data-l="Monthly total"><b>${r.total===null?"–":f1(r.total)}</b></td>`:""}${adm?`<td data-l="Password"><span class="pill ${r.pw?"done":""}">${r.pw?"Changed":"Initial"}</span></td>`:""}</tr>`).join(""):`<tr><td colspan="12"><div class="empty">No one matches these filters.</div></td></tr>`)+`</tbody></table></div><p class="hint">* provisional: not every supervisor has finalised (superadmin view only).</p>`;
}
/* Pending: everything waiting on someone, grouped by who has to act. Oldest first; older than 3 days is highlighted. */
const ageCls=t=>{const d=(Date.now()-t)/864e5;return d>7?"bad":d>3?"warn":""};
function pendRow(it){
  const s=stateOf(it,Date.now());
  const wait=it.status==="submitted"?`<span class="age ${ageCls(it.submittedAt)}">Waiting ${ago2(it.submittedAt)}</span>`:`<span>Due ${fmtDue(it)}</span>`;
  return `<button class="row" data-act="open" data-id="${it.taskId}"><span class="stripe ${it.priority}"></span>
  <span><span class="t">${esc(it.title)}</span><span class="meta"><span>${av(it.assignee)}${esc(nm(it.assignee))}</span>${wait}${it.team.length?`<span>With ${esc(it.team.join(", "))}</span>`:""}</span></span><span class="pill ${s.c}">${s.l}</span></button>`;
}
function pendReq(t){
  const sa=sentAt(t),ck=clockOf(decOpen(t),Date.now());
  return `<button class="row" data-act="openreq" data-id="${t.id}"><span class="stripe"></span><span><span class="t">${esc(t.title)}</span><span class="meta"><span>${av(t.proposedBy)}${esc(nm(t.proposedBy))}</span><span class="age ${ageCls(sa)}">Waiting ${ago2(sa)}</span>${ck?`<span class="age ${ck.late?"bad":ck.warn?"warn":""}">Respond: ${ck.short}</span>`:""}<span>Suggested time ${timeText(t)}</span></span></span><span class="pill rev">Awaiting approval</span></button>`;
}
function asmCell(a,u){
  if(u==="emp"){if(a&&a.empSigned)return `<span class="pill done">Submitted</span>`;return a&&Object.keys(a.self).length?`<span class="pill rev">Draft</span>`:`<span class="pill">Not started</span>`}
  if(u==="c"){return a&&a.c.some(x=>x.trim())?`<span class="pill done">Written</span>`:`<span class="pill">Missing</span>`}
  if(supSigned(a,u))return `<span class="pill done">Finalised</span>`;
  return a&&a.stat&&a.stat[u]&&a.stat[u].has?`<span class="pill rev">Draft</span>`:`<span class="pill">Not started</span>`;
}
function reminderText(pm){
  const now=Date.now(),sl=sups(),ml=members();
  const lines=[`Pending items, ${fmtD(now)}`,""];
  const reqs=pendingReqs().sort((a,b)=>sentAt(a)-sentAt(b)),subs=awaitingReview().sort((a,b)=>a.submittedAt-b.submittedAt);
  if(reqs.length||subs.length){
    lines.push("For supervisors:");
    reqs.forEach(r=>{const c=clockOf(decOpen(r),now);lines.push(`- Task request "${r.title}" from ${nm(r.proposedBy)} (waiting ${ago2(sentAt(r))}${c&&c.late?", overdue":""})`)});
    subs.forEach(i=>lines.push(`- Review "${i.title}" by ${nm(i.assignee)} (waiting ${ago2(i.submittedAt)})`));
    lines.push("");
  }
  const byPerson={};
  db.items.filter(i=>(i.status==="in_progress"||i.status==="revision")&&!i.blocked&&(isLate(i,now)||i.status==="revision")).sort((a,b)=>a.deadlineAt-b.deadlineAt).forEach(i=>{(byPerson[i.assignee]=byPerson[i.assignee]||[]).push(i)});
  Object.entries(byPerson).forEach(([u,list])=>{lines.push(`${nm(u)}:`);list.forEach(i=>lines.push(`- "${i.title}" ${i.status==="revision"?"returned for revision":"is late (due "+fmtDue(i)+")"}`));lines.push("")});
  const need=fn=>ml.filter(([m])=>!fn(asmFor(m,pm))).map(([m])=>nm(m));
  const sec=[["Self-assessment not submitted",need(a=>a&&a.empSigned)],...sl.map(([u])=>[`${nm(u)}: rating not finalised`,need(a=>supSigned(a,u))]),["Supervisor feedback not written",need(a=>a&&a.c.some(x=>x.trim()))]].filter(x=>x[1].length);
  if(sec.length){lines.push(`Monthly assessment, ${monthLabel(pm)}:`);sec.forEach(([l,n])=>lines.push(`- ${l}: ${n.join(", ")}`));lines.push("")}
  if(lines.length<=2)lines.push("Nothing is pending.");
  return lines.join("\n").trim();
}
function pendingView(){
  const now=Date.now(),sl=sups(),pm=S.pmonth||curMonth();S.pmonth=pm;
  const reqs=pendingReqs().sort((a,b)=>sentAt(a)-sentAt(b)),subs=awaitingReview().sort((a,b)=>a.submittedAt-b.submittedAt);
  const open=db.items.filter(i=>(i.status==="in_progress"||i.status==="revision")&&!i.blocked).sort((a,b)=>a.deadlineAt-b.deadlineAt);
  const lateOpen=open.filter(i=>isLate(i,now)),revs=open.filter(i=>i.status==="revision"&&!isLate(i,now));
  const ml=members();
  const need=(fn)=>ml.filter(([m])=>!fn(asmFor(m,pm)));
  const noSelf=need(a=>a&&a.empSigned),noC=need(a=>a&&a.c.some(x=>x.trim()));
  const noSup=Object.fromEntries(sl.map(([u])=>[u,need(a=>supSigned(a,u))]));
  const tile=(k,n,s)=>`<div class="tile"><div class="k">${k}</div><div class="v">${n}</div><div class="s">${s}</div></div>`;
  return `<div class="bar"><button class="btn" data-act="copyrem" data-k="${pm}">Copy reminder list</button><span class="hint">Plain text you can paste into a message. Oldest items come first; items waiting more than 3 days are highlighted.</span></div>
  <h2 class="sec" style="margin-top:0">Waiting for a supervisor to act</h2>
  <div class="sum">${tile("Task requests",reqs.length,"Waiting for a decision")}${tile("Submissions",subs.length,"Waiting for review")}</div>
  ${reqs.length||subs.length?`<div class="list">${reqs.map(pendReq).join("")}${subs.map(pendRow).join("")}</div>`:'<div class="empty">Nothing is waiting on a supervisor. New requests and submissions show here.</div>'}
  <h2 class="sec">Waiting for the team member</h2>
  ${lateOpen.length||revs.length?`<div class="list">${lateOpen.map(pendRow).join("")}${revs.map(pendRow).join("")}</div>`:'<div class="empty">No late or returned tasks.</div>'}
  <h2 class="sec">Monthly assessments</h2>
  <div class="bar"><label class="as-month">Month<select id="pmonth">${monthsBack(12).map(m=>`<option value="${m}"${m===pm?" selected":""}>${monthLabel(m)}</option>`).join("")}</select></label></div>
  <div class="sum">${tile("Self-assessments",noSelf.length,"Not yet submitted")}${sl.map(([u])=>tile(esc(short(u))+"'s ratings",noSup[u].length,"Not yet finalised")).join("")}${tile("Supervisor feedback",noC.length,"Part C not written")}</div>
  <div class="tblwrap"><table class="team rcards"><thead><tr><th>Member</th><th>Self</th>${sl.map(([u])=>`<th>${esc(short(u))}</th>`).join("")}<th>Feedback</th><th>Status</th></tr></thead><tbody>`+ml.map(([m,u])=>{
    const a=asmFor(m,pm),st=asmStatus(a);
    return `<tr class="clk" data-act="pasm" data-k="${m}" tabindex="0"><td data-l="Member"><span class="who-line">${av(m)}<b>${esc(u.name)}</b></span></td><td data-l="Self">${asmCell(a,"emp")}</td>${sl.map(([x])=>`<td data-l="${esc(short(x))}">${asmCell(a,x)}</td>`).join("")}<td data-l="Feedback">${asmCell(a,"c")}</td><td data-l="Status"><span class="pill ${st.c}">${st.l}</span></td></tr>`}).join("")+`</tbody></table></div>`;
}
/* Task history: lifecycle of one task, from the activity log */
const taskLog=id=>db.activity.filter(a=>a.taskId===id).sort((a,b)=>a.id-b.id);
function logLines(list){
  if(!list.length)return `<div class="empty">No recorded events yet. History is recorded from the moment migration 005 was applied.</div>`;
  return `<div class="tl">`+list.map(a=>`<div class="tle"><span class="tld">${fmtDT(a.at)}</span><span class="tla">${esc(a.actor)}</span><span class="tls">${esc(a.summary)}</span></div>`).join("")+`</div>`;
}
function historyView(){
  if(S.hist){
    const t=db.allTasks.find(x=>x.id===S.hist);
    if(!t){S.hist=null;return historyView()}
    const rows=t.items.map(it=>{const s=stateOf(it,Date.now());return `<tr><td>${av(it.assignee)} ${esc(nm(it.assignee))}</td><td><span class="pill ${s.c}">${s.l}</span></td><td>${fmtDT(it.startAt)}</td><td>${it.origDeadlineAt?fmtDue({unit:it.unit,deadlineAt:it.origDeadlineAt}):""}</td><td>${fmtDue(it)}</td><td class="c">${it.revisions}</td><td class="c">${isAccepted(it)?f1(taskScore(it,Date.now())):"n/a"}</td></tr>`}).join("");
    return `<button class="back" data-act="backh">Back to task history</button><div class="bar"><h2 style="margin:0">${esc(t.title)}</h2>${t.deletedAt?'<span class="pill late">In the bin</span>':`<button class="btn sm" data-act="open" data-id="${t.id}">Open task</button>`}</div>
    <p class="hint" style="margin-top:0">${prioLabel(t.priority)} · ${timeText(t)} · ${t.proposedBy?"Requested by "+esc(nm(t.proposedBy))+" · ":""}${t.createdBy?"Approved by "+esc(nm(t.createdBy)):""}</p>
    <div class="tblwrap"><table><thead><tr><th>Person</th><th>Now</th><th>Assigned</th><th>Original deadline</th><th>Current deadline</th><th>Revisions</th><th>Task score</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h2 class="sec">Timeline</h2>${logLines(taskLog(t.id))}`;
  }
  const q=S.hq.trim().toLowerCase();
  const list=[...db.allTasks].filter(t=>!q||t.title.toLowerCase().includes(q)||t.items.some(i=>nm(i.assignee).toLowerCase().includes(q))).sort((a,b)=>b.createdAt-a.createdAt);
  return `<div class="bar"><label class="grow">Search by task or person<input id="hq" type="search" value="${esc(S.hq)}" placeholder="Task title or name"></label></div>
  <div class="list">${list.length?list.map(t=>{const ev=db.activity.filter(a=>a.taskId===t.id).length;
    return `<button class="row" data-act="hist" data-id="${t.id}"><span class="stripe ${t.priority}"></span><span><span class="t">${esc(t.title)}</span><span class="meta"><span class="avs">${t.items.map(i=>av(i.assignee)).join("")}${esc(t.items.map(i=>nm(i.assignee)).join(", "))}</span><span>Created ${fmtD(t.createdAt)}</span><span>${ev} events</span></span></span><span class="pill ${t.deletedAt?"late":taskState(t,Date.now()).c}">${t.deletedAt?"In the bin":taskState(t,Date.now()).l}</span></button>`}).join(""):'<div class="empty">No tasks found.</div>'}</div>`;
}
const ACT_GROUPS={all:"Everything",task:"Tasks",asm:"Assessments",admin:"Superadmin actions"};
const actGroup=a=>a.action.startsWith("assessment")?"asm":(["task_deleted","task_restored","task_reset","task_purged","password_reset","assessment_deleted","assessment_restored","assessment_purged"].includes(a.action)?"admin":"task");
const TXT_LAB={b1:"B1 Work done",b2:"B2 Problems",b3:"B3 Support needed",c1:"C1 Observations",c2:"C2 Quality feedback",c3:"C3 Improvement",c4:"C4 Strengths",emp_code:"Employee ID",designation:"Designation",department:"Department"};
const clip=x=>{x=x===null||x===undefined||x===""?"(empty)":String(x);return x.length>400?x.slice(0,400)+"...":x};
function actDetails(a){
  const t=a.details&&a.details.text;if(!t||!Object.keys(t).length)return "";
  return `<details class="adet"><summary>Show what changed</summary>${Object.entries(t).map(([k,v])=>`<div class="chg"><b>${esc(TXT_LAB[k]||k)}</b><div class="was"><span>Before</span>${esc(clip(v.from))}</div><div class="now"><span>After</span>${esc(clip(v.to))}</div></div>`).join("")}</details>`;
}
function activityView(){
  const q=S.aq.trim().toLowerCase(),ap=S.apers||"";
  const list=db.activity.filter(a=>(S.af==="all"||(S.af==="sa"?a.role==="superadmin":actGroup(a)===S.af))&&(!q||(a.summary+" "+a.actor).toLowerCase().includes(q))&&(!ap||a.actor===nm(ap)||a.subject===ap));
  const shown=list.slice(0,300);let out="",day="";
  shown.forEach(a=>{const d=ymd(a.at);if(d!==day){day=d;out+=`<div class="tlday">${dayHead(a.at)}</div>`}
    out+=`<div class="tle"><span class="tld">${tm(a.at)}</span><span class="tla">${esc(a.actor)}${a.role==="superadmin"?' <span class="tag">superadmin</span>':""}</span><span class="tls">${esc(a.summary)}${actDetails(a)}</span></div>`});
  const groups={...ACT_GROUPS,sa:"By superadmin"};
  return `<div class="bar"><div class="subtabs wrap" style="margin:0">${Object.entries(groups).map(([k,l])=>`<button data-act="af" data-k="${k}" aria-pressed="${S.af===k}">${l}</button>`).join("")}</div>
  <label class="grow">Search<input id="aq" type="search" value="${esc(S.aq)}" placeholder="Words in the entry, then press Enter"></label>
  <label>Person<select id="apers"><option value="">Everyone</option>${Object.entries(CFG.users).sort((a,b)=>a[1].name.localeCompare(b[1].name)).map(([u,x])=>`<option value="${esc(u)}"${u===ap?" selected":""}>${esc(x.name)}</option>`).join("")}</select></label></div>
  <p class="hint" style="margin-top:0">${list.length} entries${list.length>300?", showing the newest 300":""}. Edits to scores and text show the old and new value. Written by the database, so entries cannot be edited or removed from the app.</p>
  ${shown.length?`<div class="tl">${out}</div>`:'<div class="empty">No activity recorded yet.</div>'}`;
}
/* ----- Superadmin overview: trends, monthly export ----- */
function lineChart(labels,series){
  const W=640,H=230,L=34,R=30,T=14,B=30,pw=W-L-R,ph=H-T-B,x=i=>L+(labels.length<2?pw/2:i*pw/(labels.length-1)),y=v=>T+ph-(v/6)*ph;
  let g="";for(let v=0;v<=6;v++)g+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L-8}" y="${y(v)+4}" class="ax" text-anchor="end">${v}</text>`;
  labels.forEach((l,i)=>{g+=`<text x="${x(i)}" y="${H-10}" class="ax" text-anchor="middle">${esc(l)}</text>`});
  series.forEach((sr,si)=>{
    let d="",pen=false;sr.v.forEach((v,i)=>{if(v===null){pen=false;return}d+=(pen?"L":"M")+x(i).toFixed(1)+" "+y(v).toFixed(1);pen=true});
    g+=`<path d="${d}" class="ln s${si}"/>`+sr.v.map((v,i)=>v===null?"":`<circle cx="${x(i)}" cy="${y(v)}" r="4" class="dot s${si}"><title>${esc(sr.name)} ${esc(labels[i])}: ${v.toFixed(1)}</title></circle>`).join("");
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="${esc(series.map(s=>s.name).join(" and "))} by month, scale 0 to 6">${g}</svg>`;
}
const heat=v=>v===null?"":v<3?"h1":v<4?"h2":v<5?"h3":"h4";
function overviewView(){
  const ms=monthsBack(6).reverse(),ml=members();
  const data=ms.map(m=>ml.map(([u])=>monthScores(u,m)));
  const avg=arr=>{const v=arr.filter(x=>x!==null);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null};
  const taskAvg=data.map(r=>avg(r.map(x=>x.task))),softAvg=data.map(r=>avg(r.map(x=>x.soft)));
  const totAvg=data.map(r=>avg(r.map(x=>x.total)));
  const series=[{name:"Task score (team average)",v:taskAvg},{name:"Assessment final average (team)",v:softAvg}];
  if(CFG.monthly.enabled)series.push({name:"Monthly total (team)",v:totAvg});
  const labels=ms.map(monthLabel);
  const tbl=(title,pick)=>`<h2 class="sec">${title}</h2><div class="tblwrap"><table class="heat"><thead><tr><th>Member</th>${labels.map(l=>`<th class="c">${esc(l)}</th>`).join("")}</tr></thead><tbody>${ml.map(([u,x],ri)=>`<tr><td><span class="who-line">${av(u)}${esc(x.name)}</span></td>${ms.map((m,ci)=>{const v=pick(data[ci][ri]);return `<td class="c ${heat(v)}">${v===null?"–":v.toFixed(1)}</td>`}).join("")}</tr>`).join("")}</tbody></table></div>`;
  const em=S.oview||prevMonth();S.oview=em;
  return `<p class="hint" style="margin-top:0">Team trends over the last six months. Task score covers tasks due in the month; the assessment figure is the final average of both supervisors (provisional ratings are included for you).</p>
  <div class="legend"><span><i class="lg s0"></i>Task score (team average)</span><span><i class="lg s1"></i>Assessment final average</span>${CFG.monthly.enabled?'<span><i class="lg s2"></i>Monthly total</span>':""}</div>
  ${lineChart(labels,series)}
  ${tbl("Task score by person",x=>x.task)}${tbl("Assessment final average by person",x=>x.soft)}
  <h2 class="sec">Export</h2><div class="bar"><label class="as-month">Month<select id="omonth">${monthsBack(18).map(m=>`<option value="${m}"${m===em?" selected":""}>${monthLabel(m)}</option>`).join("")}</select></label>
  <button class="btn" data-act="csvmonth">Download this month (CSV)</button><button class="btn" data-act="csvall">Download all months (CSV)</button><button class="btn" data-act="backup">Full backup (JSON)</button></div>
  <p class="hint">CSV files open in Excel. The full backup holds every table, including the activity log, and is the file to keep if you ever need to rebuild the system.</p>`;
}
function csvCell(x){x=x===null||x===undefined?"":String(x);return /[",\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x}
function monthCsvRows(m){
  const now=Date.now(),sl=sups();
  return members().map(([u,x])=>{
    const its=monthItems(u,m),sc=its.length?scoresFor(its,now,u):null,ms=monthScores(u,m),a=ms.a;
    const per=sl.map(([s])=>{const c=a&&a.sups[s];const f=c?asmSummary(c.scores):null;return f&&f.count?f.avg:null});
    const sf=a?asmSummary(a.self):null,fs=ms.fs;
    return[x.staffId,x.name,x.designation,m,its.length,sc?sc.accepted:"",its.filter(i=>isLate(i,now)).length,sc?sc.overall:"",sc&&sc.rate!==null?Math.round(sc.rate):"",sc?sc.timeliness:"",sc?sc.quality:"",
      sf&&sf.count?sf.avg:"",...per,ms.soft!==null?ms.soft:"",fs?fs.band:"",ms.total!==null?ms.total:"",a?asmStatus(a).l:"Not started"].map(v=>typeof v==="number"?Math.round(v*100)/100:v);
  });
}
function monthCsv(months){
  const sl=sups();
  const head=["Staff ID","Name","Designation","Month","Tasks due","Tasks accepted","Tasks late","Task score","Completion %","Timeliness avg","Quality avg","Self avg",...sl.map(([u])=>short(u)+" avg"),"Assessment final avg","Band","Monthly total","Assessment status"];
  return"\ufeff"+[head,...months.flatMap(monthCsvRows)].map(r=>r.map(csvCell).join(",")).join("\r\n");
}
function download(name,text,type){const b=new Blob([text],{type:type||"text/csv;charset=utf-8"}),a=document.createElement("a");a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}

/* ----- Settings (superadmin) ----- */
const DOW=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
function settingsView(){
  const W=CFG.work,M=CFG.monthly,X=CFG.window;
  const hours=(id,v)=>`<input id="${id}" type="number" min="0" max="24" step="0.5" value="${v}">`;
  const hol=[...W.holidays].sort((a,b)=>a.d.localeCompare(b.d));
  return `<div class="box"><h3>Working calendar</h3><p class="hint" style="margin:0">Deadlines in days and weeks, and the timeliness score, count working days only. Hours count working hours only (8 to 5 with a 1-hour lunch by default).</p>
  <label class="sw"><input id="w_on" type="checkbox"${W.on?" checked":""}> Use working days and hours</label>
  <fieldset class="pick"><legend>Weekend days</legend><div class="chk">${DOW.map((d,i)=>`<label class="sw"><input type="checkbox" name="wk" value="${i}"${W.weekend.includes(i)?" checked":""}> ${d}</label>`).join("")}</div></fieldset>
  <div class="four"><label>Day starts at (hour)${hours("w_s",W.start)}</label><label>Day ends at (hour)${hours("w_e",W.end)}</label><label>Lunch starts at (hour)${hours("w_ls",W.lunchStart)}</label><label>Lunch length (hours)${hours("w_lh",W.lunchHours)}</label></div>
  <div class="err" id="werr"></div><button class="btn primary" data-act="savework">Save working calendar</button></div>
  <div class="box"><h3>Holidays</h3><p class="hint" style="margin:0">No deadline falls on a holiday. The starting list holds fixed national dates only. Add Eid, Durga Puja, Buddha Purnima and other moving holidays each year.</p>
  <div class="tblwrap"><table class="heat"><thead><tr><th>Date</th><th>Holiday</th><th></th></tr></thead><tbody>${hol.map(h=>`<tr><td>${fmtD(Date.parse(h.d+"T00:00:00"))}</td><td>${esc(h.n||"")}</td><td><button class="btn sm danger" data-act="delhol" data-k="${esc(h.d)}">Remove</button></td></tr>`).join("")||'<tr><td colspan="3"><span class="hint">No holidays set.</span></td></tr>'}</tbody></table></div>
  <div class="two"><label for="h_d">Date<input id="h_d" type="date"></label><label for="h_n">Name<input id="h_n" type="text" placeholder="For example, Eid-ul-Fitr"></label></div>
  <div class="err" id="herr"></div><button class="btn" data-act="addhol">Add holiday</button></div>
  <div class="box"><h3>Monthly total</h3><p class="hint" style="margin:0">Combines the month's task score with the assessment's final average into one number. Keep it off until you decide the weights. KPI results will join here later.</p>
  <label class="sw"><input id="m_on" type="checkbox"${M.enabled?" checked":""}> Show a weighted monthly total</label>
  <div class="two"><label>Tasks weight (%)<input id="m_t" type="number" min="0" max="100" step="5" value="${M.tasks}"></label><label>Assessment weight (%)<input id="m_s" type="number" min="0" max="100" step="5" value="${M.soft}"></label></div>
  <div class="err" id="merr"></div><button class="btn primary" data-act="savemonthly">Save monthly total</button></div>
  <div class="box"><h3>Assessment window</h3><p class="hint" style="margin:0">When on, an assessment for a month can be edited only between the chosen days of the next month. You can always edit. Reminders appear in the app during these days even when the window is off.</p>
  <label class="sw"><input id="x_on" type="checkbox"${X.enabled?" checked":""}> Limit editing to the window</label>
  <div class="two"><label>Opens on day<input id="x_o" type="number" min="1" max="28" value="${X.open}"></label><label>Closes on day<input id="x_c" type="number" min="1" max="28" value="${X.close}"></label></div>
  <div class="err" id="xerr"></div><button class="btn primary" data-act="savewindow">Save window</button></div>
  <div class="box"><h3>Supervisor response time</h3><p class="hint" style="margin:0">How many working days a supervisor has to approve, reject or delete a member's task request. Applies to requests sent from now on. Late answers are logged on the Supervisor responses tab; nothing is deducted yet.</p>
  <div class="two"><label>Working days<input id="ap_d" type="number" min="1" max="30" value="${CFG.approval.days}"></label><span></span></div>
  <div class="err" id="aperr"></div><button class="btn primary" data-act="saveapproval">Save response time</button></div>
  <div class="box"><h3>Backup</h3><p class="hint" style="margin:0">Downloads every table as one JSON file. Do this before big changes and at least once a month.</p><button class="btn" data-act="backup">Download full backup</button></div>`;
}
function binView(){
  const b=db.bin,adm=isAdmin(),rej=rejectedReqs().sort((x,y)=>y.createdAt-x.createdAt),none=!binCount();
  const row=(t,kind)=>`<div class="row static"><span class="stripe ${t.priority||""}"></span><span><span class="t">${esc(kind==="a"?monthLabel(t.month)+" assessment of "+nm(t.employee):t.title)}</span><span class="meta"><span>${kind==="t"?"Task":kind==="r"?"Request from "+esc(nm(t.proposedBy)):"Assessment"}</span><span>Deleted ${fmtD(t.deletedAt)}${t.deletedBy?" by "+esc(nm(t.deletedBy)):""}</span></span></span>
  <span class="bin-act"><button class="btn sm" data-act="restore" data-k="${kind}" data-id="${t.id}">Restore</button>${adm?`<button class="btn sm danger" data-act="purge" data-k="${kind}" data-id="${t.id}">Delete forever</button>`:""}</span></div>`;
  return `<p class="hint" style="margin-top:0">Rejected requests stay here with the reason. Deleted items can be restored exactly as they were${adm?", or deleted forever":""}.</p>`+(none?'<div class="empty">Nothing has been rejected or deleted.</div>':
    (rej.length?`<h2 class="sec">Rejected requests</h2><div class="list">${rej.map(r=>requestRow(r,true)).join("")}</div>`:"")+
    (b.requests.length?`<h2 class="sec">Deleted requests</h2><div class="list">${b.requests.map(t=>row(t,"r")).join("")}</div>`:"")+
    (b.tasks.length?`<h2 class="sec">Deleted tasks</h2><div class="list">${b.tasks.map(t=>row(t,"t")).join("")}</div>`:"")+
    (b.assess.length?`<h2 class="sec">Deleted assessments</h2><div class="list">${b.assess.map(t=>row(t,"a")).join("")}</div>`:""));
}
/* ----- Approvals and the supervisor response report ----- */
function respStats(u){
  const L=db.decisions.filter(d=>d.outcome&&d.decidedBy===u),late=L.filter(d=>d.late).length;
  return{n:L.length,late,ok:L.length-late,avg:L.length?L.reduce((a,d)=>a+Math.max(0,workDiff(d.submittedAt,d.decidedAt)),0)/L.length:null};
}
function approvalsView(){
  const pend=pendingReqs().sort((a,b)=>sentAt(a)-sentAt(b));
  let h=`<p class="hint" style="margin-top:0">Answer every request within ${CFG.approval.days} working days: approve it (you can edit it first), reject it with a reason, or delete it. Late answers are logged.</p>`;
  if(!isAdmin()){const st=respStats(S.user);h+=`<div class="msg">Your answers so far: ${st.n?`${st.n} answered, ${st.ok} on time, <b>${st.late} late</b>. Average ${f1(st.avg)} working days.`:"none yet."}</div>`}
  if(!pend.length)return h+'<div class="empty">No requests are waiting. Tasks that members suggest appear here.</div>';
  return h+`<h2 class="sec" style="margin-top:0">Waiting for a decision, oldest first</h2>
  <div class="bar bulk"><label class="sw"><input type="checkbox" id="bkall"> Select all</label><label class="inl">Priority<select id="bkp">${Object.keys(CFG.priority).map(p=>`<option value="${p}"${p==="medium"?" selected":""}>${prioLabel(p)}</option>`).join("")}</select></label><button class="btn primary" data-act="bulkapprove">Approve selected as sent</button></div>
  <p class="hint" style="margin:0 0 8px">Approve as sent gives each task to the person who suggested it, with the time they asked for and no quality score.</p>
  <div class="list">${pend.map(r=>`<div class="rrow"><input type="checkbox" class="bk" value="${r.id}" aria-label="Select ${esc(r.title)}">${requestRow(r,true)}</div>`).join("")}</div>`;
}
function responsesView(){
  const now=Date.now(),open=db.decisions.filter(d=>!d.outcome),sl=[];
  db.teams.forEach(tm=>Object.entries(CFG.users).filter(([,u])=>u.role==="supervisor"&&u.team===tm.id).sort((a,b)=>a[1].name.localeCompare(b[1].name)).forEach(([u,x])=>sl.push({tm,u,x,st:respStats(u)})));
  const byTeam=db.teams.map(tm=>{const done=db.decisions.filter(d=>d.teamId===tm.id&&d.outcome),w=open.filter(d=>d.teamId===tm.id);
    return{tm,done:done.length,late:done.filter(d=>d.late).length,adm:done.filter(d=>d.byAdmin).length,w:w.length,ov:w.filter(d=>now>d.respondBy).length}});
  const probs=db.decisions.filter(d=>d.outcome?d.late:now>d.respondBy).sort((a,b)=>b.respondBy-a.respondBy).slice(0,40);
  const tn=id=>(db.teams.find(t=>t.id===id)||{}).name||"";
  return `<p class="hint" style="margin-top:0">A request is late when a supervisor answers (approves, rejects or deletes) after the ${CFG.approval.days}th working day, or has not answered by then. Nothing is deducted yet; this is the record for later. Change the number of days in Settings.</p>
  <h2 class="sec" style="margin-top:0">By supervisor</h2>
  <div class="tblwrap"><table class="team rcards"><thead><tr><th>Supervisor</th><th>Team</th><th>Answered</th><th>On time</th><th>Late</th><th>Average working days</th></tr></thead><tbody>${sl.length?sl.map(r=>`<tr><td data-l="Supervisor"><b>${esc(r.x.name)}</b></td><td data-l="Team">${esc(r.tm.name)}</td><td data-l="Answered">${r.st.n}</td><td data-l="On time">${r.st.ok}</td><td data-l="Late">${r.st.late?`<b class="bad-t">${r.st.late}</b>`:0}</td><td data-l="Average">${r.st.n?f1(r.st.avg):"n/a"}</td></tr>`).join(""):'<tr><td colspan="6">No supervisors.</td></tr>'}</tbody></table></div>
  <h2 class="sec">By team</h2>
  <div class="tblwrap"><table class="team rcards"><thead><tr><th>Team</th><th>Answered</th><th>Late</th><th>Answered by superadmin</th><th>Waiting now</th><th>Overdue now</th></tr></thead><tbody>${byTeam.map(r=>`<tr><td data-l="Team"><b>${esc(r.tm.name)}</b></td><td data-l="Answered">${r.done}</td><td data-l="Late">${r.late?`<b class="bad-t">${r.late}</b>`:0}</td><td data-l="By superadmin">${r.adm}</td><td data-l="Waiting">${r.w}</td><td data-l="Overdue">${r.ov?`<b class="bad-t">${r.ov}</b>`:0}</td></tr>`).join("")}</tbody></table></div>
  <h2 class="sec">Late and overdue requests</h2>
  ${probs.length?`<div class="tblwrap"><table class="team rcards"><thead><tr><th>Request</th><th>Team</th><th>Sent</th><th>Respond by</th><th>Answered</th></tr></thead><tbody>${probs.map(d=>`<tr><td data-l="Request">${esc(db.taskTitle[d.taskId]||"Deleted request")}</td><td data-l="Team">${esc(tn(d.teamId))}</td><td data-l="Sent">${fmtDT(d.submittedAt)}</td><td data-l="Respond by">${fmtDT(d.respondBy)}</td><td data-l="Answered">${d.outcome?fmtDT(d.decidedAt)+" by "+esc(d.byAdmin?"superadmin":nm(d.decidedBy)):'<b class="bad-t">Still waiting</b>'}</td></tr>`).join("")}</tbody></table></div>`:'<div class="empty">No late or overdue requests.</div>'}
  <div class="bar"><button class="btn" data-act="csvdec">Download response log (CSV)</button></div>`;
}
function decCsv(){
  const rows=[["Team","Request","Sent by","Round","Sent at","Respond by","Answered at","Answered by","Outcome","Late","Reason"]];
  const tn=id=>(db.teams.find(t=>t.id===id)||{}).name||"";
  db.decisions.forEach(d=>rows.push([tn(d.teamId),db.taskTitle[d.taskId]||"",nm(d.proposer),d.round,fmtDT(d.submittedAt),fmtDT(d.respondBy),d.decidedAt?fmtDT(d.decidedAt):"",d.outcome?(d.byAdmin?"Superadmin":nm(d.decidedBy)):"",d.outcome||"waiting",d.outcome?(d.late?"yes":"no"):(Date.now()>d.respondBy?"overdue":""),d.reason]));
  return "\ufeff"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n");
}
/* ===== Member views ===== */
function memView(){
  const now=Date.now(),mine=db.items.filter(t=>t.assignee===S.user);
  const cur=mine.filter(t=>!isAccepted(t)&&!isLate(t,now)),late=mine.filter(t=>isLate(t,now)),done=mine.filter(isAccepted);
  const k=["current","late","completed","myreq","score","asm","rubric"].includes(S.tab)?S.tab:"current";
  const tabs=tabsHtml([["current","Current",cur.length],["late","Late",late.length],["completed","Completed",done.length],["myreq","My requests",pendingReqs().length],["score","My scores"],["asm","Assessment"],["rubric","Rubric"]],k);
  const bar=`<div class="bar"><button class="btn primary" data-act="request">Request a task</button></div>`;
  const list=(a,msg)=>`<div class="list">${a.length?a.sort((x,y)=>x.deadlineAt-y.deadlineAt).map(itemRow).join(""):`<div class="empty">${msg}</div>`}</div>`;
  if(k==="asm")return tabs+asmView(S.user);
  if(k==="rubric")return tabs+rubricView();
  if(k==="current")return tabs+bar+list(cur,"No tasks in progress. Use Request a task to suggest work to your supervisors.");
  if(k==="late")return tabs+list(late,"No late tasks.");
  if(k==="completed")return tabs+list(done,"Completed tasks will appear here after a supervisor accepts them.");
  if(k==="myreq")return tabs+bar+`<div class="list">${db.requests.length?db.requests.map(r=>requestRow(r,false)).join(""):'<div class="empty">You have not requested any tasks. Requests go to your supervisors, who assign them to you once approved.</div>'}</div>`;
  return tabs+summaryTiles(scoresFor(mine,now,S.user))+scoreTable(mine);
}
/* ===== Drawer ===== */
function likertHtml(id,pre){
  return CFG.criteria.map(([k,l])=>`<div class="likert"><div class="lab">${l}</div><div class="opts">`+[1,2,3,4,5,6].map(n=>`<label title="${CFG.likert[n-1]}"><input type="radio" name="r_${k}_${id}" value="${n}"${pre&&pre[k]===n?" checked":""}><span>${n}</span></label>`).join("")+`</div></div>`).join("")+`<div class="hint">1 = very poor, 6 = excellent</div>`;
}
const toLocalInput=ms=>{const d=new Date(ms-new Date(ms).getTimezoneOffset()*6e4);return d.toISOString().slice(0,16)};
function extOptions(t){return (isHourly(t)?["hours","days"]:["days","weeks","months"]).map(u=>`<option>${u}</option>`).join("")}
const unitOpts=sel=>["hours","days","weeks","months"].map(u=>`<option${u===sel?" selected":""}>${u}</option>`).join("");
const head=(title,pill)=>`<div style="display:flex;justify-content:space-between;align-items:start;gap:10px"><div><h2>${esc(title)}</h2>${pill||""}</div><button class="btn sm" data-act="close">Close</button></div>`;
const unfinished=()=>db.tasks.filter(t=>!(t.items.length&&t.items.every(isAccepted)));
function afterBoxes(){
  const l=unfinished();
  return `<fieldset class="pick scroll"><legend>Starts after (optional)</legend>${l.length?l.map(t=>`<label class="sw"><input type="checkbox" name="af" value="${t.id}"> ${esc(t.title)} <span class="hint">${esc(t.items.map(i=>short(i.assignee)).join(", "))}</span></label>`).join(""):'<span class="hint">No open tasks to wait for.</span>'}<span class="hint">The new task stays on hold, and its clock does not start, until every task ticked here is accepted.</span></fieldset>`;
}
const timeHint=()=>CFG.work.on?`<p class="hint" style="margin:0">Days and weeks count working days only: weekends (${CFG.work.weekend.map(i=>DOW[i].slice(0,3)).join(", ")}) and holidays are skipped.</p>`:"";
function assigneeBoxes(checked){
  return `<fieldset class="pick many"><legend>Assign to (one or more)</legend>${members().map(([k,u])=>`<label class="sw"><input type="checkbox" name="as" value="${k}"${checked.includes(k)?" checked":""}> ${esc(u.name)}</label>`).join("")}</fieldset>`;
}
function drawerView(){
  const dr=S.drawer;
  let inner="";
  if(dr.type==="new")inner=newTaskForm();
  else if(dr.type==="request")inner=requestForm();
  else if(dr.type==="proposal"){const t=db.requests.find(r=>r.id===dr.id);if(!t){S.drawer=null;return ""}inner=proposalDetail(t)}
  else{const t=db.tasks.find(x=>x.id===dr.id);if(!t){S.drawer=null;return ""}inner=taskDetail(t)}
  return `<div class="scrim" data-act="scrim"><aside class="drawer" role="dialog" aria-modal="true">${inner}</aside></div>`;
}
function newTaskForm(){
  return head("New task")+`<form id="newForm" style="display:grid;gap:12px">
  <label for="nt">Title<input id="nt" type="text" required></label>
  <label for="nd">Description<textarea id="nd"></textarea></label>
  ${assigneeBoxes([])}
  <div class="two"><label for="np">Priority<select id="np">${Object.keys(CFG.priority).map(p=>`<option value="${p}"${p==="medium"?" selected":""}>${prioLabel(p)}</option>`).join("")}</select></label>
  <label for="nn">Time allowed<input id="nn" type="number" min="1" step="1" value="5" required></label></div>
  <label for="nu">Unit<select id="nu">${unitOpts("days")}</select></label>
  ${timeHint()}
  ${kpiPickHtml([],[])}
  <label class="sw" for="nq"><input id="nq" type="checkbox"> Score quality on this task</label>
  ${afterBoxes()}
  <label class="sw" for="nrc"><input id="nrc" type="checkbox" data-act="rectoggle"> Repeat this task</label>
  <div id="rbox" style="display:none;gap:10px" class="box"><div class="two"><label for="rev">Repeat every<input id="rev" type="number" min="1" step="1" value="1"></label><label for="rut">Unit<select id="rut"><option>days</option><option selected>weeks</option><option>months</option></select></label></div>
  <label for="ren">Stop repeating after (optional)<input id="ren" type="date"></label><p class="hint" style="margin:0">A fresh copy is assigned to the same people each time it falls due. The first copy is the task you are creating now.</p></div>
  <p class="hint" style="margin:0">Each person is scored separately on their own work.</p>
  <div class="err" id="nerr"></div><button class="btn primary" type="submit">Assign task</button></form>`;
}
function requestForm(){
  return head("Request a task")+`<form id="reqForm" style="display:grid;gap:12px">
  <p class="hint" style="margin:0">Describe the work you want to take on. A supervisor decides the priority and whether to approve it. Approved tasks are assigned to you.</p>
  <label for="rt">Title<input id="rt" type="text" required></label>
  <label for="rd">Description<textarea id="rd"></textarea></label>
  <div class="two"><label for="rn">Time needed<input id="rn" type="number" min="1" step="1" value="5" required></label>
  <label for="ru2">Unit<select id="ru2">${unitOpts("days")}</select></label></div>
  ${kpisOf(S.user).length?kpiPickHtml([S.user],[]):""}
  <div class="err" id="rqerr"></div><button class="btn primary" type="submit">Send to supervisors</button></form>`;
}
const CHG={title:"Title",description:"Description",amount:"Time",unit:"Unit"};
const chgText=c=>c?Object.entries(c).map(([k,v])=>`<br>${CHG[k]||k}: ${esc(v.from===""?"(empty)":String(v.from))} → ${esc(v.to===""?"(empty)":String(v.to))}`).join(""):"";
const approvalNote=t=>{const d=decsOf(t).filter(x=>x.outcome==="approved"&&x.changes).pop();return d?`<div class="msg"><b>Your supervisor edited this task when approving it:</b>${chgText(d.changes)}</div>`:""};
function decHistory(t){
  const L=decsOf(t);if(!L.length)return "";
  return `<div class="box"><h3>History</h3>`+L.map(d=>{
    const who=d.byAdmin?"the superadmin":nm(d.decidedBy);
    const what=d.outcome==="approved"?"Approved by "+who:d.outcome==="rejected"?"Rejected by "+who:d.outcome==="deleted"?"Deleted by "+who:"Waiting for a decision";
    return `<div class="msg"><b>Round ${d.round}</b>: sent ${fmtDT(d.submittedAt)}. ${what}${d.decidedAt?" on "+fmtDT(d.decidedAt)+(d.late?" (late)":" (on time)"):""}.${d.reason?`<br>Reason: ${esc(d.reason)}`:""}${chgText(d.changes)}</div>`}).join("")+`</div>`;
}
const delReqBox=t=>`<div class="box"><h3>Delete</h3><p class="hint" style="margin:0">Moves the request to Rejected and deleted. You can restore it later.</p><button class="btn danger" data-act="bintask" data-id="${t.id}">Delete request</button></div>`;
function proposalDetail(t){
  const sup=isSup(),declined=t.proposal==="declined",ck=declined?null:clockOf(decOpen(t),Date.now());
  const pill=declined?'<span class="pill late">Rejected</span>':'<span class="pill rev">Awaiting approval</span>';
  let h=head(t.title,pill)+`<p style="margin:0">${esc(t.desc)||'<span class="hint">No description.</span>'}</p>
  <dl class="kv"><dt>Requested by</dt><dd>${esc(nm(t.proposedBy))}</dd><dt>Suggested time</dt><dd>${timeText(t)}</dd>${ck?`<dt>Response due</dt><dd>${ck.late?`<b class="bad-t">${esc(ck.long)}</b>`:esc(ck.long)}</dd>`:""}</dl>`;
  if(declined)h+=`<div class="msg"><b>Rejected:</b> ${esc(t.declineReason)||"No reason given."}</div>`;
  if(sup&&!declined){
    h+=`<form id="apprForm" data-id="${t.id}" style="display:grid;gap:12px" class="box"><h3>Approve and assign</h3>
    <p class="hint" style="margin:0">You can edit the title, description and time before approving. The member is shown what you changed.</p>
    <label for="at">Title<input id="at" type="text" value="${esc(t.title)}" required></label>
    <label for="ad">Description<textarea id="ad">${esc(t.desc)}</textarea></label>
    <div class="two"><label for="ap">Priority<select id="ap">${Object.keys(CFG.priority).map(p=>`<option value="${p}"${p==="medium"?" selected":""}>${prioLabel(p)}</option>`).join("")}</select></label>
    <label for="an">Time allowed<input id="an" type="number" min="1" step="1" value="${t.amount}" required></label></div>
    <label for="au">Unit<select id="au">${unitOpts(t.unit)}</select></label>
    ${assigneeBoxes([t.proposedBy])}
    ${kpiPickHtml([t.proposedBy],t.kpiIds||[])}
    <label class="sw" for="aq"><input id="aq" type="checkbox"${kpiQualityOn(t.kpiIds||[])?" checked":""}> Score quality on this task</label>
    ${afterBoxes()}
    <div class="err" id="aerr"></div><button class="btn primary" type="submit">Approve and assign</button></form>
    <div class="box"><h3>Reject</h3><label for="dr">Reason for the member<textarea id="dr"></textarea></label><div class="err" id="derr"></div><button class="btn danger" data-act="decline" data-id="${t.id}">Reject request</button></div>`+delReqBox(t);
  }else if(sup){
    h+=`<div class="box"><h3>Put back to pending</h3><p class="hint" style="margin:0">The request returns to Approvals and a new ${CFG.approval.days}-working-day response clock starts.</p><button class="btn" data-act="reopenreq" data-id="${t.id}">Put back to pending</button></div>`+delReqBox(t);
  }else if(!declined){
    h+=`<div class="box"><h3>Waiting for your supervisor</h3><p class="hint" style="margin:0">You will see this task under Current once it is approved. Your supervisor can approve it, change it first, or reject it with a reason.</p></div><button class="btn danger" data-act="withdraw" data-id="${t.id}">Withdraw request</button>`;
  }else{
    h+=`<form id="resendForm" data-id="${t.id}" class="box" style="display:grid;gap:12px"><h3>Revise and send again</h3><p class="hint" style="margin:0">Change the request using the reason above and send it again. A new response clock starts.</p>
    <label for="sr_t">Title<input id="sr_t" type="text" value="${esc(t.title)}" required></label>
    <label for="sr_d">Description<textarea id="sr_d">${esc(t.desc)}</textarea></label>
    <div class="two"><label for="sr_n">Time needed<input id="sr_n" type="number" min="1" step="1" value="${t.amount}" required></label><label for="sr_u">Unit<select id="sr_u">${unitOpts(t.unit)}</select></label></div>
    <div class="err" id="srerr"></div><button class="btn primary" type="submit">Send again</button></form>
    <button class="btn danger" data-act="hidereq" data-id="${t.id}">Remove from my list</button>`;
  }
  return h+decHistory(t);
}
const submitBox=it=>`<div class="box"><h3>${it.status==="revision"?"Submit again":"Submit for review"}</h3><label for="sn_${it.id}">Note to supervisors (optional)<textarea id="sn_${it.id}"></textarea></label><button class="btn primary" data-act="submit" data-id="${it.id}">Submit for review</button></div>`;
const STATUSES=[["in_progress","In progress"],["submitted","Awaiting review"],["revision","Revision requested"],["completed","Completed (full credit)"],["partial","Partially done (half credit)"]];
function resultBox(it){
  const id=it.id;
  return `<div class="box adm"><h3>Change result and ratings</h3>
  <label class="sw"><input type="radio" name="res_${id}" value="completed"${it.status==="completed"?" checked":""}> Fully completed</label>
  <label class="sw"><input type="radio" name="res_${id}" value="partial"${it.status==="partial"?" checked":""}> Partially done (half credit)</label>
  <label class="sw" for="qt_${id}"><input id="qt_${id}" data-qt="${id}" type="checkbox" ${it.qualityOn?"checked":""}> Score quality on this task</label>
  <div id="qbox_${id}" style="display:${it.qualityOn?"grid":"none"};gap:10px">${likertHtml(id,it.ratings)}</div>
  <div class="err" id="rerr_${id}"></div><button class="btn" data-act="accept" data-id="${id}">Save result</button></div>`;
}
function adminItemBox(it){
  const id=it.id;
  return `<div class="box adm"><h3>Superadmin: edit ${esc(nm(it.assignee))}'s task</h3>
  <div class="two"><label for="ed_${id}">Deadline<input id="ed_${id}" type="datetime-local" value="${toLocalInput(it.deadlineAt)}"></label>
  <label for="es_${id}">Status<select id="es_${id}">${STATUSES.map(([v,l])=>`<option value="${v}"${it.status===v?" selected":""}>${l}</option>`).join("")}</select></label></div>
  <p class="hint" style="margin:0">Original deadline: ${it.origDeadlineAt?fmtDT(it.origDeadlineAt):"not recorded"}. Changing the status here does not ask for ratings; use Change result for accepted work.</p>
  <div class="err" id="ierr_${id}"></div><div class="bar" style="margin:0"><button class="btn" data-act="saveitem" data-id="${id}">Save changes</button><button class="btn danger" data-act="rmassignee" data-id="${id}">Remove ${esc(short(it.assignee))} from this task</button></div></div>`;
}
function itemSection(t,it,sup,showName){
  const now=Date.now(),s=stateOf(it,now),id=it.id;
  let h=`<section class="box"${showName?"":' style="border:0;padding:0;background:none"'}>`;
  if(showName)h+=`<div style="display:flex;align-items:center;gap:8px;justify-content:space-between"><div class="who-line">${av(it.assignee)}<h3 style="margin:0">${esc(nm(it.assignee))}</h3></div><span class="pill ${s.c}">${s.l}</span></div>`;
  h+=`<dl class="kv"><dt>Assigned on</dt><dd>${fmtDT(it.startAt)}</dd><dt>Deadline</dt><dd>${fmtDue(it)}${it.extensions.length?` (extended ${it.extensions.length}×)`:""}</dd><dt>KPIs</dt><dd>${esc(kpiNames(it.kpis||[]).join(", ")||"Other work (time only)")}</dd><dt>Quality scored</dt><dd>${it.qualityOn?"Yes":"No"}</dd><dt>Revisions</dt><dd>${it.revisions}</dd>${it.submittedAt?`<dt>Submitted</dt><dd>${fmtDT(it.submittedAt)}</dd>`:""}</dl>`;
  if(sup)h+=kpiLinkBox(it);
  if(it.blocked){
    const pre=t.after.filter(p=>!p.done).map(p=>p.title);
    h+=`<div class="box"><h3>Waiting for an earlier task</h3><p class="hint" style="margin:0">This task starts when ${esc(pre.join(", ")||"the earlier task")} is accepted. The deadline is counted from that moment.</p></div>`;
    if(isAdmin())h+=adminItemBox(it);
    return h+`</section>`;
  }
  it.messages.forEach(m=>h+=`<div class="msg"><b>Supervisor:</b> ${esc(m.text)}</div>`);
  if(it.submitNote)h+=`<div class="msg me"><b>${esc(nm(it.assignee))}:</b> ${esc(it.submitNote)}</div>`;
  if(isAccepted(it)){
    h+=`<div class="box"><h3>Scores</h3><dl class="kv"><dt>Result</dt><dd>${it.status==="completed"?"Fully completed (full credit)":"Partially done (half credit)"}</dd><dt>Timeliness</dt><dd>${timeliness(it,now)} of 6</dd><dt>Quality</dt><dd>${it.qualityOn&&it.ratings?f1(qualityAvg(it))+" of 6":"Not scored"}</dd><dt>Task score</dt><dd><b>${f1(taskScore(it,now))} of 6</b></dd></dl>`;
    if(it.qualityOn&&it.ratings)h+=`<dl class="kv">`+CFG.criteria.map(([k,l])=>`<dt>${l}</dt><dd>${it.ratings[k]} · ${CFG.likert[it.ratings[k]-1]}</dd>`).join("")+`</dl>`;
    h+=`</div>`;
    if(isAdmin())h+=resultBox(it)+adminItemBox(it);
    return h+`</section>`;
  }
  if(sup){
    if(it.status==="submitted")h+=`<div class="box"><h3>Review submission</h3>
      <label class="sw"><input type="radio" name="res_${id}" value="completed" checked> Accept as fully completed</label>
      <label class="sw"><input type="radio" name="res_${id}" value="partial"> Accept as partially done (half credit)</label>
      <label class="sw" for="qt_${id}"><input id="qt_${id}" data-qt="${id}" type="checkbox" ${it.qualityOn?"checked":""}> Score quality on this task</label>
      <div id="qbox_${id}" style="display:${it.qualityOn?"grid":"none"};gap:10px">${likertHtml(id)}</div>
      <div class="err" id="rerr_${id}"></div><button class="btn primary" data-act="accept" data-id="${id}">Accept for ${esc(nm(it.assignee))}</button></div>
      <div class="box"><h3>Send back for revision</h3><label for="rm_${id}">Message to ${esc(nm(it.assignee))}<textarea id="rm_${id}"></textarea></label>
      <div class="two"><label for="ra_${id}">Extend deadline by (optional)<input id="ra_${id}" type="number" min="0" step="1" value="0"></label><label for="ru_${id}">Unit<select id="ru_${id}">${extOptions(it)}</select></label></div>
      <div class="err" id="xerr_${id}"></div><button class="btn danger" data-act="reject" data-id="${id}">Reject and request revision</button></div>`;
    else h+=`<div class="box"><h3>Settings for ${esc(nm(it.assignee))}</h3><label class="sw" for="qs_${id}"><input id="qs_${id}" type="checkbox" data-act="qtoggle" data-id="${id}" ${it.qualityOn?"checked":""}> Score quality on this task</label>
      <div class="two"><label for="ea_${id}">Extend deadline by<input id="ea_${id}" type="number" min="1" step="1" value="1"></label><label for="eu_${id}">Unit<select id="eu_${id}">${extOptions(it)}</select></label></div>
      <button class="btn" data-act="extend" data-id="${id}">Extend deadline</button></div>`;
    if(isAdmin())h+=adminItemBox(it);
    if(it.assignee===S.user&&(it.status==="in_progress"||it.status==="revision"))h+=submitBox(it);
  }else if(it.status==="in_progress"||it.status==="revision"){
    h+=submitBox(it);
  }else h+=`<div class="box"><h3>Waiting for review</h3><p class="hint" style="margin:0">A supervisor will accept the task or send it back with a message.</p></div>`;
  return h+`</section>`;
}
function taskDetail(t){
  const sup=isSup(),now=Date.now(),admin=isAdmin();
  const its=sup?t.items:t.items.filter(i=>i.assignee===S.user);
  const s=sup?taskState(t,now):(its[0]?stateOf(its[0],now):{l:"",c:""});
  const team=sup?"":(its[0]&&its[0].team.length?`<dt>Shared with</dt><dd>${esc(its[0].team.join(", "))}</dd>`:"");
  let h=head(t.title,`<span class="pill ${s.c}">${s.l}</span>`)+`<p style="margin:0">${esc(t.desc)||'<span class="hint">No description.</span>'}</p>
  <dl class="kv">${sup?`<dt>Assigned to</dt><dd>${esc(t.items.map(i=>nm(i.assignee)).join(", "))}</dd>`:""}${team}<dt>Priority</dt><dd>${prioLabel(t.priority)} (weight)</dd><dt>Time allowed</dt><dd>${timeText(t)}</dd>${t.after.length?`<dt>Starts after</dt><dd>${esc(t.after.map(p=>p.title+(p.done?" (done)":"")).join(", "))}</dd>`:""}${(t.recurrenceId||db.recurrences.some(x=>x.templateId===t.id))?(()=>{const r=db.recurrences.find(x=>x.id===t.recurrenceId||x.templateId===t.id);return r?`<dt>Repeats</dt><dd>Every ${r.every} ${r.unit}${r.active?"":" (stopped)"}</dd>`:""})():""}${t.proposedBy?`<dt>Requested by</dt><dd>${esc(nm(t.proposedBy))}</dd>`:""}${t.createdBy?`<dt>Created by</dt><dd>${esc(nm(t.createdBy))}</dd>`:""}</dl>`;
  if(!sup)h+=approvalNote(t);
  its.forEach(it=>h+=itemSection(t,it,sup,sup&&its.length>1||sup));
  if(admin){
    const free=members().filter(([u])=>!t.items.some(i=>i.assignee===u));
    h+=`<form id="editTask" data-id="${t.id}" class="box adm" style="display:grid;gap:12px"><h3>Superadmin: edit task details</h3>
    <label for="et">Title<input id="et" type="text" value="${esc(t.title)}" required></label>
    <label for="ed">Description<textarea id="ed">${esc(t.desc)}</textarea></label>
    <div class="two"><label for="ep">Priority<select id="ep">${Object.keys(CFG.priority).map(p=>`<option value="${p}"${p===t.priority?" selected":""}>${prioLabel(p)}</option>`).join("")}</select></label>
    <label for="en">Time allowed<input id="en" type="number" min="1" step="1" value="${t.amount}" required></label></div>
    <label for="eu">Unit<select id="eu">${unitOpts(t.unit)}</select></label>
    <p class="hint" style="margin:0">Changing the time allowed does not move anyone's deadline. Edit each person's deadline above.</p>
    <div class="err" id="eterr"></div><button class="btn" type="submit">Save task details</button></form>`;
    if(free.length)h+=`<div class="box adm"><h3>Superadmin: add a person</h3><div class="two"><label for="ap2">Person<select id="ap2">${free.map(([u,x])=>`<option value="${u}">${esc(x.name)}</option>`).join("")}</select></label>
    <label class="sw" for="aq2" style="align-self:end"><input id="aq2" type="checkbox"> Score quality</label></div><div class="err" id="adderr"></div><button class="btn" data-act="addassignee" data-id="${t.id}">Add to this task</button></div>`;
    const done=t.items.some(i=>i.status!=="in_progress"||i.revisions);
    h+=`<div class="box adm"><h3>Superadmin: reset to a fresh state</h3><p class="hint" style="margin:0">Sets every person back to in progress and clears submissions, reviews, quality ratings, messages and extensions. ${done?"":"Nothing has happened on this task yet. "}The task keeps its original deadline unless you restart the clock.</p>
    <label class="sw" for="rc_${t.id}"><input id="rc_${t.id}" type="checkbox"> Restart the clock (new deadline counted from now)</label>
    <button class="btn danger" data-act="resettask" data-id="${t.id}">Reset task</button></div>
    <div class="box adm"><h3>Superadmin: delete</h3><p class="hint" style="margin:0">Moves the task to the bin with everything on it. You can restore it from the Bin tab.</p><button class="btn danger" data-act="bintask" data-id="${t.id}">Move to bin</button></div>
    <h3 style="margin:6px 0 0">History</h3>${logLines(taskLog(t.id))}`;
  }
  return h;
}
/* ----- Logins (superadmin): usernames and password status; temporary passwords issued in this session ----- */
const ISSUED={};
function genPw(name){const f=(name||"").toLowerCase().replace(/^(md|mst|dr|sk)\.?\s+/,"").split(/\s+/)[0].replace(/[^a-z]/g,"")||"user",a=new Uint32Array(1);crypto.getRandomValues(a);return f+"@"+String(100000+a[0]%900000)}
function loginRows(){
  const tn=id=>(db.teams.find(t=>t.id===id)||{}).name||"",ro={superadmin:0,supervisor:1,member:2},rl={superadmin:"Superadmin",supervisor:"Supervisor",member:"Team member"};
  return Object.entries(CFG.users).map(([u,x])=>({u,name:x.name,team:tn(x.team),role:rl[x.role]||x.role,r:ro[x.role]??3,changed:!!x.pwChanged,issued:ISSUED[u]||""}))
    .sort((a,b)=>a.team.localeCompare(b.team)||a.r-b.r||a.name.localeCompare(b.name));
}
function loginsView(){
  const rows=loginRows(),n=rows.filter(r=>!r.changed).length;
  return `<p class="hint" style="margin-top:0">Passwords are stored scrambled, so nobody can read an existing one, not even you. What you can do is reset a password: the app makes a new one, shows it once here, and the person must choose their own at next login. ${n} of ${rows.length} people have not changed their first password yet; those first passwords are in your logins file.</p>
  <div class="tblwrap"><table class="team rcards"><thead><tr><th>Name</th><th>Username</th><th>Team</th><th>Role</th><th>Password</th><th></th></tr></thead><tbody>${rows.map(r=>`<tr><td data-l="Name"><b>${esc(r.name)}</b></td><td data-l="Username"><code>${esc(r.u)}</code></td><td data-l="Team">${esc(r.team)}</td><td data-l="Role">${esc(r.role)}</td><td data-l="Password">${r.issued?`<code>${esc(r.issued)}</code> <span class="hint">issued this session</span>`:r.changed?"Changed by the person":"First password, not changed yet"}</td><td><button class="btn" data-act="resetpw" data-k="${esc(r.u)}">Reset password</button></td></tr>`).join("")}</tbody></table></div>
  <div class="bar"><button class="btn" data-act="csvlogins">Download logins (CSV)</button></div>`;
}
function loginsCsv(){
  const rows=[["Name","Username","Team","Role","Password status","Temporary password issued this session"]];
  loginRows().forEach(r=>rows.push([r.name,r.u,r.team,r.role,r.changed?"Changed by the person":"First password, not changed yet",r.issued]));
  return "\ufeff"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n");
}

/* ----- KPIs: picker used on task forms, the link editor in a task, and the KPIs tab ----- */
const kpiNames=ids=>ids.map(i=>(db.kpis.find(k=>k.id===i)||{}).name).filter(Boolean);
const kpiQualityOn=ids=>ids.some(i=>{const k=db.kpis.find(x=>x.id===i);return k&&k.quality});
function kpiPickHtml(users,checked){
  const blocks=users.map(u=>{const ks=kpisOf(u);return ks.length?`<div class="kgrp"><b>${esc(nm(u))}</b>${ks.map(k=>`<label class="sw"><input type="checkbox" name="kp" value="${k.id}" data-owner="${esc(u)}" data-q="${k.quality?1:0}"${checked.includes(k.id)?" checked":""}> ${esc(k.name)} <span class="hint">${esc(kpiTracks(k))}</span></label>`).join("")}</div>`:`<div class="hint">${esc(nm(u))} has no KPIs yet, so this task counts as other work.</div>`}).join("");
  return `<fieldset class="pick" id="kpibox"><legend>KPIs this task counts toward</legend>${blocks||'<span class="hint">Choose who the task is for to see their KPIs.</span>'}<span class="hint">Pick none to count it as other work (scored on time only). A KPI that tracks quality switches on the quality score.</span></fieldset>`;
}
const kpisChecked=()=>{const m={};document.querySelectorAll('input[name="kp"]:checked').forEach(x=>{(m[x.dataset.owner]=m[x.dataset.owner]||[]).push(x.value)});return m};
function refreshKpiBox(){
  const box=document.getElementById("kpibox");if(!box)return;
  const keep=[...document.querySelectorAll('input[name="kp"]:checked')].map(x=>x.value);
  box.outerHTML=kpiPickHtml(checkedUsers(),keep);syncKpiQuality();
}
function syncKpiQuality(){
  const boxes=[...document.querySelectorAll('input[name="kp"]')];if(!boxes.length)return;
  const q=document.getElementById("nq")||document.getElementById("aq");
  if(q)q.checked=boxes.some(x=>x.checked&&x.dataset.q==="1");
}
function kpiLinkBox(it){
  const ks=kpisOf(it.assignee);if(!ks.length)return "";
  const id=it.id;
  return `<div class="box"><h3>KPIs for ${esc(nm(it.assignee))}</h3>${ks.map(k=>`<label class="sw"><input type="checkbox" class="kl_${id}" value="${k.id}"${(it.kpis||[]).includes(k.id)?" checked":""}> ${esc(k.name)} <span class="hint">${esc(kpiTracks(k))}</span></label>`).join("")}<p class="hint" style="margin:0">Linking a KPI that tracks quality does not switch quality on by itself here; use the quality setting for that.</p><button class="btn" data-act="savekpis" data-id="${id}">Save KPIs</button></div>`;
}
function kpiRowsHtml(u){
  const ks=db.kpis.filter(k=>k.owner===u),tw=ks.filter(k=>k.active).reduce((a,k)=>a+k.weight,0);
  if(!ks.length)return `<tr><td colspan="7" class="hint">No KPIs yet.</td></tr>`;
  return ks.map(k=>`<tr><td data-l="KPI"><b>${esc(k.name)}</b>${k.desc?`<br><span class="hint">${esc(k.desc)}</span>`:""}</td><td data-l="Tracks">${esc(kpiTracks(k))}</td><td data-l="Feeds">${esc((db.kpis.find(x=>x.id===k.parent)||{}).name||"-")}</td><td data-l="Weight">${k.weight}${k.active&&tw?` <span class="hint">(${Math.round(k.weight/tw*100)}%)</span>`:""}</td><td data-l="Tasks">${isSupKpi(k)?db.kpis.filter(x=>x.parent===k.id).length+" feeding":db.items.filter(i=>(i.kpis||[]).includes(k.id)).length}</td><td data-l="Status">${k.active?"Active":"Paused"}</td><td><button class="btn" data-act="kpiedit" data-id="${k.id}">Edit</button> <button class="btn danger" data-act="kpidel" data-id="${k.id}">Remove</button></td></tr>`).join("");
}
function kpiImportBox(){
  const im=S.kpiImp;
  let h=`<div class="box"><h3>Import from Excel or CSV</h3><p class="hint" style="margin:0">One row per KPI with these columns: <b>Staff ID</b>, <b>KPI</b>, <b>Tracks</b> (any of time, quantity, quality, separated by commas), <b>Weight</b> (optional, default 1), <b>Feeds</b> (optional: the name of the supervisor KPI this one adds to), <b>Description</b> (optional). A supervisor's own KPIs have Tracks left blank (they take their score from the KPIs that feed them). A Name column is allowed and used if the Staff ID is missing. New KPIs are added; a KPI with the same name for the same person is updated; nothing is deleted.</p>
  <div class="bar" style="margin:0"><input id="kpifile" type="file" accept=".csv,.xlsx,.xls"><button class="btn" data-act="kpitpl">Download template (CSV)</button></div>`;
  if(im){
    h+=`<div class="msg"><b>${esc(im.file)}</b>: ${im.rows.length} KPI${im.rows.length===1?"":"s"} ready for ${new Set(im.rows.map(r=>r.owner)).size} people (${im.newN} new, ${im.updN} to update)${im.errors.length?`, ${im.errors.length} row${im.errors.length===1?"":"s"} skipped`:""}.</div>`;
    if(im.errors.length)h+=`<div class="msg bad-t"><b>Skipped rows</b><br>${im.errors.slice(0,15).map(e=>`Row ${e.row}: ${esc(e.msg)}`).join("<br>")}${im.errors.length>15?`<br>and ${im.errors.length-15} more`:""}</div>`;
    h+=`<div class="bar" style="margin:0">${im.rows.length?`<button class="btn primary" data-act="kpiimport">Import ${im.rows.length} KPI${im.rows.length===1?"":"s"}</button>`:""}<button class="btn" data-act="kpicancel">Cancel</button></div>`;
  }
  return h+`</div>`;
}
function teamKpiBox(){
  const out=[];
  sups().forEach(([u,x])=>{
    const ks=db.kpis.filter(k=>k.owner===u&&k.active);if(!ks.length)return;
    const rs=ks.map(rollupOf),tw=ks.reduce((a,k)=>a+k.weight,0),overall=wavg(rs.filter(r=>r.score!==null).map(r=>[r.score,r.k.weight]));
    out.push(`<h2 class="sec">${esc(x.name)}: team KPI results</h2><div class="sum"><div class="tile"><div class="k">${esc(short(u))}'s overall</div><div class="v">${f1(overall)}</div>${pips(overall)}<div class="s">The scores of the KPIs that feed ${esc(short(u))}'s KPIs, weighted</div></div></div>
    <div class="tblwrap"><table class="team rcards"><thead><tr><th>KPI</th><th>Share</th><th>Fed by</th><th>Score</th></tr></thead><tbody>${rs.map(r=>`<tr><td data-l="KPI"><b>${esc(r.k.name)}</b></td><td data-l="Share">${Math.round(r.k.weight/tw*100)}%</td><td data-l="Fed by">${r.parts.length?r.parts.map(p=>`${esc(short(p.owner))}: ${esc(p.name)} <b>${f1(p.score)}</b>`).join("<br>"):'<span class="hint">no KPI feeds this yet</span>'}</td><td data-l="Score"><b>${f1(r.score)}</b></td></tr>`).join("")}</tbody></table></div>`);
  });
  return out.join("");
}
function kpisView(){
  const mem=members();
  return `<p class="hint" style="margin-top:0">A KPI says what is measured for a person. <b>Time</b>: how quickly its tasks are done (every task has a deadline). <b>Quality</b>: the quality rating on its tasks. <b>Quantity</b>: the share of its tasks that are completed. A KPI's score is the average of what it tracks; a person's overall score is their KPI scores weighted by KPI weight. Link tasks to KPIs when you assign them.</p>
  ${teamKpiBox()}
  ${kpiImportBox()}
  <div class="bar"><button class="btn primary" data-act="kpiadd">Add a KPI</button></div>
  ${[...sups().filter(([u])=>db.kpis.some(k=>k.owner===u)),...mem].map(([u,x])=>`<h2 class="sec">${esc(x.name)} <span class="hint">${esc(x.designation)}</span></h2><div class="tblwrap"><table class="team rcards"><thead><tr><th>KPI</th><th>Tracks</th><th>Feeds</th><th>Weight</th><th>Tasks</th><th>Status</th><th></th></tr></thead><tbody>${kpiRowsHtml(u)}</tbody></table></div><div class="bar"><button class="btn" data-act="kpiadd" data-u="${esc(u)}">Add a KPI for ${esc(short(u))}</button></div>`).join("")||'<div class="empty">No team members.</div>'}`;
}
/* ----- KPI import: file parsing ----- */
function csvMatrix(text){
  const rows=[];let row=[],cur="",q=false;text=text.replace(/^\ufeff/,"");
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){cur+='"';i++}else q=false}else cur+=c}
    else if(c==='"')q=true;else if(c===","){row.push(cur);cur=""}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(cur);rows.push(row);row=[];cur=""}
    else cur+=c}
  if(cur!==""||row.length){row.push(cur);rows.push(row)}
  return rows;
}
function kpiParse(matrix){
  const t=x=>String(x==null?"":x).trim(),errors=[],out=new Map();
  const m=matrix.filter(r=>r.some(c=>t(c)!==""));
  if(!m.length)return{rows:[],errors:[{row:1,msg:"The file is empty."}]};
  const hdr=m[0].map(h=>t(h).toLowerCase().replace(/[^a-z]/g,""));
  const ix=(...n)=>hdr.findIndex(h=>n.includes(h));
  const c={id:ix("staffid","username","id","staffidusername","pin","employeeid"),name:ix("name","staffname","employeename","fullname"),kpi:ix("kpi","kpiname"),tr:ix("tracks","tracking","measures","tracked"),ti:ix("time"),qn:ix("quantity","qty"),ql:ix("quality"),w:ix("weight","weightage"),fd:ix("feeds","feedsinto","feed","feedskpi","rollsupto","contributesto","parent"),d:ix("description","details","notes","note")};
  if(c.kpi<0)return{rows:[],errors:[{row:1,msg:'No "KPI" column found in the first row.'}]};
  if(c.id<0&&c.name<0)return{rows:[],errors:[{row:1,msg:'No "Staff ID" column found in the first row.'}]};
  if(c.tr<0&&c.ti<0&&c.qn<0&&c.ql<0)return{rows:[],errors:[{row:1,msg:'No "Tracks" column found. Add one listing time, quantity and/or quality.'}]};
  const people=Object.entries(CFG.users).filter(([,u])=>u.member||u.role==="supervisor");
  const isSupU=k=>{const u=CFG.users[k];return !!u&&!u.member&&(u.role==="supervisor"||u.role==="superadmin")};
  const z=s=>s.replace(/^0+/,""),yes=v=>/^(y|yes|true|1|x|✓|✔)$/i.test(t(v));
  m.slice(1).forEach((r,i)=>{
    const row=i+2,idv=c.id>=0?t(r[c.id]):"",nmv=c.name>=0?t(r[c.name]).toLowerCase():"",name=t(r[c.kpi]);
    let who=null;
    if(idv){const a=people.find(([k])=>k.toLowerCase()===idv.toLowerCase())||people.find(([k])=>z(k.toLowerCase())===z(idv.toLowerCase()));if(a)who=a[0]}
    if(!who&&nmv){const a=people.filter(([,u])=>u.name.toLowerCase()===nmv);if(a.length===1)who=a[0][0]}
    if(!who)return errors.push({row,msg:`No team member found for "${idv||nmv||"(blank)"}".`});
    if(!name)return errors.push({row,msg:"The KPI name is blank."});
    let time=false,quantity=false,quality=false;
    if(c.tr>=0&&t(r[c.tr])){const s=t(r[c.tr]).toLowerCase();time=/time|deadline|timel/.test(s);quantity=/quant|count|volume|complet|number/.test(s);quality=/qual/.test(s)}
    if(c.ti>=0&&yes(r[c.ti]))time=true;if(c.qn>=0&&yes(r[c.qn]))quantity=true;if(c.ql>=0&&yes(r[c.ql]))quality=true;
    if(!time&&!quantity&&!quality&&!isSupU(who))return errors.push({row,msg:`"${name}": say what it tracks (time, quantity, quality).`});
    let weight=1;if(c.w>=0&&t(r[c.w])!==""){weight=Number(t(r[c.w]).replace(/%$/,""));if(!(weight>0))return errors.push({row,msg:`"${name}": the weight must be a number above 0.`})}
    out.set(who+"|"+name.toLowerCase(),{owner:who,name,desc:c.d>=0?t(r[c.d]):"",time,quantity,quality,weight,feedsName:c.fd>=0?t(r[c.fd]):"",row});
  });
  const rows=[...out.values()];
  rows.slice().forEach(k=>{
    if(!k.feedsName)return;
    const team=CFG.users[k.owner].team,sameTeamSup=Object.entries(CFG.users).filter(([x,u])=>(u.role==="supervisor"||u.role==="superadmin")&&!u.member&&u.team===team).map(([x])=>x);
    const hit=rows.find(r=>sameTeamSup.includes(r.owner)&&r.name.toLowerCase()===k.feedsName.toLowerCase())||db.kpis.find(r=>sameTeamSup.includes(r.owner)&&r.name.toLowerCase()===k.feedsName.toLowerCase());
    if(isSupU(k.owner)){errors.push({row:k.row,msg:`"${k.name}": a supervisor KPI cannot feed another KPI.`});rows.splice(rows.indexOf(k),1)}
    else if(!hit){errors.push({row:k.row,msg:`"${k.name}": no supervisor KPI named "${k.feedsName}" in ${nm(k.owner)}'s team.`});rows.splice(rows.indexOf(k),1)}
    else k.feeds={owner:hit.owner,name:hit.name};
  });
  rows.forEach(k=>{k.exists=db.kpis.some(x=>x.owner===k.owner&&x.name.toLowerCase()===k.name.toLowerCase())});
  return{rows,errors,newN:rows.filter(k=>!k.exists).length,updN:rows.filter(k=>k.exists).length};
}
const KPI_TEMPLATE='\ufeffStaff ID,Name,KPI,Tracks,Weight,Feeds,Description\r\n0000000002,Example Supervisor,Team delivery,,50,,Takes its score from the KPIs that feed it\r\n0000000002,Example Supervisor,Team quality,,50,,\r\n0000000001,Example Person,Recruitment turnaround,"Time, Quantity",60,Team delivery,Positions filled within the target time\r\n0000000001,Example Person,Quality of shortlists,Quality,40,Team quality,\r\n';
function kpiModal(k,u){
  const m=modal(`<h2>${k?"Edit KPI":"Add a KPI"}</h2><form id="kpiForm" style="display:grid;gap:10px">
  <label for="kp_u">Person<select id="kp_u"${k?" disabled":""}>${[...sups(),...members()].map(([x,y])=>`<option value="${esc(x)}"${(k?k.owner:u)===x?" selected":""}>${esc(y.name)}</option>`).join("")}</select></label>
  <label for="kp_n">KPI name<input id="kp_n" type="text" required value="${esc(k?k.name:"")}"></label>
  <label for="kp_d">Description (optional)<textarea id="kp_d">${esc(k?k.desc:"")}</textarea></label>
  <fieldset class="pick"><legend>What it tracks</legend>
  <label class="sw"><input id="kp_t" type="checkbox"${!k||k.time?" checked":""}> Time: how quickly its tasks are done</label>
  <label class="sw"><input id="kp_q" type="checkbox"${k&&k.quantity?" checked":""}> Quantity: share of its tasks completed</label>
  <label class="sw"><input id="kp_l" type="checkbox"${k&&k.quality?" checked":""}> Quality: the quality rating on its tasks</label></fieldset>
  <label for="kp_f">Adds to this supervisor KPI (optional)<select id="kp_f"><option value="">None</option>${db.kpis.filter(x=>isSupKpi(x)&&x.active).map(x=>`<option value="${x.id}"${k&&k.parent===x.id?" selected":""}>${esc(nm(x.owner))}: ${esc(x.name)}</option>`).join("")}</select></label>
  <div class="two"><label for="kp_w">Weight<input id="kp_w" type="number" min="0.1" step="0.1" value="${k?k.weight:1}"></label>
  <label class="sw" for="kp_a"><input id="kp_a" type="checkbox"${!k||k.active?" checked":""}> Active</label></div>
  <div class="err" id="kperr"></div><div class="mact"><button class="btn" type="button" data-m="no">Cancel</button><button class="btn primary" type="submit">Save KPI</button></div></form>`);
  m.addEventListener("click",e=>{if(e.target.closest("[data-m=no]")||e.target.classList.contains("mscrim"))closeModal()});
  m.addEventListener("submit",async e=>{
    e.preventDefault();
    const name=val("kp_n").trim(),w=+val("kp_w"),time=document.getElementById("kp_t").checked,quantity=document.getElementById("kp_q").checked,quality=document.getElementById("kp_l").checked;
    if(!name)return setErr("kperr","Enter a name for the KPI.");
    if(!(w>0))return setErr("kperr","The weight must be above 0.");
    const owner=k?k.owner:val("kp_u");
    if(!time&&!quantity&&!quality&&!isSupKpi({owner}))return setErr("kperr","Choose at least one thing it tracks.");
    if(!k&&db.kpis.some(x=>x.owner===owner&&x.name.toLowerCase()===name.toLowerCase()))return setErr("kperr","This person already has a KPI with that name.");
    try{const sk=isSupKpi({owner});await api.saveKpi({id:k&&k.id,owner,name,desc:val("kp_d").trim(),time:sk?false:time,quantity:sk?false:quantity,quality:sk?false:quality,weight:w,active:document.getElementById("kp_a").checked,parent:isSupKpi({owner})?null:(val("kp_f")||null)});closeModal();await api.loadAll();render();pow("KPI saved")}
    catch(err){setErr("kperr",err.message||"Could not save. Try again.")}
  });
  const f=document.getElementById("kp_n");if(f)f.focus();
}
</script>
