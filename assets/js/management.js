(async function () {
  'use strict';
  const base = new URL('../../', document.currentScript.src);
  const workspace = document.getElementById('workspace');
  const status = document.getElementById('status');
  const names = {documents:'單位文件與表單',units:'單位資料',news:'消息與發布',people:'單位成員',pages:'一般內容頁',services:'首頁服務',site:'網站資訊與導覽',theme:'共用外觀設定'};
  const roles = {unit_admin:'單位管理員',site_admin:'醫研部總管理員',system_admin:'系統管理員'};
  let session, shell, views;
  const supervisedFields = [
    ['summary', '摘要', 300],
    ['introduction', '單位介紹', 5000],
    ['responsibilities', '主要任務（每行一項）', null],
  ];
  const supervisedGroups = [
    {key:'members', title:'委員／成員', add:'新增成員', limit:80, fields:[
      ['name','公開姓名',100,true], ['role','職稱或委員身分',160],
      ['bio','公開介紹',2000,false,true], ['href','公開介紹連結',2048],
    ]},
    {key:'supplementary', title:'補充區塊', add:'新增補充區塊', limit:12, fields:[
      ['title','標題',120,true], ['text','內容',4000,true,true],
    ]},
    {key:'resource_links', title:'相關連結', add:'新增相關連結', limit:30, fields:[
      ['label','連結名稱',150,true], ['href','公開網址或本站相對路徑',2048,true],
    ]},
  ];
  const esc = value => String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const message = (text, error=false) => {status.textContent=text;status.className=error?'status-message error':'status-message';status.hidden=!text;};
  async function api(path, method='GET', data, extraHeaders={}) {
    const binary=data instanceof Blob;
    const response = await fetch(new URL('api/'+path,base), {method,headers:{'Content-Type':binary?data.type:'application/json',...extraHeaders,'X-CSRF-Token':session?.csrf||''},body:data===undefined?undefined:binary?data:JSON.stringify(data)});
    if (response.status === 413 && binary) {
      const error = Error(window.MedManagementShell.uploadFailure(data,{status:413}));
      error.status = response.status;
      throw error;
    }
    if(!response.headers.get('content-type')?.includes('application/json'))throw Error('伺服器暫時無法使用，請稍後再試。');
    const result=await response.json();
    if(!response.ok)throw Error(typeof result.detail==='string'?result.detail:'操作失敗，請檢查欄位或重新登入。');
    return result;
  }
  function button(label, action, parent=workspace) {const b=document.createElement('button');b.type='button';b.className='button small';b.textContent=label;b.onclick=()=>Promise.resolve().then(action).catch(e=>message(e.message,true));parent.append(b);return b;}
  function field(key,label,value='',type='text'){if(key==='short_description')return `<label>${esc(label)}<textarea name="short_description" required rows="3" aria-describedby="unit-summary-help unit-summary-count">${esc(value)}</textarea></label><small id="unit-summary-help">1–100 字；用於醫研部首頁、隸屬單位與資源卡片，不會改動完整介紹。</small><p id="unit-summary-count" role="status"></p>`;return `<label>${esc(label)}${type==='textarea'?`<textarea name="${key}">${esc(value)}</textarea>`:`<input name="${key}" type="${type}" value="${esc(value)}">`}</label>`;}
  function options(values,current){return values.map(([v,l])=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(l)}</option>`).join('');}
  function unitOptions(current,choices=session.units){current||=new URLSearchParams(location.search).get('unit');const units=[...choices];if(session.profile.role!=='unit_admin'&&!units.some(u=>u.id==='medresearch'))units.push({id:'medresearch',name:'醫學研究部'});return options(units.map(u=>[u.id,u.name]),current);}
  function submit(form, action){form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('[type=submit]');b.disabled=true;try{await action();}catch(err){message(err.message,true);}finally{b.disabled=false;}};}
  async function list(kind){return views.render(kind);}
  function newEntry(kind){if(kind==='documents')return edit(kind,{value:{id:'doc-'+crypto.randomUUID(),title:'',summary:'',category:'申請表單',version:'1.0',status:'draft',visibility:'public',is_demo:false,file:{}},revision:null});return edit(kind,{value:{id:(kind==='news'?'news-':'person-')+crypto.randomUUID(),...(kind==='news'?{title:'',summary:'',category:'',content:[],visibility:'public',status:'draft',attachments:[],cover_image:'',cover_alt:'',published_at:'',expires_at:''}:{name:'',title:'',bio:'',visibility:'public'})},revision:null});}
  function formRoute(kind){const serial=views.invalidate();shell.select(kind);history.replaceState(null,'','#'+kind);return serial;}
  function decorate(title,description){
    const panel=document.createElement('section');panel.className='editor-panel';
    panel.append(...workspace.childNodes);shell.frame(title,description,'');workspace.append(panel);
  }
  async function legacyNews() {
    const serial=formRoute('news');
    if (!window.MedLegacyNews) await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('assets/js/legacy-news.js', base);
      script.onload = resolve;
      script.onerror = () => reject(Error('無法載入舊消息匯入功能，請重新載入或確認部署。'));
      document.head.append(script);
    });
    // Migration reads existing records only; all new writes use the authenticated API.
    let raw;
    try { raw = window.localStorage.getItem('medresearch_demo_news'); }
    catch { throw Error('瀏覽器禁止讀取舊資料；不影響新版消息保存，請由維運協助取回舊資料。'); }
    const {items, skipped} = window.MedLegacyNews.parse(raw);
    const saved = await api('manage/content/news');
    if(!views.isCurrent(serial))return;
    const existing = new Set(saved.items.map(entry => entry.value.id));
    const authorized = new Set(session.newsUnits.map(unit => unit.id));
    if (session.profile.role !== 'unit_admin') authorized.add('medresearch');
    workspace.innerHTML = '<h2>匯入舊消息到伺服器</h2><p>這裡只讀取此瀏覽器原有的舊消息。請先預覽，再匯入為伺服器草稿；確認內容後可於「消息與發布」發布。匯入不會刪除舊資料，也不會自動覆蓋已有消息。</p>';
    if (skipped) { const p=document.createElement('p');p.textContent=`有 ${skipped} 筆格式不完整或重複資料未列入，原資料仍保留。`;workspace.append(p); }
    if (!items.length) { const p=document.createElement('p');p.textContent='這個瀏覽器找不到可匯入的舊消息。請用原本發布時的電腦、瀏覽器及使用者設定檔開啟本管理中心。';workspace.append(p); }
    for (const item of items) {
      const row=document.createElement('article');row.className='item';
      row.innerHTML=`<h3>${esc(item.title)}</h3><p>原消息編號：${esc(item.id)}</p>`;
      if (existing.has(item.id)) { const p=document.createElement('p');p.textContent='伺服器已有此消息，將保留現有內容。';row.append(p); }
      else if (item.owner_unit_id && !authorized.has(item.owner_unit_id)) { const p=document.createElement('p');p.textContent='此消息所屬單位不在您的授權範圍，請由系統管理員處理。';row.append(p); }
      else button('預覽並匯入', () => previewLegacyNews(item), row);
      workspace.append(row);
    }
    decorate('匯入舊消息','將原瀏覽器的舊消息保存到正式伺服器。');
  }
  function previewLegacyNews(item) {
    const serial=formRoute('news');
    const preferred = session.newsUnits.some(unit => unit.id === item.owner_unit_id) ||
      (session.profile.role !== 'unit_admin' && item.owner_unit_id === 'medresearch') ? item.owner_unit_id : undefined;
    workspace.innerHTML=`<h2>匯入舊消息：${esc(item.title)}</h2><p>${esc(item.summary || '')}</p>${item.content.map(p=>`<p>${esc(p)}</p>`).join('')}<p>匯入後保留原消息編號及原發布日期，先存為草稿；圖片與附件請在發布前核對，僅有瀏覽器預覽的檔案需要重新上傳。</p><form id="legacy-import"><label>所屬單位<select name="unit">${unitOptions(preferred,session.newsUnits)}</select></label><button type="submit">匯入為伺服器草稿</button></form>`;
    const form=document.getElementById('legacy-import');
    submit(form,async()=>{
      const result=await api(`manage/content/news/${encodeURIComponent(item.id)}`,'PUT',{
        value:item, unit:form.elements.unit.value, revision:null
      });
      if(!views.isCurrent(serial))return;
      message('舊消息已保存到伺服器，原網址編號保留。請核對內容，再選擇發布。');
      await edit('news',result);
    });
    button('返回舊消息列表',legacyNews);
    decorate('匯入舊消息','核對內容後保存為伺服器草稿。');
  }
  function editSupervisedMembers(area, records, group, fieldMarkup, bindMemberDrag) {
    area.innerHTML=`<legend>${group.title}</legend><p>拖曳或使用上下移按鈕調整順序，再按「儲存介紹」。</p><p role="status" data-member-status></p><ol data-rows class="supervised-members"></ol><button type="button" class="button" data-member-add>${group.add}</button>`;
    const rows=area.querySelector('[data-rows]');
    const add=area.querySelector('[data-member-add]');
    const status=area.querySelector('[data-member-status]');
    let nextId=0;
    function refresh() {
      const count=rows.children.length;
      [...rows.children].forEach((row,index)=>{
        row.querySelector('[data-position]').textContent=index+1;
        row.querySelector('[data-up]').disabled=index===0;
        row.querySelector('[data-down]').disabled=index===count-1;
      });
      add.disabled=count>=group.limit;
    }
    function move(row,target,control) {
      if(!target||row===target)return;
      const entries=[...rows.children];
      const index=entries.indexOf(target);
      if(entries.indexOf(row)<index)target.after(row);
      else target.before(row);
      refresh();
      const name=row.querySelector('[data-name]').textContent;
      status.textContent=`${name}已移到第 ${index+1} 位，請儲存介紹。`;
      (control?.disabled ? row.querySelector(control.hasAttribute('data-up')?'[data-down]':'[data-up]') : control||row.querySelector('[data-drag]')).focus();
    }
    function addRow(record={}, focus=false) {
      const row=document.createElement('li');
      const editorId=`supervised-member-fields-${++nextId}`;
      row.dataset.memberRow='';
      row.innerHTML=`<div class="supervised-member-line"><div class="member-position"><button type="button" class="drag-handle" data-drag>⠿</button><span data-position></span></div><div class="supervised-member-name"><strong data-name></strong><span data-role></span></div><div class="personnel-actions"><button type="button" class="edit-button" data-up>↑ 上移</button><button type="button" class="edit-button" data-down>↓ 下移</button><button type="button" class="edit-button" data-member-edit aria-expanded="false" aria-controls="${editorId}">編輯</button></div></div><div id="${editorId}" class="supervised-member-fields" hidden>${fieldMarkup(group,record)}<button type="button" class="edit-button danger-text" data-member-remove>移除此成員</button></div>`;
      const nameField=row.querySelector('[data-supervised-field="name"]');
      const roleField=row.querySelector('[data-supervised-field="role"]');
      const editor=row.querySelector('.supervised-member-fields');
      const editButton=row.querySelector('[data-member-edit]');
      function updateSummary() {
        const name=nameField.value.trim()||'新成員';
        row.querySelector('[data-name]').textContent=name;
        row.querySelector('[data-role]').textContent=roleField.value.trim();
        for(const [selector,label] of [['[data-drag]','拖曳調整'],['[data-up]','上移'],['[data-down]','下移']]) {
          row.querySelector(selector).setAttribute('aria-label',label+name);
        }
        editButton.setAttribute('aria-label','編輯'+name);
      }
      function toggle(open) {
        editor.hidden=!open;
        editButton.setAttribute('aria-expanded',String(open));
      }
      row.addEventListener('input',updateSummary);
      row.addEventListener('invalid',()=>toggle(true),true);
      row.querySelector('[data-up]').onclick=event=>move(row,row.previousElementSibling,event.currentTarget);
      row.querySelector('[data-down]').onclick=event=>move(row,row.nextElementSibling,event.currentTarget);
      editButton.onclick=()=>{const open=editor.hidden;toggle(open);if(open)nameField.focus();};
      row.querySelector('[data-member-remove]').onclick=()=>{
        const next=row.nextElementSibling||row.previousElementSibling;
        row.remove();
        refresh();
        status.textContent='已移除此成員，請儲存介紹。';
        (next?.querySelector('[data-member-edit]')||add).focus();
      };
      updateSummary();
      rows.append(row);
      if(focus){refresh();toggle(true);nameField.focus();}
    }
    records.forEach(record=>addRow(record));
    refresh();
    add.onclick=()=>addRow({},true);
    bindMemberDrag(rows,'[data-member-row]',move);
  }
  async function edit(kind,entry){
    const serial=formRoute(kind);
    if(kind==='supervised'){
      const {bindMemberDrag}=await views.loadPersonnel();
      if(!views.isCurrent(serial))return;
      const item=entry.value;
      const fields=supervisedFields.map(([key,label,max])=>{
        const value=key==='responsibilities' ? item[key].join('\n') : item[key];
        return `<label>${label}<textarea name="${key}" required rows="${key==='summary'?3:6}" ${max?`maxlength="${max}"`:''}>${esc(value)}</textarea></label>`;
      }).join('');
      workspace.innerHTML=`<h2>${esc(item.label)}</h2><form id="supervised-editor">${fields}<p>主要任務可填 1–20 項，每項最多 500 字。</p><div data-supervised-groups></div><button type="submit">儲存介紹</button></form><div id="supervised-actions" class="actions"></div>`;
      const form=document.getElementById('supervised-editor');
      const groups=form.querySelector('[data-supervised-groups]');
      const fieldMarkup=(group,record)=>group.fields.map(([key,label,max,required,multiline])=>{
        const attrs=`data-supervised-field="${key}" maxlength="${max}" ${required?'required':''}`;
        const value=esc(record[key]||'');
        return `<label>${label}${multiline?`<textarea ${attrs} rows="3">${value}</textarea>`:`<input ${attrs} type="text" value="${value}">`}</label>`;
      }).join('');
      for(const group of supervisedGroups){
        const area=document.createElement('fieldset');
        area.dataset.group=group.key;
        groups.append(area);
        if(group.key==='members'){
          editSupervisedMembers(area,item.members||[],group,fieldMarkup,bindMemberDrag);
          continue;
        }
        area.innerHTML=`<legend>${group.title}</legend><div data-rows></div><button type="button" class="button">${group.add}</button>`;
        const rows=area.querySelector('[data-rows]');
        const add=area.querySelector('button');
        const updateLimit=()=>{add.disabled=rows.children.length>=group.limit;};
        const addRow=(record={},focus=false)=>{
          const row=document.createElement('fieldset');
          row.className='supervised-edit-row';
          row.innerHTML=`<legend>${group.title}項目</legend>${fieldMarkup(group,record)}<button type="button" class="button">移除此項</button>`;
          row.querySelector('button').onclick=()=>{
            const next=row.nextElementSibling||row.previousElementSibling;
            row.remove();
            updateLimit();
            (next?.querySelector('input')||add).focus();
          };
          rows.append(row);
          updateLimit();
          if(focus)row.querySelector('input').focus();
        };
        for(const record of item[group.key]||[])addRow(record);
        add.onclick=()=>addRow({},true);
      }
      submit(form,async()=>{
        const value=Object.fromEntries(supervisedFields.map(([key])=>[key,form.elements[key].value.trim()]));
        value.responsibilities=value.responsibilities.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
        for(const group of supervisedGroups){
          const rows=groups.querySelector(`[data-group="${group.key}"] [data-rows]`);
          value[group.key]=[...rows.children].map(row=>Object.fromEntries(
            [...row.querySelectorAll('[data-supervised-field]')].map(input=>[input.dataset.supervisedField,input.value.trim()])
          ));
        }
        const result=await api(`manage/content/supervised/${encodeURIComponent(item.id)}`,'PUT',{value,revision:entry.revision});
        if(!views.isCurrent(serial))return;
        message('已儲存督導單位介紹。公開頁面重新載入後會顯示更新。');
        await edit(kind,result);
      });
      const actions=document.getElementById('supervised-actions');
      button('返回列表',()=>list(kind),actions);
      button('查看歷史版本',()=>showHistory(kind,entry),actions);
      decorate('編輯督導單位','請填寫經確認可公開的內容。已公開的介紹在儲存後更新。');
      return;
    }
    if(['documents','news','people'].includes(kind)&&!window.MedFilePicker){
      await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('assets/js/file-picker.js',base);script.onload=resolve;script.onerror=()=>reject(Error('檔案選用介面載入失敗，請重新整理。'));document.head.append(script);});
      if(!views.isCurrent(serial))return;
    }
    if(kind==='documents'){
      if(!window.MedDocumentEditor)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('assets/js/document-editor.js',base);script.onload=resolve;script.onerror=()=>reject(Error('文件表單載入失敗，請重新載入。'));document.head.append(script);});
      if(!views.isCurrent(serial))return;
      shell.frame(entry.revision?'編輯文件':'新增文件','上傳文件後儲存草稿或發布。','<section id="document-editor-host" class="editor-panel"></section>');
      window.MedDocumentEditor.mount({target:document.getElementById('document-editor-host'),entry,session,base,api,message,onSaved:result=>edit('documents',result),onBack:()=>list('documents'),onHistory:()=>showHistory('documents',entry)});return;
    }
    if(kind==='news') {
      if(!window.MedNewsEditor)await new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src=new URL('assets/js/news-editor.js',base);
        script.onload=resolve;script.onerror=()=>reject(Error('無法載入消息表單，請重新載入或確認部署。'));document.head.append(script);
      });
      if(!views.isCurrent(serial))return;
      shell.frame(entry.revision?'編輯消息':'新增消息','填寫消息內容，圖片與附件可直接上傳。','<div class="editor-layout"><section id="news-editor-host" class="editor-panel"></section></div>');
      window.MedNewsEditor.mount({target:document.getElementById('news-editor-host'),entry,session,base,api,message,
        onSaved:result=>edit('news',result),onBack:()=>list('news'),onHistory:()=>showHistory('news',entry)});
      return;
    }
    if(kind==='people'){
      if(!document.getElementById('member-profile-style')){const style=document.createElement('link');style.id='member-profile-style';style.rel='stylesheet';style.href=new URL('assets/css/member-profile.css',base);document.head.append(style);}
      for(const [name,file] of [['MedMemberText','member-text.js'],['MedMemberPublications','member-publications.js'],['MedMemberProfileEditor','member-profile-editor.js']])if(!window[name])await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('assets/js/'+file,base);script.onload=resolve;script.onerror=()=>reject(Error('個人介紹編輯器載入失敗'));document.head.append(script);});
      if(!views.isCurrent(serial))return;
    }
    const v=kind==='units'?{...entry.value,short_name:entry.value.short_name||''}:entry.value; const editable={}; const lists={services:'主要業務（每行一項）',goals:'發展目標（每行一項）',research_fields:'研究領域（每行一項）'};
    const labels={name:'名稱',title:'標題',summary:'摘要',short_description:'單位摘要（縮版介紹）',full_description:'完整介紹',purpose:'成立宗旨',bio:'簡介',category:'分類',cover_image:'封面圖片路徑',cover_alt:'圖片替代文字',notice:'網站頂端公告',description:'說明',display_order:'排序',published_at:'發布日期',expires_at:'截止日期',accent:'主色（例如 #125c4b）',width:'版面寬度（1100、1200、1320）'};
    let fields='';
    if(kind==='units')fields+=`<label>單位簡稱<input name="short_name" value="${esc(v.short_name)}" aria-describedby="unit-short-name-help"></label><small id="unit-short-name-help">6 字以內；用於後台單位卡片與單位子站識別。留空保留原本的自動縮寫。</small>`;
    for(const [key,label] of Object.entries(labels)){
      if(!(key in v))continue;
      if(kind==='site'&&key==='notice')continue; // Managed in the dedicated announcement screen.
      if(kind==='units'&&session.profile.role==='unit_admin'&&['name','display_order'].includes(key))continue;
      editable[key]=typeof v[key];if(kind==='theme'&&key==='width'){fields+=`<label>版面寬度<select name="width">${options(['1100','1200','1320'].map(w=>[w,w+' px']),String(v.width))}</select></label>`;continue;}fields+=field(key,kind==='people'&&key==='title'?'職稱':label,v[key],key==='accent'?'color':['summary','short_description','full_description','purpose','bio','description'].includes(key)?'textarea':key==='display_order'?'number':'text');
    }
    for(const [key,label] of Object.entries(lists))if(!(kind==='units'&&v.id==='biobank'&&key==='goals')&&Array.isArray(v[key])&&v[key].every(x=>typeof x==='string'))fields+=field('list_'+key,label,v[key].join('\n'),'textarea');
    if(kind==='units')for(const [key,label] of Object.entries({person:'聯絡窗口',phone:'電話',email:'電子郵件',address:'地址'}))fields+=field('contact_'+key,label,v.contact?.[key]||'');
    if(kind==='news')fields+=field('paragraphs','本文（空白行分段）',(v.content||[]).join('\n\n'),'textarea')+`<label>狀態<select name="status">${options([['draft','草稿'],['published','發布'],['expired','過期'],['archived','下架／封存'],['pending_review','待確認']],v.status)}</select></label>`;
    if(['news','people'].includes(kind))fields+=`<label>顯示範圍<select name="visibility">${options([['public','公開'],['internal','僅院內'],['both','院內外']],v.visibility)}</select></label>`;
    if(kind==='people')fields+=`<div id="department-person-fields"><label>本部顯示區域<select name="department_group">${options([['members','本部成員'],['leadership','組織與主管']],v.department_group||'members')}</select></label>${field('profile_href','公開介紹連結（選填）',v.profile_href||'')}<p>主管與成員引用同一筆資料；新增公開成員不會授予登入或管理權限。</p></div>`;
    if(kind==='people')fields+=`<div id="biobank-person-fields"><label>主管及成員分組<select name="biobank_group">${options([
      ['','依職稱分類'],['leadership','管理主管'],['administration','行政管理'],['specimen','檢體管理組'],['information','資訊管理組'],['other','其他公開成員']
    ],v.biobank_group||'')}</select></label><p>已公開的成員會顯示在生庫的「組織架構與倫理監督」。</p></div>`;
    let accountChoices;
    if(kind==='people'&&session.profile.role!=='unit_admin'){
      const data=await api('manage/grants');if(!views.isCurrent(serial))return;
      const unit=v.unit_id||new URLSearchParams(location.search).get('unit')||session.units[0]?.id;
      const choices=data.items.filter(g=>g.role!=='unit_admin'||g.units.includes(unit)).map(g=>[g.identity,`${g.name||g.identity}（${g.identity}）`]);
      for(const id of data.bootstrap||[])choices.push([id,id+'（伺服器保留）']);
      accountChoices=selected=>[['','不關聯帳號'],...data.items.filter(g=>g.role!=='unit_admin'||g.units.includes(selected)).map(g=>[g.identity,`${g.name||g.identity}（${g.identity}）`]),...(data.bootstrap||[]).map(id=>[id,id+'（伺服器保留）'])];
      fields+=`<label>關聯管理帳號（選填）<select name="account_identity">${options([['','不關聯帳號'],...choices],v.account_identity||'')}</select></label><p>只以明確指定的識別值關聯，不會依姓名自動比對。刪除成員時，確認視窗會說明是否一併移除此單位授權。</p>`;
    }
    if(kind==='news'&&session.profile.role!=='unit_admin')fields+=`<label><input type="checkbox" name="featured" ${v.featured?'checked':''}>首頁推薦</label>`;
    if(!entry.revision)fields=`<label>所屬單位<select name="unit">${kind==='people'?options(session.units.map(u=>[u.id,u.name]),new URLSearchParams(location.search).get('unit')):unitOptions()}</select></label>`+fields;
    workspace.innerHTML=`<h2>編輯${names[kind]}</h2><form id="editor">${fields}<details><summary>進階內容欄位（服務、聯絡資料、段落、附件與選單等）</summary><p>保留原有欄位結構；上方表單欄位會覆蓋此處對應值。</p><label>完整內容 JSON<textarea name="advanced" rows="18">${esc(JSON.stringify(v,null,2))}</textarea></label></details><button type="submit">儲存${kind==='news'?'／套用發布狀態':''}</button></form><div id="edit-actions" class="actions"></div><div id="versions"></div>`;
    const form=document.getElementById('editor');
    let biobankPreviewValues,applyBiobank;
    if(kind==='units'&&v.id==='biobank'){
      const host=document.createElement('div');
      const advanced=form.querySelector('details');
      const save=form.querySelector('button[type="submit"]');
      save.disabled=true;
      advanced.before(host);
      try{
        const [navigation,previewData,documentData]=await Promise.all([
          fetch(new URL('data/biobank-navigation.json',base)).then(response=>response.json()),
          session.biobank_ui_preview ? fetch(new URL('biobank-preview-data.json',base)).then(r=>r.ok?r.json():null) : null,
          api('manage/content/documents'),
          window.MedBiobankEditor||new Promise((resolve,reject)=>{
            const script=document.createElement('script');
            script.src=new URL('assets/js/biobank-editor.js',base);
            script.onload=resolve;script.onerror=reject;document.head.append(script);
          })
        ]);
        if(!views.isCurrent(serial))return;
        const documents=(documentData?.items||[]).map(entry=>entry.value).filter(doc=>doc.owner_unit_id==='biobank');
        applyBiobank=window.MedBiobankEditor.mount(host,v,navigation,previewData,documents);
        const common=document.createElement('details');
        common.className='biobank-editor-common';
        common.innerHTML='<summary>共用單位設定</summary>';
        while(form.firstElementChild!==host)common.append(form.firstElementChild);
        host.before(common);
        const actions=document.createElement('div');
        actions.className='biobank-editor-save';
        save.before(actions);
        actions.append(save);
        save.textContent='儲存生庫網站內容';
        if(session.profile.role==='unit_admin')advanced.hidden=true;
      }catch(error){host.textContent='無法載入人體生物資料庫網站編輯器，請重新整理。';}
      finally{save.disabled=false;}
    }
    if(kind==='units'&&v.id==='biobank'&&session.biobank_ui_preview){
      const host=document.createElement('div');
      const save=form.querySelector('button[type="submit"]');
      save.disabled=true;
      form.querySelector('details').before(host);
      host.textContent='正在載入改版預覽欄位…';
      try {
        const [model]=await Promise.all([
          fetch(new URL('biobank-preview-data.json',base),{cache:'no-store'}).then(response=>{
            if(!response.ok)throw Error('無法讀取改版預覽欄位');
            return response.json();
          }),
          window.MedBiobankPreviewEditor||new Promise((resolve,reject)=>{
            const script=document.createElement('script');
            script.src=new URL('assets/js/biobank-preview-editor.js',base);
            script.onload=resolve;
            script.onerror=()=>reject(Error('無法載入改版預覽編輯器'));
            document.head.append(script);
          })
        ]);
        if(!views.isCurrent(serial))return;
        const saved=v.biobank_preview;
        if(saved){
          model.statisticsDate=saved.statisticsDate??model.statisticsDate;
          model.resources.registrations=saved.registrations??model.resources.registrations;
          model.resources.specimens=saved.specimens??model.resources.specimens;
          model.faq=saved.faq??model.faq;
        }
        biobankPreviewValues=window.MedBiobankPreviewEditor.mount(host,model);
      }catch(error){host.textContent=error.message;}
      finally{save.disabled=false;}
    }
    let memberProfileEditor;
    if(kind==='people'){
      const host=document.createElement('div');form.querySelector('details').before(host);
      memberProfileEditor=window.MedMemberProfileEditor.mount({target:host,person:v,base,api,unit:()=>v.unit_id||form.elements.unit?.value,saved:!!entry.revision,message});
    }
    if(kind==='people'){
      const region=document.getElementById('department-person-fields');
      const biobankRegion=document.getElementById('biobank-person-fields');
      const toggle=()=>{const unit=v.unit_id||form.elements.unit?.value;region.hidden=unit!=='medresearch';biobankRegion.hidden=unit!=='biobank';};
      form.elements.unit?.addEventListener('change',toggle);toggle();
    }
    if(kind==='units'){
      const shortInput=form.elements.short_name;
      const checkShort=()=>shortInput.setCustomValidity(Array.from(shortInput.value.trim()).length>6?'單位簡稱請填寫 6 字以內':'');shortInput.oninput=checkShort;checkShort();
      const input=form.elements.short_description,counter=document.getElementById('unit-summary-count');
      const count=()=>{const length=Array.from(input.value.trim()).length;counter.textContent=`${length} / 100 字`;input.setCustomValidity(length<1||length>100?'單位摘要請填寫 1–100 字':'');};input.oninput=count;count();
    }
    if(accountChoices&&form.elements.unit)form.elements.unit.onchange=()=>{const select=form.elements.account_identity;select.innerHTML=options(accountChoices(form.elements.unit.value),select.value);};
    submit(form,async()=>{
      const value=JSON.parse(form.elements.advanced.value);
      for(const [key,type] of Object.entries(editable))value[key]=type==='number'?Number(form.elements[key].value):form.elements[key].value;
      for(const key of Object.keys(lists))if(form.elements['list_'+key])value[key]=form.elements['list_'+key].value.split('\n').filter(Boolean);
      if(kind==='units'){value.short_name=form.elements.short_name.value.trim();for(const key of ['person','phone','email','address']){value.contact||={};value.contact[key]=form.elements['contact_'+key].value;}}
      if(applyBiobank)applyBiobank(value);
      if(biobankPreviewValues)value.biobank_preview=biobankPreviewValues();
      if(kind==='news'){value.content=form.elements.paragraphs.value.split(/\n\s*\n/).filter(Boolean);value.status=form.elements.status.value;if(form.elements.featured)value.featured=form.elements.featured.checked;}
      if(form.elements.visibility)value.visibility=form.elements.visibility.value;
      if(kind==='people'&&form.elements.account_identity)value.account_identity=form.elements.account_identity.value;
      if(memberProfileEditor)value.profile=memberProfileEditor.value();
      if(kind==='people'&&(v.unit_id||form.elements.unit?.value)==='medresearch'){
        value.department_group=form.elements.department_group.value;value.profile_href=form.elements.profile_href.value.trim();
      }
      if(kind==='people'&&(v.unit_id||form.elements.unit?.value)==='biobank')value.biobank_group=form.elements.biobank_group.value;
      const result=await api(`manage/content/${kind}/${encodeURIComponent(v.id)}`,'PUT',{value,revision:entry.revision,unit:form.elements.unit?.value});
      if(!views.isCurrent(serial))return;
      message('已儲存至伺服器。公開內容將於重新載入網站後更新。');await edit(kind,result);
    });
    const actions=document.getElementById('edit-actions');button('返回列表',()=>list(kind),actions);
    if(entry.revision)button('查看歷史版本',()=>showHistory(kind,entry),actions);
    decorate('編輯'+names[kind],kind==='theme'?'調整公開網站的共用主色與容器寬度。':'所有修改依目前角色與單位範圍驗證，並保存至伺服器。');
  }
  async function showHistory(kind,entry){
    const serial=views.token();
    const versions=await api(`manage/history/${kind}/${encodeURIComponent(entry.value.id)}`);
    if(!views.isCurrent(serial))return;
    let target=workspace.querySelector('#versions');
    if(!target){target=document.createElement('div');target.id='versions';target.className='editor-panel history-panel';workspace.append(target);}
    target.innerHTML='<h3>歷史版本</h3><p>先檢視內容，再載入編輯表單並按儲存完成回復。</p>';
    for(const h of versions.items.reverse()){
      const d=document.createElement('details');d.innerHTML=`<summary>${esc(h.time)}</summary><pre>${esc(JSON.stringify(h.value,null,2))}</pre>`;
      button('載入此版本',()=>edit(kind,{value:h.value,revision:entry.revision}),d);target.append(d);
    }
  }
  async function grants(){return views.render('grants',false);}
  function grantForm(g){
    const serial=formRoute('grants');
    workspace.innerHTML=`<h2>${g.revision?'調整':'新增'}人員授權</h2><form id="grant">${field('identity','員編／識別值',g.identity)}${field('name','姓名（選填）',g.name||'')}<label>角色<select name="role">${options(Object.entries(roles).filter(([k])=>session.profile.role==='system_admin'||k==='unit_admin'),g.role)}</select></label><fieldset><legend>管理單位（單位管理員必選，可複選）</legend>${session.units.map(u=>`<label><input type="checkbox" name="units" value="${esc(u.id)}" ${g.units.includes(u.id)?'checked':''}>${esc(u.name)}</label>`).join('')}</fieldset><label><input type="checkbox" name="active" ${g.active?'checked':''}>啟用此授權</label><button type="submit">儲存授權</button></form>`;
    const form=document.getElementById('grant');if(g.revision)form.elements.identity.readOnly=true;
    const scopeHelp=document.createElement('p');scopeHelp.textContent='管理醫學研究部本部，請選「單位管理員」並勾選「醫學研究部（本部）」。醫研部總管理員是跨單位權限。';form.querySelector('fieldset').before(scopeHelp);
    const canGrantSupervised=session.profile.role==='system_admin';
    if(canGrantSupervised){
      const scope=document.createElement('fieldset');
      scope.innerHTML=`<legend>督導單位介紹、消息發布與附件管理（選填）</legend>${session.supervised_units.map(unit=>`<label><input type="checkbox" name="supervised_units" value="${esc(unit.id)}" ${g.supervised_units?.includes(unit.id)?'checked':''}>${esc(unit.name)}</label>`).join('')}`;
      form.querySelector('fieldset').after(scope);
      const update=()=>{scope.hidden=scope.disabled=form.elements.role.value!=='unit_admin';};
      form.elements.role.addEventListener('change',update);update();
    }
    submit(form,async()=>{
      const role=form.elements.role.value;
      const checked=name=>[...form.querySelectorAll(`[name=${name}]:checked`)].map(input=>input.value);
      const payload={identity:form.elements.identity.value,name:form.elements.name.value,role,units:checked('units'),active:form.elements.active.checked,revision:g.revision||null};
      if(canGrantSupervised && role==='unit_admin')payload.supervised_units=checked('supervised_units');
      await api('manage/grants','PUT',payload);
      if(!views.isCurrent(serial))return;
      message('授權已更新，所有後續操作會立即使用新權限。');await grants();
    });
    button('返回人員列表',grants);
    decorate(g.revision?'調整人員授權':'新增人員授權','請設定對方的管理角色與單位；不會切換您目前的身分。');
  }
  try{
    session=await api('manage');
    session.newsUnits=[...session.units,...(session.supervised_units||[]).map(u=>({...u,name:u.name+'（督導單位）'}))];
    shell=window.MedManagementShell.create(session,base,id=>views.render(id).catch(error=>message(error.message,true)));
    views=window.MedManagementViews.create({session,base,api,shell,onEdit:edit,onNew:newEntry,onGrant:grantForm,onImport:legacyNews,message});
    document.getElementById('notifications').onclick=()=>views.render('news',true,'draft').catch(error=>message(error.message,true));
    window.addEventListener('hashchange',()=>{const id=location.hash.slice(1)||'overview';views.render(shell.valid(id)?id:'overview').catch(error=>message(error.message,true));});
    const initial=location.hash.slice(1)||'overview';
    await views.render(shell.valid(initial)?initial:'overview');
  }catch(error){
    message(error.message,true);
    if(!session)document.getElementById('role-label').textContent='尚未取得管理權限';
  }
})();
