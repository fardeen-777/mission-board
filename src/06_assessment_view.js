<script>
/* ===== Monthly assessment and rubric views ===== */
const curMonth=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")};
const prevMonth=()=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")};
const monthLabel=m=>{const[y,mo]=m.split("-");return new Date(+y,+mo-1,1).toLocaleDateString([],{month:"short",year:"numeric"})};
function monthList(emp){
  const out=[];let d=new Date(),y=d.getFullYear(),m=d.getMonth();
  for(let i=0;i<18;i++){out.push(y+"-"+String(m+1).padStart(2,"0"));m--;if(m<0){m=11;y--}}
  db.assess.filter(a=>a.employee===emp).forEach(a=>{if(!out.includes(a.month))out.push(a.month)});
  return out.sort().reverse();
}
const asmFor=(emp,month)=>db.assess.find(a=>a.employee===emp&&a.month===month);
/* A supervisor counts as finalised from the status list, which is visible to everyone concerned; the ratings themselves may be hidden. */
const supSigned=(a,u)=>!!(a&&((a.stat&&a.stat[u]&&a.stat[u].signed)||(a.sups&&a.sups[u]&&a.sups[u].signed)));
const supSignedAt=(a,u)=>(a.stat&&a.stat[u]&&a.stat[u].signed)||(a.sups[u]&&a.sups[u].signed)||null;
const nSigned=a=>a?sups().filter(([u])=>supSigned(a,u)).length:0;
function asmStatus(a){
  if(!a)return{l:"Not started",c:""};
  const all=sups(),n=nSigned(a);
  if(a.empSigned&&n===all.length)return{l:"Complete",c:"done"};
  if(a.empSigned)return{l:`Awaiting supervisors (${n} of ${all.length})`,c:"rev"};
  if(n===all.length&&n>0)return{l:"Awaiting employee",c:"rev"};
  return{l:"In progress",c:""};
}
/* ----- Assessment window: for month M the window is days open..close of month M+1 ----- */
function windowOf(month){const W=CFG.window,[y,m]=month.split("-").map(Number);return{start:new Date(y,m,W.open).getTime(),end:endOfDay(new Date(y,m,W.close).getTime())}}
function asmOpen(month){
  if(isAdmin())return true;
  if(!CFG.window.enabled)return month<=curMonth();
  const w=windowOf(month),n=Date.now();return n>=w.start&&n<=w.end;
}
function windowNote(month){
  if(asmOpen(month))return "";
  if(!CFG.window.enabled)return `<div class="msg note">${monthLabel(month)} has not started yet, so it cannot be assessed.</div>`;
  const w=windowOf(month);
  return `<div class="msg note">Assessments for ${monthLabel(month)} are open from ${fmtD(w.start)} to ${fmtD(w.end)}. Outside these dates this page is read-only.</div>`;
}
/* In-app reminders (there is no email service, so these show at the top of every screen) */
function reminderItems(){
  const out=[],pm=prevMonth(),w=windowOf(pm),now=Date.now();
  if(!S.user||now<w.start||now>w.end)return out;
  const left=Math.ceil((w.end-now)/864e5),due=`by ${fmtD(w.end)}${left<=1?" (last day)":left<=2?" (2 days left)":""}`;
  const a=asmFor(S.user,pm);
  if(isMem()&&!(a&&a.empSigned))out.push({k:"self",t:`Your self-assessment for ${monthLabel(pm)} is due ${due}.`});
  if(CFG.users[S.user].role==="supervisor"){
    const n=members().filter(([m])=>!supSigned(asmFor(m,pm),S.user)).length;
    if(n)out.push({k:"rate",t:`You still need to finalise ${n} rating${n>1?"s":""} for ${monthLabel(pm)}, due ${due}.`});
  }
  if(isAdmin()){
    const n=members().filter(([m])=>asmStatus(asmFor(m,pm)).c!=="done").length;
    if(n)out.push({k:"pend",t:`${n} of ${members().length} assessments for ${monthLabel(pm)} are not complete. The window closes ${fmtD(w.end)}.`});
  }
  return out;
}
const reminderHtml=()=>reminderItems().map(r=>`<button class="msg note rem" data-act="remgo" data-k="${r.k}">${esc(r.t)} <u>Open</u></button>`).join("");

/* Final rating per criterion = average of the supervisors who have rated it. */
function finalScores(sp){
  const out={};
  for(let k=1;k<=10;k++){
    const v=Object.values(sp).map(c=>c.scores&&c.scores[k]).filter(x=>typeof x==="number");
    if(v.length)out[k]=v.reduce((a,b)=>a+b,0)/v.length;
  }
  return out;
}
/* Blind ratings: a supervisor sees only their own column until every supervisor has finalised; the employee sees none until then. */
const isSupRole=()=>CFG.users[S.user].role==="supervisor";
const colShown=(d,u)=>isAdmin()||!!d.allSigned||(isSupRole()&&u===S.user);
function visSups(d){const o={};for(const[u]of sups())if(colShown(d,u)&&d.sups[u])o[u]=d.sups[u];return o}
const canSeeFinal=d=>isAdmin()||!!d.allSigned;
/* Criteria where the supervisors I can see differ by 2 or more */
function supDiffKs(d){
  const v=Object.values(visSups(d));if(v.length<2)return[];
  return[1,2,3,4,5,6,7,8,9,10].filter(k=>{const x=v.map(c=>c.scores[k]).filter(n=>typeof n==="number");return x.length>=2&&Math.max(...x)-Math.min(...x)>=2});
}
/* Monthly picture for one person: task score for tasks due that month next to the assessment's final average */
const monthItems=(emp,m)=>db.items.filter(i=>i.assignee===emp&&!i.blocked&&ymd(i.deadlineAt).slice(0,7)===m);
function monthScores(emp,month){
  const its=monthItems(emp,month),sc=its.length?scoresFor(its,Date.now(),emp):null,a=asmFor(emp,month);
  let soft=null,prov=false,fs=null;
  if(a&&canSeeFinal(a)){fs=asmSummary(finalScores(visSups(a)));if(fs.count>0){soft=fs.avg;prov=fs.count<10||!a.allSigned}}
  const task=sc?sc.overall:null,M=CFG.monthly;
  const total=(M.enabled&&task!==null&&soft!==null)?(task*M.tasks+soft*M.soft)/(M.tasks+M.soft):null;
  return{n:its.length,sc,task,soft,prov,total,a,fs};
}
const n1=x=>Number.isInteger(x)?String(x):x.toFixed(1);
const snapSelf=d=>JSON.stringify([d.self,d.b,d.empCode,d.designation,d.department]);
const snapSup=(d,u)=>{const c=d.sups[u]||{};return JSON.stringify([c.scores||{},c.designation||"",c.reviewDate||""])};
function stamp(d){d.orig={self:snapSelf(d),sup:Object.fromEntries(sups().map(([u])=>[u,snapSup(d,u)])),c:[...d.c]};return d}
function blankDraft(emp,month){
  const mine=db.assess.filter(a=>a.employee===emp&&a.month<month).sort((a,b)=>b.month.localeCompare(a.month))[0];
  const sp={};
  sups().forEach(([u])=>{
    const prev=db.assess.filter(a=>a.sups[u]&&a.sups[u].designation).sort((a,b)=>b.month.localeCompare(a.month))[0];
    sp[u]={scores:{},designation:prev?prev.sups[u].designation:(CFG.users[u].designation||""),reviewDate:"",signed:null};
  });
  return stamp({emp,month,empCode:mine?mine.empCode:CFG.users[emp].staffId||"",designation:mine?mine.designation:(CFG.users[emp].designation||""),department:mine?mine.department:"HRM",
    self:{},sups:sp,stat:{},allSigned:false,b:["","",""],c:["","","",""],cBy:"",empSigned:null,exists:false});
}
/* ----- Draft autosave on this device (cleared after a successful save) ----- */
const lkey=d=>`pt_asm_${ME.id}_${d.emp}_${d.month}`;
function localParts(d){
  const P=asmPerms(d),o={};
  if(P.emp){o.self=d.self;o.b=d.b;o.empCode=d.empCode;o.designation=d.designation;o.department=d.department}
  o.cols={};sups().forEach(([u])=>{if(P.col(u))o.cols[u]={scores:d.sups[u].scores,designation:d.sups[u].designation,reviewDate:d.sups[u].reviewDate}});
  if(P.c)o.c=d.c;
  return o;
}
function saveLocal(){try{const d=S.draft;if(!d||!S.dirty)return;localStorage.setItem(lkey(d),JSON.stringify({at:Date.now(),p:localParts(d)}))}catch(e){}}
const clearLocal=d=>{try{localStorage.removeItem(lkey(d))}catch(e){}};
const readLocal=d=>{try{return JSON.parse(localStorage.getItem(lkey(d))||"null")}catch(e){return null}};
function applyLocal(d,o){
  const p=o.p;
  ["self","b","empCode","designation","department","c"].forEach(f=>{if(p[f]!==undefined)d[f]=p[f]});
  Object.entries(p.cols||{}).forEach(([u,c])=>{if(d.sups[u])Object.assign(d.sups[u],c)});
}
/* The draft holds what is on screen. It is rebuilt from the saved record unless there are unsaved edits. */
function ensureDraft(emp){
  const month=S.amonth||curMonth();
  if(S.dirty&&S.draft&&S.draft.emp===emp&&S.draft.month===month)return S.draft;
  S.dirty=false;
  const a=asmFor(emp,month);
  if(a){
    const sp={};
    sups().forEach(([u])=>{const c=a.sups[u];sp[u]=c?{scores:{...c.scores},designation:c.designation,reviewDate:c.reviewDate,signed:c.signed}:{scores:{},designation:CFG.users[u].designation||"",reviewDate:"",signed:null}});
    S.draft=stamp({...a,emp,self:{...a.self},sups:sp,b:[...a.b],c:[...a.c],exists:true});
  }else S.draft=blankDraft(emp,month);
  const lo=readLocal(S.draft);
  S.restore=(lo&&JSON.stringify(lo.p)!==JSON.stringify(localParts(S.draft)))?{emp,month,at:lo.at}:null;
  if(lo&&!S.restore)clearLocal(S.draft);
  return S.draft;
}
const scoreSel=(who,u,k,v,ed)=>{
  const lab=who==="self"?"Self":nm(u);
  if(!ed)return `<span class="scv${typeof v==="number"&&v<=2?" low":""}">${typeof v==="number"?v:""}</span>`;
  return `<select class="sc${typeof v==="number"&&v<=2?" low":""}" data-score="${who}" data-u="${u||""}" data-k="${k}" aria-label="${esc(lab)} score for criterion ${k}"><option value=""></option>`+
    [6,5,4,3,2,1,0].map(n=>`<option value="${n}"${v===n?" selected":""}>${n} · ${asmLabel(n)}</option>`).join("")+`</select>`;
};
function asmPerms(d){
  const me=S.user,admin=isAdmin(),meSup=CFG.users[me].role==="supervisor",open=admin||asmOpen(d.month);
  return{admin,meSup,open,
    emp:admin||(open&&me===d.emp&&!d.empSigned),
    col:u=>admin||(open&&meSup&&u===me&&!supSigned(d,u)),
    c:admin||(open&&meSup&&!supSigned(d,me))};
}
const STEPS=[["a","1  Ratings"],["b","2  Employee section"],["c","3  Supervisor section"],["s","4  Summary and sign-off"]];
function asmView(emp){
  const month=S.amonth||curMonth();S.amonth=month;
  const d=ensureDraft(emp),P=asmPerms(d),sl=sups(),admin=P.admin;
  const st=asmStatus(d.exists?d:null),step=S.astep||"a";
  const vis=visSups(d),shown=sl.filter(([u])=>vis[u]),hidden=sl.filter(([u])=>!vis[u]);
  const fin=canSeeFinal(d)?finalScores(vis):null;
  const ref=fin||(P.meSup&&d.sups[S.user]?d.sups[S.user].scores:null);
  const refLab=fin?"Gap (self − final)":"Gap (self − mine)";
  const dk=supDiffKs(d),prov=!d.allSigned;
  const fv=(f,ed,type)=>ed?`<input type="${type||"text"}" data-f="${f}" value="${esc(d[f])}" aria-label="${f}">`:
    `<div class="ro">${esc(d[f])||'<span class="hint">Not filled in</span>'}</div>`;
  const sv=(u,f,type)=>{const c=d.sups[u],ed=P.col(u);
    return ed?`<input type="${type||"text"}" data-sf="${f}" data-u="${u}" value="${esc(c[f])}" aria-label="${esc(nm(u))} ${f}">`:
      `<div class="ro">${f==="reviewDate"&&c[f]?fmtD(Date.parse(c[f]+"T00:00:00")):(esc(c[f])||'<span class="hint">Not filled in</span>')}</div>`};
  const ncols=3+shown.length+(fin?1:0)+(ref?1:0);
  const rows=[1,2,3,4,5,6,7,8,9,10].map(k=>{
    const s=d.self[k],c=ASM.criteria[k-1],g=(ref&&typeof s==="number"&&typeof ref[k]==="number")?s-ref[k]:null,on=!!S.info[k],dif=dk.includes(k);
    const cm=(typeof s==="number"?`<div><b>Self:</b> ${esc(asmComment(k,s))}</div>`:"")+shown.map(([u])=>{const v=d.sups[u].scores[k];return typeof v==="number"?`<div><b>${esc(short(u))}:</b> ${esc(asmComment(k,v))}</div>`:""}).join("");
    const who=n=>[d.self[k]===n?"Self":"",...shown.filter(([u])=>d.sups[u].scores[k]===n).map(([u])=>short(u))].filter(Boolean);
    const lad=ASM.scale.map(([n,l])=>`<div class="lad${who(n).length?" pick":""}"><b>${n} · ${esc(l)}</b><span>${esc(c.d[6-n])}</span>${who(n).map(w=>`<i class="chip">${esc(w)}</i>`).join("")}</div>`).join("");
    return `<tr class="crow${dif?" dif":""}"><td class="c" data-l="#">${k}</td>
    <td class="crit" data-l="Criterion"><b>${esc(c.n)}</b>${dif?' <span class="tag warn">Supervisors differ</span>':""}<div class="look">${esc(c.look)}</div><button class="info" type="button" data-act="ainfo" data-k="${k}" aria-expanded="${on}">${on?"Hide guide":"Score guide"}</button></td>
    <td class="c self" data-l="Self score">${scoreSel("self","",k,s,P.emp)}</td>
    ${shown.map(([u])=>`<td class="c supv" data-l="${esc(short(u))}'s score">${scoreSel("sup",u,k,d.sups[u].scores[k],P.col(u))}</td>`).join("")}
    ${fin?`<td class="c fin${dif?" dif":""}" data-l="Final">${typeof fin[k]==="number"?n1(+fin[k].toFixed(1)):""}</td>`:""}
    ${ref?`<td class="c gap${g!==null&&g>=2?" hi":""}" data-l="${refLab}">${g===null?"":n1(+g.toFixed(1))}</td>`:""}</tr>
    <tr class="inforow${on?" on":""}"><td colspan="${ncols}"><div class="ladder">${lad}</div><div class="cmts">${cm}</div></td></tr>`}).join("");
  const sumRow=(lab,self,perSup,fl)=>`<tr><td>${lab}</td><td class="c">${self}</td>${perSup.map(x=>`<td class="c">${x}</td>`).join("")}${fin?`<td class="c"><b>${fl}</b></td>`:""}</tr>`;
  const sS=asmSummary(d.self),fF=fin?asmSummary(fin):null,sSup=shown.map(([u])=>asmSummary(d.sups[u].scores));
  const disc=ref?asmDiscuss(d.self,ref):0;
  const f2=x=>x===null?"":x.toFixed(2),tt=x=>x===null?"":n1(+x.toFixed(1)),pc=x=>x===null?"":Math.round(x*100)+"%";
  const box=(arr,hints,key,ed,cls)=>hints.map(([l,h],i)=>`<div class="as-item"><div class="as-lab ${cls}">${l}</div><div class="hint">${h}</div>`+
    (ed?`<textarea class="as-ta ${cls}" data-f="${key}" data-i="${i}" aria-label="${esc(l)}">${esc(arr[i])}</textarea>`:
        `<div class="ro big">${esc(arr[i])||'<span class="hint">Not filled in yet</span>'}</div>`)+`</div>`).join("");
  const ts=t=>fmtDT(t);
  const btn=(l,act,extra,cls)=>`<button class="btn${cls?" "+cls:""}" data-act="${act}" ${extra||""}>${l}</button>`;
  /* sticky bar: save and the one main action; step 4 carries every action */
  let main="",all="";
  if(admin){
    main=btn("Save changes","asave");
    all=main+(!d.empSigned?btn("Submit employee section","asign",'data-u="emp"'):btn("Reopen employee section","areopen",'data-k="emp"'))+
      sl.map(([u])=>supSigned(d,u)?btn("Reopen "+esc(short(u))+"'s rating","areopen",`data-k="sup" data-u="${u}"`):btn("Finalise "+esc(short(u))+"'s rating","asign",`data-u="${u}"`)).join("")+
      (d.exists?btn("Move to bin","abin","","danger"):"");
  }else if(!P.meSup){
    if(P.emp){main=btn("Save draft","asave")+btn("Submit to supervisors","asign",'data-u="emp"',"primary");all=main}
    else all=`<span class="hint">${d.empSigned?`Submitted ${ts(d.empSigned)}. Ask a supervisor to reopen it if you need to change something.`:"This month is not open for editing."}</span>`;
  }else{
    if(P.col(S.user)){main=btn("Save draft","asave")+btn("Finalise my rating","asign",`data-u="${S.user}"`,"primary");all=main}
    else if(supSigned(d,S.user))all=`<span class="hint">You finalised your rating ${ts(supSignedAt(d,S.user))}.</span>`;
    if(d.empSigned&&asmOpen(month))all+=btn("Reopen employee section","areopen",'data-k="emp"');
    if(supSigned(d,S.user)&&asmOpen(month))all+=btn("Reopen my rating","areopen",'data-k="sup"');
  }
  const mine=P.emp?Object.keys(d.self).length:(P.meSup&&d.sups[S.user]?Object.keys(d.sups[S.user].scores).length:null);
  const prog=mine===null?"":`<span class="prog${mine===10?" ok":""}">${P.emp?"Self-rating":"Your rating"}: ${mine} of 10</span>`;
  const detRows=shown.map(([u])=>`<span class="lab">${esc(short(u))}: designation</span>${sv(u,"designation")}<span class="lab">${esc(short(u))}: review date</span>${sv(u,"reviewDate","date")}`).join("");
  const nsup=nSigned(d.exists?d:null);
  let notes=windowNote(month);
  if(S.restore&&S.restore.emp===emp&&S.restore.month===month)notes+=`<div class="msg note rest">An unsaved draft from ${fmtDT(S.restore.at)} was kept on this device. <button class="btn sm" data-act="drestore">Restore it</button> <button class="btn sm" data-act="ddiscard">Discard</button></div>`;
  if(!admin&&!P.meSup&&!d.allSigned)notes+=`<div class="msg note">Your supervisors' ratings and feedback stay hidden until all ${sl.length} have finalised (${nsup} of ${sl.length} so far). This keeps each rating independent.</div>`;
  if(!admin&&P.meSup&&hidden.length&&!d.allSigned)notes+=`<div class="msg note">${esc(hidden.map(([u])=>short(u)).join(" and "))}'s rating is hidden until every supervisor has finalised (${nsup} of ${sl.length} so far). This keeps ratings independent.</div>`;
  const ms=monthScores(emp,month),M=CFG.monthly;
  const tile=(k,v,s)=>`<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  const monthly=`<h2 class="sec">This month at a glance</h2><div class="sum">${tile("Task score",f1(ms.task),ms.n?`${ms.n} task${ms.n>1?"s":""} due in ${monthLabel(month)}`:"No tasks due this month")}
    ${tile("Assessment (final average)",ms.soft===null?"n/a":f1(ms.soft),ms.soft===null?(canSeeFinal(d)?"No ratings yet":"Shown once all supervisors finalise"):(ms.prov?"Provisional":"Final"))}
    ${M.enabled?tile("Monthly total",ms.total===null?"n/a":f1(ms.total),`Tasks ${M.tasks}% + assessment ${M.soft}%`):""}</div>`;
  const stepBtns=STEPS.map(([k,l])=>`<button type="button" role="tab" data-act="astep" data-k="${k}" aria-selected="${k===step}"><span class="sn">${l.slice(0,1)}</span>${esc(l.slice(3))}</button>`).join("");
  const nxt=(to,lab)=>`<div class="as-next"><button class="btn" type="button" data-act="astep" data-k="${to}">${lab}</button></div>`;
  const cLocked=!admin&&!P.meSup&&!d.allSigned;
  const cby=d.cBy?`<div class="hint">Last written by ${esc(nm(d.cBy))}. Either supervisor can write this part.</div>`:`<div class="hint">Either supervisor can write this part.</div>`;
  return `<div class="as" data-step="${step}">
  <div class="as-printhead"><b>Padakhep Manabik Unnayan Kendra (PMUK)</b><br>Monthly Performance Soft Assessment: Employee and Supervisors</div>
  <div class="as-sticky"><div class="as-r1"><label class="as-month">Month<select id="amonth">${monthList(emp).map(m=>{const a=asmFor(emp,m);return `<option value="${m}"${m===month?" selected":""}>${monthLabel(m)}${a?" · "+asmStatus(a).l:""}</option>`}).join("")}</select></label>
   <span class="pill ${st.c}">${st.l}</span>${prog}<span class="grow"></span><span class="dnote" id="dnote">${S.dirty?"Unsaved changes, kept on this device":""}</span><span class="as-main">${main}</span></div>
   <nav class="steps" role="tablist" aria-label="Assessment parts">${stepBtns}</nav></div>
  ${notes}
  <section class="as-step" data-s="a"${step==="a"?"":" hidden"}>
   <div class="as-how"><b>How to fill.</b> Rate 0 to 6 on each of the 10 criteria. Use <i>Score guide</i> under a criterion to see what each score means. Each supervisor rates in their own column; the final rating is the average of the supervisors. Highlighted gaps (self 2 or more above the final) are for discussion. 0 means not demonstrated, not weak performance.</div>
   <div class="as-det">
   <span class="lab">Employee name</span><div class="ro">${esc(nm(emp))}</div><span class="lab">Supervisors</span><div class="ro">${esc(sl.map(([u])=>nm(u)).join(", "))}</div>
   <span class="lab">Employee ID</span>${fv("empCode",P.emp)}<span class="lab">Evaluation month</span><div class="ro">${monthLabel(month)}</div>
   <span class="lab">Designation</span>${fv("designation",P.emp)}<span class="lab">Department / Cell</span>${fv("department",P.emp)}${detRows}</div>
   <div class="tblwrap"><table class="as-tbl rcards"><thead><tr><th>#</th><th>Criterion</th><th class="hs">Self score (0-6)</th>${shown.map(([u])=>`<th class="hc">${esc(short(u))}'s score (0-6)</th>`).join("")}${fin?`<th class="hf">Final${prov?" · provisional":""}</th>`:""}${ref?`<th>${refLab}</th>`:""}</tr></thead><tbody>${rows}</tbody></table></div>
   ${nxt("b","Next: employee section")}</section>
  <section class="as-step" data-s="b"${step==="b"?"":" hidden"}><div class="as-bar b">Part B: Employee section</div>${box(d.b,ASM.partB,"b",P.emp,"b")}${nxt("c","Next: supervisor section")}</section>
  <section class="as-step" data-s="c"${step==="c"?"":" hidden"}><div class="as-bar c">Part C: Supervisor section</div>${cLocked?`<div class="empty">Supervisor feedback appears here once all ${sl.length} supervisors have finalised.</div>`:cby+box(d.c,ASM.partC,"c",P.c,"c")}${nxt("s","Next: summary and sign-off")}</section>
  <section class="as-step" data-s="s"${step==="s"?"":" hidden"}>
   <div class="as-bar a">Summary</div><div class="as-sumwrap"><table class="as-sum rcards"><thead><tr><th>Summary</th><th class="hs">Self</th>${shown.map(([u])=>`<th class="hc">${esc(short(u))}</th>`).join("")}${fin?`<th class="hf">Final${prov?" (provisional)":""}</th>`:""}</tr></thead><tbody>
   ${sumRow("Criteria rated (of 10)",sS.count,sSup.map(x=>x.count),fF?fF.count:"")}
   ${sumRow("Total score (out of 60)",tt(sS.total),sSup.map(x=>tt(x.total)),fF?tt(fF.total):"")}
   ${sumRow("Average score (out of 6)",f2(sS.avg),sSup.map(x=>f2(x.avg)),fF?f2(fF.avg):"")}
   ${sumRow("Percentage",pc(sS.pct),sSup.map(x=>pc(x.pct)),fF?pc(fF.pct):"")}
   ${sumRow("Rating band",esc(sS.band),sSup.map(x=>esc(x.band)),fF?esc(fF.band):"")}
   ${ref?`<tr><td>Criteria to discuss (self 2+ above ${fin?"final":"my rating"})</td><td class="c hi2" colspan="${shown.length+2}">${disc}</td></tr>`:""}
   ${shown.length>1?`<tr><td>Criteria where supervisors differ by 2+</td><td class="c hi2" colspan="${shown.length+2}">${dk.length}${dk.length?" (criteria "+dk.join(", ")+")":""}</td></tr>`:""}</tbody></table>
   <p class="hint">The final rating is the average of the supervisors' scores; the self-rating is for discussion. Bands are on the Rubric tab.${fin&&prov?` Provisional: ${nsup} of ${sl.length} supervisors have finalised.`:""}</p></div>
   ${monthly}
   <div class="as-bar a">Sign-off</div>
   <div class="as-sign" style="grid-template-columns:repeat(${sl.length+1},1fr)"><div><b>Employee</b><div class="ro">${d.empSigned?"Submitted "+ts(d.empSigned):"Not submitted"}</div></div>${sl.map(([u])=>`<div><b>${esc(nm(u))}</b><div class="ro">${supSigned(d,u)?"Finalised "+ts(supSignedAt(d,u)):"Not finalised"}</div></div>`).join("")}</div>
   <div class="err" id="aerr"></div><div class="as-actions bar">${all}<button class="btn sm" data-act="aprint">Print</button></div></section></div>`;
}
function rubricView(){
  const sc=`<div class="tblwrap"><table><thead><tr><th>Score</th><th>Label</th><th>General meaning</th></tr></thead><tbody>${ASM.scale.map(([n,l,m])=>`<tr><td><b>${n}</b></td><td>${esc(l)}</td><td>${esc(m)}</td></tr>`).join("")}</tbody></table></div>`;
  const cr=`<div class="tblwrap"><table class="as-rub"><thead><tr><th>#</th><th>Criterion</th><th>What we look for</th>${ASM.scale.map(([n,l])=>`<th>${n} – ${esc(l)}</th>`).join("")}</tr></thead><tbody>`+
    ASM.criteria.map((c,i)=>`<tr><td>${i+1}</td><td><b>${esc(c.n)}</b></td><td>${esc(c.look)}</td>${c.d.map(x=>`<td>${esc(x)}</td>`).join("")}</tr>`).join("")+`</tbody></table></div>`;
  const bd=`<div class="tblwrap"><table><thead><tr><th>Average from</th><th>Band</th></tr></thead><tbody>${ASM.bands.map(([m,l])=>`<tr><td>${m.toFixed(1)}</td><td>${esc(l)}</td></tr>`).join("")}</tbody></table></div>
  <p class="hint">Same band cut-offs as the HO appraisal redesign proposal (5.5 / 4.5 / 3.5 / 2.5). A proposal, not approved policy. Change them if management sets different ones.</p>`;
  return `<p class="hint" style="margin-top:0">The monthly assessment reads its comments from this rubric. The scale is adapted from the HO Quality rubric.</p>
  <h2 class="sec">1. The 6-point scale</h2>${sc}<h2 class="sec">2. Criterion descriptors</h2>${cr}<h2 class="sec">3. Rating bands for the average score</h2>${bd}
  <h2 class="sec">4. Where the criteria come from</h2><ol class="hint">${ASM.sources.map(s=>`<li>${esc(s)}</li>`).join("")}</ol>`;
}
</script>
