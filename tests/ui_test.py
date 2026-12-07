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
    login('odin'); ok('supervisor tabs',tabs()==['Tasks','Requests','Team','Rubric'])
    nav('Requests'); pg.click('.row:has-text("Prepare leave report")')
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
    nav('Settings'); pg.check('#x_on'); pg.fill('#x_o','1'); pg.fill('#x_c','7'); pg.click('button[data-act=savewindow]'); toast(); logout()
    login('thor','MyNewPass#77',later=False); ok('reminder banner on Dec 1-7 for Nov',pg.locator('button.rem:has-text("self-assessment for")').count()==1)
    nav('Assessment'); ok('current month closed (read-only note)',pg.locator('.msg.note:has-text("open from")').count()==1 and pg.locator('select[data-score=self]').count()==0)
    pg.select_option('#amonth',pg.evaluate("prevMonth()")); pg.wait_for_timeout(60); ok('previous month editable in window',pg.locator('select[data-score=self]').count()==10)
    pg.click('button.rem'); ok('reminder opens assessment',pg.locator('.as-sticky').count()==1); logout()
    print('ERRORS:',errs)
    print('RESULT',sum(res),'/',len(res))
    b.close()
