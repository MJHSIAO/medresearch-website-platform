(function(){
 'use strict';
 const esc=value=>window.MedData.escapeHTML(value??'');
 const internal=id=>'content-page.html?page='+id;
 function render(target,page){
  target.classList.add('resource-page');
  const nav=[['research-services','資源總覽'],['research-consultation','研究諮詢'],['governance','審查入口'],['equipment','儀器設備'],['courses','課程'],['external-resources','常用網站']];
  let hasChart=false;
  function cardMarkup(c,cardIndex,g,i){
    const unitDirectory=g.layout==='unit-directory';
    const anchor=c.anchor_id||(page.id==='governance'?`governance-card-${i+1}-${cardIndex+1}`:'');
    if (g.layout === 'unit-members') {
      return window.MedUI.memberCard({name:c.title, role:c.tag, bio:c.text, id:anchor,
        actions:(c.actions||[]).map(action).join('')});
    }
    const icon=c.icon_unit_id&&window.MedUI?.unitIcon?`<span class="resource-unit-icon" aria-hidden="true">${window.MedUI.unitIcon(c.icon_unit_id)}</span>`:'';
    const heading=unitDirectory?`<div class="department-unit-card-heading">${icon}<h3>${esc(c.title)}</h3></div>`:`${c.tag?`<span class="resource-tag">${esc(c.tag)}</span>`:''}${icon}<h3>${esc(c.title)}</h3>`;
    return `<article class="resource-card"${anchor?` id="${esc(anchor)}"`:''}>${(c.legacy_anchor_ids||[]).map(id=>`<span class="legacy-organization-anchor" id="${esc(id)}"></span>`).join('')}${heading}${c.text?`<p>${esc(c.text)}</p>`:''}${c.items?.length?`<ul class="supervised-responsibilities">${c.items.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:''}${c.contact?`<p class="resource-contact">${esc(c.contact)}</p>`:''}<div class="resource-card-actions">${(c.actions||[]).map(action).join('')}</div></article>`;
  }
  function action(a){const href=String(a.href||'');if(page.id==='department-about'&&href===window.MedData.departmentChart){hasChart=true;return `<button class="resource-action" type="button" data-organization-chart aria-haspopup="dialog">${esc(a.label)} <span aria-hidden="true">→</span></button>`;}let url;try{url=new URL(href,location.href);}catch{return '';}if(!['http:','https:','mailto:','tel:'].includes(url.protocol))return '';const external=/^https?:\/\//.test(href),mail=href.startsWith('mailto:');return `<a class="resource-action" href="${esc(href)}"${external?' target="_blank" rel="noopener"':''}>${esc(a.label)}${external?' <span aria-hidden="true">↗</span>':mail?'':' <span aria-hidden="true">→</span>'}${external?'<span class="sr-only">（另開新分頁）</span>':''}</a>`;}
  const sourceHref=esc(page.source_url);
  const sourceLink=`<a href="${sourceHref}" target="_blank" rel="noopener">查看本頁官方來源 ↗</a>`;
  const mappedSource=window.MedData.siteFormHref?.(page.source_url);
  const localFormSource=mappedSource&&mappedSource!==page.source_url;
  const sourceMarkup=localFormSource?`<details><summary>原官網備用來源</summary>${sourceLink}</details>`:sourceLink;
  target.innerHTML=`<div class="resource-header"><span class="eyebrow">${esc(page.eyebrow)}</span><h1>${esc(page.title)}</h1><p class="page-kicker">${esc(page.summary)}</p></div><nav class="resource-shortcuts" aria-label="研究資源導覽">${nav.map(([id,n])=>`<a href="${internal(id)}"${page.id===id?' aria-current="page"':''}>${esc(n)}</a>`).join('')}</nav><div class="resource-body">${(page.groups||[]).map((g,i)=>`<section class="resource-group${['unit-directory','supervised-directory','supervised-detail'].includes(g.layout)?' '+g.layout+'-group':''}" id="${esc(g.id||`resource-group-${i+1}`)}">${g.legacy_anchor_id&&g.legacy_anchor_id!==g.id?`<span class="legacy-organization-anchor" id="${esc(g.legacy_anchor_id)}"></span>`:''}<div class="resource-section-heading"><span class="resource-section-number">${String(i+1).padStart(2,'0')}</span><div><h2>${esc(g.title)}</h2>${g.text?`<p>${esc(g.text)}</p>`:''}</div></div><div class="${g.layout==='unit-members'?'grid grid-2 unit-member-grid':'resource-grid'}">${g.cards.map((c,cardIndex)=>cardMarkup(c,cardIndex,g,i)).join('')}</div></section>`).join('')}${(page.sections||[]).length?`<details class="resource-background"><summary>${page.id==='department-about'?'閱讀部門簡介、執掌與發展目標':'閱讀服務說明'}</summary>${page.sections.map(s=>`<section><h2>${esc(s.title)}</h2><p>${esc(s.content)}</p></section>`).join('')}</details>`:''}</div>${page.id==='department-about'?'':`<aside class="resource-source"><strong>資料來源與使用提醒</strong><p>依醫學研究部原官網公開資訊整理，查核日期 ${esc(page.source_checked_at||'2026-11-05')}。人員、受理方式及文件版本請以原官網與承辦單位確認為準；外部表單及院內系統由原系統受理。</p>${sourceMarkup}${page.staff_source_url?`<a href="${esc(page.staff_source_url)}" target="_blank" rel="noopener">核對本部成員原始名單 ↗</a>`:''}</aside>`}`;
  if(hasChart)target.querySelectorAll('[data-organization-chart]').forEach(button=>button.addEventListener('click',()=>window.MedOrganizationChart.open(button)));
 }
 window.MedResourceDirectory={render};
})();
