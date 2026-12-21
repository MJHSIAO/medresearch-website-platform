import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

if(process.argv.length<5)throw Error('Arguments: Playwright module, browser executable, Python executable');
const {chromium}=await import(pathToFileURL(resolve(process.argv[2])).href);
const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
const child=spawn(process.argv[4],['-m','tests.serve_management_fixture','--port',String(port)],{cwd:process.cwd(),stdio:['ignore','pipe','pipe'],windowsHide:true});
let output='';child.stdout.on('data',chunk=>output+=chunk);child.stderr.on('data',chunk=>output+=chunk);
const base=`http://127.0.0.1:${port}/medresearch/`;
let browser;
try{
  let ready=false;
  for(let attempt=0;attempt<100;attempt++){
    if(child.exitCode!==null)throw Error('Fixture exited: '+output);
    try{ready=(await fetch(base+'healthz')).ok;}catch{}
    if(ready)break;await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.ok(ready,'fixture ready');
  browser=await chromium.launch({executablePath:process.argv[3],headless:true});
  const errors=[];
  async function checkPublic(page,role,firstTitle){
    await page.goto(base+'index.html');await page.locator('#home-news .card').first().waitFor();
    if(role!=='visitor'){
      await page.locator('.account-actions .auth-user-name').waitFor();
      assert.match(await page.locator('.account-actions .auth-user-name').innerText(),/FIXTURE-.*Fixture account/);
    }
    assert.equal(await page.locator('.account-actions').getByText('院內專區',{exact:true}).count(),['system','site','unit','multi'].includes(role)?1:0);
    assert.equal(await page.locator('.account-actions').getByText('管理中心',{exact:true}).count(),['system','site','unit','multi'].includes(role)?1:0);
    assert.equal(await page.locator('.account-actions').getByText('院內人員登入',{exact:true}).count(),role==='visitor'?1:0);
    assert.equal(await page.locator('.main-nav .auth-user-name,.main-nav .account-actions').count(),0);
    assert.match(await page.locator('#home-news .card').first().innerText(),new RegExp(firstTitle));
    assert.doesNotMatch(await page.locator('#home-news').innerText(),/SERVER-AI-DRAFT/);
    assert.equal(await page.locator('#home-units .directory-card').count(),8);
    assert.equal(await page.locator('#home-units .unit-visual').count(),0);
    assert.equal(await page.locator('#home-units .directory-primary .directory-arrow').count(),8);
    assert.equal(await page.locator('#home-units .directory-source .external-label').count(),8);
    for(const width of [1440,768,320]){
      await page.setViewportSize({width,height:1000});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'public '+role+' '+width);
      assert.ok(await page.locator('.account-actions').evaluate(el=>innerWidth-el.getBoundingClientRect().right<=30),'account at viewport edge '+width);
    }
    await page.setViewportSize({width:1440,height:1000});
  }
  const visitorContext=await browser.newContext();const visitor=await visitorContext.newPage();
  await checkPublic(visitor,'visitor','SERVER-AI-PUBLISHED');
  const homeDestinations=await visitor.locator('#home-units .directory-primary').evaluateAll(links=>links.map(a=>a.href));
  const cardScreens=await mkdtemp(join(tmpdir(),'medresearch-shared-cards-'));
  for(const width of [1440,768,320]){await visitor.setViewportSize({width,height:1000});await visitor.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await visitor.locator('#home-units').evaluate(el=>{const section=el.closest('section');scrollTo({top:section.getBoundingClientRect().top+scrollY-document.getElementById('site-header').getBoundingClientRect().height-20,behavior:'instant'});});assert.ok(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'home unit cards '+width);if(width!==768)await visitor.screenshot({path:join(cardScreens,'home-'+width+'.png'),fullPage:false});}
  await visitor.goto(base+'units.html');await visitor.locator('.directory-card').first().waitFor();assert.equal(await visitor.locator('.directory-card').count(),8);assert.equal(await visitor.locator('#units-grid .unit-visual').count(),0);
  assert.deepEqual(await visitor.locator('#units-grid .directory-primary').evaluateAll(links=>links.map(a=>a.href)),homeDestinations);
  assert.equal(await visitor.locator('#units-grid .directory-primary .directory-arrow').count(),8);assert.equal(await visitor.locator('#units-grid .directory-source .external-label').count(),8);
  for(const link of await visitor.locator('.directory-card a').all()){assert.equal(await link.evaluate(el=>getComputedStyle(el).textDecorationLine),'none');await link.hover();assert.equal(await link.evaluate(el=>getComputedStyle(el).textDecorationLine),'none');}
  await visitor.mouse.move(0,0);await visitor.evaluate(()=>scrollTo(0,0));
  const unitScreens=await mkdtemp(join(tmpdir(),'medresearch-unit-directory-'));
  for(const width of [1920,1440,768,320]){await visitor.setViewportSize({width,height:1000});await visitor.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.ok(await visitor.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'unit directory '+width);assert.ok(await visitor.locator('.account-actions').evaluate(el=>innerWidth-el.getBoundingClientRect().right<=30));if(width===1440||width===320)await visitor.screenshot({path:join(unitScreens,'units-'+width+'.png'),fullPage:false});}
  console.log('PASS unit directory: eight cards, no underlines including hover, viewport-right login and 1920/1440/768/320px. Screenshots:',unitScreens);
  // The browser hint cookie never grants a management link or role.
  await visitorContext.addCookies([{name:'medresearch_auth',value:'1',url:base}]);
  await checkPublic(visitor,'visitor','SERVER-AI-PUBLISHED');
  async function account(role){const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(base+'__fixture_login/'+role);if(role!=='ordinary')await page.locator('#role-label').filter({hasText:/管理員/}).waitFor();return {context,page};}
  const {context:rootContext,page}=await account('system');
  await checkPublic(page,'system','SERVER-AI-PUBLISHED');await page.goto(base+'admin');
  await page.getByRole('heading',{name:'管理工作台',exact:true}).waitFor();
  assert.equal(await page.locator('#role-label').textContent(),'系統管理員');
  assert.equal(await page.locator('#unit-label').textContent(),'全部單位');
  assert.equal(await page.locator('[data-route=grants],[data-route=theme],[data-route=site]').count(),3);
  assert.equal(await page.locator('.metric-value').first().innerText(),'2則');
  assert.ok(await page.locator('[data-route=announcements]').count());
  await page.locator('[data-route=announcements]').click();await page.getByRole('button',{name:'新增公告',exact:false}).click();
  await page.locator('.announcement-form [name=text]').fill('SERVER-ANNOUNCEMENT');await page.getByRole('button',{name:'儲存公告',exact:true}).click();await page.locator('.announcement-text').getByText('SERVER-ANNOUNCEMENT',{exact:true}).waitFor();
  const publicPage=await rootContext.newPage();await publicPage.goto(base+'index.html');await publicPage.locator('.announcement-track').getByText('SERVER-ANNOUNCEMENT',{exact:true}).waitFor();
  assert.ok(await publicPage.locator('.hospital-logo').evaluate(img=>img.complete&&img.naturalWidth>0));assert.equal(await publicPage.locator('.announcement-pause').count(),0);
  const announcementScreens=await mkdtemp(join(tmpdir(),'medresearch-announcements-'));await page.screenshot({path:join(announcementScreens,'admin.png'),fullPage:true});
  await publicPage.emulateMedia({reducedMotion:'no-preference'});await publicPage.locator('#announcement-slot').hover();assert.equal(await publicPage.locator('.announcement-track').evaluate(el=>getComputedStyle(el).animationPlayState),'paused');await publicPage.mouse.move(500,400);assert.equal(await publicPage.locator('.announcement-track').evaluate(el=>getComputedStyle(el).animationPlayState),'running');
  for(const width of [1440,768,320]){await publicPage.setViewportSize({width,height:1000});await publicPage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.ok(await publicPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'announcement public width '+width);assert.ok(await publicPage.evaluate(()=>{const a=document.querySelector('#announcement-slot').getBoundingClientRect(),b=document.querySelector('.account-actions').getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2)<2;}),'announcement account alignment '+width);await publicPage.screenshot({path:join(announcementScreens,'public-'+width+'.png'),fullPage:false});}
  console.log('Announcement screenshots:',announcementScreens);
  const announcementRow=page.locator('tr').filter({hasText:'SERVER-ANNOUNCEMENT'});await announcementRow.getByRole('button',{name:'編輯',exact:true}).click();await page.locator('.announcement-form [name=text]').fill('SERVER-ANNOUNCEMENT-EDITED');await page.getByRole('button',{name:'儲存公告',exact:true}).click();await page.locator('.announcement-text').getByText('SERVER-ANNOUNCEMENT-EDITED',{exact:true}).waitFor();
  const updatedRow=page.locator('tr').filter({hasText:'SERVER-ANNOUNCEMENT-EDITED'});await updatedRow.getByRole('button',{name:'停用',exact:true}).click();await updatedRow.getByRole('button',{name:'啟用',exact:true}).waitFor();await publicPage.reload();await publicPage.locator('.announcement-track').waitFor();assert.doesNotMatch(await publicPage.locator('.announcement-track').innerText(),/SERVER-ANNOUNCEMENT/);
  await updatedRow.getByRole('button',{name:'刪除',exact:true}).click();await page.getByRole('button',{name:'確認刪除',exact:true}).click();await page.locator('.announcement-text').getByText('SERVER-ANNOUNCEMENT-EDITED',{exact:true}).waitFor({state:'detached'});await publicPage.close();
  assert.doesNotMatch(await page.locator('body').innerText(),/外觀預覽|示例|範例資料|role-switcher/);
  await page.locator('[data-route=news]').click();await page.locator('#news-table tbody tr').filter({hasText:'SERVER-AI'}).first().waitFor();
  assert.equal(await page.locator('#news-table tbody tr').count(),3);
  await page.locator('[data-filter=draft]').click();assert.equal(await page.locator('#news-table tbody tr').count(),1);
  await page.getByRole('button',{name:'新增消息',exact:true}).click();await page.locator('#news-editor').waitFor();
  await page.locator('[name=unit]').selectOption('ai-center');
  await page.locator('[name=title]').fill('SERVER-SAVED-THROUGH-FORM');await page.locator('[name=summary]').fill('Server-persisted summary');await page.locator('[name=paragraphs]').fill('Persisted paragraph one\n\nPersisted paragraph two');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB1kAAAAASUVORK5CYII=','base64');
  await page.locator('[name=files]').setInputFiles([{name:'測試海報.png',mimeType:'image/png',buffer:png},{name:'附件.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nFixture')}]);
  await page.waitForFunction(()=>document.querySelectorAll('.news-edit-file').length===2);
  await page.getByRole('button',{name:'儲存草稿',exact:true}).click();await page.getByRole('heading',{name:'編輯消息',exact:true}).first().waitFor();
  assert.match(await page.locator('#status').textContent(),/草稿已保存到伺服器/);
  await page.getByRole('button',{name:'查看歷史版本',exact:true}).click();await page.locator('#versions details').first().waitFor();
  await page.getByRole('button',{name:'發布',exact:true}).click();await page.locator('#status').filter({hasText:'消息已發布'}).waitFor();
  const published=await(await page.request.get(base+'data/news.json')).json();
  assert.ok(published.some(item=>item.title==='SERVER-SAVED-THROUGH-FORM'));
  assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),[]);
  await page.locator('[data-route=media]').click();await page.locator('.file-card').filter({hasText:'附件.pdf'}).waitFor();
  assert.equal(await page.locator('.file-card').count(),11);
  const library=await(await page.request.get(base+'api/manage/files')).json();
  assert.ok(library.items.some(item=>item.name==='測試海報.png'));
  const rootMetadata=await(await page.request.get(base+'api/manage')).json();
  const foreign=await(await page.request.post(base+'api/manage/files/core-laboratory',{headers:{'Content-Type':'application/pdf','X-CSRF-Token':rootMetadata.csrf,'X-File-Name':'foreign.pdf'},data:Buffer.from('%PDF-1.4\nForeign fixture')})).json();
  await page.locator('[data-route=grants]').click();await page.getByRole('button',{name:'新增授權',exact:true}).click();
  await page.locator('#grant [name=identity]').fill('FIXTURE-NEW-UNIT');await page.locator('#grant [name=units][value=ai-center]').check();await page.getByRole('button',{name:'儲存授權',exact:true}).click();
  await page.locator('td').filter({hasText:'FIXTURE-NEW-UNIT'}).waitFor();assert.match(await page.locator('#status').textContent(),/授權已更新/);
  await page.locator('[data-route=theme]').click();await page.locator('#editor [name=accent]').fill('#226655');await page.locator('#editor [name=width]').selectOption('1320');await page.locator('#editor [type=submit]').click();
  await page.locator('#status').filter({hasText:'已儲存至伺服器'}).waitFor();assert.match(await(await page.request.get(base+'theme.css')).text(),/#226655/);
  await page.locator('[data-route=news]').click();await page.getByRole('button',{name:'匯入舊消息',exact:true}).click();
  await page.locator('.editor-panel').filter({hasText:'匯入舊消息到伺服器'}).waitFor();
  await page.evaluate(()=>localStorage.setItem('medresearch_demo_news',JSON.stringify([{id:'demo-news-1234567890011',title:'SERVER-LEGACY-IMPORT',summary:'Legacy summary',content:['Legacy body'],owner_unit_id:'ai-center',status:'published',visibility:'public',attachments:[]}])));
  const raw=await page.evaluate(()=>localStorage.getItem('medresearch_demo_news'));
  await page.locator('[data-route=news]').click();await page.getByRole('button',{name:'匯入舊消息',exact:true}).click();await page.getByRole('button',{name:'預覽並匯入',exact:true}).click();await page.getByRole('button',{name:'匯入為伺服器草稿',exact:true}).click();
  await page.locator('#news-editor [name=title]').filter({visible:true}).waitFor();assert.equal(await page.locator('#news-editor [name=title]').inputValue(),'SERVER-LEGACY-IMPORT');assert.equal(await page.evaluate(()=>localStorage.getItem('medresearch_demo_news')),raw);
  const {context:unitContext,page:unit}=await account('unit');await unit.getByRole('heading',{name:'管理工作台',exact:true}).waitFor();
  await checkPublic(unit,'unit','SERVER-SAVED-THROUGH-FORM');await unit.goto(base+'admin');await unit.getByRole('heading',{name:'管理工作台',exact:true}).waitFor();
  assert.equal(await unit.locator('#role-label').textContent(),'單位管理員');assert.equal(await unit.locator('#unit-label').textContent(),'人工智慧中心');
  assert.equal(await unit.locator('[data-route=grants],[data-route=theme],[data-route=site],[data-route=pages],[data-route=services]').count(),0);
  assert.equal(await unit.locator('[data-route=announcements]').count(),0);
  await unit.locator('[data-route=news]').click();await unit.locator('#news-table tbody').waitFor();assert.doesNotMatch(await unit.locator('#news-table').innerText(),/SERVER-CORE/);
  await unit.locator('[data-route=units]').click();await unit.locator('.unit-card').waitFor();assert.equal(await unit.locator('.unit-card').count(),1);await unit.getByRole('button',{name:'編輯',exact:true}).click();
  assert.equal(await unit.locator('#editor [name=name]').count(),0);await unit.locator('#editor [name=short_description]').fill('SERVER UNIT UPDATE');await unit.locator('#editor [type=submit]').click();await unit.locator('#status').filter({hasText:'已儲存至伺服器'}).waitFor();
  await unit.locator('[data-route=media]').click();await unit.locator('.file-card').first().waitFor();assert.equal(await unit.locator('.file-card').count(),2);
  assert.equal((await unit.request.get(new URL(foreign.url,base).href)).status(),403);
  await unit.goto(base+'admin#theme');await unit.getByRole('heading',{name:'管理工作台',exact:true}).waitFor();assert.equal(await unit.locator('[data-route=theme]').count(),0);
  const {context:siteContext,page:site}=await account('site');await site.getByRole('heading',{name:'管理工作台',exact:true}).waitFor();assert.equal(await site.locator('#role-label').textContent(),'醫研部總管理員');
  await checkPublic(site,'site','SERVER-SAVED-THROUGH-FORM');await site.goto(base+'admin');await site.getByRole('heading',{name:'管理工作台',exact:true}).waitFor();
  assert.equal(await site.locator('[data-route=theme]').count(),0);assert.equal(await site.locator('[data-route=grants]').count(),1);
  await site.locator('[data-route=grants]').click();await site.getByRole('button',{name:'新增授權',exact:true}).click();assert.equal(await site.locator('#grant [name=role] option').count(),1);
  const {context:multiContext,page:multi}=await account('multi');const multiScope=await multi.locator('#unit-label').textContent();assert.ok(multiScope.includes('人工智慧中心')&&multiScope.includes('共同研究室'));
  const {context:ordinaryContext,page:ordinary}=await account('ordinary');await checkPublic(ordinary,'ordinary','SERVER-SAVED-THROUGH-FORM');
  await multi.locator('[data-route=news]').click();
  await multi.getByRole('button',{name:'新增消息',exact:true}).click();
  const owners=multi.locator('#news-editor select[name=unit]');
  await owners.selectOption('biosafety');
  assert.equal(await owners.locator('option:checked').textContent(),'生物安全委員會（督導單位）');
  assert.equal(await owners.locator('option').count(),3);
  await multi.locator('[name=title]').fill('SUPERVISED-NEWS');
  await multi.locator('[name=summary]').fill('Test summary');
  await multi.locator('[name=paragraphs]').fill('Test paragraph');
  await multi.getByRole('button',{name:'發布',exact:true}).click();
  await multi.getByRole('heading',{name:'編輯消息',exact:true}).first().waitFor();
  await visitor.goto(base+'news.html?unit=biosafety');
  await visitor.locator('#news-results').getByText('SUPERVISED-NEWS',{exact:true}).waitFor();
  assert.equal(await visitor.locator('#news-unit').inputValue(),'biosafety');
  await visitor.locator('#news-results a').first().click();
  await visitor.locator('article').filter({hasText:'生物安全委員會'}).waitFor();
  const screenshots=await mkdtemp(join(tmpdir(),'medresearch-live-management-'));
  for(const width of [1440,768,320]){
    await unit.setViewportSize({width,height:1000});await unit.goto(base+'admin#news');await unit.locator('#news-table').waitFor();assert.ok(await unit.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'unit width '+width);
    await unit.screenshot({path:join(screenshots,`unit-${width}.png`),fullPage:true});
    await page.setViewportSize({width,height:1000});await page.goto(base+'admin');await page.getByRole('heading',{name:'管理工作台',exact:true}).waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'system width '+width);
    await page.screenshot({path:join(screenshots,`system-${width}.png`),fullPage:true});
  }
  await unit.locator('#menu-toggle').focus();await unit.keyboard.press('Enter');assert.equal(await unit.locator('#menu-toggle').getAttribute('aria-expanded'),'true');await unit.keyboard.press('Escape');assert.equal(await unit.locator('#menu-toggle').getAttribute('aria-expanded'),'false');
  assert.deepEqual(errors,[]);
  await Promise.all([rootContext.close(),unitContext.close(),siteContext.close(),multiContext.close(),visitorContext.close(),ordinaryContext.close()]);
  console.log('PASS public navigation: visitor, ordinary, three managers, untrusted cookie, latest date before featured, draft excluded, 320/768/1440px');
  console.log('PASS live management UI: real API data, three roles and multi-unit scope, CRUD, uploads/library, grants, theme, legacy import, subpath, mobile navigation, 320/768/1440px');
  console.log('Screenshots:',screenshots);
}finally{
  if(browser)await browser.close();
  try{await fetch(base+'__fixture_shutdown',{method:'POST'});}catch{}
  await Promise.race([new Promise(resolve=>child.once('exit',resolve)),new Promise(resolve=>setTimeout(resolve,3000))]);
  if(child.exitCode===null)child.kill();
}
