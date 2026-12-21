/* Live management views. No fixture data or client-side role selection. */
(function(){
  'use strict';
  function create({session,base,api,shell,onEdit,onNew,onGrant,onImport,message}){
    const {esc:e,icon,badge,heading,action,table,date,uploadLimitMB,uploadLimitBytes,
      uploadFailure,showUploadFailures}=window.MedManagementShell;
    const workspace=document.getElementById('workspace');
    const names={documents:'單位文件與表單',news:'消息與發布',units:'單位資料',people:'單位成員',pages:'一般內容頁',services:'首頁服務',site:'網站資訊與導覽',theme:'共用外觀設定'};
    const roles={unit_admin:'單位管理員',site_admin:'醫研部總管理員',system_admin:'系統管理員'};
    let ticket=0,current='overview',entries=[],filter='all',query='',grants=[];
    const unitName=shell.unitName;
    const safeUrl=path=>{try{const url=new URL(path,base);return ['http:','https:'].includes(url.protocol)?url.href:'';}catch{return '';}};
    const editButton=(kind,index)=>`<button type="button" class="edit-button" data-edit="${index}" data-kind="${kind}">編輯</button>`;
    const getContent=async kind=>(await api('manage/content/'+kind)).items;
    function frame(title,description,content,actions=''){shell.frame(title,description,content,actions);}
    function timeSort(a,b){return (Date.parse(b.value.updated_at||b.value.published_at)||0)-(Date.parse(a.value.updated_at||a.value.published_at)||0);}
    function newsRows(items){return items.map(entry=>{const item=entry.value;return `<tr><td><div class="title-cell"><span class="document-icon">${icon('file')}</span><div><div class="message-title" title="${e(item.title)}">${e(item.title)}</div><div class="message-category">${e(item.category||'一般公告')} · ${item.visibility==='internal'?'僅院內':'公開消息'}</div></div></div></td><td class="unit-name">${e(unitName(item.owner_unit_id))}</td><td>${badge(item.status)}</td><td class="date-cell">${e(date(item.updated_at||item.published_at))}</td><td>${editButton('news',entries.indexOf(entry))}</td></tr>`;}).join('');}
    function newsTable(items){return table(['消息內容','所屬單位','狀態','更新日期',''],newsRows(items));}
    const auditFields = {
      name:'名稱',title:'標題',summary:'摘要',short_name:'單位簡稱',short_description:'單位摘要',
      responsibilities:'主要任務',supervised_units:'督導單位介紹、消息與附件授權',supplementary:'補充區塊',resource_links:'相關連結',
      full_description:'完整介紹',purpose:'宗旨',description:'說明',bio:'簡介',profile:'個人介紹',
      enabled:'啟用個人介紹',photo_href:'照片',profile_href:'公開介紹連結',department_group:'本部顯示區域',
      education:'學歷',positions:'現職',experience:'經歷',english_name:'英文姓名／學位',
      introduction:'完整介紹',research_fields:'研究領域／專長',honors:'榮譽',patents:'專利',
      achievements:'原合併欄位',legacy_activities:'其他事績',doctor_href:'院方醫師介紹連結',
      author_names:'作者姓名寫法',links:'相關連結',visibility:'顯示範圍',status:'狀態',
      content:'本文',category:'分類',attachments:'附件',cover_image:'封面圖片',cover_alt:'封面替代文字',
      gallery:'圖集',contact:'聯絡資訊',email:'電子郵件',phone:'電話／分機',address:'地址',person:'聯絡人',
      display_order:'顯示順序',member_order:'成員順序',unit_id:'所屬單位',owner_unit_id:'所屬單位',
      related_unit_ids:'相關單位',services:'服務項目',goals:'目標',members:'成員',navigation:'導覽',
      sections:'段落',groups:'資源群組',principles:'精神、宗旨及願景',special_sections:'單位特色區塊',
      file:'檔案',size:'大小（位元組）',mime:'檔案格式',version:'版本',document_date:'文件日期',
      published_at:'發布日期',expires_at:'到期日',event_date:'活動日期',featured:'首頁推薦',
      publications:'論文成果',citation:'引用文字',year:'年份',runs:'文字格式',person_id:'成員編號',
      text:'公告文字',href:'連結',active:'啟用狀態',role:'角色',units:'授權單位',unit_access:'此單位管理權限',
      accent:'主色',width:'版面寬度',biobank_faq:'生物資料庫常見問題',publication_order:'研究成果順序',biobank_preview:'生物資料庫改版預覽',
      statisticsDate:'統計截止日期',registrations:'累計登錄人次',specimens:'生物檢體總數',faq:'常見問題'
    };
    function logsHtml(items, expandable=false) {
      if (!items.length) return '<p class="empty">目前沒有操作紀錄。</p>';
      return items.map(item=>{
        const name=typeof item.actor_name==='string'?item.actor_name.trim():'';
        const actor=name?`${name}（${item.actor}）`:item.actor;
        const details=item.record_id && item.change_count != null
          ? `<details class="audit-detail" data-audit-id="${e(item.record_id)}" data-audit-kind="${e(item.kind)}"><summary>查看修改前後 · ${e(item.change_count)} 個欄位</summary><div data-audit-changes></div></details>`
          : '<details class="audit-detail"><summary>查看修改前後</summary><p>此紀錄沒有保存欄位變更明細。</p></details>';
        return `<div class="activity-row"><span class="activity-dot" aria-hidden="true"></span><div class="audit-row-content"><p>${e(item.action)} · <strong>${e(item.target_name||item.id)}</strong></p><small>${e(actor)} · ${e(date(item.time,true))}${item.unit?' · '+e(unitName(item.unit)):''}</small>${expandable?details:''}</div></div>`;
      }).join('');
    }
    function auditValue(value, field) {
      if (value == null) return '—';
      if (value === '') return '（空白）';
      if (typeof value === 'boolean') return value?'是':'否';
      if (field==='visibility') return {public:'公開',internal:'僅院內',both:'院內外'}[value]||value;
      if (field==='role') return roles[value]||value;
      if (['unit_id','owner_unit_id'].includes(field)) return unitName(value);
      if (['units','related_unit_ids'].includes(field) && Array.isArray(value)) return value.map(unitName).join('、')||'（無）';
      if (Array.isArray(value) && value.every(v=>typeof v==='string')) return value.join('\n')||'（無）';
      return typeof value==='object'?JSON.stringify(value,null,2):String(value);
    }
    function bindAuditDetails() {
      workspace.querySelectorAll('[data-audit-id]').forEach(detail=>{
        const body=detail.querySelector('[data-audit-changes]');
        detail.addEventListener('toggle',async()=>{
          if (!detail.open || body.dataset.state) return;
          body.dataset.state='loading';
          body.innerHTML='<p role="status">正在載入變更內容…</p>';
          try {
            const {changes}=await api('manage/audit/'+encodeURIComponent(detail.dataset.auditId));
            body.innerHTML=changes?.length?changes.map(({path,before,after})=>{
              const field=path.at(-1);
              const label=path.map(key=>key==='title'&&detail.dataset.auditKind==='people'?'職稱':Object.hasOwn(auditFields,key)?auditFields[key]:key).join(' › ');
              return `<section class="audit-field"><h3>${e(label)}</h3><dl><div><dt>修改前</dt><dd tabindex="0">${e(auditValue(before,field))}</dd></div><div><dt>修改後</dt><dd tabindex="0">${e(auditValue(after,field))}</dd></div></dl></section>`;
            }).join(''):'<p>這次儲存沒有變更內容欄位。</p>';
            body.dataset.state='loaded';
          } catch (error) {
            body.innerHTML=`<p role="alert">${e(error.message)} 關閉再展開可重試。</p>`;
            delete body.dataset.state;
          }
        });
      });
    }
    async function overview(serial){
      const [news,logs,stats]=await Promise.all([getContent('news'),api('manage/audit'),Promise.all([loadAnalytics(),api('manage/analytics')]).then(([,data])=>data).catch(()=>null)]);if(serial!==ticket)return;
      entries=news.sort(timeSort);
      const published=news.filter(i=>i.value.status==='published').length,drafts=news.filter(i=>['draft','pending_review'].includes(i.value.status)).length;
      const metric=(symbol,label,count,unit,note)=>`<article class="metric"><span class="metric-icon">${icon(symbol)}</span><div><div class="metric-label">${label}</div><div class="metric-value">${count}<small>${unit}</small></div><div class="metric-foot">${note}</div></div></article>`;
      const quick=(symbol,title,subtitle,destination)=>`<button type="button" class="quick-action" data-action="${destination}">${icon(symbol)}<span><strong>${title}</strong><small>${subtitle}</small></span><span class="arrow">${icon('arrow')}</span></button>`;
      frame('管理工作台',session.profile.role==='unit_admin'?'維護獲授權單位的消息、內容與成員。':'集中管理消息、單位內容與人員權限。',
        `<section class="metrics" aria-label="管理概況">${metric('file','已發布消息',published,'則','包含授權範圍內已發布的院內外消息')}${metric('clock','草稿待處理',drafts,'則','可接續編輯與發布')}${metric('building','管理單位',session.units.length,'個','目前獲授權的單位範圍')}</section>
        ${stats?window.MedManagementAnalytics.summary(stats):`<section class="panel analytics-summary"><div class="panel-heading"><p>瀏覽統計暫時無法取得。</p>${action('重試統計','analytics','chart',false)}</div></section>`}
        <div class="workspace-grid"><div><section class="panel"><div class="panel-heading"><div><h2>最近更新的消息</h2><p class="panel-subtitle">掌握內容進度，快速接續編輯。</p></div>${action('全部消息','news','arrow',false)}</div>${newsTable(entries.slice(0,4))}<div class="table-footer"><span>顯示最近 ${Math.min(entries.length,4)} 筆，共 ${entries.length} 筆消息</span></div></section><section class="panel activity-panel"><div class="panel-heading"><h2>近期操作</h2>${action('查看紀錄','audit','history',false)}</div>${logsHtml(logs.items.slice(0,3))}</section></div>
        <aside class="side-stack"><section class="panel"><div class="panel-heading"><h2>快速操作</h2></div><div class="quick-actions">${quick('plus','建立新消息','發布公告、活動與研究資訊','new-news')}${quick('building','維護單位資料','更新介紹與聯絡資訊','units')}${shell.valid('grants')?quick('shield','管理人員權限','設定角色與管理單位','grants'):quick('people','維護成員名單','更新本單位公開成員','people')}</div></section><section class="panel scope-panel"><div class="scope-heading">${icon('shield')}目前管理範圍</div><h3>${e(session.label)}</h3><p>${e(shell.scope||'尚無授權單位')}</p><p>${session.profile.role==='unit_admin'?'僅能維護獲授權單位的內容與附件。':session.profile.role==='system_admin'?'可管理全部單位、人員授權與系統設定。':'可跨單位維護內容，並管理單位管理員授權。'}</p></section></aside></div>`,action('新增消息','new-news'));
    }
    function filteredNews(){return entries.filter(entry=>(filter==='all'||entry.value.status===filter)&&`${entry.value.title}${unitName(entry.value.owner_unit_id)}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));}
    function updateNews(){const selected=filteredNews();const container=document.getElementById('news-table');if(container)container.innerHTML=newsTable(selected);const count=document.getElementById('news-count');if(count)count.textContent=`顯示 ${selected.length} 筆，共 ${entries.length} 筆消息`;workspace.querySelectorAll('[data-filter]').forEach(button=>{const active=button.dataset.filter===filter;button.classList.toggle('active',active);button.setAttribute('aria-pressed',String(active));});}
    function showNews(){
      frame('消息與發布','從草稿到發布，讓每則消息都清楚有序。',`<section class="panel"><div class="filter-bar"><div class="filter-tabs" aria-label="消息狀態">${[['all','全部消息'],['published','已發布'],['draft','草稿'],['archived','已下架']].map(([v,label])=>`<button type="button" class="filter-tab" data-filter="${v}">${label}</button>`).join('')}</div><label class="search-field">${icon('search')}<input id="news-search" aria-label="搜尋消息標題或單位" placeholder="搜尋標題或單位" value="${e(query)}"></label></div><div id="news-table"></div><div class="table-footer"><span id="news-count"></span></div></section>`,action('匯入舊消息','import-news','upload',false)+action('新增消息','new-news'));
      updateNews();document.getElementById('news-search').oninput=event=>{query=event.target.value;updateNews();};
    }
    function showUnits(){frame('單位資料','維護授權範圍內的單位介紹、服務與聯絡資訊。',`<div class="unit-grid">${entries.map((entry,index)=>{const u=entry.value;return `<article class="unit-card"><div class="unit-card-top"><span class="unit-symbol${u.short_name?' unit-symbol-custom':''}">${e(u.short_name||u.name.slice(0,1))}</span>${badge(u.status)}</div><div><h2>${e(u.name)}</h2><p>${e(u.short_description||'')}</p></div><div class="unit-card-footer">${editButton('units',index)}${action('管理消息','news','arrow',false)}</div></article>`;}).join('')||'<p class="empty">目前沒有獲授權的單位。</p>'}</div>`);}
    let personnelLoading;
    async function loadPersonnel(){
      if(!window.MedManagementPersonnel){
        if(!personnelLoading)personnelLoading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('assets/js/management-personnel.js',base);script.onload=resolve;script.onerror=()=>{personnelLoading=null;script.remove();reject(Error('人員管理介面載入失敗，請重新整理。'));};document.head.append(script);});
        await personnelLoading;
      }
      return window.MedManagementPersonnel;
    }
    async function showPersonnel(kind,serial){
      const personnel=await loadPersonnel();
      if(serial!==ticket)return;
      await personnel[kind==='people'?'mountPeople':'mountGrants']({session,api,shell,onEdit,onNew,onGrant,message,base,isCurrent:()=>serial===ticket});
    }
    function showDocuments(){frame('單位文件與表單','管理單位下載項目；對外文件顯示於所屬單位官網，院內文件僅登入後可查閱。',`<section class="panel">${table(['文件名稱','所屬單位／發布位置','類型／版本','狀態／範圍',''],entries.map((entry,index)=>{const d=entry.value;return `<tr><td>${e(d.title)}${d.is_demo?'（示意）':''}</td><td>${e(unitName(d.owner_unit_id))}<br><a href="${e(new URL(d.visibility==='internal'?'internal?unit='+encodeURIComponent(d.owner_unit_id)+'#internal-documents':d.owner_unit_id==='medresearch'?'content-page.html?page=downloads&unit=medresearch':'unit.html?unit='+encodeURIComponent(d.owner_unit_id)+'#unit-documents',base).href)}" target="_blank" rel="noopener">${d.visibility==='internal'?'院內專區':'單位文件下載'}</a></td><td>${e(d.category)} · ${e(d.version)}</td><td>${badge(d.status)}<br>${d.visibility==='internal'?'僅院內':'對外公開'}</td><td>${editButton('documents',index)}</td></tr>`;}).join(''))}</section>`,action('新增文件','new-documents'));}
    function showRecords(kind){frame(names[kind],'選擇要維護的內容，所有修改皆保存於伺服器。',`<section class="panel">${table(['內容名稱','說明',''],entries.map((entry,index)=>`<tr><td>${e(entry.value.name||entry.value.title||names[kind])}</td><td class="unit-name">${e(entry.value.summary||entry.value.description||'')}</td><td>${editButton(kind,index)}</td></tr>`).join(''))}</section>`);}
    function fileUsage(use){
      const status={published:'已發布',draft:'草稿',archived:'已下架',expired:'過期',active:'啟用',pending_review:'待確認'}[use.status]||use.status;
      return `${use.kind==='documents'?'對應文件':use.kind==='news'?'消息':'內容'}：${use.title}（${use.visibility==='internal'?'院內':'對外'}／${status}${use.relation==='original_source'?'；原始來源，目前已換檔':''}）`;
    }
    function libraryCard(file){
      const imported=file.source==='imported';
      const source=imported?`<small>原始檔名：${e(file.original_name)}</small>${file.source_url&&safeUrl(file.source_url)?`<a class="text-link" href="${e(safeUrl(file.source_url))}" target="_blank" rel="noopener">原始匯入來源：人體生物資料庫原官網 ${icon('external')}</a>`:''}${file.source_checked_at?`<small>來源查核：${e(date(file.source_checked_at))}</small>`:''}${file.source_note?`<small>來源說明：${e(file.source_note)}</small>`:''}<small>沿用既有公開 PDF，未重複上傳；原始網址保留。</small>`:'';
      return `<article class="file-card"><div class="file-preview">${file.mime.startsWith('image/')?`<img src="${e(safeUrl(file.url))}" alt="${e(file.name)}" loading="lazy">`:icon('file')}</div><div class="file-card-copy"><span class="badge">${imported?'原始匯入檔案':'後台上傳'}</span><strong>${e(file.name)}</strong><small>${e(unitName(file.unit))} · ${Math.ceil(file.size/1024)} KB</small>${source}<small>${e(file.usages?.map(fileUsage).join('；')||'目前沒有內容引用此檔案')}</small><div class="file-card-actions"><a class="text-link" href="${e(safeUrl(file.url))}" target="_blank" rel="noopener">查看檔案 ${icon('external')}</a>${file.usages?.some(use=>use.kind==='documents')?'<button type="button" class="edit-button" data-action="documents">前往文件管理</button>':''}</div></div></article>`;
    }
    async function showMedia(serial){
      const data=await api('manage/files');if(serial!==ticket)return;
      const units=[...(session.newsUnits||session.units)];if(session.profile.role!=='unit_admin'&&!units.some(u=>u.id==='medresearch'))units.push({id:'medresearch',name:'醫學研究部'});
      frame('共用檔案庫','查看授權單位的上傳檔案與原始匯入檔案；匯入項目直接沿用原檔案，不會建立重複副本。',`<section class="panel upload-panel"><form id="library-upload"><label>所屬單位<select name="unit">${units.map(u=>`<option value="${e(u.id)}">${e(u.name)}</option>`).join('')}</select></label><label>選擇檔案<input type="file" name="file" accept="image/png,image/jpeg,application/pdf" required></label><button type="submit" class="button primary">${icon('upload')}上傳檔案</button><p class="panel-subtitle">PNG、JPEG 或 PDF，每個檔案最多 ${uploadLimitMB} MB。上傳不會自動建立文件或消息；須由編輯器選用並發布。未被發布內容引用的上傳檔案不會公開。</p></form></section><div class="file-grid">${data.items.map(libraryCard).join('')||'<p class="empty">目前沒有可用檔案。</p>'}</div>`);
      const form=document.getElementById('library-upload');
      const input=form.elements.file,unitSelect=form.elements.unit,submit=form.querySelector('[type=submit]');
      input.multiple=true;input.required=false;input.setAttribute('aria-describedby','library-upload-help');
      form.querySelector('.panel-subtitle').id='library-upload-help';
      form.querySelector('.panel-subtitle').prepend('可一次多選；按住 Ctrl／Shift 選取多個檔案。');
      const summary=document.createElement('p');summary.setAttribute('role','status');
      const results=document.createElement('ul');results.className='upload-results';
      const retry=document.createElement('button');retry.type='button';retry.className='button';retry.textContent='重試失敗檔案';retry.hidden=true;
      form.append(summary,results,retry);
      let batch=[],busy=false;
      function draw(){
        results.innerHTML=batch.map(item=>`<li><strong>${e(item.file.name)}</strong><span>${e(item.status)}</span></li>`).join('');
        retry.hidden=busy||!batch.some(item=>item.failed);
      }
      input.onchange=()=>{
        if(busy)return;
        submit.disabled=false;unitSelect.disabled=false;
        batch=[...input.files].map(file=>({file,status:'待上傳',failed:false,done:false}));
        summary.textContent=batch.length?`已選擇 ${batch.length} 個檔案。`:'';draw();
      };
      async function uploadBatch(items){
        if(busy||!items.length)return;
        const unit=unitSelect.value;
        busy=true;input.disabled=true;unitSelect.disabled=true;submit.disabled=true;
        form.setAttribute('aria-busy','true');
        for(const [index,item] of items.entries()){
          if(serial!==ticket)break;
          const file=item.file;item.failed=false;item.status='上傳中…';
          summary.textContent=`正在上傳 ${index+1}／${items.length}：${file.name}`;draw();
          try{
            if(file.size>uploadLimitBytes)throw Error('檔案超限');
            const mime=file.type||(/\.pdf$/i.test(file.name)?'application/pdf':/\.png$/i.test(file.name)?'image/png':/\.jpe?g$/i.test(file.name)?'image/jpeg':'');
            if(!['image/png','image/jpeg','application/pdf'].includes(mime))throw Error('只支援 PNG、JPEG 或 PDF。');
            const result=await api('manage/files/'+encodeURIComponent(unit),'POST',file,{'Content-Type':mime,'X-File-Name':encodeURIComponent(file.name)});
            item.done=true;item.status='上傳成功';
            data.items.unshift({url:result.url,size:result.size,name:file.name,mime,unit,source:'uploaded',usages:[]});
          }catch(error){
            item.failed=true;
            item.reason=uploadFailure(file,error);
            item.status=`上傳失敗：${item.reason}`;
          }
          if(serial!==ticket)break;
          draw();
          workspace.querySelector('.file-grid').innerHTML=data.items.map(libraryCard).join('')||'<p class="empty">目前沒有可用檔案。</p>';
        }
        busy=false;
        if(serial!==ticket)return;
        input.disabled=false;unitSelect.disabled=false;submit.disabled=false;form.setAttribute('aria-busy','false');
        // Keep the original unit fixed while failed files are waiting for a retry.
        unitSelect.disabled=batch.some(item=>item.failed);
        const succeeded=batch.filter(item=>item.done).length;
        const failures=batch.filter(item=>item.failed).map(item=>({name:item.file.name,reason:item.reason}));
        summary.textContent=`上傳完成：成功 ${succeeded} 個，失敗 ${failures.length} 個。`;
        submit.disabled=batch.every(item=>item.done||item.failed);
        input.value='';draw();
        showUploadFailures({succeeded,failures,returnFocus:retry});
      }
      form.onsubmit=event=>{event.preventDefault();if(!batch.length){summary.textContent='請先選擇檔案。';input.focus();return;}void uploadBatch(batch.filter(item=>!item.done&&!item.failed));};
      retry.onclick=()=>{void uploadBatch(batch.filter(item=>item.failed));};
    }
    let analyticsLoading;
    async function loadAnalytics(){
      if(window.MedManagementAnalytics)return;
      if(!analyticsLoading)analyticsLoading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('assets/js/management-analytics.js',base);script.onload=resolve;script.onerror=()=>{analyticsLoading=null;script.remove();reject(Error('統計介面載入失敗，請重新整理。'));};document.head.append(script);});
      await analyticsLoading;
    }
    async function render(id,clear=true,newsFilter){
      if(!shell.valid(id)){message('您沒有此功能的管理權限。',true);return;}
      current=id;const serial=++ticket;filter=newsFilter||'all';query='';shell.select(id);history.replaceState(null,'','#'+id);if(clear)message('');workspace.innerHTML='<p class="empty">正在載入資料…</p>';
      if(id==='overview'){await overview(serial);return;}
      if(id==='analytics'){
        await loadAnalytics();if(serial!==ticket)return;
        frame('瀏覽統計','了解網站使用情況，掌握受到關注的內容。','<div id="management-analytics"></div>');
        await window.MedManagementAnalytics.mount({target:document.getElementById('management-analytics'),api,session,message,isCurrent:()=>serial===ticket});return;
      }
      if(id==='grants'||id==='people'){await showPersonnel(id,serial);return;}
      if(id==='media'){await showMedia(serial);return;}
      if(id==='announcements'){
        if(!window.MedAnnouncementManager)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('assets/js/announcement-manager.js',base);script.onload=resolve;script.onerror=()=>reject(Error('公告管理載入失敗，請重新整理。'));document.head.append(script);});
        if(serial!==ticket)return;
        frame('跑馬燈公告','管理全站上方的公告文字；啟用後顯示於前台。','<div id="announcement-manager"></div>');
        await window.MedAnnouncementManager.mount({target:document.getElementById('announcement-manager'),api,message,base,isCurrent:()=>serial===ticket});return;
      }
      if(id==='audit'){
        const logs=await api('manage/audit');
        if(serial===ticket){
          frame('操作紀錄','依管理範圍查看最近 500 筆操作。展開紀錄可查看修改前後的欄位內容。',`<section class="panel"><div class="panel-heading"><h2>最近操作</h2></div>${logsHtml(logs.items,true)}</section>`);
          bindAuditDetails();
        }
        return;
      }
      const result=await getContent(id);if(serial!==ticket)return;entries=result;
      if(id==='supervised'){
        const rows=entries.map(({value},index)=>`<tr><td>${e(value.label)}</td><td>${e(value.summary)}</td><td>${editButton(id,index)}</td></tr>`).join('');
        frame('督導單位介紹','維護獲授權單位的公開介紹、委員／成員與相關資源。',`<section class="panel">${table(['督導單位','摘要',''],rows)}</section>`);
      }
      else if(id==='documents'){entries.sort(timeSort);showDocuments();}
      else if(id==='news'){entries.sort(timeSort);showNews();}
      else if(id==='units')showUnits();
      else if(['site','theme'].includes(id)&&entries.length)await onEdit(id,entries[0]);else showRecords(id);
    }
    workspace.addEventListener('click',event=>{
      const edit=event.target.closest('[data-edit]'),grant=event.target.closest('[data-grant]'),tab=event.target.closest('[data-filter]');
      if(edit){const entry=entries[Number(edit.dataset.edit)];if(entry)Promise.resolve(onEdit(edit.dataset.kind,entry)).catch(error=>message(error.message,true));return;}
      if(grant){onGrant(grants[Number(grant.dataset.grant)]);return;}
      if(tab){filter=tab.dataset.filter;updateNews();return;}
      const id=event.target.closest('[data-action]')?.dataset.action;if(!id)return;
      if(id==='new-documents'){Promise.resolve(onNew('documents')).catch(error=>message(error.message,true));return;}
      if(id==='new-news'||id==='new-people'){Promise.resolve(onNew(id==='new-news'?'news':'people')).catch(error=>message(error.message,true));return;}
      if(id==='new-grant'){onGrant({identity:'',role:'unit_admin',units:[],active:true});return;}
      if(id==='import-news'){Promise.resolve(onImport()).catch(error=>message(error.message,true));return;}
      render(id).catch(error=>message(error.message,true));
    });
    return {render,loadPersonnel,invalidate(){return ++ticket;},token:()=>ticket,isCurrent:serial=>serial===ticket,current:()=>current};
  }
  window.MedManagementViews={create};
})();
