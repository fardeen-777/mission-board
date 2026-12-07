(function(){
const P=[
 {id:'u1',username:'odin',full_name:'Odin Zahir',role:'supervisor',is_member:false,designation:'Manager',staff_id:'odin',pw_changed:false},
 {id:'u5',username:'zed',full_name:'Zed Tanvir',role:'supervisor',is_member:false,designation:'Manager',staff_id:'zed',pw_changed:false},
 {id:'u2',username:'tony',full_name:'Tony Fardeen',role:'superadmin',is_member:true,designation:'Manager HRM',staff_id:'tony',pw_changed:false},
 {id:'u3',username:'thor',full_name:'Thor Member',role:'member',is_member:true,designation:'Officer',staff_id:'thor',pw_changed:false},
 {id:'u4',username:'1397/31005',full_name:'Slash Person',role:'member',is_member:true,designation:'Assistant',staff_id:'1397/31005',pw_changed:false}];
const T={profiles:P,tasks:[],task_assignments:[],quality_ratings:[],task_messages:[],task_extensions:[],assessments:[],assessment_ratings:[],activity_log:[],app_settings:[{key:'work',value:{on:true,weekend:[5,6],start:8,end:17,lunchStart:13,lunchHours:1,holidays:[{d:'2026-12-16',n:'Victory Day'}]}},{key:'monthly',value:{enabled:false,tasks:50,soft:50}},{key:'window',value:{enabled:false,open:1,close:7}}],assessment_feedback:[],task_deps:[],task_recurrences:[]};
let me=null,n=0;
const log=window.__log=[];
const meP=()=>P.find(p=>p.id===me);
const admin=()=>meP().role==='superadmin';
const sup=()=>['supervisor','superadmin'].includes(meP().role);
const nm=id=>(P.find(p=>p.id===id)||{}).full_name;
const act=(action,summary,o={})=>T.activity_log.push({id:++n,at:new Date().toISOString(),actor_id:me,actor_name:nm(me),action,entity:o.entity||'task',task_id:o.task_id||null,assignment_id:o.assignment_id||null,subject_id:o.subject_id||null,summary,details:null});
const allSigned=aid=>{const ss=P.filter(p=>p.role==='supervisor');return ss.length>0&&ss.every(p=>T.assessment_ratings.some(r=>r.assessment_id===aid&&r.supervisor_id===p.id&&r.signed_at))};
const myTasks=()=>new Set(T.task_assignments.filter(a=>a.assignee_id===me).map(a=>a.task_id));
const taskDel=id=>{const t=T.tasks.find(x=>x.id===id);return !t||!!t.deleted_at};
function visible(t,r){ if(!me)return false;
 if(admin()&&t!=='activity_log')return true;
 if(t==='activity_log')return admin();
 if(t==='profiles'||t==='app_settings')return true;
 if(t==='task_recurrences')return sup();
 if(t==='task_deps')return !taskDel(r.task_id)&&(sup()||myTasks().has(r.task_id));
 if(t==='assessment_feedback'){const a=T.assessments.find(x=>x.id===r.assessment_id);return !!a&&!a.deleted_at&&(sup()||(a.employee_id===me&&allSigned(a.id)))}
 if(t==='tasks')return !r.deleted_at&&(sup()||myTasks().has(r.id)||r.proposed_by===me);
 if(t==='task_assignments')return !taskDel(r.task_id)&&(sup()||r.assignee_id===me);
 if(t==='assessments')return !r.deleted_at&&(sup()||r.employee_id===me);
 if(t==='assessment_ratings'){const a=T.assessments.find(x=>x.id===r.assessment_id);return !!a&&!a.deleted_at&&((sup()&&(r.supervisor_id===me||allSigned(a.id)))||(a.employee_id===me&&allSigned(a.id)))}
 const a=T.task_assignments.find(x=>x.id===r.assignment_id);return !!a&&!taskDel(a.task_id)&&(sup()||a.assignee_id===me)}
function canWrite(t,op,r){ if(admin())return true; if(sup())return !['assessments','assessment_ratings','activity_log','app_settings','assessment_feedback'].includes(t);
 if(t==='tasks')return (op==='insert'&&r.proposed_by===me&&r.proposal==='pending'&&!r.created_by)||(op==='delete'&&r.proposed_by===me&&r.proposal==='pending');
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
    if(t==='tasks'){Object.assign(r,{description:r.description||'',priority:r.priority||'medium',proposal:r.proposal||'approved',decline_reason:'',deleted_at:null,created_by:r.created_by||null});act(r.proposal==='pending'?'task_requested':'task_created',(r.proposal==='pending'?'Requested task "':'Created task "')+r.title+'"',{task_id:r.id})}
    if(t==='task_recurrences'){r.active=true;r.ends_on=r.ends_on||null}
    if(t==='task_assignments'){Object.assign(r,{blocked:!!r.blocked,status:'in_progress',submit_note:'',revisions:0,submitted_at:null,reviewed_at:null,orig_deadline_at:r.deadline_at,orig_start_at:r.start_at});act('assigned','Assigned to '+nm(r.assignee_id),{task_id:r.task_id,assignment_id:r.id,subject_id:r.assignee_id})}
   });
   tb.push(...rows);return{data:rows,error:null}}
  if(st.op==='update'){const rows=tb.filter(r=>st.f.every(f=>f(r)));
   for(const r of rows)if(!canWrite(t,'update',r))return{data:null,error:{message:'new row violates row-level security policy'}};
   rows.forEach(r=>{Object.assign(r,st.p);
     if(t==='tasks'&&st.p.deleted_at)act('task_deleted','Moved task "'+r.title+'" to the bin',{task_id:r.id});
     if(t==='tasks'&&st.p.deleted_at===null)act('task_restored','Restored task "'+r.title+'"',{task_id:r.id});
     if(t==='task_assignments'&&st.p.status)act(st.p.status==='completed'?'accepted':'status','Status now '+st.p.status,{task_id:r.task_id,assignment_id:r.id,subject_id:r.assignee_id})});
   return{data:null,error:null}}
  if(st.op==='delete'){const keep=[],gone=[];tb.forEach(r=>(st.f.every(f=>f(r))&&canWrite(t,'delete',r)?gone:keep).push(r));T[t]=keep;
   if(t==='tasks')gone.forEach(g=>{T.task_assignments=T.task_assignments.filter(a=>a.task_id!==g.id)});
   if(t==='assessments')gone.forEach(g=>{T.assessment_ratings=T.assessment_ratings.filter(a=>a.assessment_id!==g.id)});
   return{data:null,error:null}}
  if(st.op==='upsert'){const keys=(st.o&&st.o.onConflict||(t==='app_settings'?'key':'assignment_id,criterion')).split(',');
   for(const p of [].concat(st.p)){if(!canWrite(t,'update',p))return{data:null,error:{message:'new row violates row-level security policy for table "'+t+'"'}};const e=tb.find(r=>keys.every(k=>r[k]===p[k]));if(e)Object.assign(e,p);else tb.push({...p})}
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
  if(fn==='task_team'){const vis=sup()?new Set(T.tasks.map(t=>t.id)):myTasks();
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
  if(fn==='rating_status'){return{data:T.assessment_ratings.filter(r=>{const a=T.assessments.find(x=>x.id===r.assessment_id);return a&&!a.deleted_at&&(sup()||a.employee_id===me)}).map(r=>({assessment_id:r.assessment_id,supervisor_id:r.supervisor_id,has_scores:sup()&&Object.keys(r.scores||{}).length>0,signed_at:r.signed_at}))}}
  if(fn==='task_prereqs'){const vis=sup()?new Set(T.tasks.map(t=>t.id)):myTasks();return{data:T.task_deps.filter(d=>vis.has(d.task_id)).map(d=>{const t=T.tasks.find(x=>x.id===d.depends_on),as=T.task_assignments.filter(x=>x.task_id===d.depends_on);return{task_id:d.task_id,depends_on:d.depends_on,title:t.title,done:as.length>0&&as.every(x=>['completed','partial'].includes(x.status))}}),error:null}}
  if(fn==='claim_recurrence'){const r=T.task_recurrences.find(x=>x.id===a.p_id);const today=new Date().toISOString().slice(0,10);if(!r||!r.active||r.next_on>today)return{data:false,error:null};r.next_on=a.p_next;return{data:true,error:null}}
  if(fn==='mark_password_changed'){meP().pw_changed=true;return{data:null,error:null}}
  if(fn==='admin_set_password'){if(!admin())return E('Superadmin only');const p=P.find(x=>x.id===a.p_user);p.pw=a.p_password;p.pw_changed=false;return{data:null,error:null}}
  return E('unknown rpc '+fn)}};
window.__T=T;window.supabase={createClient:()=>client};
})();
