/* Edit the same sections rendered by the public biobank pages. */
(function(){
  'use strict';
  function mount(host,unit,navigation,previewData,documents=[]){
    const e=window.MedManagementShell.esc;
    const updates=[];
    function text(parent,label,object,key,multiline=false,type='text'){
      const wrap=document.createElement('label');
      wrap.textContent=label;
      const input=document.createElement(multiline?'textarea':'input');
      if(!multiline)input.type=type;
      const present=Object.hasOwn(object,key),original=object[key]??'';
      input.value=Array.isArray(original)?original.join('\n'):original;
      const initial=input.value;
      if(multiline)input.rows=Math.min(12,Math.max(3,input.value.split('\n').length+1));
      wrap.append(input);parent.append(wrap);
      updates.push(()=>{
        if(initial===input.value){if(present)object[key]=original;else delete object[key];return;}
        object[key]=Array.isArray(original)?input.value.split('\n').filter(s=>s.trim()):type==='number'?input.valueAsNumber:input.value;
      });
      return input;
    }
    const sections=structuredClone(unit.special_sections||[]);
    const destinations={organization:'organization',flow:'application',fees:'fees',forms:'forms',laws:'laws',statistics:'recruitment',research:'projects'};
    const form=host.closest('form');
    host.className='biobank-editor';
    host.innerHTML=`<h3>人體生物資料庫網站內容</h3>
      <p>依前台順序維護首頁卡片與子頁。修改完成後，按「儲存」即可在公開頁看到更新。</p>
      <p><a href="biobank.html" target="_blank" rel="noopener">查看生庫首頁 ↗</a></p>
      <nav aria-label="網站內容區塊" class="biobank-editor-jump"></nav>
      <div data-biobank-sections></div>`;
    const jump=host.querySelector('nav');
    const groupsHost=host.querySelector('[data-biobank-sections]');
    const cardPanels=new Map();
    const homeCopy=structuredClone(unit.biobank_home_copy||{});
    const statistics=structuredClone(unit.biobank_home_statistics);
    function block(parent,title,page){
      const box=document.createElement('details');
      const pageFile=previewData?'biobank-demo.html':'biobank.html';
      box.innerHTML=`<summary>${e(title)}</summary>${page?`<p><a href="${pageFile}?page=${encodeURIComponent(page)}" target="_blank" rel="noopener">查看對應子頁 ↗</a></p>`:''}`;
      parent.append(box);return box;
    }
    function heading(parent,title){
      const h=document.createElement('h4');
      h.textContent=title;
      parent.append(h);
    }
    function moveField(parent,name,label){
      const input=form.elements.namedItem(name);
      const wrap=input?.closest('label');
      if(!wrap)return;
      if(label)wrap.firstChild.textContent=label;
      parent.append(wrap);
      if(name==='short_description'){
        const help=form.querySelector('#unit-summary-help');
        help.textContent='1–100 字，首頁開頭與單位介紹卡共用。';
        parent.append(help,form.querySelector('#unit-summary-count'));
      }
    }
    for(const group of navigation){
      const panel=block(groupsHost,group.title);
      panel.className='biobank-editor-group';
      panel.open=group.id==='about';
      const button=document.createElement('button');
      button.type='button';button.textContent=group.title;
      button.onclick=()=>{panel.open=true;panel.querySelector('summary').focus();};
      jump.append(button);
      for(const [id,title,intro] of group.pages){
        if(id==='rights')continue;
        const defaults={title,intro,...group.homeCards?.[id]};
        const original=unit.biobank_home_copy?.[id]||{};
        const card={...structuredClone(defaults),...structuredClone(original)};
        const area=block(panel,card.title,id);
        cardPanels.set(id,area);
        heading(area,'首頁卡片');
        const titleInput=text(area,'卡片小標',card,'title');
        titleInput.required=true;titleInput.maxLength=100;
        if(id==='about')moveField(area,'short_description','首頁介紹');
        else text(area,'卡片摘要',card,'intro',true).maxLength=500;
        for(const [index,tile] of (card.tiles||[]).entries()){
          text(area,`重點 ${index+1} 小標`,tile,0).maxLength=100;
          text(area,`重點 ${index+1} 說明`,tile,1,true).maxLength=500;
        }
        updates.push(()=>{
          const values={...original};
          for(const key of Object.keys(defaults)){
            if(id==='about'&&key==='intro')continue;
            if(JSON.stringify(card[key])!==JSON.stringify(defaults[key]))values[key]=card[key];
            else delete values[key];
          }
          if(Object.keys(values).length)homeCopy[id]=values;
          else delete homeCopy[id];
        });
        if(statistics?.[id]){
          const metricArea=block(area,'首頁與子頁共用統計');
          if(id==='resources'){
            text(metricArea,'資源、收案及運用統計截止日期',statistics,'as_of',false,'date').required=true;
          }
          for(const row of statistics[id]){
            const line=document.createElement('div');
            line.className='biobank-editor-stat';
            metricArea.append(line);
            text(line,'統計名稱',row,0).required=true;
            const amount=text(line,row[0]+'數值',row,1,false,'number');
            amount.min='0';amount.max='999999999';amount.step='1';amount.required=true;
            text(line,'單位',row,2).required=true;
          }
        }
      }
    }
    const about=cardPanels.get('about');
    about.open=true;
    moveField(about,'purpose','成立宗旨（首頁與子頁共用）');
    heading(about,'單位介紹與成立宗旨子頁');
    moveField(about,'full_description','單位完整介紹');
    moveField(cardPanels.get('resources'),'list_research_fields','生物檢體與生物資料資源子頁的研究領域');
    const detailBase={...previewData?.resourceDetails,...unit.biobank_resource_details};
    const resourceDetails={...unit.biobank_resource_details};
    function action(parent,label,handler){
      const button=document.createElement('button');
      button.type='button';button.textContent=label;button.onclick=handler;parent.append(button);
    }
    function editRows(parent,rows,label){
      const list=document.createElement('div');parent.append(list);
      function append(row){
        const line=document.createElement('div');line.className='biobank-editor-count-row';list.append(line);
        const name=text(line,label,row,0);name.required=true;name.maxLength=120;
        const count=text(line,'數量',row,1,false,'number');count.required=true;count.min=0;count.max=999999999;count.step=1;
        action(line,'移除',()=>{rows.splice(rows.indexOf(row),1);line.remove();addButton.focus();});
        return name;
      }
      rows.forEach(append);
      action(parent,'新增'+label,()=>{const row=['',0];rows.push(row);append(row).focus();});
      const addButton=parent.lastElementChild;
    }
    for(const page of ['resources','recruitment']){
      const specimenPage=page==='resources';
      const initial=detailBase[page]||{published:false,intro:'',groups:specimenPage?[]:[[],[],[]],...(specimenPage?{data:[]}:{})};
      const model=structuredClone(initial);
      const panel=block(cardPanels.get(page),'子頁說明與統計明細');
      const intro=text(panel,'內頁說明',model,'intro',true);intro.maxLength=1000;
      const publish=document.createElement('label');publish.textContent='在正式頁顯示這組明細';
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=model.published;
      publish.prepend(checkbox);panel.append(publish);
      panel.insertAdjacentHTML('beforeend','<p>首頁與內頁的總數可在「首頁與子頁共用統計」修改。以下明細可先儲存供示範檢視。</p>');
      if(specimenPage){
        const specimen=block(panel,'生物檢體分類');
        function addGroup(group){
          const groupPanel=block(specimen,group.label||'新增檢體分類');
          const title=text(groupPanel,'分類名稱',group,'label');title.required=true;title.maxLength=120;
          title.oninput=()=>{groupPanel.querySelector('summary').textContent=title.value||'新增檢體分類';};
          editRows(groupPanel,group.items,'檢體項目');
          action(groupPanel,'移除此分類',()=>{model.groups.splice(model.groups.indexOf(group),1);groupPanel.remove();});
          return [groupPanel,title];
        }
        model.groups.forEach(addGroup);
        action(specimen,'新增檢體分類',()=>{const group={label:'',items:[]};model.groups.push(group);const [box,title]=addGroup(group);box.open=true;title.focus();});
        editRows(block(panel,'生物資料種類'),model.data,'資料種類');
      }else{
        ['科部收案','個人型研究計畫','全院型研究計畫'].forEach((title,index)=>editRows(block(panel,title),model.groups[index],index===0?'科部':'研究計畫'));
      }
      updates.push(()=>{
        model.published=checkbox.checked;
        if(JSON.stringify(model)!==JSON.stringify(initial))resourceDetails[page]={...model,intro:model.intro.trim()||navigation.find(g=>g.id==='resources').pages.find(([id])=>id===page)[2]};
      });
    }
    const researchDetails={...unit.biobank_research_details};
    const researchSchema=Object.assign({},...navigation.map(group=>group.researchEditor||{}));
    const lawSection=sections.find(item=>item.id==='biobank-laws'&&(!item.visibility||['public','both'].includes(item.visibility))&&(!item.status||item.status==='published'));
    const existingLinks=(lawSection?.links||[]).filter(link=>(!link.visibility||['public','both'].includes(link.visibility))&&(!link.status||link.status==='published'));
    const guidelines=link=>/資訊安全規範|研究用人體檢體/.test(link.label);
    const privacy=link=>/^(人體研究法|個人資料保護法)/.test(link.label);
    const asPairs=predicate=>existingLinks.filter(predicate).map(link=>[link.label,link.href]);
    const lawDefaults={published:false,intro:lawSection?.intro||'',note:'',biobankLaws:asPairs(link=>!guidelines(link)&&!privacy(link)),
      privacyLaws:asPairs(privacy),guidelines:asPairs(guidelines),guidelineDocs:[]};
    for(const [page,fields] of Object.entries(researchSchema)){
      const initial=unit.biobank_research_details?.[page]||previewData?.researchDetails?.[page]||(page==='laws'?lawDefaults:null)||{
        published:false,...Object.fromEntries(fields.map(([key,,kind])=>[key,['text','url'].includes(kind)?'':kind==='count'?null:[]]))
      };
      const model=structuredClone(initial);
      const panel=block(cardPanels.get(page),'內頁內容與發布');
      const publish=document.createElement('label');publish.textContent='在正式頁顯示這組內容';
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=model.published;
      publish.prepend(checkbox);panel.append(publish);
      panel.insertAdjacentHTML('beforeend','<p>可先儲存草稿。勾選公開後，這份內容會成為該內頁的主要內容。</p>');
      for(const [key,label,kind,columns,numberAt] of fields){
        if(kind==='count'){
          const input=text(panel,label,model,key,false,'number');input.min=0;input.max=999999999;input.step=1;
          updates.push(()=>{if(input.value==='')model[key]=null;});
          continue;
        }
        if(['text','url','list'].includes(kind)){
          const input=text(panel,label+(kind==='list'?'（每行一項）':''),model,key,kind!=='url',kind==='url'?'url':'text');
          if(kind==='url')input.pattern='https://.+';
          input.maxLength=kind==='url'?2048:kind==='text'?3000:12000;
          continue;
        }
        const field=block(panel,label);
        if(kind==='docs'){
          field.insertAdjacentHTML('beforeend','<p>公開頁只顯示可下載的已發布文件。<a href="#documents">前往單位文件與表單</a></p>');
          for(const doc of documents){
            const label=document.createElement('label');label.textContent=doc.title+(doc.status==='published'?'':'（未發布）');
            const select=document.createElement('input');select.type='checkbox';select.checked=model[key].includes(doc.id);label.prepend(select);field.append(label);
            select.onchange=()=>{model[key]=select.checked?[...model[key],doc.id]:model[key].filter(id=>id!==doc.id);};
          }
          continue;
        }
        const list=document.createElement('div');field.append(list);
        const numeric=index=>Array.isArray(numberAt)?numberAt.includes(index):numberAt!==undefined&&index>=numberAt;
        function append(row){
          const entry=document.createElement('fieldset');entry.className='biobank-research-row';list.append(entry);
          const inputs=columns.map((column,index)=>{
            const input=text(entry,column,row,index,false,numeric(index)?'number':'text');input.required=key!=='publications'||index<3;
            if(numeric(index)){input.min=0;input.max=['specimenShare','dataShare'].includes(key)?100:999999999;input.step=1;}else input.maxLength=2000;
            return input;
          });
          action(entry,'移除此列',()=>{model[key].splice(model[key].indexOf(row),1);entry.remove();field.lastElementChild.focus();});
          return inputs[0];
        }
        model[key].forEach(append);
        action(field,'新增一列',()=>{const row=columns.map((_,index)=>numeric(index)?0:'');model[key].push(row);append(row).focus();});
      }
      updates.push(()=>{
        model.published=checkbox.checked;
        if(JSON.stringify(model)!==JSON.stringify(initial))researchDetails[page]=model;
      });
    }
    const contact=cardPanels.get('contact');
    heading(contact,'首頁與聯絡我們子頁共用資料');
    for(const [key,label] of [['phone','聯絡電話與分機'],['email','電子郵件'],['address','聯絡地址']])moveField(contact,'contact_'+key,label);
    cardPanels.get('news').insertAdjacentHTML('beforeend','<p>首頁與最新公告子頁共用已公開的公告。</p><p><a href="#news">前往消息與發布</a></p>');
    cardPanels.get('forms').insertAdjacentHTML('beforeend','<p><a href="#documents">前往單位文件與表單</a></p>');
    cardPanels.get('organization').insertAdjacentHTML('beforeend','<p>主管及成員的姓名、職稱、分組與順序由「單位成員」維護。</p><p><a href="#people">前往單位成員</a></p>');
    cardPanels.get('consent').insertAdjacentHTML('beforeend','<p>參與者同意書由單位文件與表單維護。現有參與者權益頁可由前台導覽進入。</p><p><a href="#documents">前往單位文件與表單</a> · <a href="biobank.html?page=rights" target="_blank" rel="noopener">查看參與者權益與保障 ↗</a></p>');
    form.addEventListener('invalid',event=>{
      for(let parent=event.target.parentElement;parent&&parent!==form;parent=parent.parentElement){
        if(parent.tagName==='DETAILS')parent.open=true;
      }
    },true);
    for(const s of sections){
      const key=s.id.replace(/^biobank-/,'');
      if(!Object.hasOwn(destinations,key))continue;
      const panel=cardPanels.get(destinations[key]);
      const box=block(panel,key==='statistics'?'已公開的歷史統計明細':cardPanels.get(destinations[key]).querySelector('summary').textContent+'子頁');
      text(box,'說明',s,'intro',true);
      if(key==='statistics'){
        box.insertAdjacentHTML('beforeend','<p>以下是詳細頁保留的歷史統計說明。首頁數字請用對應卡片的統計欄位修改。</p>');
        const utilization=block(cardPanels.get('utilization'),'已公開的歷史運用統計');
        (s.items||[]).forEach((_,i)=>text(i<2?box:utilization,i<2?'收案統計 '+(i+1):'運用統計 '+(i-1),s.items,i,true));
      }else if(key!=='forms'&&key!=='laws'&&s.items)text(box,'內容（每行一項）',s,'items',true);
      if(s.intake){
        const intake=s.intake;
        text(box,'入庫申請與收案資格管理',intake,'intro',true);
        text(box,'入庫文件（每行一項）',intake,'documents',true);
        intake.steps.forEach((row,i)=>{
          text(box,'入庫步驟 '+(i+1),row,'text',true);
          text(box,'步驟補充',row,'note',true);
        });
        for(const row of intake.management){
          text(box,'管理項目',row,'title');
          text(box,'管理說明',row,'text',true);
        }
      }
      for(const table of s.tables||[]){
        const group=block(box,table.caption);
        text(group,'表格標題',table,'caption');
        table.rows.forEach((row,index)=>{
          const line=document.createElement('div');line.className='grid';group.append(line);
          row.forEach((_,i)=>text(line,'第 '+(index+1)+' 列・'+table.headers[i],row,i));
        });
      }
      if(key!=='forms')for(const link of s.links||[]){
        text(box,'連結名稱',link,'label');
        text(box,'網址或檔案路徑',link,'href');
        if(key!=='laws')text(box,'連結說明',link,'note',true);
      }
    }
    const faq=block(cardPanels.get('faq'),'首頁與常見問題子頁共用問答');
    const rows=structuredClone(unit.biobank_faq??navigation.find(g=>g.id==='participants').defaultFaq);
    const original=JSON.stringify(rows);
    const add=document.createElement('button');add.type='button';add.textContent='新增問題';faq.append(add);
    function append(row){
      const group=document.createElement('fieldset');add.before(group);
      const q=text(group,'問題',row,0),a=text(group,'回答',row,1,true);
      q.maxLength=300;a.maxLength=3000;
      const remove=document.createElement('button');remove.type='button';remove.textContent='移除這組問答';
      remove.onclick=()=>{rows.splice(rows.indexOf(row),1);group.remove();};
      group.append(remove);return q;
    }
    rows.forEach(append);
    add.onclick=()=>{const row=['',''];rows.push(row);append(row).focus();};
    return value=>{
      updates.forEach(update=>update());
      for(const [key,content,baseline] of [
        ['biobank_home_copy',homeCopy,unit.biobank_home_copy||{}],
        ['biobank_home_statistics',statistics,unit.biobank_home_statistics],
        ['biobank_resource_details',resourceDetails,unit.biobank_resource_details||{}],
        ['biobank_research_details',researchDetails,unit.biobank_research_details||{}]
      ]){
        if(JSON.stringify(content)===JSON.stringify(baseline))continue;
        if(JSON.stringify(value[key])!==JSON.stringify(unit[key]))throw Error('請分開儲存進階 JSON 與首頁欄位，以免覆蓋變更。');
        value[key]=content;
      }
      if(JSON.stringify(sections)!==JSON.stringify(unit.special_sections||[])){
        if(JSON.stringify(value.special_sections)!==JSON.stringify(unit.special_sections))throw Error('請分開儲存進階 JSON 與子頁內容，以免覆蓋變更。');
        value.special_sections=sections;
      }
      if(JSON.stringify(rows)!==original){
        if(JSON.stringify(value.biobank_faq)!==JSON.stringify(unit.biobank_faq))throw Error('請分開儲存進階 JSON 與問答，以免覆蓋變更。');
        value.biobank_faq=rows;
      }
    };
  }
  window.MedBiobankEditor={mount};
})();
