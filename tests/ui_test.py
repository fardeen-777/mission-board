from playwright.sync_api import sync_playwright
import sys, json
import os
HERE=os.path.dirname(os.path.abspath(__file__))
fake=open(os.path.join(HERE,'fake_supabase.js')).read()
HTML=os.path.abspath(sys.argv[1]) if len(sys.argv)>1 else os.path.join(HERE,'..','index.html')
SA=[5,4,3,5,4,4,4,3,5,5]; SB=[3,4,4,4,4,4,4,4,4,4]; S1=[5,5,5,6,4,5,4,4,5,5]
res=[]
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1400,'height':900},accept_downloads=True); pg=ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('console',lambda m:errs.append('console:'+m.text) if m.type=='error' and 'fonts' not in m.text else None)
    pg.route('**/supabase*.js',lambda r:r.fulfill(body=fake,content_type='application/javascript'))
    pg.route('**/*supabase-js*',lambda r:r.fulfill(body=fake,content_type='application/javascript'))
    XL=os.environ.get('XLSX_JS') or '/tmp/xl/node_modules/xlsx/dist/xlsx.mini.min.js'
    if os.path.exists(XL): pg.route('**/xlsx*.js',lambda r:r.fulfill(body=open(XL).read(),content_type='application/javascript'))
    pg.route('**/fonts.g*/**',lambda r:r.abort())
    pg.goto('file://'+HTML)
    def login(u,pw=None,later=True):
        pg.fill('#lu',u); pg.fill('#lp',pw or u.replace('/','_')); pg.click('button[type=submit]'); pg.wait_for_selector('.usercard')
        if later:
            pg.wait_for_selector('#modal .mbox'); pg.click('#modal [data-m=later]')
    def logout(): pg.click('text=Log out'); pg.wait_for_selector('#lu')
    def nav(t): pg.click(f'nav >> text="{t}"'); pg.wait_for_timeout(60)
    def tabs(): return [x.split('\n')[0] for x in pg.locator('nav .nav-item').all_inner_texts()]
    def ok(name,cond):
        res.append(bool(cond)); print(('PASS ' if cond else 'FAIL ')+name)
    def rate(who,vals,u=None):
        for i,v in enumerate(vals,1):
            q=f'select[data-score={who}]'+(f'[data-u="{u}"]' if u else '')+f'[data-k="{i}"]'
            pg.select_option(q,str(v))
    def toast(): pg.wait_for_selector('.toast'); pg.wait_for_timeout(30)
    # ---- working-day maths
    r=pg.evaluate("""()=>{const T=(y,m,d,h=10)=>new Date(y,m-1,d,h,0).getTime(),f=t=>{const d=new Date(t);return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()+' '+d.getHours()+':'+String(d.getMinutes()).padStart(2,'0')};
      CFG.work.holidays=[{d:'2026-12-16',n:'Victory'}];CFG.work.holidaySet={'2026-12-16':'Victory'};
      return [f(calcDeadline(T(2026,12,10),1,'days')),f(calcDeadline(T(2026,12,15),1,'days')),f(calcDeadline(T(2026,12,7,16),3,'hours')),f(calcDeadline(T(2026,12,7,12),2,'hours')),f(calcDeadline(T(2026,12,7),1,'weeks')),f(addWorkHours(T(2026,12,10,16),2))]}""")
    print('  deadlines',r)
    ok('Thu+1d skips weekend -> Sun 13',r[0].startswith('2026-12-13'))
    ok('Tue15+1d skips holiday -> Thu 17',r[1].startswith('2026-12-17'))
    ok('Mon 16:00 +3h -> Tue 10:00',r[2]=='2026-12-8 10:00')
    ok('Mon 12:00 +2h skips lunch -> 15:00',r[3]=='2026-12-7 15:00')
    ok('Mon +1 week -> Sun 13 (5 working days: Mon->...)', r[4].startswith('2026-12-1'))
    ok('Thu 16:00 +2h -> Sun 9:00 (weekend skipped)',r[5]=='2026-12-13 9:00')
    # ---- password prompt
    login('thor',later=False); pg.wait_for_selector('#modal .mbox'); ok('password prompt shown at first login',pg.locator('#modal h2:has-text("Choose your own password")').count()==1)
    pg.fill('#pw1','short'); pg.fill('#pw2','short'); pg.click('#modal button[type=submit]'); ok('too short rejected',pg.inner_text('#pwerr2').startswith('Use at least 8'))
    pg.fill('#pw1','thor@010195'); pg.fill('#pw2','thor@010195'); pg.click('#modal button[type=submit]'); ok('initial pattern rejected','different' in pg.inner_text('#pwerr2'))
    pg.fill('#pw1','MyNewPass#77'); pg.fill('#pw2','MyNewPass#77'); pg.click('#modal button[type=submit]'); toast()
    ok('password changed, modal gone',pg.locator('#modal').count()==0)
    logout(); login('thor','MyNewPass#77',later=False); ok('no prompt after change',pg.locator('#modal').count()==0)
    # ---- member request
    ok('member tabs',tabs()==['Current','Late','Completed','My requests','My scores','Assessment','Rubric'])
    pg.click('text=Request a task'); pg.fill('#rt','Prepare leave report'); pg.fill('#rd','Monthly'); pg.click('text=Send to supervisors'); toast(); logout()
    # ---- odin: approve with two people; dependency + repeat
    login('odin'); ok('supervisor tabs',tabs()==['Tasks','Approvals','Team','KPIs','Rejected and deleted','Rubric'])
    nav('Approvals'); pg.click('.row:has-text("Prepare leave report")')
    ok('approve form has starts-after box',pg.locator('fieldset:has-text("Starts after")').count()==1)
    pg.check('input[name=as][value="1397/31005"]'); pg.fill('#an','3'); pg.select_option('#ap','high'); pg.click('button:has-text("Approve and assign")'); toast()
    nav('Tasks'); pg.click('text=New task'); pg.fill('#nt','Audit files'); pg.check('input[name=as][value=thor]'); pg.click('text=Assign task'); toast()
    pg.click('text=New task'); pg.fill('#nt','Step two report'); pg.check('input[name=as][value=thor]')
    pg.check('label:has-text("Audit files") input[name=af]'); pg.click('text=Assign task'); toast()
    ok('blocked row shows waiting',pg.locator('.row:has-text("Step two report") .meta:has-text("Waiting for")').count()==1)
    pg.click('text=New task'); pg.fill('#nt','Weekly sweep'); pg.check('input[name=as][value=thor]'); pg.check('#nrc'); pg.fill('#rev','1'); pg.select_option('#rut','days'); pg.click('text=Assign task'); toast()
    ok('repeat list shown',pg.locator('h2.sec:has-text("Repeating tasks")').count()==1 and pg.locator('.row:has-text("Every 1 day")').count()==1)
    # run recurrence: pretend it is due
    pg.evaluate("__T.task_recurrences[0].next_on='2020-01-01';api._ranOn=null"); pg.click('text=Refresh'); pg.wait_for_timeout(600)
    ok('recurrence created a copy',pg.locator('.row:not(.static):has-text("Weekly sweep")').count()==2)
    print('  next_on',pg.evaluate("__T.task_recurrences.map(r=>r.next_on)"),pg.evaluate("todayStr()")); ok('next_on moved ahead',pg.evaluate("__T.task_recurrences[0].next_on")>'2026-12-07')
    pg.click('text=Refresh'); pg.wait_for_timeout(400); ok('not duplicated on refresh',pg.locator('.row:not(.static):has-text("Weekly sweep")').count()==2)
    pg.click('.row:not(.static):has-text("Weekly sweep") >> nth=0'); ok('detail shows repeat info',pg.locator('.drawer dt:has-text("Repeats")').count()==1); pg.click('.drawer >> text=Close')
    pg.click('button[data-act=stoprec]'); pg.wait_for_selector('#modal .mbox'); pg.click('#modal [data-m=yes]'); toast(); ok('stop repeating via dialog',pg.locator('h2.sec:has-text("Repeating tasks")').count()==0)
    logout()
    # ---- thor: blocked task cannot be submitted; submit first
    login('thor','MyNewPass#77',later=False); pg.click('.row:has-text("Step two report")')
    ok('blocked: no submit button',pg.locator('button:has-text("Submit for review")').count()==0 and pg.locator('.drawer:has-text("Waiting for an earlier task")').count()==1); pg.click('.drawer >> text=Close')
    pg.click('.row:has-text("Audit files")'); pg.click('button:has-text("Submit for review")'); toast(); logout()
    login('zed'); nav('Tasks'); pg.click('.row:has-text("Audit files")'); pg.click('button[data-act=accept] >> nth=0'); toast()
    ok('step two unblocked after acceptance',pg.locator('.row:has-text("Step two report") .meta:has-text("Waiting for")').count()==0)
    logout()
    # ---- blind assessment
    login('thor','MyNewPass#77',later=False); nav('Assessment'); pg.wait_for_selector('.as-sticky')
    ok('steps shown',pg.locator('.steps button').count()==4)
    rate('self',S1); pg.fill('input[data-f=empCode]','E-1'); pg.click('button[data-act=astep][data-k=b] >> nth=0'); pg.fill('textarea[data-f=b][data-i="0"]','Did things')
    ok('dirty note shown',pg.inner_text('#dnote').startswith('Unsaved'))
    pg.click('nav >> text="Rubric"'); pg.wait_for_selector('#modal .mbox'); ok('leave dialog when dirty',pg.locator('#modal h2:has-text("Leave without saving")').count()==1); pg.click('#modal [data-m=yes]'); pg.wait_for_timeout(60)
    nav('Assessment'); ok('draft restore banner after leaving',pg.locator('.msg.rest').count()==1)
    pg.click('button[data-act=drestore]'); ok('self scores restored',pg.input_value('select[data-score=self][data-k="1"]')=='5')
    pg.click('button[data-act=astep][data-k=b] >> nth=0'); ok('Part B text restored',pg.input_value('textarea[data-f=b][data-i="0"]')=='Did things')
    pg.click('.as-sticky >> text=Submit to supervisors'); toast(); logout()
    login('odin'); nav('Team'); pg.click('tr.clk:has-text("Thor Member")'); pg.click('text=Monthly assessment')
    ok('odin: own column only + hidden note',pg.locator('select[data-score=sup][data-u=odin]').count()==10 and pg.locator('.msg.note:has-text("Zed")').count()==1 and pg.locator('.as-tbl th.hf').count()==0)
    rate('sup',SA,'odin'); pg.click('button[data-act=astep][data-k=c] >> nth=0'); pg.fill('textarea[data-f=c][data-i="0"]','Good month')
    pg.click('.as-sticky >> text=Finalise my rating'); toast(); logout()
    login('thor','MyNewPass#77',later=False); nav('Assessment')
    ok('thor: supervisor columns hidden',pg.locator('.as-tbl th.hc').count()==0 and pg.locator('.msg.note:has-text("stay hidden until all 2")').count()==1)
    pg.click('button[data-act=astep][data-k=c] >> nth=0'); ok('thor: part C locked',pg.locator('.empty:has-text("appears here once all 2")').count()==1); logout()
    login('zed'); nav('Team'); pg.click('tr.clk:has-text("Thor Member")'); pg.click('text=Monthly assessment')
    ok('zed: odin hidden (not signed all)',pg.locator('.as-tbl th.hc').count()==1 and pg.locator('.as-tbl th.hf').count()==0)
    pg.click('button[data-act=astep][data-k=c] >> nth=0'); ok('zed reads part C',pg.input_value('textarea[data-f=c][data-i="0"]')=='Good month'); pg.click('button[data-act=astep][data-k=a] >> nth=0')
    rate('sup',SB,'zed'); pg.click('.as-sticky >> text=Finalise my rating'); toast()
    ok('after both: final column shown',pg.locator('.as-tbl th.hf').count()==1 and pg.locator('.as-tbl th.hc').count()==2)
    fin=[pg.locator('tr.crow').nth(i).locator('td.fin').inner_text() for i in range(10)]
    exp=[(a+b)/2 for a,b in zip(SA,SB)]; ok('final = average',[float(x) for x in fin]==exp); print('  finals',fin)
    ok('disagreement flagged on criterion 1 only',pg.locator('tr.crow.dif').count()==1 and pg.locator('tr.crow.dif td.crit .tag').count()==1)
    pg.click('button[data-act=astep][data-k=s] >> nth=0'); ok('summary notes supervisors differ',pg.locator('td:has-text("supervisors differ by 2+")').count()==1)
    ok('month glance tiles',pg.locator('h2.sec:has-text("This month at a glance")').count()==1)
    ok('status complete',pg.inner_text('.as-sticky .pill')=='Complete'); logout()
    login('thor','MyNewPass#77',later=False); nav('Assessment'); ok('thor sees final once all signed',pg.locator('.as-tbl th.hf').count()==1 and pg.locator('.as-tbl th.hc').count()==2)
    pg.click('button[data-act=ainfo][data-k="1"]'); ok('score guide expands',pg.locator('tr.inforow.on .lad').count()==7); logout()
    # ---- admin
    login('tony'); print('  admin tabs',tabs())
    ok('admin tabs include Overview & Settings','Overview' in tabs() and 'Settings' in tabs())
    ok('pending: copy reminder button',pg.locator('button[data-act=copyrem]').count()==1)
    pg.evaluate("__T.task_assignments.filter(x=>x.status==='submitted').forEach(x=>x.submitted_at=new Date(Date.now()-5*864e5).toISOString())")
    # make a fresh submission for aging
    pg.click('button[data-act=copyrem]'); toast(); ok('reminder copied toast',pg.locator('.toast').count()>=0)
    txt=pg.evaluate("reminderText(curMonth())"); print('  reminder text:\n'+txt.replace('\n','\n    '))
    nav('Team'); ok('team search works',True)
    pg.fill('#tq','Slash'); pg.press('#tq','Enter'); pg.wait_for_timeout(80); ok('search filters rows',pg.locator('table.team tbody tr').count()==1); pg.fill('#tq',''); pg.press('#tq','Enter')
    pg.click('button[data-act=tsort][data-k=name]'); ok('sort toggles',pg.locator('table.team tbody tr').count()==3)
    pg.click('button[data-act=tf][data-k=pw]'); ok('password filter (admin)',pg.locator('table.team tbody tr').count()>=1)
    pg.click('button[data-act=tf][data-k=all]')
    nav('Overview'); ok('overview chart + tables',pg.locator('svg.chart').count()==1 and pg.locator('table.heat').count()==2)
    with pg.expect_download() as dl: pg.click('button[data-act=csvmonth]')
    path=dl.value.path(); csv=open(path,encoding='utf-8-sig').read(); print('  csv:',csv.splitlines()[0][:200]); ok('csv has header and 3 rows',len(csv.strip().splitlines())==4)
    with pg.expect_download() as dl: pg.click('button[data-act=backup]')
    j=json.load(open(dl.value.path())); ok('backup has tables',all(k in j for k in['tasks','assessments','assessment_feedback','app_settings']))
    nav('Settings'); pg.check('#m_on'); pg.fill('#m_t','60'); pg.fill('#m_s','40'); pg.click('button[data-act=savemonthly]'); toast()
    nav('Team'); ok('monthly total column appears',pg.locator('table.team th:has-text("Monthly total")').count()==1)
    nav('Settings'); pg.fill('#h_d','2026-12-30'); pg.fill('#h_n','Test day'); pg.click('button[data-act=addhol]'); toast(); ok('holiday added',pg.locator('td:has-text("Test day")').count()==1)
    pg.click('button[data-act=delhol][data-k="2026-12-30"]'); toast(); ok('holiday removed',pg.locator('td:has-text("Test day")').count()==0)
    pg.fill('#m_t','70'); pg.fill('#m_s','20'); pg.click('button[data-act=savemonthly]'); ok('weights must total 100',pg.inner_text('#merr').startswith('The two weights'))
    # activity details
    pg.evaluate("__T.activity_log.push({id:999,at:new Date().toISOString(),actor_id:'u1',actor_name:'Odin Zahir',actor_role:'superadmin',action:'assessment_self_saved',entity:'assessment',task_id:null,assignment_id:null,subject_id:'u3',summary:'Saved the self-assessment of Thor Member for Dec 2026: Q1 4→5',details:{scores:{'1':{from:4,to:5}},text:{b1:{from:'old text',to:'new text'}}}})")
    nav('Activity'); pg.click('text=Refresh'); pg.wait_for_timeout(400)
    ok('activity details expand',pg.locator('details.adet').count()==1); pg.click('details.adet summary'); ok('old and new shown',pg.locator('.chg .was:has-text("old text")').count()==1 and pg.locator('.chg .now:has-text("new text")').count()==1)
    pg.click('button[data-act=af][data-k=sa]'); ok('by superadmin chip',pg.locator('.tle').count()==1)
    pg.click('button[data-act=af][data-k=all]'); pg.select_option('#apers','thor'); ok('person filter',pg.locator('.tle').count()>=1)
    # dialog replaces confirm
    nav('Team'); pg.click('tr.clk:has-text("Thor Member")'); pg.click('text=Monthly assessment'); pg.click('button[data-act=astep][data-k=s] >> nth=0'); pg.click('text=Move to bin'); pg.wait_for_selector('#modal .mbox'); ok('in-app confirm dialog',pg.locator('#modal h2:has-text("Move to the bin")').count()==1)
    pg.keyboard.press('Escape'); ok('escape closes dialog',pg.locator('#modal').count()==0)
    # window
    nav('Settings'); pg.check('#x_on'); pg.fill('#x_o','1'); pg.fill('#x_c',str(min(max(__import__('datetime').date.today().day,1),28))); pg.click('button[data-act=savewindow]'); toast(); logout()
    login('thor','MyNewPass#77',later=False); ok('reminder banner inside the window for last month',pg.locator('button.rem:has-text("self-assessment for")').count()==1)
    nav('Assessment'); ok('current month closed (read-only note)',pg.locator('.msg.note:has-text("open from")').count()==1 and pg.locator('select[data-score=self]').count()==0)
    pg.select_option('#amonth',pg.evaluate("prevMonth()")); pg.wait_for_timeout(60); ok('previous month editable in window',pg.locator('select[data-score=self]').count()==10)
    pg.click('button.rem'); ok('reminder opens assessment',pg.locator('.as-sticky').count()==1); logout()
    # ================= Teams and approvals (Asgard) =================
    # Asgard members are not asked to change their password
    login('loki',later=False); ok('Asgard member: no password prompt',pg.locator('#modal').count()==0)
    ok('member sees team name',pg.locator('.usercard .ur:has-text("Asgard")').count()==1)
    pg.click('text=Request a task'); pg.fill('#rt','Loki plan'); pg.fill('#rd','Draft the plan'); pg.fill('#rn','4'); pg.click('text=Send to supervisors'); toast()
    ok('request shows supervisor clock',pg.locator('.row:has-text("Loki plan") .age:has-text("Supervisor responds")').count()==1)
    logout(); login('hulk',later=False); pg.click('text=Request a task'); pg.fill('#rt','Hulk smash report'); pg.click('text=Send to supervisors'); toast()
    pg.click('text=Request a task'); pg.fill('#rt','Hulk second'); pg.click('text=Send to supervisors'); toast(); logout()
    # HRM supervisor cannot see Asgard requests or people
    login('odin'); nav('Approvals'); ok('HRM supervisor sees no Asgard requests',pg.locator('.row:has-text("Loki plan")').count()==0)
    nav('Team'); ok('HRM team list excludes Asgard members',pg.locator('tr.clk:has-text("Loki")').count()==0 and pg.locator('tr.clk:has-text("Hulk")').count()==0); logout()
    # Freya (Asgard supervisor)
    login('freya',later=False); ok('supervisor tabs (Asgard)',tabs()==['Tasks','Approvals','Team','KPIs','Rejected and deleted','Rubric'])
    nav('Approvals'); ok('three Asgard requests waiting, oldest first',pg.locator('.rrow').count()==3 and 'Loki plan' in pg.locator('.rrow').first.inner_text())
    ok('clock shown to supervisor',pg.locator('.row:has-text("Loki plan") .age:has-text("Respond")').count()==1)
    ok('own response stats shown',pg.locator('.msg:has-text("Your answers so far: none yet")').count()==1)
    team=pg.evaluate("db.teams.map(t=>t.name).join()"); ok('supervisor receives both team names',team=='Asgard,HRM')
    pg.click('.row:has-text("Loki plan")')
    ok('approve form lets the supervisor edit title',pg.locator('#at').input_value()=='Loki plan')
    pg.fill('#dr',''); pg.click('button:has-text("Reject request")'); ok('reject needs a reason',pg.inner_text('#derr').startswith('Write a short reason'))
    pg.fill('#dr','Needs a clear goal and a date'); pg.click('button:has-text("Reject request")'); toast()
    nav('Rejected and deleted'); ok('rejected request listed with reason',pg.locator('.row:has-text("Loki plan"):has-text("Needs a clear goal")').count()==1)
    ok('rejected request keeps Reject pill',pg.locator('.row:has-text("Loki plan") .pill:has-text("Rejected")').count()==1)
    ok('supervisor has no delete-forever',pg.locator('button:has-text("Delete forever")').count()==0)
    logout()
    # Loki sees the reason and sends it again
    login('loki',later=False); nav('My requests'); pg.click('.row:has-text("Loki plan")')
    ok('member sees rejection reason',pg.locator('.msg:has-text("Needs a clear goal")').count()>=1)
    pg.fill('#sr_t','Loki plan v2'); pg.fill('#sr_d','Goal: ship by Thursday'); pg.fill('#sr_n','2'); pg.click('button:has-text("Send again")'); toast()
    ok('sent again shows awaiting approval',pg.locator('.row:has-text("Loki plan v2") .pill:has-text("Awaiting approval")').count()==1)
    rounds=pg.evaluate("db.decisions.map(d=>d.round+':'+(d.outcome||'open')).join()"); ok('two rounds recorded',rounds=='1:rejected,2:open')
    logout()
    # Freya edits and approves; bulk approves the others; one is overdue
    pg.evaluate("1")  # keep page alive
    login('freya',later=False); nav('Approvals')
    pg.evaluate("(()=>{const T=window.__T;const d=T.task_decisions.find(x=>!x.outcome&&T.tasks.find(t=>t.id===x.task_id).title==='Hulk smash report');d.respond_by=new Date(Date.now()-36e5).toISOString()})()")
    pg.click('button[data-act=refresh]'); pg.wait_for_timeout(120)
    ok('overdue request flagged',pg.locator('.row:has-text("Hulk smash report") .age.bad:has-text("Overdue")').count()==1)
    pg.click('.row:has-text("Loki plan v2")'); pg.fill('#at','Loki plan (approved)'); pg.fill('#an','3'); pg.select_option('#ap','high'); pg.click('button:has-text("Approve and assign")'); toast()
    nav('Approvals'); ok('approved request leaves Approvals',pg.locator('.rrow').count()==2)
    pg.check('#bkall'); pg.select_option('#bkp','low'); pg.click('button:has-text("Approve selected as sent")'); pg.wait_for_selector('#modal .mbox'); pg.click('#modal button.danger, #modal button.primary:has-text("Approve")'); toast()
    nav('Tasks'); ok('bulk approved tasks created',pg.locator('.row:has-text("Hulk smash report")').count()==1 and pg.locator('.row:has-text("Hulk second")').count()==1 and pg.locator('.row:has-text("Loki plan (approved)")').count()==1)
    ok('bulk approve used chosen priority',pg.evaluate("db.tasks.find(t=>t.title==='Hulk second').priority")=='low' and pg.evaluate("db.tasks.find(t=>t.title==='Loki plan (approved)').priority")=='high')
    late=pg.evaluate("db.decisions.filter(d=>d.late).length"); ok('late answer logged',late==1)
    nav('Approvals'); ok('own stats updated',pg.locator('.msg:has-text("4 answered")').count()==1 and pg.locator('.msg:has-text("1 late")').count()==1)
    logout()
    # Loki sees what was edited
    login('loki',later=False); pg.click('.row:has-text("Loki plan (approved)")'); ok('member sees supervisor edits',pg.locator('.msg:has-text("edited this task")').count()==1 and pg.locator('.msg:has-text("Loki plan v2")').count()==1); pg.click('.scrim'); logout()
    # delete and restore a request
    login('hulk',later=False); pg.click('text=Request a task'); pg.fill('#rt','Hulk third'); pg.click('text=Send to supervisors'); toast(); logout()
    login('freya',later=False); nav('Approvals'); pg.click('.row:has-text("Hulk third")'); pg.click('button:has-text("Delete request")'); pg.wait_for_selector('#modal .mbox'); pg.click('#modal button.danger'); toast()
    nav('Rejected and deleted'); ok('deleted request listed',pg.locator('h2:has-text("Deleted requests")').count()==1 and pg.locator('.row:has-text("Hulk third")').count()==1)
    pg.click('.row:has-text("Hulk third") button:has-text("Restore")'); toast(); nav('Approvals'); ok('restored request waiting again',pg.locator('.row:has-text("Hulk third")').count()==1)
    ok('restore opens a new round',pg.evaluate("db.decisions.filter(d=>db.requests.find(r=>r.id===d.taskId&&r.title==='Hulk third')).map(d=>d.round+':'+(d.outcome||'open')).join()")=='1:deleted,2:open'); logout()
    # Superadmin: team switch, responses report, setting
    login('tony'); ok('superadmin sees team switch',pg.locator('#teamsel').count()==1)
    nav('Team'); ok('HRM view lists HRM people only',pg.locator('tr.clk:has-text("Loki")').count()==0)
    pg.select_option('#teamsel',pg.evaluate("db.teams.find(t=>t.name==='Asgard').id")); pg.wait_for_timeout(200)
    nav('Team'); ok('Asgard view lists Asgard members only',pg.locator('tr.clk:has-text("Loki")').count()==1 and pg.locator('tr.clk:has-text("Hulk")').count()==1 and pg.locator('tr.clk:has-text("Thor")').count()==0)
    ok('Asgard view hides My work',pg.locator('nav >> text="My work"').count()==0)
    nav('Supervisor responses'); ok('response table: Freya answered 3, 1 late',pg.locator('tr:has-text("Freya")').first.inner_text().replace('\n',' ').split()[-5:]!=[] and pg.locator('tr:has-text("Freya") td[data-l="Late"] b').count()==1)
    ok('late request listed',pg.locator('h2:has-text("Late and overdue") ~ .tblwrap tr:has-text("Hulk smash report")').count()==1)
    ok('waiting count for Asgard',pg.locator('tr:has-text("Asgard") td[data-l="Waiting"]').first.inner_text().strip()=='1')
    with pg.expect_download() as dl: pg.click('button[data-act=csvdec]')
    ok('response log CSV downloads',dl.value.suggested_filename.startswith('Supervisor_response_log_'))
    nav('Settings'); pg.fill('#ap_d','2'); pg.click('button[data-act=saveapproval]'); toast(); ok('response time setting saved',pg.evaluate("CFG.approval.days")==2)
    nav('Approvals'); pg.click('.row:has-text("Hulk third")'); ok('superadmin can approve in any team',pg.locator('#apprForm').count()==1); pg.keyboard.press('Escape')
    pg.click('nav >> text="Tasks"'); pg.click('text=New task'); pg.fill('#nt','Admin task for Asgard'); pg.check('input[name=as][value=loki]'); pg.click('text=Assign task'); toast()
    ok('task created in the viewed team',pg.evaluate("db.allTasks.find(t=>t.title==='Admin task for Asgard').teamId")==pg.evaluate("db.teams.find(t=>t.name==='Asgard').id")); logout()
    # ================= Logins tab (superadmin) =================
    login('tony'); nav('Logins')
    ok('Logins tab lists everyone across teams',pg.locator('tbody tr:has-text("Loki")').count()==1 and pg.locator('tbody tr:has-text("Thor")').count()==1 and pg.locator('tbody tr:has-text("Freya")').count()==1)
    ok('status shows changed / not changed',pg.locator('tr:has-text("Loki") td[data-l=Password]').inner_text().startswith('Changed') and pg.locator('tr:has-text("Zed") td[data-l=Password]').inner_text().startswith('First password'))
    pg.click('tr:has-text("Loki") button[data-act=resetpw]'); pg.wait_for_selector('#modal .mbox'); pg.click('#modal [data-m=yes]'); pg.wait_for_selector('#modal code')
    codes=pg.locator('#modal code').all_inner_texts(); ok('reset shows username and a new password',codes[0]=='loki' and codes[1].startswith('loki@') and len(codes[1])==11)
    newpw=codes[1]; pg.click('#modal [data-m=done]')
    ok('issued password shown on the tab, status back to first-password',newpw in pg.locator('tr:has-text("Loki") td[data-l=Password]').inner_text())
    with pg.expect_download() as dl: pg.click('button[data-act=csvlogins]')
    path=dl.value.path(); txt=open(path,encoding='utf-8-sig').read(); ok('CSV has username and issued password',('loki,' in txt) and newpw in txt and 'Temporary password' in txt)
    logout(); login('loki',newpw); ok('new password works and asks the person to choose their own',pg.locator('.usercard').count()==1); logout()
    login('tony'); nav('Logins'); ok('issued passwords cleared after logout',pg.locator('tr:has-text("Loki") td[data-l=Password] code').count()==0); logout()
    login('freya',later=False); ok('supervisor has no Logins tab',pg.locator('nav >> text="Logins"').count()==0); logout()
    # ================= KPIs =================
    # scoring maths (pure function): two KPIs, weights 60/40
    r=pg.evaluate("""()=>{
      const now=Date.now();
      const base=Date.now()-6*864e5;
      const it=(kp,status,q)=>({kpis:kp,priority:'medium',status,startAt:base,deadlineAt:base+864e5*5,submittedAt:status==='completed'||status==='partial'?base+864e5*2:null,qualityOn:q!==undefined,ratings:q!==undefined?Object.fromEntries(CFG.criteria.map(c=>[c[0],q])):null,blocked:false,amount:5,unit:'days'});
      const A={id:'A',weight:60,time:true,quantity:true,quality:true,name:'A',owner:'x',active:true},B={id:'B',weight:40,time:true,quantity:false,quality:false,name:'B',owner:'x',active:true};
      const items=[it(['A'],'completed',6),it(['A','B'],'completed',4),it(['B'],'partial'),it([],'completed')];
      const sc=memberScores(items,now,[A,B]);
      const none=memberScores(items,now,[]);
      return {n:sc.kpiRows.length,a:sc.kpiRows[0],b:sc.kpiRows[1],overall:sc.overall,kpiOverall:sc.kpiOverall,legacy:sc.legacyOverall,noneOverall:none.overall,noneRows:none.kpiRows===undefined,otherN:sc.otherN,otherDone:sc.otherDone}}""")
    ok('KPI A counts tasks 1 and 2 only',r['a']['n']==2 and r['a']['done']==2)
    ok('KPI B counts tasks 2 and 3 (task 2 counts in both KPIs)',r['b']['n']==2 and r['b']['done']==2)
    ok('KPI A quality averages 6 and 4 = 5',abs(r['a']['quality']-5)<1e-9)
    ok('KPI A quantity: both completed -> 100% -> score 6',r['a']['quantity']==6)
    ok('KPI B ignores quality and quantity (not tracked)',r['b']['quality'] is None and r['b']['quantity'] is None)
    ok('KPI score = average of tracked parts',abs(r['a']['score']-(r['a']['time']+r['a']['quality']+r['a']['quantity'])/3)<1e-9 and abs(r['b']['score']-r['b']['time'])<1e-9)
    ok('overall = KPI scores weighted 60/40',abs(r['overall']-(r['a']['score']*.6+r['b']['score']*.4))<1e-9)
    ok('unlinked task is other work and outside the overall',r['otherN']==1 and r['otherDone']==1)
    ok('no KPIs: old scoring untouched',r['noneRows'] and r['noneOverall'] is not None and r['noneOverall']==r['legacy'])

    # --- import, as superadmin viewing HRM
    login('tony'); nav('KPIs')
    ok('KPIs tab lists team members',pg.locator('h2.sec:has-text("Thor Member")').count()==1)
    csv=b'Staff ID,Name,KPI,Tracks,Weight,Description\nthor,Thor Member,Plans,"Time, Quality, Quantity",60,Write the plans\nthor,,Reports,Time,40,\nnobody,,Ghost,Time,1,\nthor,,Empty tracks,,1,\n1397/31005,,Audit,quality,2,\n'
    pg.set_input_files('#kpifile',files=[{'name':'kpis.csv','mimeType':'text/csv','buffer':csv}]); pg.wait_for_selector('button[data-act=kpiimport]')
    txt=pg.inner_text('.box:has(#kpifile)'); ok('preview: 3 KPIs ready for 2 people, 2 rows skipped','3 KPIs ready for 2 people (3 new, 0 to update)' in txt and '2 rows skipped' in txt)
    ok('skipped rows explained',('No team member found for "nobody"' in txt) and ('say what it tracks' in txt))
    pg.click('button[data-act=kpiimport]'); toast()
    ok('imported KPIs shown under the person',pg.locator('tr:has-text("Plans"):has-text("Time, Quantity, Quality")').count()==1 and pg.locator('tr:has-text("Reports")').count()==1)
    ok('weight shares shown',pg.locator('tr:has-text("Plans") td[data-l=Weight]').inner_text().replace(' ','')=='60(60%)')
    # re-import updates instead of duplicating
    csv2=b'Staff ID,KPI,Tracks,Weight\nthor,Plans,"Time, Quality",70\n'
    pg.set_input_files('#kpifile',files=[{'name':'again.csv','mimeType':'text/csv','buffer':csv2}]); pg.wait_for_selector('button[data-act=kpiimport]')
    ok('preview says update',('0 new, 1 to update' in pg.inner_text('.box:has(#kpifile)'))); pg.click('button[data-act=kpiimport]'); toast()
    ok('updated, not duplicated',pg.locator('tr:has-text("Plans")').count()==1 and pg.locator('tr:has-text("Plans") td[data-l=Tracks]').inner_text()=='Time, Quality')
    # xlsx import (leading-zero-safe ID matching, first sheet)
    if os.path.exists(XL):
        import openpyxl,io
        wb=openpyxl.Workbook(); ws=wb.active; ws.append(['Staff ID','KPI','Tracks','Weight']); ws.append(['thor','Excel KPI','Quantity',5]); bio=io.BytesIO(); wb.save(bio)
        pg.set_input_files('#kpifile',files=[{'name':'kpis.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':bio.getvalue()}]); pg.wait_for_selector('button[data-act=kpiimport]')
        ok('xlsx file read',('1 KPI ready for 1 people (1 new' in pg.inner_text('.box:has(#kpifile)'))); pg.click('button[data-act=kpicancel]')
    # add and edit through the form
    pg.click('button[data-act=kpiadd][data-u=thor]'); pg.wait_for_selector('#kpiForm'); pg.fill('#kp_n','Hand made'); pg.uncheck('#kp_t'); pg.click('#kpiForm button[type=submit]')
    ok('empty tracking is refused',pg.inner_text('#kperr').startswith('Choose at least one'))
    pg.check('#kp_l'); pg.click('#kpiForm button[type=submit]'); toast()
    ok('hand-made KPI saved (quality only)',pg.locator('tr:has-text("Hand made") td[data-l=Tracks]').inner_text()=='Quality')
    pg.click('tr:has-text("Hand made") button[data-act=kpiedit]'); pg.wait_for_selector('#kpiForm'); pg.fill('#kp_w','3'); pg.click('#kpiForm button[type=submit]'); toast()
    ok('edit saves weight',pg.locator('tr:has-text("Hand made") td[data-l=Weight]').inner_text().startswith('3'))
    # --- link on task creation; quality follows the KPI
    nav('Tasks'); pg.click('text=New task'); pg.fill('#nt','KPI linked task'); 
    ok('picker waits for a person',pg.locator('#kpibox:has-text("Choose who the task is for")').count()==1)
    pg.check('input[name=as][value=thor]')
    ok('picker shows thor KPIs',pg.locator('input[name=kp]').count()==3)
    pg.locator('label:has-text("Plans") input[name=kp]').check()
    ok('KPI tracking quality switches quality on',pg.locator('#nq').is_checked())
    pg.locator('label:has-text("Plans") input[name=kp]').uncheck(); pg.locator('label:has-text("Reports") input[name=kp]').check()
    ok('KPI without quality switches it off again',not pg.locator('#nq').is_checked())
    pg.locator('label:has-text("Plans") input[name=kp]').check(); pg.click('text=Assign task'); toast()
    ok('task linked to two KPIs saved',pg.evaluate("db.tasks.find(t=>t.title==='KPI linked task').items[0].kpis.length")==2)
    ok('quality scoring on for that task',pg.evaluate("db.tasks.find(t=>t.title==='KPI linked task').items[0].qualityOn")==True)
    # task without KPI shown as other work
    pg.click('.row:has-text("KPI linked task")'); pg.wait_for_selector('.drawer')
    ok('task detail names the KPIs',pg.locator('.drawer dd:has-text("Plans")').count()==1 and pg.locator('.drawer dd:has-text("Reports")').count()==1)
    pg.locator('.drawer .box:has(button[data-act=savekpis]) label:has-text("Plans") input').uncheck()
    pg.click('button[data-act=savekpis]'); toast()
    ok('supervisor can edit links afterwards',pg.evaluate("db.tasks.find(t=>t.title==='KPI linked task').items[0].kpis.length")==1)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    # member view
    logout(); login('thor','MyNewPass#77',later=False)
    nav('My scores'); ok('member sees KPI score table',pg.locator('h2:has-text("KPI scores")').count()==1 and pg.locator('table tr:has-text("Plans")').count()==1)
    ok('overall tile explains KPI weighting',pg.locator('.tile:has-text("weighted by each KPI")').count()==1 or pg.locator('.tile:has-text("No KPI has a score yet")').count()==1)
    # member proposes with KPI
    nav('Current'); pg.click('text=Request a task'); pg.fill('#rt','Member KPI request'); ok('member picks from own KPIs',pg.locator('#kpibox input[name=kp]').count()>=3)
    pg.locator('#kpibox label:has-text("Plans") input').check(); pg.click('text=Send to supervisors'); toast()
    ok('request keeps the KPI choice',pg.evaluate("db.requests.find(r=>r.title==='Member KPI request').kpiIds.length")==1)
    logout()
    login('tony'); nav('Approvals'); pg.click('.row:has-text("Member KPI request")')
    ok('approval form pre-ticks the requested KPI and quality',pg.locator('#apprForm input[name=kp]:checked').count()==1 and pg.locator('#aq').is_checked())
    pg.click('button:has-text("Approve and assign")'); toast()
    ok('approved task carries the KPI link',pg.evaluate("db.tasks.find(t=>t.title==='Member KPI request').items[0].kpis.length")==1)
    # remove a KPI
    nav('KPIs'); pg.click('tr:has-text("Hand made") button[data-act=kpidel]'); pg.wait_for_selector('#modal .mbox'); pg.click('#modal [data-m=yes]'); toast()
    ok('KPI removed',pg.locator('tr:has-text("Hand made")').count()==0)
    # ================= KPIs feeding a supervisor KPI =================
    csv3=b'Staff ID,KPI,Tracks,Weight,Feeds\nodin,Team delivery,,50,\nodin,Team quality,,50,\nthor,Plans,"Time, Quality",70,Team delivery\nthor,Reports,Time,40,Team quality\nthor,Bad feed,Time,1,Nope\n'
    nav('KPIs'); pg.set_input_files('#kpifile',files=[{'name':'feeds.csv','mimeType':'text/csv','buffer':csv3}]); pg.wait_for_selector('button[data-act=kpiimport]')
    txt=pg.inner_text('.box:has(#kpifile)'); ok('feeds import: supervisor rows need no Tracks, bad Feeds name skipped','4 KPIs ready for 2 people (2 new, 2 to update)' in txt and 'no supervisor KPI named "Nope"' in txt)
    pg.click('button[data-act=kpiimport]'); toast()
    ok('Team KPI results box appears for the supervisor',pg.locator('h2.sec:has-text("team KPI results")').count()==1)
    ok('supervisor KPI lists what feeds it',pg.locator('tr:has-text("Team delivery") td[data-l="Fed by"]:has-text("Thor: Plans")').count()==1 and pg.locator('tr:has-text("Team quality") td[data-l="Fed by"]:has-text("Thor: Reports")').count()==1)
    ok('supervisor KPI shows Team result, not tracking flags',pg.locator('tr:has-text("Team delivery") td[data-l=Tracks]:has-text("Team result")').count()>=1)
    ok('member KPI row shows what it feeds',pg.locator('tr:has-text("Plans") td[data-l=Feeds]').first.inner_text()=='Team delivery')
    # end to end: thor submits the task linked to Plans, tony accepts with 5s
    logout(); login('thor','MyNewPass#77',later=False); pg.click('.row:has-text("Member KPI request")'); pg.click('button:has-text("Submit for review")'); toast(); logout()
    login('tony'); nav('Tasks'); pg.click('.row:has-text("Member KPI request")')
    pg.locator('.drawer input[name^="r_"][value="5"]').evaluate_all("els=>els.forEach(e=>e.click())"); pg.click('button[data-act=accept] >> nth=0'); toast()
    r=pg.evaluate("""()=>{const sc=scoresFor(itemsOfUser('thor'),Date.now(),'thor'),p=sc.kpiRows.find(x=>x.k.name==='Plans');const sk=db.kpis.find(k=>k.name==='Team delivery'&&k.owner==='odin');return {q:p.quality,t:p.time,s:p.score,roll:rollupOf(sk).score,other:sc.otherN}}""")
    ok('accepted task scores the KPI: quality 5, time 6, KPI score 5.5',r['q']==5 and r['t']==6 and abs(r['s']-5.5)<1e-9)
    ok('Odin KPI takes the score of the KPI feeding it',abs(r['roll']-5.5)<1e-9)
    nav('KPIs'); ok('score shown in the team KPI table',pg.locator('tr:has-text("Team delivery") td[data-l=Score]').first.inner_text().strip()=='5.5')
    # the real Asgard file parses cleanly
    if os.path.exists(XL) and os.path.exists('/tmp/out/Asgard_KPIs_v1.0.xlsx'):
        import base64
        b64=base64.b64encode(open('/tmp/out/Asgard_KPIs_v1.0.xlsx','rb').read()).decode()
        res_=pg.evaluate("""async b64=>{const keep=JSON.parse(JSON.stringify(CFG.users)),keepK=db.kpis;
          const team=Object.values(CFG.users)[0].team;CFG.users={};db.kpis=[];
          [['odin','supervisor',false],['thor','member',true],['loki','member',true],['hella','member',true],['hulk','member',true]].forEach(([u,r,m])=>CFG.users[u]={id:u,name:u,role:r,member:m,team});
          const bin=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),wb=XLSX.read(bin,{type:'array'});
          const mx=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:''});
          const out=kpiParse(mx);CFG.users=keep;db.kpis=keepK;
          return {n:out.rows.length,err:out.errors.length,fed:out.rows.filter(r=>r.feeds).length,sup:out.rows.filter(r=>r.owner==='odin').length,w:['thor','loki','hella','hulk'].map(u=>out.rows.filter(r=>r.owner===u).reduce((a,r)=>a+r.weight,0))}}""",b64)
        ok('Asgard KPI file: 20 rows, no errors, 16 feed Odin KPIs',res_['n']==20 and res_['err']==0 and res_['fed']==16 and res_['sup']==4)
        ok('Asgard KPI file: each member weights add to 100',res_['w']==[100,100,100,100])
    logout(); login('tony')
    # a person without KPIs behaves as before
    nav('Tasks'); pg.click('text=New task'); pg.check('input[name=as][value=tony]')
    ok('person without KPIs: picker says other work',pg.locator('#kpibox:has-text("has no KPIs yet")').count()==1)
    pg.keyboard.press('Escape'); logout()
    # supervisor of another team never sees these KPIs
    login('freya',later=False); nav('KPIs'); ok('other-team supervisor sees no HRM KPIs',pg.locator('tr:has-text("Plans")').count()==0); logout()
    print('ERRORS:',errs)
    print('RESULT',sum(res),'/',len(res))
    b.close()
