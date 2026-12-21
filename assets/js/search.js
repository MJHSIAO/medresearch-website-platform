(function () {
  'use strict';
  const D = window.MedData;
  const root = () => document.body.dataset.root || '.';
  const text = (value) => Array.isArray(value) ? value.map(text).join(' ') : String(value || '');
  const normalize = (value) => text(value).normalize('NFKC').trim().toLowerCase();
  const unitHref = (unit) => `${root()}/${unit.site_href || `unit.html?unit=${encodeURIComponent(unit.slug)}`}`;

  function buildIndex(site, units, people, news, pages=[], documents=[], organization={}, biobankPreview=null, biobankNavigation=[]) {
    const publicUnits = units.filter(D.publicUnit);
    const byId = new Map(publicUnits.map((unit) => [unit.id, unit]));
    const department=units.find(u=>u.id==='medresearch'&&D.isPublic(u)&&u.status==='active');
    if(department)byId.set('medresearch',department);
    const entries = publicUnits.map((unit) => ({
      type: '單位', title: unit.name, summary: unit.short_description,
      body: text([unit.full_description, unit.purpose, unit.goals, unit.services, unit.research_fields]),
      href: unitHref(unit), newTab: true
    }));
    for(const entry of (organization.supervised||[]).filter(n=>D.isPublic(n)&&n.status==='active'))entries.push({type:'督導單位',title:entry.label,summary:entry.summary,body:text([
      entry.introduction,entry.responsibilities,
      (entry.members||[]).map(({name,role,bio})=>[name,role,bio]),
      (entry.supplementary||[]).map(({title,text})=>[title,text]),
      (entry.resource_links||[]).map(({label})=>label),
    ]),href:`${root()}/content-page.html?page=governance&supervised=${encodeURIComponent(entry.id)}`});
    for (const unit of publicUnits) {
      for (const section of unit.special_sections || []) {
        if (!['public','both'].includes(section.visibility ?? 'public') ||
            !['active','published'].includes(section.status ?? 'active')) continue;
        const intake = section.intake;
        const intakeText = intake && ['入庫申請', '收案申請與資格管理流程', intake.intro, intake.documents,
          intake.steps.map(({text, note}) => [text, note]), intake.management.map(({title, text}) => [title, text])];
        entries.push({type: '單位資訊', title: `${unit.name}｜${section.title}`, summary: section.intro,
          body: text([intakeText, section.items, (section.links || []).map(link => [link.label, link.note]), (section.tables || []).map(table => [table.caption, table.headers, table.rows])]),
          href: `${unitHref(unit)}#${encodeURIComponent(section.id)}`, newTab: true});
      }
    }
    for (const person of people.filter(D.isPublic)) {
      const unit = byId.get(person.unit_id);
      if (!unit) continue;
      entries.push({ type: '成員', title: person.name,
        summary: text([person.title, person.bio]), body: text([unit.name,person.profile?.english_name,person.profile?.introduction,person.profile?.positions,person.profile?.education,person.profile?.experience,person.profile?.research_fields,person.profile?.honors,person.profile?.patents,person.profile?.legacy_activities]),
        href: person.profile?.enabled ? `${root()}/person.html?id=${encodeURIComponent(person.id)}` : unit.site_about_href ? `${root()}/${unit.site_about_href}` : `${unitHref(unit)}#unit-members`, newTab: true });
    }
    const newsOwners = new Map(byId);
    for (const unit of D.supervisedNewsUnits(organization)) newsOwners.set(unit.id, unit);
    for (const item of D.publicNews(news, true)) {
      if (item.owner_unit_id !== 'medresearch' && !newsOwners.has(item.owner_unit_id)) continue;
      entries.push({ type: '最新消息', title: item.title, summary: item.summary,
        body: text([newsOwners.get(item.owner_unit_id)?.name, item.content, item.body, item.category, item.published_at, D.formatDate(item.published_at), item.event_date]),
        href: `${root()}/news-detail.html?id=${encodeURIComponent(item.id)}` });
    }
    // site.json is public site metadata, not administrative or draft content.
    entries.push({ type: '網站資訊', title: site.name, summary: site.description,
      body: text([site.platform_name, site.contact?.unit, site.contact?.address, ...Object.values(site.principles || {})]), href: `${root()}/index.html` });
    for(const page of pages.filter(p=>['public','both'].includes(p.visibility||'public')&&['active','published'].includes(p.status||'active'))){
      entries.push({type:'網站內容',title:page.title,summary:page.summary,body:text((page.sections||[]).map(x=>[x.title,x.content])),href:`${root()}/content-page.html?page=${encodeURIComponent(page.id)}`});
      ((D.resolveUnitCards?D.resolveUnitCards(page,units,people):page).groups||[]).forEach((group,index)=>(group.cards||[]).forEach(c=>entries.push({type:'研究資源',title:c.title,summary:c.text,body:text([c.tag,c.contact,group.title]),href:`${root()}/content-page.html?page=${encodeURIComponent(page.id)}#${encodeURIComponent(group.id||`resource-group-${index+1}`)}`})));
    }
    for(const d of documents.filter(d=>d.status==='published'&&d.visibility==='public'&&(d.owner_unit_id==='medresearch'||byId.has(d.owner_unit_id))))entries.push({type:'文件表單',title:d.title,summary:d.summary,body:text([d.category,d.version,d.source_note]),href:`${root()}/content-page.html?page=downloads&q=${encodeURIComponent(d.title)}`});
    if (byId.has('biobank')) {
      const unit = byId.get('biobank');
      const bodies = biobankPreview ? {about:[biobankPreview.intro,biobankPreview.purpose,biobankPreview.goals],
        faq:biobankPreview.faq, fees:[biobankPreview.fees.specimens,biobankPreview.fees.data],
        application:[biobankPreview.eligibility,biobankPreview.reviews],
        forms:biobankPreview.forms, contact:Object.values(biobankPreview.contact)} :
        {about:[unit.full_description,unit.purpose,unit.goals],faq:unit.biobank_faq??biobankNavigation.find(g=>g.id==='participants')?.defaultFaq,contact:Object.values(unit.contact || {})};
      for (const group of biobankPreview?.navigation || biobankNavigation) {
        for (const [id,title,summary,english,keywords] of group.pages) {
          entries.push({type:biobankPreview ? '生物資料庫預覽' : unit.name,title,summary,body:text([unit.name,group.title,english,keywords,bodies[id]]),
            href:`${root()}/${biobankPreview ? 'biobank-demo.html' : 'biobank.html'}?page=${encodeURIComponent(id)}`});
        }
      }
    }
    return entries;
  }

  function search(entries, query) {
    const term = normalize(query);
    if (!term) return [];
    return entries.map((entry) => {
      const title = normalize(entry.title);
      const score = title === term ? 100 : title.includes(term) ? 75 : normalize(entry.summary).includes(term) ? 50 : normalize(entry.body).includes(term) ? 25 : 0;
      return { ...entry, score };
    }).filter((entry) => entry.score).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'zh-Hant'));
  }

  async function render() {
    const target = document.getElementById('search-results');
    if (!target) return;
    const input = document.getElementById('site-query');
    const params = new URLSearchParams(location.search);
    const query = (params.get('q') || '').trim();
    input.value = query;
    const count = document.getElementById('search-count');
    if (!query) { count.textContent = '請輸入搜尋關鍵字'; return; }
    document.getElementById('search-title').textContent = `搜尋「${query}」`;
    document.title = `搜尋「${query}」｜醫學研究部`;
    try {
      const preview = params.get('preview') === 'biobank'
        ? fetch(`${root()}/biobank-preview-data.json`).then(r => r.ok ? r.json() : null).catch(() => null)
        : null;
      const sources = await Promise.all([D.load('site'), D.getUnits(), D.load('people'), D.getNews(), D.load('pages'),
        D.load('documents'), D.load('organization'), preview, D.load('biobank-navigation').catch(() => [])]);
      const results = search(buildIndex(...sources), query);
      count.textContent = `共找到 ${results.length} 筆結果（依相關程度排序）`;
      if (!results.length) { target.innerHTML = '<div class="empty-state">找不到符合條件的內容，請嘗試其他關鍵字。</div>'; return; }
      target.innerHTML = `<ol class="search-results">${results.map((entry) => `<li class="card"><span class="tag">${D.escapeHTML(entry.type)}</span><h2><a href="${D.escapeHTML(entry.href)}"${entry.newTab ? ' target="_blank" rel="noopener"' : ''}>${D.escapeHTML(entry.title)}${entry.newTab ? ' ↗<span class="sr-only">（另開新分頁）</span>' : ''}</a></h2><p>${D.escapeHTML(text(entry.summary || entry.body).slice(0, 180))}${text(entry.summary || entry.body).length > 180 ? '…' : ''}</p></li>`).join('')}</ol>`;
    } catch (error) {
      count.textContent = '搜尋資料暫時無法載入，請重新整理後再試。';
      console.error(error);
    }
  }
  window.MedSearch = { buildIndex, search };
  document.addEventListener('DOMContentLoaded', render);
})();
