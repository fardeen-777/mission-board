(function(){
const P=[
 {id:'u1',username:'odin',full_name:'Odin Zahir',role:'supervisor',is_member:false,designation:'Manager',staff_id:'odin',pw_changed:false,team_id:'t1'},
 {id:'u5',username:'zed',full_name:'Zed Tanvir',role:'supervisor',is_member:false,designation:'Manager',staff_id:'zed',pw_changed:false,team_id:'t1'},
 {id:'u2',username:'tony',full_name:'Tony Fardeen',role:'superadmin',is_member:true,designation:'Manager HRM',staff_id:'tony',pw_changed:false,team_id:'t1'},
 {id:'u3',username:'thor',full_name:'Thor Member',role:'member',is_member:true,designation:'Officer',staff_id:'thor',pw_changed:false,team_id:'t1'},
 {id:'u4',username:'1397/31005',full_name:'Slash Person',role:'member',is_member:true,designation:'Assistant',staff_id:'1397/31005',pw_changed:false,team_id:'t1'},
 {id:'u6',username:'freya',full_name:'Freya',role:'supervisor',is_member:false,designation:'Test supervisor',staff_id:'freya',pw_changed:true,team_id:'t2'},
 {id:'u7',username:'loki',full_name:'Loki',role:'member',is_member:true,designation:'Test member',staff_id:'loki',pw_changed:true,team_id:'t2'},
 {id:'u8',username:'hulk',full_name:'Hulk',role:'member',is_member:true,designation:'Test member',staff_id:'hulk',pw_changed:true,team_id:'t2'}];
const T={kpis:[],assignment_kpis:[],teams:[{id:'t1',name:'HRM'},{id:'t2',name:'Asgard'}],task_decisions:[],profiles:P,tasks:[],task_assignments:[],quality_ratings:[],task_messages:[],task_extensions:[],assessments:[],assessment_ratings:[],activity_log:[],app_settings:[{key:'approval',value:{days:3}},{key:'work',value:{on:true,weekend:[5,6],start:8,end:17,lunchStart:13,lunchHours:1,holidays:[{d:'2026-12-16',n:'Victory Day'}]}},{key:'monthly',value:{enabled:false,tasks:50,soft:50}},{key:'window',value:{enabled:false,open:1,close:7}}],assessment_feedback:[],task_deps:[],task_recurrences:[]};
let me=null,n=0;
const log=window.__log=[];
const meP=()=>P.find(p=>p.id===me);
const admin=()=>meP().role==='superadmin';
const tm=()=>meP().team_id;
const teamOf=id=>(P.find(p=>p.id===id)||{}).team_id;
const taskTeam=id=>(T.tasks.find(x=>x.id===id)||{}).team_id;
const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const isWD=d=>{const w=T.app_settings.find(x=>x.key==='work').value;return !w.weekend.includes(d.getDay())&&!(w.holidays||[]).some(h=>h.d===ymd(d))};
const respondBy=ts=>{const d=new Date(ts);d.setHours(0,0,0,0);let c=0;const a=T.app_settings.find(x=>x.key==='approval');const n=a?a.value.days:3;while(c<n){d.setDate(d.getDate()+1);if(isWD(d))c++}d.setHours(23,59,59,0);return d.toISOString()};
const newRound=r=>{if(T.task_decisions.some(d=>d.task_id===r.id&&!d.outcome))return;const rounds=T.task_decisions.filter(d=>d.task_id===r.id).length;T.task_decisions.push({id:T.task_decisions.length+1,task_id:r.id,team_id:r.team_id,proposer:r.proposed_by,round:rounds+1,submitted_at:new Date().toISOString(),respond_by:respondBy(Date.now()),decided_at:null,decided_by:null,outcome:null,reason:'',changes:null,late:null,by_admin:false})};
const canManage=id=>{const t=T.tasks.find(x=>x.id===id);return !!t&&!t.deleted_at&&(admin()||(sup()&&t.team_id===tm()))};
const sup=()=>['supervisor','superadmin'].includes(meP().role);
const nm=id=>(P.find(p=>p.id===id)||{}).full_name;
const act=(action,summary,o={})=>T.activity_log.push({id:++n,at:new Date().toISOString(),actor_id:me,actor_name:nm(me),action,entity:o.entity||'task',task_id:o.task_id||null,assignment_id:o.assignment_id||null,subject_id:o.subject_id||null,summary,details:null});
const allSigned=aid=>{const as_=T.assessments.find(x=>x.id===aid);const ss=P.filter(p=>p.role==='supervisor'&&as_&&p.team_id===teamOf(as_.employee_id));return ss.length>0&&ss.every(p=>T.assessment_ratings.some(r=>r.assessment_id===aid&&r.supervisor_id===p.id&&r.signed_at))};
const myTasks=()=>new Set(T.task_assignments.filter(a=>a.assignee_id===me).map(a=>a.task_id));
const taskDel=id=>{const t=T.tasks.find(x=>x.id===id);return !t||!!t.deleted_at};
function visible(t,r){ if(!me)return false;
 if(admin()&&t!=='activity_log')return true;
 if(t==='activity_log')return admin();
 if(t==='profiles')return r.team_id===tm();
 if(t==='app_settings'||t==='teams')return true;
 if(t==='task_decisions')return r.proposer===me||(sup()&&r.team_id===tm());
 if(t==='task_recurrences')return sup()&&taskTeam(r.template_task)===tm();
 if(t==='kpis')return r.owner_id===me||(sup()&&teamOf(r.owner_id)===tm());
 if(t==='assignment_kpis'){const k=T.kpis.find(x=>x.id===r.kpi_id);return !!k&&(k.owner_id===me||(sup()&&teamOf(k.owner_id)===tm()))}
 if(t==='task_deps')return !taskDel(r.task_id)&&((sup()&&taskTeam(r.task_id)===tm())||myTasks().has(r.task_id));
 if(t==='assessment_feedback'){const a=T.assessments.find(x=>x.id===r.assessment_id);return !!a&&!a.deleted_at&&((sup()&&teamOf(a.employee_id)===tm())||(a.employee_id===me&&allSigned(a.id)))}
 if(t==='tasks')return (sup()&&r.team_id===tm())||(!r.deleted_at&&(myTasks().has(r.id)||r.proposed_by===me));
 if(t==='task_assignments')return (sup()&&taskTeam(r.task_id)===tm())||(!taskDel(r.task_id)&&r.assignee_id===me);
 if(t==='assessments')return !r.deleted_at&&((sup()&&teamOf(r.employee_id)===tm())||r.employee_id===me);
 if(t==='assessment_ratings'){const a=T.assessments.find(x=>x.id===r.assessment_id);return !!a&&!a.deleted_at&&((sup()&&teamOf(a.employee_id)===tm()&&(r.supervisor_id===me||allSigned(a.id)))||(a.employee_id===me&&allSigned(a.id)))}
 const a=T.task_assignments.find(x=>x.id===r.assignment_id);return !!a&&!taskDel(a.task_id)&&(sup()||a.assignee_id===me)}
function canWrite(t,op,r){ if(admin())return true; if(sup())return !['assessments','assessment_ratings','activity_log','app_settings','assessment_feedback','task_decisions','teams'].includes(t);
 if(t==='tasks')return (op==='insert'&&r.proposed_by===me&&r.proposal==='pending'&&!r.created_by)||(op==='delete'&&r.proposed_by===me&&r.proposal==='pending');
 if(t==='task_decisions'||t==='teams')return false;
 return false}
function builder(t){const st={f:[],op:'select'};
 const b={select(){return b},order(){return b},limit(){return b},eq(c,v){st.f.push(r=>r[c]===v);return b},
 insert(r){st.op='insert';st.p=r;return b},update(o){st.op='update';st.p=o;return b},upsert(r,o){st.op='upsert';st.p=r;st.o=o;return b},delete(){st.op='delete';return b},
 then(res,rej){try{res(exec())}catch(e){rej(e)}}};
 function exec(){log.push([t,st.op,JSON.stringify(st.p||null)]);const tb=T[t];
  if(st.op==='select'){let d=tb.filter(r=>visible(t,r)).map(r=>({...r}));if(t==='activity_log')d.sort((a,b)=>b.id-a.id);return{data:d,error:null}}
  if(st.op==='insert'){const rows=[].concat(st.p).map(r=>({id:'id'+(++n),created_at:new Date().toISOString(),...r}));
   for(const r of rows)if(!canWrite(t,'insert',r))return{data:null,error:{message:'new row violates row-level security policy for table "'+t+'"'}};
   rows.forEach(r=>{
    if(t==='tasks'){Object.assign(r,{description:r.description||'',priority:r.priority||'medium',proposal:r.proposal||'approved',decline_reason:'',deleted_at:null,created_by:r.created_by||null});r.team_id=admin()?(r.team_id||teamOf(r.proposed_by||r.created_by)||tm()):tm();r.proposed=r.proposal==='pending'?{title:r.title,description:r.description,amount:r.amount,unit:r.unit}:null;r.proposer_hidden=false;if(r.proposal==='pending')setTimeout(()=>{},0);act(r.proposal==='pending'?'task_requested':'task_created',(r.proposal==='pending'?'Requested task "':'Created task "')+r.title+'"',{task_id:r.id})}
    if(t==='task_recurrences'){r.active=true;r.ends_on=r.ends_on||null}
    if(t==='task_assignments'){Object.assign(r,{blocked:!!r.blocked,status:'in_progress',submit_note:'',revisions:0,submitted_at:null,reviewed_at:null,orig_deadline_at:r.deadline_at,orig_start_at:r.start_at});act('assigned','Assigned to '+nm(r.assignee_id),{task_id:r.task_id,assignment_id:r.id,subject_id:r.assignee_id})}
   });
   tb.push(...rows);if(t==='tasks')rows.forEach(r=>{if(r.proposal==='pending')newRound(r)});return{data:rows,error:null}}
  if(st.op==='update'){const rows=tb.filter(r=>st.f.every(f=>f(r)));
   for(const r of rows)if(!canWrite(t,'update',r))return{data:null,error:{message:'new row violates row-level security policy'}};
   rows.forEach(r=>{Object.assign(r,st.p);
     if(t==='tasks'&&st.p.deleted_at)act('task_deleted','Moved task "'+r.title+'" to the bin',{task_id:r.id});
     if(t==='tasks'&&st.p.deleted_at===null)act('task_restored','Restored task "'+r.title+'"',{task_id:r.id});
     if(t==='task_assignments'&&st.p.status)act(st.p.status==='completed'?'accepted':'status','Status now '+st.p.status,{task_id:r.task_id,assignment_id:r.id,subject_id:r.assignee_id})});
   return{data:null,error:null}}
  if(st.op==='delete'){const keep=[],gone=[];tb.forEach(r=>(st.f.every(f=>f(r))&&canWrite(t,'delete',r)?gone:keep).push(r));T[t]=keep;
   if(t==='kpis')gone.forEach(g=>{T.assignment_kpis=T.assignment_kpis.filter(a=>a.kpi_id!==g.id)});
   if(t==='tasks')gone.forEach(g=>{T.task_assignments=T.task_assignments.filter(a=>a.task_id!==g.id);T.task_decisions=T.task_decisions.filter(d=>d.task_id!==g.id)});
   if(t==='assessments')gone.forEach(g=>{T.assessment_ratings=T.assessment_ratings.filter(a=>a.assessment_id!==g.id)});
   return{data:null,error:null}}
  if(st.op==='upsert'){const keys=(st.o&&st.o.onConflict||(t==='app_settings'?'key':'assignment_id,criterion')).split(',');
   for(const p of [].concat(st.p)){if(!canWrite(t,'update',p))return{data:null,error:{message:'new row violates row-level security policy for table "'+t+'"'}};const e=tb.find(r=>keys.every(k=>r[k]===p[k]));if(e)Object.assign(e,p);else tb.push({id:'id'+(++n),...p})}
   return{data:null,error:null}}}
 return b}
const okScores=sc=>!Object.entries(sc||{}).some(([k,v])=>!(/^([1-9]|10)$/.test(k))||!Number.isInteger(v)||v<0||v>6);
const E=m=>({error:{message:m}});
const client={auth:{
  async signInWithPassword({email,password}){const u=email.split('@')[0];const p=P.find(x=>x.username.replace(/\//g,'_')===u);if(!p||password!==(p.pw||p.username.replace(/\//g,'_')))return{error:{message:'Invalid login credentials'}};me=p.id;sessionStorage.setItem('fake',me);return{data:{user:{id:me}},error:null}},
  async getSession(){const s=sessionStorage.getItem('fake');if(s){me=s;return{data:{session:{user:{id:s}}}}}return{data:{session:null}}},
  async updateUser({password}){if(!me)return{error:{message:'Not signed in'}};meP().pw=password;return{data:{},error:null}},
  async signOut(){me=null;sessionStorage.removeItem('fake');return{}}},
 from:builder,
 async rpc(fn,a){log.push(['rpc',fn,JSON.stringify(a)]);
  if(fn==='task_team'){const vis=sup()?new Set(T.tasks.filter(t=>admin()||t.team_id===tm()).map(t=>t.id)):myTasks();
   return{data:T.task_assignments.filter(x=>vis.has(x.task_id)&&!taskDel(x.task_id)).map(x=>{const p=P.find(q=>q.id===x.assignee_id);return{task_id:x.task_id,username:p.username,full_name:p.full_name}}),error:null}}
  if(fn==='submit_assignment'){const t=T.task_assignments.find(x=>x.id===a.p_assignment&&x.assignee_id===me&&['in_progress','revision'].includes(x.status));
   if(!t||t.blocked)return E('Task not found, not open for submission, or still waiting for an earlier task');Object.assign(t,{status:'submitted',submitted_at:new Date().toISOString(),submit_note:a.p_note});act('submitted',nm(me)+' submitted',{task_id:t.task_id,assignment_id:t.id,subject_id:me});return{data:null,error:null}}
  if(fn==='save_self_assessment'){
   const emp=a.p_employee||me;if(emp!==me&&!admin())return E('You can only save your own assessment');
   if(!okScores(a.p_scores))return E('Scores must be whole numbers from 0 to 6');
   if(a.p_submit&&Object.keys(a.p_scores).length<10)return E('Rate all 10 criteria before submitting');
   let r=T.assessments.find(x=>x.employee_id===emp&&x.month===a.p_month);
   if(r&&r.emp_signed_at&&!admin())return E('This assessment is already submitted. Ask a supervisor to reopen it.');
   if(!r){r={id:'id'+(++n),employee_id:emp,month:a.p_month,deleted_at:null,emp_signed_at:null};T.assessments.push(r)}
   Object.assign(r,{emp_code:a.p_emp_code,designation:a.p_designation,department:a.p_department,self_scores:a.p_scores,b1:a.p_b1,b2:a.p_b2,b3:a.p_b3});
   if(a.p_submit)r.emp_signed_at=new Date().toISOString();
   return{data:null,error:null}}
  if(fn==='save_sup_assessment'){
   if(!sup())return E('Only supervisors can rate');const s=a.p_supervisor||me;if(s!==me&&!admin())return E('You can only save your own rating');
   if(!okScores(a.p_scores))return E('Scores must be whole numbers from 0 to 6');
   if(a.p_sign&&Object.keys(a.p_scores).length<10)return E('Rate all 10 criteria before finalising');
   let r=T.assessments.find(x=>x.employee_id===a.p_employee&&x.month===a.p_month);
   if(!r){r={id:'id'+(++n),employee_id:a.p_employee,month:a.p_month,self_scores:{},emp_code:'',designation:'',department:'',b1:'',b2:'',b3:'',deleted_at:null,emp_signed_at:null};T.assessments.push(r)}
   let c=T.assessment_ratings.find(x=>x.assessment_id===r.id&&x.supervisor_id===s);
   if(c&&c.signed_at&&!admin())return E('This rating is already finalised. Reopen it first.');
   if(!c){c={id:'id'+(++n),assessment_id:r.id,supervisor_id:s,signed_at:null};T.assessment_ratings.push(c)}
   Object.assign(c,{scores:a.p_scores,designation:a.p_designation,review_date:a.p_review_date});if(a.p_sign)c.signed_at=new Date().toISOString();
   if(a.p_c){let f=T.assessment_feedback.find(x=>x.assessment_id===r.id);if(!f){f={assessment_id:r.id,c1:'',c2:'',c3:'',c4:'',c_by:null};T.assessment_feedback.push(f)}Object.assign(f,a.p_c,{c_by:me})}
   return{data:null,error:null}}
  if(fn==='reopen_assessment'){const r=T.assessments.find(x=>x.employee_id===a.p_employee&&x.month===a.p_month);if(!r)return E('Assessment not found');
   if(a.p_which==='emp')r.emp_signed_at=null;else{const s=a.p_supervisor||me;if(s!==me&&!admin())return E('You can only reopen your own rating');const c=T.assessment_ratings.find(x=>x.assessment_id===r.id&&x.supervisor_id===s);if(c)c.signed_at=null}
   return{data:null,error:null}}
  if(fn==='admin_reset_task'){if(!admin())return E('Superadmin only');const ids=T.task_assignments.filter(x=>x.task_id===a.p_task);
   ids.forEach(x=>{Object.assign(x,{status:'in_progress',submitted_at:null,submit_note:'',revisions:0,reviewed_at:null,deadline_at:a.p_new_deadline||x.orig_deadline_at,start_at:a.p_new_deadline?new Date().toISOString():x.orig_start_at});
    T.quality_ratings=T.quality_ratings.filter(q=>q.assignment_id!==x.id);T.task_messages=T.task_messages.filter(q=>q.assignment_id!==x.id);T.task_extensions=T.task_extensions.filter(q=>q.assignment_id!==x.id)});
   act('task_reset','Reset task to a fresh state',{task_id:a.p_task});return{data:null,error:null}}
  if(fn==='rating_status'){return{data:T.assessment_ratings.filter(r=>{const a=T.assessments.find(x=>x.id===r.assessment_id);return a&&!a.deleted_at&&((sup()&&teamOf(a.employee_id)===tm())||a.employee_id===me)}).map(r=>({assessment_id:r.assessment_id,supervisor_id:r.supervisor_id,has_scores:sup()&&Object.keys(r.scores||{}).length>0,signed_at:r.signed_at}))}}
  if(fn==='task_prereqs'){const vis=sup()?new Set(T.tasks.filter(t=>admin()||t.team_id===tm()).map(t=>t.id)):myTasks();return{data:T.task_deps.filter(d=>vis.has(d.task_id)).map(d=>{const t=T.tasks.find(x=>x.id===d.depends_on),as=T.task_assignments.filter(x=>x.task_id===d.depends_on);return{task_id:d.task_id,depends_on:d.depends_on,title:t.title,done:as.length>0&&as.every(x=>['completed','partial'].includes(x.status))}}),error:null}}
  if(fn==='claim_recurrence'){const r=T.task_recurrences.find(x=>x.id===a.p_id);const today=new Date().toISOString().slice(0,10);if(!r||!r.active||r.next_on>today)return{data:false,error:null};r.next_on=a.p_next;return{data:true,error:null}}
  if(fn==='mark_password_changed'){meP().pw_changed=true;return{data:null,error:null}}
  if(fn==='admin_set_password'){if(!admin())return E('Superadmin only');const p=P.find(x=>x.id===a.p_user);p.pw=a.p_password;p.pw_changed=false;return{data:null,error:null}}
  if(fn==='decide_task'){
   const t=T.tasks.find(x=>x.id===a.p_task);if(!t||t.deleted_at)return E('Request not found');
   if(!canManage(t.id))return E('You cannot decide on this request');
   if(t.proposal!=='pending')return E('This request has already been decided');
   if(a.p_outcome==='rejected'&&!String(a.p_reason||'').trim())return E('Write a reason for the member');
   const d=T.task_decisions.filter(x=>x.task_id===t.id&&!x.outcome).pop();let ch={};
   if(a.p_outcome==='approved'){const nt=(a.p_title||'').trim()||t.title,nd=a.p_desc==null?t.description:a.p_desc,na=a.p_amount==null?t.amount:a.p_amount,nu=a.p_unit||t.unit;
    if(nt!==t.title)ch.title={from:t.title,to:nt};if(nd!==t.description)ch.description={from:t.description,to:nd};if(na!==t.amount)ch.amount={from:t.amount,to:na};if(nu!==t.unit)ch.unit={from:t.unit,to:nu};
    Object.assign(t,{title:nt,description:nd,priority:a.p_priority||t.priority,amount:na,unit:nu,proposal:'approved',created_by:me,decline_reason:''});act('request_approved','Approved request "'+t.title+'"',{task_id:t.id})}
   else{Object.assign(t,{proposal:'declined',decline_reason:String(a.p_reason).trim()});act('request_declined','Declined request "'+t.title+'": '+t.decline_reason,{task_id:t.id})}
   if(d)Object.assign(d,{decided_at:new Date().toISOString(),decided_by:me,outcome:a.p_outcome,reason:a.p_outcome==='rejected'?String(a.p_reason).trim():'',changes:Object.keys(ch).length?ch:null,late:Date.now()>Date.parse(d.respond_by),by_admin:admin()});
   return{data:null,error:null}}
  if(fn==='resubmit_task'){const t=T.tasks.find(x=>x.id===a.p_task);
   if(!t||t.deleted_at||t.proposed_by!==me||t.proposal!=='declined')return E('This request cannot be sent again');
   if(!String(a.p_title||'').trim())return E('Enter a title');
   Object.assign(t,{title:a.p_title.trim(),description:a.p_desc||'',amount:a.p_amount,unit:a.p_unit,proposal:'pending',decline_reason:'',proposed:{title:a.p_title.trim(),description:a.p_desc||'',amount:a.p_amount,unit:a.p_unit},proposer_hidden:false});newRound(t);return{data:null,error:null}}
  if(fn==='reopen_request'){const t=T.tasks.find(x=>x.id===a.p_task);if(!canManage(a.p_task))return E('You cannot reopen this request');if(!t||t.proposal!=='declined')return E('Request not found or not rejected');
   Object.assign(t,{proposal:'pending',decline_reason:''});newRound(t);return{data:null,error:null}}
  if(fn==='hide_request'){const t=T.tasks.find(x=>x.id===a.p_task);if(!t||t.proposed_by!==me||t.proposal!=='declined')return E('Request not found');t.proposer_hidden=true;return{data:null,error:null}}
  if(fn==='trash_task'){const t=T.tasks.find(x=>x.id===a.p_task);if(!canManage(a.p_task))return E('You cannot delete this task');
   if(t.proposal==='approved'&&!admin())return E('Only the superadmin can delete an approved task');
   t.deleted_at=new Date().toISOString();t.deleted_by=me;act('task_deleted','Moved task "'+t.title+'" to the bin',{task_id:t.id});
   T.task_decisions.filter(d=>d.task_id===t.id&&!d.outcome).forEach(d=>Object.assign(d,{decided_at:new Date().toISOString(),decided_by:me,outcome:'deleted',late:Date.now()>Date.parse(d.respond_by),by_admin:admin()}));return{data:null,error:null}}
  if(fn==='restore_task'){const t=T.tasks.find(x=>x.id===a.p_task);if(!t||!t.deleted_at)return E('Task not found in the deleted list');
   if(!(admin()||(sup()&&t.team_id===tm())))return E('You cannot restore this task');
   t.deleted_at=null;t.deleted_by=null;act('task_restored','Restored task "'+t.title+'"',{task_id:t.id});if(t.proposal==='pending')newRound(t);return{data:null,error:null}}
  return E('unknown rpc '+fn)}};
window.__T=T;window.supabase={createClient:()=>client};
})();
