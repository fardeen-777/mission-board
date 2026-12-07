<script>
/* ===== Monthly soft assessment: rubric (HRM maintains the wording here) and scoring ===== */
const ASM={
 scale:[
  [6,"Exemplary","Consistently outstanding; could be used as a model for others. Reserve for clear evidence, not the default for 'no problems'."],
  [5,"Strong","Fully meets expectations; at most a minor slip; no supervisor intervention needed."],
  [4,"Good","Meets most expectations; small gaps that do not affect the outcome; light guidance needed."],
  [3,"Needs support","Acceptable only after supervisor correction or regular guidance."],
  [2,"Below expectations","Several shortfalls; supervisor had to step in or redo parts of the work."],
  [1,"Unacceptable","Unreliable or unusable; work had to be redone or reassigned to someone else."],
  [0,"Not demonstrated","No evidence this month (e.g. on leave, no relevant work)."]],
 /* d lists the descriptor for scores 6,5,4,3,2,1,0 in that order, so the index is 6 - score */
 criteria:[
  {n:"Job Knowledge",look:"Knows the policies, procedures, systems and tools of the role and applies them correctly.",d:[
   "Expert knowledge of policies, procedures and tools; colleagues come to them for guidance.",
   "Full knowledge of all duties and relevant policies; applies them correctly without checking back.",
   "Good knowledge of most duties; occasional gaps on less frequent tasks, resolved with light guidance.",
   "Basic knowledge of routine duties; needs regular guidance on policies, procedures or tools.",
   "Clear gaps in job knowledge; errors arise from not knowing the procedure.",
   "Lacks the knowledge needed for core duties; cannot work without close instruction.","No basis to rate this month."]},
  {n:"Task Understanding",look:"Grasps what each assignment requires (purpose, scope, format, deadline) and asks the right questions before starting.",d:[
   "Grasps the purpose behind every task first time; anticipates what is needed beyond the brief.",
   "Understands instructions correctly first time; clarifies only genuinely unclear points.",
   "Usually understands tasks correctly; occasionally needs one clarification or a small change of direction.",
   "Often needs instructions repeated; output sometimes misses part of what was asked.",
   "Frequently misreads tasks; work had to be redirected or redone because the requirement was misunderstood.",
   "Rarely understands what is required even after explanation; output does not match the task.","No basis to rate this month."]},
  {n:"Quality of Work",look:"Accuracy, completeness and presentation; work is usable without rework.",d:[
   "Complete, accurate and well presented; work could serve as a template for others.",
   "Complete and accurate; at most one cosmetic slip; no rework needed.",
   "Sound work with small errors that do not change any figure or conclusion; one light correction.",
   "Usable only after supervisor correction; a material error or substantive rework.",
   "Several errors or incomplete work; supervisor had to redo parts.",
   "Work unusable or wrong; had to be redone by someone else.","No work submitted to judge."]},
  {n:"Productivity (Volume of Work)",look:"Handles the assigned workload; amount of output compared with what is expected.",d:[
   "Completes the full workload and takes on extra assignments without loss of quality.",
   "Completes the full assigned workload throughout the month.",
   "Completes most of the workload; a small backlog that is cleared quickly.",
   "Completes routine work but regularly leaves part of the workload pending.",
   "Output well below expectations; a significant backlog builds up.",
   "Very little output; workload had to be reassigned to others.","No basis to rate this month."]},
  {n:"Timeliness",look:"Meets deadlines and reporting dates; informs in advance when a delay cannot be avoided.",d:[
   "Meets every deadline, often early, without compromising quality; flags risks well ahead.",
   "Met all deadlines this month.",
   "Met nearly all deadlines; any delay was short and communicated in advance.",
   "Missed some deadlines; delays were not always communicated in advance.",
   "Frequently late; supervisor had to chase for submissions.",
   "Deadlines routinely missed, affecting others' work or reporting.","No basis to rate this month."]},
  {n:"Efficiency (Time & Resources)",look:"Gets work done with minimum wasted time, effort and cost; uses tools (Excel, software, systems) well.",d:[
   "Finds faster or simpler ways of working (templates, formulas, automation) that others adopt.",
   "Works efficiently; uses time, tools and resources well with no avoidable waste.",
   "Generally efficient; some time lost on avoidable steps or rework.",
   "Takes noticeably longer than needed; uses tools only at a basic level.",
   "Considerable time wasted through disorganisation, repeated work or poor use of tools.",
   "Highly inefficient; tasks take far more time and resources than they should.","No basis to rate this month."]},
  {n:"Planning & Prioritisation",look:"Plans own work, sets the right priorities and handles several tasks at once.",d:[
   "Plans the month ahead; balances competing tasks smoothly and helps the team plan.",
   "Plans own work well; sets the right priorities and handles several tasks at once.",
   "Plans most work; occasionally needs help to re-order priorities.",
   "Works task by task; needs the supervisor to set priorities.",
   "Poor planning causes clashes, last-minute rushes or dropped tasks.",
   "No visible planning; work is disorganised.","No basis to rate this month."]},
  {n:"Problem Solving & Judgement",look:"Identifies issues, finds workable solutions, decides soundly within own authority and escalates when needed.",d:[
   "Spots problems early and solves them; proposes changes that stop them recurring.",
   "Resolves routine problems independently; sound decisions; escalates at the right time.",
   "Solves most problems; brings unfamiliar issues to the supervisor with a suggested solution.",
   "Identifies problems but usually needs the supervisor to find the solution.",
   "Brings problems without analysis, or makes decisions that have to be reversed.",
   "Does not recognise or avoids problems; poor judgement creates new issues.","No basis to rate this month."]},
  {n:"Initiative & Ownership",look:"Takes responsibility for own work, follows through without reminders, learns and improves.",d:[
   "Full ownership; volunteers for extra responsibility and drives improvements unprompted.",
   "Owns own work; follows through without reminders; admits and fixes own mistakes.",
   "Reliable on assigned work; takes initiative occasionally.",
   "Does what is assigned but needs reminders to follow through.",
   "Needs frequent follow-up; waits for instructions or shifts responsibility.",
   "Does not take responsibility for own work.","No basis to rate this month."]},
  {n:"Communication & Teamwork",look:"Keeps the supervisor informed, communicates clearly (written and verbal) and cooperates with colleagues.",d:[
   "Communicates clearly and proactively at all times; builds strong cooperation across teams.",
   "Keeps the supervisor informed; clear written and verbal communication; works well with colleagues.",
   "Communicates adequately; occasional gaps in updates; cooperative.",
   "Updates only when asked; messages sometimes unclear; cooperation is uneven.",
   "Frequent misunderstandings or missing updates; friction with colleagues.",
   "Communication breakdowns affect the work; does not cooperate.","No basis to rate this month."]}
 ],
 /* Same cut-offs as the HO appraisal redesign proposal. A proposal, not approved policy. */
 bands:[[0,"Unsatisfactory"],[2.5,"Needs improvement"],[3.5,"Good"],[4.5,"Very good"],[5.5,"Outstanding"]],
 sources:[
  "Quality, Productivity (quantity), Timeliness and Efficiency follow the US Office of Personnel Management's general measures of performance: quality, quantity, timeliness and cost-effectiveness.",
  "Job Knowledge, Quality of Work, Productivity, Initiative, Planning & Organisation, Communication and Teamwork are the most common factors on published staff appraisal forms.",
  "Task Understanding was added at HRM's request to judge whether the employee grasps assignments correctly first time.",
  "Each score is anchored to observable behaviour (Behaviourally Anchored Rating Scale approach), so the same score means the same thing for every supervisor."],
 partB:[["B1. Work done this month","Main tasks completed and results. Use Enter for a new line; one point per line."],
        ["B2. Problems or difficulties faced","Where you got stuck, what slowed you down, and why."],
        ["B3. Support needed from the supervisor","Issues you want the supervisor to solve, decide or arrange (resources, approvals, training, clarity)."]],
 partC:[["C1. Observations on the month","What you saw of the employee's work and conduct this month, with examples."],
        ["C2. Feedback on quality of work","Accuracy, completeness and presentation of the work; refer to specific deliverables."],
        ["C3. Areas of improvement","What should change next month, and how (one point per line)."],
        ["C4. Strengths","Where the employee is doing well and should continue."]]
};
const asmLabel=s=>ASM.scale.find(x=>x[0]===s)[1];
const asmComment=(k,s)=>(s===undefined||s===null)?"":asmLabel(s)+": "+ASM.criteria[k-1].d[6-s];
function asmSummary(sc){
  const v=[1,2,3,4,5,6,7,8,9,10].map(k=>sc[k]).filter(x=>typeof x==="number");
  if(!v.length)return{count:0,total:null,avg:null,pct:null,band:""};
  const total=v.reduce((a,b)=>a+b,0),avg=total/v.length;
  let band="Incomplete: rate all 10";
  if(v.length===10){band=ASM.bands[0][1];for(const[m,l]of ASM.bands)if(avg>=m)band=l}
  return{count:v.length,total,avg,pct:avg/6,band};
}
/* Positive gaps only: self score above the supervisor's score by 2 or more */
const asmGap=(self,sup,k)=>(typeof self[k]==="number"&&typeof sup[k]==="number")?self[k]-sup[k]:null;
const asmDiscuss=(self,sup)=>[1,2,3,4,5,6,7,8,9,10].filter(k=>{const g=asmGap(self,sup,k);return g!==null&&g>=2}).length;
</script>
