/* Edit the same sections rendered by the public biobank pages. */
(function(){
  'use strict';
  function mount(host,unit,navigation){
    const e=window.MedManagementShell.esc;
    const updates=[];
    function text(parent,label,object,key,multiline=false){
      const wrap=document.createElement('label');
      wrap.textContent=label;
      const input=document.createElement(multiline?'textarea':'input');
      const present=Object.hasOwn(object,key),original=object[key]??'';
      input.value=Array.isArray(original)?original.join('\n'):original;
      const initial=input.value;
      if(multiline)input.rows=Math.min(12,Math.max(3,input.value.split('\n').length+1));
      wrap.append(input);parent.append(wrap);
      updates.push(()=>{
        if(initial===input.value){if(present)object[key]=original;else delete object[key];return;}
        object[key]=Array.isArray(original)?input.value.split('\n').filter(s=>s.trim()):input.value;
      });
      return input;
    }
    const sections=structuredClone(unit.special_sections||[]);
    const destinations={organization:'organization',flow:'application',fees:'fees',forms:'forms',laws:'laws',statistics:'recruitment',research:'projects'};
    host.innerHTML=`<h3>人體生物資料庫｜子頁內容</h3>
      <p>下方欄位與官網共用資料。修改後請按表單底部的「儲存」，再重新載入前台。成員、消息及下載文件請到各自的管理頁面維護。</p>
      <label>查看官網頁面<select data-preview>${navigation.map(g=>`<optgroup label="${e(g.title)}">${g.pages.map(([id,title])=>`<option value="${e(id)}">${e(title)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <a data-link target="_blank" rel="noopener">查看選取的公開頁面 ↗</a>`;
    const select=host.querySelector('select');
    select.onchange=()=>{host.querySelector('a').href='biobank.html?page='+encodeURIComponent(select.value);};
    select.onchange();
    function block(title,page){
      const box=document.createElement('details');
      box.innerHTML=`<summary>${e(title)}</summary><p><a href="biobank.html?page=${encodeURIComponent(page)}" target="_blank" rel="noopener">查看公開頁面 ↗</a></p>`;
      host.append(box);return box;
    }
    for(const s of sections){
      const key=s.id.replace(/^biobank-/,'');
      if(!Object.hasOwn(destinations,key))continue;
      const box=block(s.title,destinations[key]);
      text(box,'說明',s,'intro',true);
      if(key==='statistics'){
        box.insertAdjacentHTML('beforeend','<p>首頁與收案、運用圖表依下列文字統計。請保留名稱、日期格式及單位，僅修改數字。歷史圖片不會隨數字改變。</p>');
        s.items.forEach((_,i)=>text(box,i<2?'收案統計 '+(i+1):'運用統計 '+(i-1),s.items,i,true));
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
        const group=block(table.caption,'fees');box.append(group);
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
    const faq=block('常見問題','faq');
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
