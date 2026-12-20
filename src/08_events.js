<script>
/* ===== Actions ===== */
const val=id=>{const e=document.getElementById(id);return e?e.value:""};
let bannerTimer=null;
function banner(msg){S.banner=msg;clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>{S.banner="";if(S.user)render()},6000);render()}
async function run(fn,after){
  try{await fn();await api.loadAll();S.drawer=null;S.hold=false;render();if(after)after()}
  catch(e){banner(e.message||"Something went wrong. Try again.")}
}
function pow(txt){const d=document.createElement("div");d.className="toast";d.textContent=txt;document.body.appendChild(d);setTimeout(()=>d.remove(),2500)}
/* ----- In-app dialogs (replace the browser's confirm box) ----- */
function modal(html){
  closeModal();
  const m=document.createElement("div");m.id="modal";m.innerHTML=`<div class="mscrim"><div class="mbox" role="dialog" aria-modal="true">${html}</div></div>`;document.body.appendChild(m);return m;
}
function closeModal(){const m=document.getElementById("modal");if(m)m.remove()}
function ask({title,body,ok,danger,cancel}){
  return new Promise(res=>{
    const m=modal(`<h2>${esc(title)}</h2><p>${esc(body||"")}</p><div class="mact"><button class="btn" data-m="no">${esc(cancel||"Cancel")}</button><button class="btn ${danger?"danger":"primary"}" data-m="yes">${esc(ok||"OK")}</button></div>`);
    const key=e=>{if(e.key==="Escape"){e.stopPropagation();done(false)}};
    const done=v=>{document.removeEventListener("keydown",key,true);closeModal();res(v)};
    document.addEventListener("keydown",key,true);
    m.addEventListener("click",e=>{const b=e.target.closest("[data-m]");if(b)done(b.dataset.m==="yes");else if(e.target.classList.contains("mscrim"))done(false)});
    m.querySelector(danger?"[data-m=no]":"[data-m=yes]").focus();
  });
}
async function copyText(t){
  try{await navigator.clipboard.writeText(t);return true}
  catch(e){const ta=document.createElement("textarea");ta.value=t;document.body.appendChild(ta);ta.select();let ok=false;try{ok=document.execCommand("copy")}catch(_){}ta.remove();return ok}
}
const PW_INITIAL=/^[a-z]+@\d{6}$/i;
function pwModal(first){
  const m=modal(`<h2>${first?"Choose your own password":"Change password"}</h2><p class="hint">${first?"Your first password was set by HRM. Pick one that only you know. You can also do this later from the Change password button.":"Use at least 8 characters."}</p>
  <form id="pwForm" style="display:grid;gap:12px"><label for="pw1">New password<input id="pw1" type="password" autocomplete="new-password"></label><label for="pw2">Repeat the new password<input id="pw2" type="password" autocomplete="new-password"></label>
  <div class="err" id="pwerr2"></div><div class="mact"><button type="button" class="btn" data-m="later">${first?"Remind me later":"Cancel"}</button><button class="btn primary" type="submit">Save password</button></div></form>`);
  m.addEventListener("click",e=>{if(e.target.closest("[data-m=later]")||e.target.classList.contains("mscrim"))closeModal()});
  m.addEventListener("submit",async e=>{
    e.preventDefault();
    const a=val("pw1"),b=val("pw2"),er=t=>setErr("pwerr2",t);
    if(a.length<8)return er("Use at least 8 characters.");
    if(a!==b)return er("The two passwords do not match.");
    if(PW_INITIAL.test(a)||a.toLowerCase()===S.user.toLowerCase())return er("Choose something different from your first password or your staff ID.");
    const btn=e.target.querySelector("button[type=submit]");btn.disabled=true;
    try{await api.changePassword(a);CFG.users[S.user].pwChanged=true;closeModal();pow("Password changed");render()}
    catch(x){er(x.message||"Could not change the password.");btn.disabled=false}
  });
  document.getElementById("pw1").focus();
}
function maybePw(){if(ME&&!ME.pwChanged&&!S.pwLater){S.pwLater=true;pwModal(true)}}
function setErr(id,msg){const e=document.getElementById(id);if(e)e.textContent=msg}
const checkedAfter=()=>[...document.querySelectorAll('input[name="af"]:checked')].map(x=>x.value);
const checkedUsers=()=>[...document.querySelectorAll('input[name="as"]:checked')].map(x=>x.value);
function doAccept(id){
  const res=(document.querySelector(`input[name="res_${id}"]:checked`)||{}).value||"completed";
  const q=document.getElementById("qt_"+id).checked;
  let ratings=null;
  if(q){
    ratings={};
    for(const[k]of CFG.criteria){const r=document.querySelector(`input[name="r_${k}_${id}"]:checked`);if(!r)return setErr("rerr_"+id,"Rate all five quality criteria, or turn quality scoring off.");ratings[k]=+r.value}
  }
  run(()=>api.accept(id,res,q,ratings),()=>pow(res==="completed"?"Task accepted":"Accepted as partially done"));
}
function doReject(id){
  const it=itemById(id),m=val("rm_"+id).trim();
  if(!m)return setErr("xerr_"+id,"Write a short message so the member knows what to fix.");
  run(()=>api.reject(it,m,Math.round(+val("ra_"+id))||0,val("ru_"+id)),()=>pow("Sent back for revision"));
}
function doSubmit(id){run(()=>api.submit(id,val("sn_"+id).trim()),()=>pow("Submitted for review"))}
function doCreate(){
  const title=val("nt").trim(),n=Math.round(+val("nn")),who=checkedUsers();
  if(!title||!(n>=1))return setErr("nerr","Enter a title and a time allowed of at least 1.");
  if(!who.length)return setErr("nerr","Choose at least one person to assign the task to.");
  const after=checkedAfter();let recur=null;
  if(document.getElementById("nrc").checked){const ev=Math.round(+val("rev"));if(!(ev>=1))return setErr("nerr","Enter how often the task repeats.");recur={every:ev,unit:val("rut"),ends:val("ren")||null}}
  run(()=>api.createTask({title,desc:val("nd").trim(),assignees:who,priority:val("np"),amount:n,unit:val("nu"),qualityOn:document.getElementById("nq").checked,after,recur,kpis:kpisChecked()}),()=>{S.tab="tasks";pow(after.length?"Task assigned, waiting for the earlier task":"Task assigned")});
}
function doPropose(){
  const title=val("rt").trim(),n=Math.round(+val("rn"));
  if(!title||!(n>=1))return setErr("rqerr","Enter a title and the time needed (at least 1).");
  run(()=>api.propose({title,desc:val("rd").trim(),amount:n,unit:val("ru2"),kpiIds:(kpisChecked()[S.user]||[])}),()=>{S.tab="myreq";pow("Sent to your supervisor");render()});
}
function doApprove(id){
  const t=db.requests.find(r=>r.id===id),n=Math.round(+val("an")),who=checkedUsers(),title=val("at").trim();
  if(!title)return setErr("aerr","The title cannot be empty.");
  if(!(n>=1))return setErr("aerr","Enter a time allowed of at least 1.");
  if(!who.length)return setErr("aerr","Choose at least one person to assign the task to.");
  run(()=>api.approve(t,{title,desc:val("ad").trim(),priority:val("ap"),amount:n,unit:val("au"),qualityOn:document.getElementById("aq").checked,assignees:who,after:checkedAfter(),kpis:kpisChecked()}),()=>{S.tab="tasks";pow("Approved and assigned");render()});
}
function doDecline(id){
  const t=db.requests.find(r=>r.id===id),r=val("dr").trim();
  if(!r)return setErr("derr","Write a short reason so the member understands.");
  run(()=>api.decline(t,r),()=>{S.drawer=null;pow("Request rejected")});
}
function doResend(id){
  const t=db.requests.find(r=>r.id===id),title=val("sr_t").trim(),n=Math.round(+val("sr_n"));
  if(!title||!(n>=1))return setErr("srerr","Enter a title and the time needed (at least 1).");
  run(()=>api.resubmit(t,{title,desc:val("sr_d").trim(),amount:n,unit:val("sr_u")}),()=>{S.drawer=null;S.tab="myreq";pow("Sent again")});
}
async function doBulkApprove(){
  const ids=[...document.querySelectorAll(".bk:checked")].map(c=>c.value).filter(i=>db.requests.some(r=>r.id===i&&r.proposal==="pending"));
  if(!ids.length)return pow("Tick at least one request first");
  const pr=val("bkp");
  if(!await ask({title:"Approve "+ids.length+(ids.length>1?" requests?":" request?"),body:"Each task is given to the person who suggested it, with the time they asked for, priority "+pr+", and the KPIs they picked (quality is scored only if one of those tracks quality).",ok:"Approve"}))return;
  run(async()=>{for(const i of ids){const t=db.requests.find(r=>r.id===i);if(t)await api.approve(t,{title:t.title,desc:t.desc,priority:pr,amount:t.amount,unit:t.unit,qualityOn:kpiQualityOn(t.kpiIds||[]),assignees:[t.proposedBy],after:[],kpis:{[t.proposedBy]:t.kpiIds||[]}})}},()=>pow(ids.length+(ids.length>1?" requests approved":" request approved")));
}
async function leave(){if(S.dirty){if(!await ask({title:"Leave without saving?",body:"You have unsaved changes. A copy is kept on this device and offered back the next time you open this page.",ok:"Leave",cancel:"Stay"}))return false;S.dirty=false}return true}
function doAsm(mode,u){
  const d=S.draft,P=asmPerms(d),me=S.user,sl=sups(),o=d.orig;
  const selfCh=snapSelf(d)!==o.self;
  const colCh=Object.fromEntries(sl.map(([x])=>[x,snapSup(d,x)!==o.sup[x]]));
  const pc={};d.c.forEach((v,i)=>{if(v!==o.c[i])pc["c"+(i+1)]=v});
  const signEmp=mode==="sign"&&u==="emp",signSup=(mode==="sign"&&u!=="emp")?u:null;
  if(signEmp&&Object.keys(d.self).length<10)return setErr("aerr","Rate all 10 criteria before submitting.");
  if(signSup&&Object.keys(d.sups[signSup].scores).length<10)return setErr("aerr","Rate all 10 criteria before finalising.");
  if(P.admin&&!selfCh&&!signEmp&&!signSup&&!Object.values(colCh).some(Boolean)&&!Object.keys(pc).length)return setErr("aerr","No changes to save.");
  setErr("aerr","");
  run(async()=>{
    if(P.admin){
      if(selfCh||signEmp)await api.saveSelf(d,signEmp);
      let first=true,did=false;
      for(const[x]of sl){if(colCh[x]||x===signSup){await api.saveSup(d,x,x===signSup,first?pc:null);first=false;did=true}}
      if(!did&&Object.keys(pc).length)await api.saveSup(d,sl[0][0],false,pc);
    }else if(!P.meSup)await api.saveSelf(d,signEmp);
    else await api.saveSup(d,me,signSup===me,pc);
    S.dirty=false;clearLocal(d);
  },()=>pow(signEmp?"Submitted":signSup?"Rating finalised":"Saved"));
}
const workVal=w=>{const{holidaySet,...r}=w;return r};
function doSaveItem(id){
  const it=itemById(id),dl=new Date(val("ed_"+id)).getTime(),st=val("es_"+id);
  if(!it||isNaN(dl))return setErr("ierr_"+id,"Enter a valid deadline.");
  const upd={deadline_at:iso(dl),status:st};
  if(st==="in_progress"||st==="revision"){upd.reviewed_at=null;upd.submitted_at=null}
  if(st==="submitted"){upd.reviewed_at=null;if(!it.submittedAt)upd.submitted_at=iso(Date.now())}
  if(st==="completed"||st==="partial"){upd.reviewed_at=iso(Date.now());if(!it.submittedAt)upd.submitted_at=iso(Date.now())}
  run(()=>api.updateItem(id,upd),()=>pow("Saved"));
}
function enter(username){
  S.user=username;S.team=null;Object.keys(ISSUED).forEach(k=>delete ISSUED[k]);S.err="";S.amonth=null;S.draft=null;S.dirty=false;S.msub="tasks";S.astep="a";S.tq="";S.tf="all";S.tmonth=null;S.apers="";S.hold=false;S.tab=CFG.users[username].role==="superadmin"?"pending":CFG.users[username].role==="supervisor"?"tasks":"current";S.hist=null;S.pmonth=null;S.member=null;S.drawer=null;
}
const reload=()=>api.loadAll().then(render).catch(()=>{});
/* ===== Events ===== */
$app.addEventListener("click",async e=>{
  const el=e.target.closest("[data-act]");if(!el)return;
  const a=el.dataset.act,id=el.dataset.id;
  if(el.tagName==="INPUT")return;
  if(a==="scrim"){if(e.target!==el)return;S.drawer=null;return render()}
  if(a==="logout"){if(!await leave())return;api.logout().finally(()=>{Object.keys(ISSUED).forEach(k=>delete ISSUED[k]);S.user=null;S.drawer=null;S.member=null;db={tasks:[],items:[],requests:[],assess:[],allTasks:[],bin:{tasks:[],requests:[],assess:[]},activity:[],recurrences:[],decisions:[],teams:[],taskTitle:{}};S.team=null;VT=null;S.pwLater=false;closeModal();render()});return}
  if(a==="refresh"){if(!await leave())return;S.drawer=null;return reload()}
  if(a==="tab"){if(!await leave())return;S.hold=false;S.tab=el.dataset.k;S.member=null;S.msub="tasks";return render()}
  if(a==="open"){S.drawer={type:"task",id};return render()}
  if(a==="openreq"){S.drawer={type:"proposal",id};return render()}
  if(a==="close"){S.drawer=null;return render()}
  if(a==="new"){S.drawer={type:"new"};return render()}
  if(a==="request"){S.drawer={type:"request"};return render()}
  if(a==="member"){S.member=el.dataset.k;S.msub="tasks";return render()}
  if(a==="backm"){if(!await leave())return;S.member=null;S.msub="tasks";return render()}
  if(a==="msub"){if(!await leave())return;S.msub=el.dataset.k;return render()}
  if(a==="asave")return doAsm("save");
  if(a==="asign")return doAsm("sign",el.dataset.u);
  if(a==="areopen"){const d=S.draft;return run(()=>api.reopen(d,el.dataset.k,el.dataset.u),()=>pow("Reopened"))}
  if(a==="abin"){const d=S.draft;if(!d.exists||!await ask({title:"Move to the bin?",body:"This assessment moves to the Bin tab. You can restore it from there.",ok:"Move to bin",danger:true}))return;S.dirty=false;return run(()=>api.binAssess(d.id),()=>pow("Moved to the bin"))}
  if(a==="pasm"){if(!await leave())return;S.tab="members";S.member=el.dataset.k;S.msub="asm";S.amonth=S.pmonth;S.draft=null;return render()}
  if(a==="hist"){S.hist=id;return render()}
  if(a==="backh"){S.hist=null;return render()}
  if(a==="af"){S.af=el.dataset.k;return render()}
  if(a==="restore"){const k=el.dataset.k;return run(()=>k==="a"?api.restoreAssess(id):api.restoreTask(id),()=>pow("Restored"))}
  if(a==="purge"){const k=el.dataset.k;if(!await ask({title:"Delete forever?",body:"This cannot be undone.",ok:"Delete forever",danger:true}))return;return run(()=>k==="a"?api.purgeAssess(id):api.purgeTask(id),()=>pow("Deleted forever"))}
  if(a==="reopenreq")return run(()=>api.reopenRequest(id),()=>pow("Back to pending"));
  if(a==="bintask"){const isReq=!!db.requests.find(r=>r.id===id);if(!await ask({title:isReq?"Delete this request?":"Move to the bin?",body:isReq?"It moves to the Rejected and deleted tab. You can restore it from there.":"You can restore it from the Rejected and deleted tab.",ok:isReq?"Delete":"Move to bin",danger:true}))return;return run(()=>api.binTask(id),()=>{S.drawer=null;pow(isReq?"Request deleted":"Moved to the bin")})}
  if(a==="bulkapprove")return doBulkApprove();
  if(a==="hidereq")return run(()=>api.hideRequest(id),()=>{S.drawer=null;pow("Removed from your list")});
  if(a==="kpiadd")return kpiModal(null,el.dataset.u);
  if(a==="kpiedit"){const k=db.kpis.find(x=>x.id===id);if(k)kpiModal(k);return}
  if(a==="kpidel"){const k=db.kpis.find(x=>x.id===id);if(!k||!await ask({title:"Remove this KPI?",body:'"'+k.name+'" for '+nm(k.owner)+" is deleted. Tasks linked to it stay, but stop counting toward it and become other work if they have no other KPI.",ok:"Remove",danger:true}))return;return run(()=>api.deleteKpi(id),()=>pow("KPI removed"))}
  if(a==="kpitpl")return download(`KPI_import_template_v1.0.csv`,KPI_TEMPLATE);
  if(a==="kpicancel"){S.kpiImp=null;return render()}
  if(a==="kpiimport"){const im=S.kpiImp;if(!im||!im.rows.length)return;return run(()=>api.importKpis(im.rows),()=>{S.kpiImp=null;render();pow(im.rows.length+" KPIs imported")})}
  if(a==="savekpis"){const ids=[...document.querySelectorAll(".kl_"+id+":checked")].map(x=>x.value);return run(()=>api.setItemKpis(id,ids),()=>pow("KPIs saved"))}
  if(a==="csvlogins")return download(`Tracker_logins_${todayStr()}_v1.0.csv`,loginsCsv());
  if(a==="resetpw"){const u=el.dataset.k,x=CFG.users[u];if(!x||!await ask({title:"Reset password for "+x.name+"?",body:"Their current password stops working. You will see a new one once; they must choose their own at next login.",ok:"Reset password"}))return;
    const pw=genPw(x.name);return run(()=>api.setPassword(u,pw),()=>{x.pwChanged=false;ISSUED[u]=pw;
      const m=modal(`<h2>New password for ${esc(x.name)}</h2><p>Username: <b><code>${esc(u)}</code></b><br>Password: <b><code>${esc(pw)}</code></b></p><p class="hint">Share it privately. It stays visible on the Logins tab until you log out.</p><div class="mact"><button class="btn" data-m="copy">Copy both</button><button class="btn primary" data-m="done">Done</button></div>`);
      m.addEventListener("click",async e=>{const b=e.target.closest("[data-m]");if(!b){if(e.target.classList.contains("mscrim"))closeModal();return}
        if(b.dataset.m==="copy"){pow(await copyText("Username: "+u+"\nPassword: "+pw)?"Copied":"Copy failed")}else closeModal()});render()})}
  if(a==="csvdec")return download(`Supervisor_response_log_${todayStr()}_v1.0.csv`,decCsv());
  if(a==="saveapproval"){const d=Math.round(+val("ap_d"));if(!(d>=1&&d<=30))return setErr("aperr","Choose between 1 and 30 working days.");return run(()=>api.saveSetting("approval",{days:d}),()=>pow("Saved"))}
  if(a==="resettask"){const t=db.allTasks.find(x=>x.id===id);if(!t||!await ask({title:"Reset this task?",body:"Submissions, reviews, ratings and messages will be cleared and everyone goes back to in progress.",ok:"Reset task",danger:true}))return;
    const rc=document.getElementById("rc_"+id).checked;return run(()=>api.resetTask(id,rc,t.amount,t.unit),()=>pow("Task reset"))}
  if(a==="rmassignee"){const it=itemById(id);if(!it||!await ask({title:"Remove "+nm(it.assignee)+"?",body:"Their submission and ratings for this task will be deleted.",ok:"Remove",danger:true}))return;return run(()=>api.removeAssignee(id),()=>pow("Removed"))}
  if(a==="saveitem")return doSaveItem(id);
  if(a==="addassignee"){const t=db.tasks.find(x=>x.id===id),u=val("ap2");if(!t||!u)return setErr("adderr","Choose a person.");return run(()=>api.addAssignee(t,u,document.getElementById("aq2").checked),()=>pow("Person added"))}
  if(a==="setpw"){const pw=val("npw");if(pw.length<6)return setErr("pwerr","Use at least 6 characters.");return run(()=>api.setPassword(el.dataset.k,pw),()=>pow("Password changed"))}
  if(a==="aprint")return window.print();
  if(a==="astep"){S.astep=el.dataset.k;render();return window.scrollTo({top:0})}
  if(a==="ainfo"){S.info[el.dataset.k]=!S.info[el.dataset.k];return render()}
  if(a==="drestore"){const d=S.draft,lo=readLocal(d);if(lo){applyLocal(d,lo);S.dirty=true}S.restore=null;return render()}
  if(a==="ddiscard"){clearLocal(S.draft);S.restore=null;return render()}
  if(a==="remgo"){const k=el.dataset.k;S.drawer=null;S.member=null;S.draft=null;S.dirty=false;S.astep="a";
    if(k==="self"){S.tab=isSup()?"myasm":"asm";S.amonth=prevMonth()}
    else if(k==="rate"){S.tab="members";S.tmonth=prevMonth();S.tf="open"}
    else{S.tab="pending";S.pmonth=prevMonth()}
    return render()}
  if(a==="tsort"){const k=el.dataset.k;S.tsort=S.tsort.k===k?{k,dir:-S.tsort.dir}:{k,dir:1};return render()}
  if(a==="tf"){S.tf=el.dataset.k;return render()}
  if(a==="copyrem"){const ok=await copyText(reminderText(el.dataset.k));return pow(ok?"Reminder list copied":"Could not copy. Select the text manually.")}
  if(a==="stoprec"){if(!await ask({title:"Stop repeating?",body:"No new copies will be created. Existing tasks are not affected.",ok:"Stop repeating"}))return;return run(()=>api.stopRecurrence(id),()=>pow("Stopped repeating"))}
  if(a==="chpw")return pwModal(false);
  if(a==="csvmonth")return download(`Performance_${S.oview}_v1.0.csv`,monthCsv([S.oview]));
  if(a==="csvall")return download(`Performance_all_months_v1.0.csv`,monthCsv(monthsBack(18).reverse()));
  if(a==="backup"){try{const o=await api.exportAll();download(`Performance_Tracker_backup_${todayStr()}_v1.0.json`,JSON.stringify(o,null,1),"application/json");pow("Backup downloaded")}catch(x){banner(x.message)}return}
  if(a==="savework"){
    const n=x=>+val(x),wk=[...document.querySelectorAll('input[name="wk"]:checked')].map(x=>+x.value);
    const v={...CFG.work,on:document.getElementById("w_on").checked,weekend:wk,start:n("w_s"),end:n("w_e"),lunchStart:n("w_ls"),lunchHours:n("w_lh")};
    if(!(v.start<v.lunchStart&&v.lunchStart+v.lunchHours<=v.end))return setErr("werr","Check the hours: the day must start before lunch, and lunch must end by closing time.");
    if(wk.length>=7)return setErr("werr","Leave at least one working day.");
    return run(()=>api.saveSetting("work",workVal(v)),()=>pow("Working calendar saved"))}
  if(a==="addhol"){const d=val("h_d"),n=val("h_n").trim();if(!d)return setErr("herr","Choose a date.");if(CFG.work.holidays.some(h=>h.d===d))return setErr("herr","That date is already listed.");
    return run(()=>api.saveSetting("work",workVal({...CFG.work,holidays:[...CFG.work.holidays,{d,n}]})),()=>pow("Holiday added"))}
  if(a==="delhol")return run(()=>api.saveSetting("work",workVal({...CFG.work,holidays:CFG.work.holidays.filter(h=>h.d!==el.dataset.k)})),()=>pow("Holiday removed"));
  if(a==="savemonthly"){const t=+val("m_t"),x=+val("m_s");if(!(t>=0&&x>=0)||t+x!==100)return setErr("merr","The two weights must add up to 100.");
    return run(()=>api.saveSetting("monthly",{enabled:document.getElementById("m_on").checked,tasks:t,soft:x}),()=>pow("Saved"))}
  if(a==="savewindow"){const o=Math.round(+val("x_o")),c=Math.round(+val("x_c"));if(!(o>=1&&c>=o&&c<=28))return setErr("xerr","Choose days between 1 and 28, with the closing day on or after the opening day.");
    return run(()=>api.saveSetting("window",{enabled:document.getElementById("x_on").checked,open:o,close:c}),()=>pow("Saved"))}
  if(a==="accept")return doAccept(id);
  if(a==="reject")return doReject(id);
  if(a==="submit")return doSubmit(id);
  if(a==="decline")return doDecline(id);
  if(a==="withdraw")return run(()=>api.withdraw(id),()=>pow("Request removed"));
  if(a==="extend"){const it=itemById(id),n=Math.round(+val("ea_"+id));if(!(n>=1))return;return run(()=>api.extend(it,n,val("eu_"+id)),()=>pow("Deadline extended"))}
});
$app.addEventListener("change",async e=>{
  const el=e.target;
  if(el.id==="kpifile"){
    const f=el.files&&el.files[0];if(!f)return;
    try{
      let mx;
      if(/\.xlsx?$/i.test(f.name)){if(typeof XLSX==="undefined")throw new Error("The Excel reader could not load. Save the sheet as CSV and choose that file instead.");const wb=XLSX.read(await f.arrayBuffer(),{type:"array"});mx=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:""})}
      else mx=csvMatrix(await f.text());
      S.kpiImp={file:f.name,...kpiParse(mx)};render();
    }catch(err){banner(err.message||"Could not read that file.")}
    return;
  }
  if(el.name==="as"){refreshKpiBox();return}
  if(el.name==="kp"){syncKpiQuality();return}
  if(el.id==="bkall"){document.querySelectorAll(".bk").forEach(c=>{c.checked=el.checked});return}
  if(el.id==="teamsel"){if(!await leave()){el.value=S.team;return}S.team=el.value;S.member=null;S.drawer=null;S.hist=null;S.draft=null;S.msub="tasks";return reload()}
  if(el.id==="tmonth"){S.tmonth=el.value;return render()}
  if(el.id==="omonth"){S.oview=el.value;return}
  if(el.id==="tq"){S.tq=el.value;return render()}
  if(el.id==="apers"){S.apers=el.value;return render()}
  if(el.dataset&&el.dataset.act==="rectoggle"){document.getElementById("rbox").style.display=el.checked?"grid":"none";return}
  if(el.id==="pmonth"){S.pmonth=el.value;return render()}
  if(el.id==="hq"){S.hq=el.value;return render()}
  if(el.id==="aq"){S.aq=el.value;return render()}
  if(el.id==="amonth"){if(!await leave()){el.value=S.amonth;return}S.amonth=el.value;S.restore=null;return render()}
  if(el.dataset&&el.dataset.score){const d=S.draft,k=+el.dataset.k,m=el.dataset.score==="self"?d.self:d.sups[el.dataset.u].scores;if(el.value==="")delete m[k];else m[k]=+el.value;S.dirty=true;saveLocal();return render()}
  if(el.dataset&&el.dataset.qt){const b=document.getElementById("qbox_"+el.dataset.qt);if(b)b.style.display=el.checked?"grid":"none"}
  if(el.dataset&&el.dataset.act==="qtoggle"){const id=el.dataset.id,on=el.checked;run(()=>api.setQuality(id,on))}
});
$app.addEventListener("input",e=>{
  const el=e.target;
  if(S.tab==="settings")S.hold=true;
  if(!S.draft||!el.dataset)return;
  const mark=()=>{S.dirty=true;saveLocal();const n=document.getElementById("dnote");if(n)n.textContent="Unsaved changes, kept on this device"};
  if(el.dataset.sf){S.draft.sups[el.dataset.u][el.dataset.sf]=el.value;return mark()}
  const f=el.dataset.f;if(!f)return;
  if(el.dataset.i!==undefined)S.draft[f][+el.dataset.i]=el.value;else S.draft[f]=el.value;
  mark();
});
$app.addEventListener("submit",async e=>{
  e.preventDefault();
  const id=e.target.id;
  if(id==="loginForm"){
    const u=val("lu").trim().toLowerCase(),p=val("lp");
    const btn=e.target.querySelector("button[type=submit]");btn.disabled=true;
    try{await api.login(u,p);const name=await api.loadAll();enter(name);render();maybePw()}
    catch(err){S.err=err.message;setErr("lerr",S.err);btn.disabled=false}
  }
  if(id==="newForm")doCreate();
  if(id==="reqForm")doPropose();
  if(id==="apprForm")doApprove(e.target.dataset.id);
  if(id==="resendForm")doResend(e.target.dataset.id);
  if(id==="editTask"){
    const tid=e.target.dataset.id,n=Math.round(+val("en")),title=val("et").trim();
    if(!title||!(n>=1))return setErr("eterr","Enter a title and a time allowed of at least 1.");
    run(()=>api.updateTask(tid,{title,description:val("ed").trim(),priority:val("ep"),amount:n,unit:val("eu")}),()=>pow("Task updated"));
  }
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&S.drawer){S.drawer=null;render()}
  if(e.key==="Enter"&&e.target.matches&&e.target.matches("tr.clk"))e.target.click()});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&S.user&&!S.drawer&&!S.dirty&&!S.hold)reload()});
setInterval(()=>{if(S.user&&!S.drawer&&!S.dirty&&!S.hold)reload()},60000);
/* ===== Boot ===== */
(async()=>{
  if(!sb){S.booting=false;S.err="Could not load the Supabase library. Check your internet connection and reload.";return render()}
  try{if(await api.restore()){const name=await api.loadAll();enter(name)}}catch(e){S.user=null}
  S.booting=false;render();if(S.user)maybePw();
})();
</script>
</body>
</html>
