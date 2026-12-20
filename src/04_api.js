<script>
/* ===== Supabase connection =====
   The publishable key is public by design: row-level security in the database protects the data.
   Never put the secret / service_role key in this file. */
const SUPABASE_URL="https://lmhpytxuknlbktcqkbsj.supabase.co";
const SUPABASE_KEY="sb_publishable_wGiwW0JrCVh3tZm1yJ_dpQ_lrS50usZ";
const EMAIL_DOMAIN="@missionboard.local";
const sb=(window.supabase&&window.supabase.createClient)?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY):null;
let ME=null; // {id, username}
const uidName={};
const ck=r=>{if(r.error)throw new Error(r.error.message);return r.data};
const iso=t=>new Date(t).toISOString();
const todayStr=()=>{const d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
const newId=()=>(crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)}));
let VT=null; // the team being shown: your own team, or the one the superadmin switched to
const sups=()=>Object.entries(CFG.users).filter(([,u])=>u.role==="supervisor"&&u.team===VT).sort((a,b)=>a[1].name.localeCompare(b[1].name));
const mailOf=u=>u.trim().toLowerCase().replace(/[^a-z0-9._-]/g,"_")+EMAIL_DOMAIN;
const dstr=x=>x?String(x).slice(0,10):"";

const api={
  async restore(){
    const {data}=await sb.auth.getSession();
    if(!data.session)return false;
    ME={id:data.session.user.id};return true;
  },
  async login(username,password){
    const r=await sb.auth.signInWithPassword({email:mailOf(username),password});
    if(r.error){const m=r.error.message||"";throw new Error(/invalid login credentials/i.test(m)?"Username or password is incorrect.":"Login failed: "+m)}
    ME={id:r.data.user.id};
  },
  async logout(){await sb.auth.signOut();ME=null},
  async loadAll(){
    const [pr,tk,as,rt,ms,ex,tm,am,ar,st,fb,rs,pq,rc,tr,dr,kr,ak]=await Promise.all([
      sb.from("profiles").select("*"),
      sb.from("tasks").select("*"),
      sb.from("task_assignments").select("*"),
      sb.from("quality_ratings").select("*"),
      sb.from("task_messages").select("*").order("created_at"),
      sb.from("task_extensions").select("*").order("created_at"),
      sb.rpc("task_team"),
      sb.from("assessments").select("*"),
      sb.from("assessment_ratings").select("*"),
      sb.from("app_settings").select("*"),
      sb.from("assessment_feedback").select("*"),
      sb.rpc("rating_status"),
      sb.rpc("task_prereqs"),
      sb.from("task_recurrences").select("*"),
      sb.from("teams").select("*"),
      sb.from("task_decisions").select("*"),
      sb.from("kpis").select("*"),
      sb.from("assignment_kpis").select("*")
    ]);
    const profiles=ck(pr),tasks=ck(tk),asg=ck(as),ratings=ck(rt),msgs=ck(ms),exts=ck(ex),team=ck(tm)||[],amRows=ck(am)||[],arRows=ck(ar)||[],fbRows=ck(fb)||[],stRows=ck(rs)||[],pqRows=ck(pq)||[],rcRows=ck(rc)||[],teamRows=ck(tr)||[],decRows=ck(dr)||[];
    const kpiRows=kr.error?[]:(kr.data||[]),akRows=ak.error?[]:(ak.data||[]);   // empty until 008 has been run
    applySettings(ck(st)||[]);
    CFG.users={};
    for(const k in uidName)delete uidName[k];
    profiles.forEach(p=>{CFG.users[p.username]={id:p.id,name:p.full_name,role:p.role,member:!!p.is_member,designation:p.designation||"",staffId:p.staff_id||p.username,pwChanged:!!p.pw_changed,team:p.team_id||null};uidName[p.id]=p.username});
    db.kpis=kpiRows.filter(k=>uidName[k.owner_id]).map(k=>({id:k.id,owner:uidName[k.owner_id],name:k.name,desc:k.description||"",quantity:!!k.tracks_quantity,quality:!!k.tracks_quality,time:k.tracks_time!==false,weight:+k.weight||1,active:k.active!==false,parent:k.parent_id||null}))
      .sort((a,b)=>a.owner.localeCompare(b.owner)||a.name.localeCompare(b.name));
    const me=profiles.find(p=>p.id===ME.id);
    if(!me)throw new Error("No profile found for this account. Ask the administrator to check your account.");
    ME.username=me.username;ME.pwChanged=!!me.pw_changed;
    const admin=me.role==="superadmin";
    db.teams=teamRows.sort((a,b)=>a.name.localeCompare(b.name));
    VT=admin&&S.team&&db.teams.some(t=>t.id===S.team)?S.team:me.team_id;
    if(admin)S.team=VT;
    const teamName=(db.teams.find(t=>t.id===VT)||{}).name||"";
    ME.team=VT;ME.teamName=teamName;
    const tById={};
    db.taskTitle=Object.fromEntries(tasks.map(t=>[t.id,t.title]));
    const all=tasks.filter(t=>!t.team_id||t.team_id===VT).map(t=>{const o={id:t.id,teamId:t.team_id||null,proposed:t.proposed||null,hidden:!!t.proposer_hidden,title:t.title,desc:t.description,priority:t.priority,amount:t.amount,unit:t.unit,
      createdBy:t.created_by?(uidName[t.created_by]||"?"):null,proposedBy:t.proposed_by?(uidName[t.proposed_by]||"?"):null,proposal:t.proposal,
      kpiIds:t.kpi_ids||[],declineReason:t.decline_reason||"",createdAt:Date.parse(t.created_at),deletedAt:t.deleted_at?Date.parse(t.deleted_at):null,
      deletedBy:t.deleted_by?(uidName[t.deleted_by]||"?"):null,recurrenceId:t.recurrence_id||null,
      after:pqRows.filter(p=>p.task_id===t.id).map(p=>({id:p.depends_on,title:p.title,done:!!p.done})),items:[]};tById[t.id]=o;return o});
    asg.forEach(a=>{
      const t=tById[a.task_id];if(!t)return;
      const rs=ratings.filter(r=>r.assignment_id===a.id);
      const others=team.filter(x=>x.task_id===a.task_id&&x.username!==uidName[a.assignee_id]).map(x=>x.full_name);
      t.items.push({id:a.id,taskId:t.id,title:t.title,desc:t.desc,priority:t.priority,amount:t.amount,unit:t.unit,
        assignee:uidName[a.assignee_id]||"?",qualityOn:a.quality_on,startAt:Date.parse(a.start_at),deadlineAt:Date.parse(a.deadline_at),
        origDeadlineAt:a.orig_deadline_at?Date.parse(a.orig_deadline_at):null,
        kpis:akRows.filter(x=>x.assignment_id===a.id).map(x=>x.kpi_id),blocked:!!a.blocked,status:a.status,submittedAt:a.submitted_at?Date.parse(a.submitted_at):null,submitNote:a.submit_note||"",revisions:a.revisions,
        extensions:exts.filter(e=>e.assignment_id===a.id),
        messages:msgs.filter(m=>m.assignment_id===a.id).map(m=>({text:m.body,at:Date.parse(m.created_at)})),
        ratings:rs.length?Object.fromEntries(rs.map(r=>[r.criterion,r.score])):null,team:others});
    });
    const live=all.filter(t=>!t.deletedAt);
    db.tasks=live.filter(t=>t.proposal==="approved");
    db.items=db.tasks.flatMap(t=>t.items);
    db.requests=live.filter(t=>t.proposal!=="approved"&&!(t.hidden&&me.role==="member")).sort((a,b)=>b.createdAt-a.createdAt);
    db.allTasks=all.filter(t=>t.proposal==="approved");   // includes deleted (administrator only receives these)
    const mkA=a=>{
      const sp={},stat={},fb=fbRows.find(f=>f.assessment_id===a.id)||{};
      arRows.filter(r=>r.assessment_id===a.id).forEach(r=>{sp[uidName[r.supervisor_id]||"?"]={scores:r.scores||{},designation:r.designation||"",reviewDate:dstr(r.review_date),signed:r.signed_at?Date.parse(r.signed_at):null}});
      stRows.filter(r=>r.assessment_id===a.id).forEach(r=>{stat[uidName[r.supervisor_id]||"?"]={has:!!r.has_scores,signed:r.signed_at?Date.parse(r.signed_at):null}});
      const allSigned=sups().length>0&&sups().every(([u])=>stat[u]&&stat[u].signed);
      return{id:a.id,employee:uidName[a.employee_id]||"?",month:String(a.month).slice(0,7),
        empCode:a.emp_code||"",designation:a.designation||"",department:a.department||"",
        self:a.self_scores||{},sups:sp,stat,allSigned,b:[a.b1||"",a.b2||"",a.b3||""],c:[fb.c1||"",fb.c2||"",fb.c3||"",fb.c4||""],cBy:fb.c_by?(uidName[fb.c_by]||""):"",
        empSigned:a.emp_signed_at?Date.parse(a.emp_signed_at):null,deletedAt:a.deleted_at?Date.parse(a.deleted_at):null,deletedBy:a.deleted_by?(uidName[a.deleted_by]||""):""};
    };
    const teamOf=id=>(profiles.find(p=>p.id===id)||{}).team_id;
    const allA=amRows.filter(a=>teamOf(a.employee_id)===VT).map(mkA);
    db.assess=allA.filter(a=>!a.deletedAt);
    db.bin={tasks:all.filter(t=>t.deletedAt&&t.proposal==="approved"),requests:all.filter(t=>t.deletedAt&&t.proposal!=="approved"),assess:allA.filter(a=>a.deletedAt)};
    db.activity=[];
    db.recurrences=rcRows.filter(r=>tById[r.template_task]).map(r=>({id:r.id,templateId:r.template_task,every:r.every,unit:r.unit,nextOn:dstr(r.next_on),endsOn:dstr(r.ends_on),active:!!r.active}));
    db.decisions=decRows.map(d=>({id:d.id,taskId:d.task_id,teamId:d.team_id,proposer:uidName[d.proposer]||"",round:d.round,submittedAt:Date.parse(d.submitted_at),respondBy:Date.parse(d.respond_by),
      decidedAt:d.decided_at?Date.parse(d.decided_at):null,decidedBy:d.decided_by?(uidName[d.decided_by]||""):"",outcome:d.outcome||null,reason:d.reason||"",changes:d.changes||null,late:d.late,byAdmin:!!d.by_admin})).sort((a,b)=>a.id-b.id);
    if(admin){
      const lg=await sb.from("activity_log").select("*").order("id",{ascending:false}).limit(1500);
      db.activity=(ck(lg)||[]).map(r=>({id:r.id,at:Date.parse(r.at),actor:r.actor_name,action:r.action,entity:r.entity,taskId:r.task_id,assignmentId:r.assignment_id,
        subject:r.subject_id?(uidName[r.subject_id]||""):"",summary:r.summary,details:r.details,role:r.actor_role||""}));
    }
    if(me.role!=="member"&&!api._busy){
      api._busy=true;
      try{
        let changed=await api.sweepBlocked();
        if(api._ranOn!==todayStr()){api._ranOn=todayStr();changed=(await api.runRecurrences())||changed}
        if(changed){api._busy=false;return await api.loadAll()}
      }finally{api._busy=false}
    }
    return me.username;
  },
  async createTask(t){
    const id=newId();
    ck(await sb.from("tasks").insert({id,title:t.title,description:t.desc,created_by:ME.id,team_id:VT,priority:t.priority,amount:t.amount,unit:t.unit,recurrence_id:t.recurrenceId||null}));
    const after=t.after||[];
    if(after.length)ck(await sb.from("task_deps").insert(after.map(d=>({task_id:id,depends_on:d}))));
    const blocked=after.some(d=>{const x=db.allTasks.find(z=>z.id===d);return x&&!(x.items.length&&x.items.every(isAccepted))});
    await api._assign(id,t.assignees,t.qualityOn,t.amount,t.unit,blocked,t.kpis);
    if(t.recur){
      const next=addPeriod(todayStr(),t.recur.every,t.recur.unit);
      ck(await sb.from("task_recurrences").insert({template_task:id,every:t.recur.every,unit:t.recur.unit,next_on:next,ends_on:t.recur.ends||null}));
    }
    return id;
  },
  /* kpiMap: {username: [kpi ids]}, the KPIs each person's assignment counts toward. */
  async _assign(taskId,usernames,qualityOn,amount,unit,blocked,kpiMap){
    const start=Date.now(),dl=calcDeadline(start,amount,unit);
    const rows=usernames.map(u=>({id:newId(),task_id:taskId,assignee_id:CFG.users[u].id,quality_on:qualityOn,start_at:iso(start),deadline_at:iso(dl),blocked:!!blocked}));
    ck(await sb.from("task_assignments").insert(rows));
    const links=[];
    usernames.forEach((u,i)=>((kpiMap&&kpiMap[u])||[]).forEach(k=>links.push({assignment_id:rows[i].id,kpi_id:k})));
    if(links.length)ck(await sb.from("assignment_kpis").insert(links));
  },
  async setItemKpis(assignmentId,ids){
    ck(await sb.from("assignment_kpis").delete().eq("assignment_id",assignmentId));
    if(ids.length)ck(await sb.from("assignment_kpis").insert(ids.map(k=>({assignment_id:assignmentId,kpi_id:k}))));
  },
  async saveKpi(k){
    const row={owner_id:CFG.users[k.owner].id,name:k.name,description:k.desc||"",tracks_quantity:!!k.quantity,tracks_quality:!!k.quality,tracks_time:!!k.time,weight:k.weight,active:k.active!==false,parent_id:k.parent||null};
    if(k.id)ck(await sb.from("kpis").update(row).eq("id",k.id));else ck(await sb.from("kpis").insert(row));
  },
  async deleteKpi(id){ck(await sb.from("kpis").delete().eq("id",id))},
  /* Import: adds new KPIs and updates the ones that already exist for the same person and name. */
  async importKpis(rows){
    const out=rows.map(k=>({owner_id:CFG.users[k.owner].id,name:k.name,description:k.desc||"",tracks_quantity:!!k.quantity,tracks_quality:!!k.quality,tracks_time:!!k.time,weight:k.weight,active:true}));
    for(let i=0;i<out.length;i+=200)ck(await sb.from("kpis").upsert(out.slice(i,i+200),{onConflict:"owner_id,name"}));
    // "Feeds" column: point each KPI at the supervisor KPI it feeds (looked up after the rows exist)
    const feeding=rows.filter(k=>k.feeds);
    if(feeding.length){
      const all=ck(await sb.from("kpis").select("id,owner_id,name")),key=(o,n)=>o+"|"+n.toLowerCase(),byKey=new Map(all.map(x=>[key(x.owner_id,x.name),x.id]));
      for(const k of feeding){
        const id=byKey.get(key(CFG.users[k.owner].id,k.name)),pid=byKey.get(key(CFG.users[k.feeds.owner].id,k.feeds.name));
        if(id&&pid)ck(await sb.from("kpis").update({parent_id:pid}).eq("id",id));
      }
    }
  },
  /* Waiting tasks start when everything they depend on is accepted. */
  async sweepBlocked(){
    let n=0;
    for(const it of db.items){
      if(!it.blocked)continue;
      const t=db.tasks.find(x=>x.id===it.taskId);if(!t)continue;
      if(t.after.length&&!t.after.every(p=>p.done))continue;
      const now=Date.now();
      ck(await sb.from("task_assignments").update({blocked:false,start_at:iso(now),deadline_at:iso(calcDeadline(now,it.amount,it.unit))}).eq("id",it.id));n++;
    }
    return n>0;
  },
  /* Whoever opens the app first each day creates the recurring tasks that are due. */
  async runRecurrences(){
    let made=0;const today=todayStr();
    for(const r of db.recurrences){
      if(!r.active||r.nextOn>today||(r.endsOn&&r.endsOn<today))continue;
      const tpl=db.allTasks.find(x=>x.id===r.templateId);
      if(!tpl||tpl.deletedAt){ck(await sb.from("task_recurrences").update({active:false}).eq("id",r.id));continue}
      let next=r.nextOn,g=0;while(next<=today&&g++<5000)next=addPeriod(next,r.every,r.unit);
      const won=ck(await sb.rpc("claim_recurrence",{p_id:r.id,p_next:next}));
      if(!won)continue;
      const id=newId();
      ck(await sb.from("tasks").insert({id,title:tpl.title,description:tpl.desc,created_by:ME.id,team_id:tpl.teamId||VT,priority:tpl.priority,amount:tpl.amount,unit:tpl.unit,recurrence_id:r.id}));
      await api._assign(id,tpl.items.map(i=>i.assignee),tpl.items[0]?tpl.items[0].qualityOn:false,tpl.amount,tpl.unit,false,Object.fromEntries(tpl.items.map(i=>[i.assignee,i.kpis||[]])));
      made++;
    }
    return made>0;
  },
  async stopRecurrence(id){ck(await sb.from("task_recurrences").update({active:false}).eq("id",id))},
  async changePassword(pw){
    const r=await sb.auth.updateUser({password:pw});if(r.error)throw new Error(r.error.message);
    ck(await sb.rpc("mark_password_changed"));ME.pwChanged=true;
  },
  async saveSetting(key,value){ck(await sb.from("app_settings").upsert({key,value,updated_at:iso(Date.now()),updated_by:ME.id}))},
  async exportAll(){
    const out={exportedAt:new Date().toISOString(),by:ME.username};
    for(const tb of["teams","task_decisions","kpis","assignment_kpis","profiles","tasks","task_assignments","quality_ratings","task_messages","task_extensions","task_deps","task_recurrences","assessments","assessment_ratings","assessment_feedback","app_settings","activity_log"]){
      const r=await sb.from(tb).select("*");out[tb]=r.error?{error:r.error.message}:r.data;
    }
    return out;
  },
  async propose(t){
    ck(await sb.from("tasks").insert({id:newId(),title:t.title,description:t.desc,proposed_by:ME.id,proposal:"pending",amount:t.amount,unit:t.unit,kpi_ids:t.kpiIds||[]}));
  },
  async withdraw(taskId){ck(await sb.from("tasks").delete().eq("id",taskId))},
  async approve(task,f){
    ck(await sb.rpc("decide_task",{p_task:task.id,p_outcome:"approved",p_title:f.title||null,p_desc:f.desc===undefined?null:f.desc,p_priority:f.priority,p_amount:f.amount,p_unit:f.unit,p_reason:""}));
    const after=f.after||[];
    if(after.length)ck(await sb.from("task_deps").insert(after.map(d=>({task_id:task.id,depends_on:d}))));
    const blocked=after.some(d=>{const x=db.allTasks.find(z=>z.id===d);return x&&!(x.items.length&&x.items.every(isAccepted))});
    await api._assign(task.id,f.assignees,f.qualityOn,f.amount,f.unit,blocked,f.kpis);
  },
  async decline(task,reason){ck(await sb.rpc("decide_task",{p_task:task.id,p_outcome:"rejected",p_reason:reason}))},
  async resubmit(task,t){ck(await sb.rpc("resubmit_task",{p_task:task.id,p_title:t.title,p_desc:t.desc,p_amount:t.amount,p_unit:t.unit}))},
  async hideRequest(id){ck(await sb.rpc("hide_request",{p_task:id}))},
  async submit(id,note){ck(await sb.rpc("submit_assignment",{p_assignment:id,p_note:note||""}))},
  async accept(id,res,q,ratings){
    if(q){
      const rows=Object.entries(ratings).map(([criterion,score])=>({assignment_id:id,criterion,score}));
      ck(await sb.from("quality_ratings").upsert(rows,{onConflict:"assignment_id,criterion"}));
    }else ck(await sb.from("quality_ratings").delete().eq("assignment_id",id));
    ck(await sb.from("task_assignments").update({status:res,quality_on:q,reviewed_at:iso(Date.now())}).eq("id",id));
  },
  async reject(it,message,amount,unit){
    const upd={status:"revision",revisions:it.revisions+1,submitted_at:null,submit_note:""};
    if(amount>0)upd.deadline_at=iso(extendedDeadline(it,amount,unit));
    ck(await sb.from("task_assignments").update(upd).eq("id",it.id));
    ck(await sb.from("task_messages").insert({assignment_id:it.id,body:message}));
    if(amount>0)ck(await sb.from("task_extensions").insert({assignment_id:it.id,amount,unit}));
  },
  async extend(it,amount,unit){
    ck(await sb.from("task_assignments").update({deadline_at:iso(extendedDeadline(it,amount,unit))}).eq("id",it.id));
    ck(await sb.from("task_extensions").insert({assignment_id:it.id,amount,unit}));
  },
  async setQuality(id,on){ck(await sb.from("task_assignments").update({quality_on:on}).eq("id",id))},

  /* ----- Monthly assessment ----- */
  async saveSelf(d,submit){
    ck(await sb.rpc("save_self_assessment",{p_employee:CFG.users[d.emp].id,p_month:d.month+"-01",p_emp_code:d.empCode,p_designation:d.designation,p_department:d.department,
      p_scores:d.self,p_b1:d.b[0],p_b2:d.b[1],p_b3:d.b[2],p_submit:!!submit}));
  },
  /* One supervisor column (and Part C fields passed in pc). who = username of the supervisor the column belongs to. */
  async saveSup(d,who,sign,pc){
    const col=d.sups[who]||{scores:{},designation:"",reviewDate:""};
    ck(await sb.rpc("save_sup_assessment",{p_employee:CFG.users[d.emp].id,p_month:d.month+"-01",p_supervisor:CFG.users[who].id,p_scores:col.scores||{},
      p_designation:col.designation||"",p_review_date:sign&&!col.reviewDate?todayStr():(col.reviewDate||null),p_c:pc&&Object.keys(pc).length?pc:null,p_sign:!!sign}));
  },
  async reopen(d,which,who){
    ck(await sb.rpc("reopen_assessment",{p_employee:CFG.users[d.emp].id,p_month:d.month+"-01",p_which:which,p_supervisor:who?CFG.users[who].id:null}));
  },

  /* ----- Administrator ----- */
  async updateTask(id,f){ck(await sb.from("tasks").update(f).eq("id",id))},
  async updateItem(id,f){ck(await sb.from("task_assignments").update(f).eq("id",id))},
  async binTask(id){ck(await sb.rpc("trash_task",{p_task:id}))},
  async restoreTask(id){ck(await sb.rpc("restore_task",{p_task:id}))},
  async purgeTask(id){ck(await sb.from("tasks").delete().eq("id",id))},
  async resetTask(id,restart,amount,unit){
    ck(await sb.rpc("admin_reset_task",{p_task:id,p_new_deadline:restart?iso(calcDeadline(Date.now(),amount,unit)):null}));
  },
  async addAssignee(task,user,qualityOn){await api._assign(task.id,[user],qualityOn,task.amount,task.unit)},
  async removeAssignee(id){ck(await sb.from("task_assignments").delete().eq("id",id))},
  async editResult(it,res,q,ratings){
    if(q){
      const rows=Object.entries(ratings).map(([criterion,score])=>({assignment_id:it.id,criterion,score}));
      ck(await sb.from("quality_ratings").upsert(rows,{onConflict:"assignment_id,criterion"}));
    }else ck(await sb.from("quality_ratings").delete().eq("assignment_id",it.id));
    const upd={status:res,quality_on:q};
    if(res==="completed"||res==="partial"){upd.reviewed_at=iso(Date.now());if(!it.submittedAt)upd.submitted_at=iso(Date.now())}
    ck(await sb.from("task_assignments").update(upd).eq("id",it.id));
  },
  async reopenRequest(id){ck(await sb.rpc("reopen_request",{p_task:id}))},
  async binAssess(id){ck(await sb.from("assessments").update({deleted_at:iso(Date.now()),deleted_by:ME.id}).eq("id",id))},
  async restoreAssess(id){ck(await sb.from("assessments").update({deleted_at:null,deleted_by:null}).eq("id",id))},
  async purgeAssess(id){ck(await sb.from("assessments").delete().eq("id",id))},
  async setPassword(user,pw){ck(await sb.rpc("admin_set_password",{p_user:CFG.users[user].id,p_password:pw}))}
};
function extendedDeadline(t,amount,unit){
  if(unit==="hours")return addWorkHours(t.deadlineAt,amount);
  if(isHourly(t))return addWorkHours(t.deadlineAt,amount*UNIT[unit]/HOUR);
  const days=unit==="days"?amount:unit==="weeks"?amount*WDPW():amount*Math.round(30*WDPW()/7);
  return endOfDay(addWorkDays(t.deadlineAt,Math.max(1,Math.round(days))));
}
/* Calendar date arithmetic for recurring tasks (yyyy-mm-dd strings) */
function addPeriod(ymd,every,unit){
  const [y,m,d]=ymd.split("-").map(Number),dt=new Date(y,m-1,d);
  if(unit==="months")dt.setMonth(dt.getMonth()+every);else dt.setDate(dt.getDate()+every*(unit==="weeks"?7:1));
  return dt.getFullYear()+"-"+String(dt.getMonth()+1).padStart(2,"0")+"-"+String(dt.getDate()).padStart(2,"0");
}
</script>
