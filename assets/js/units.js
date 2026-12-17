(function () {
  'use strict';
  const D = window.MedData;
  const root = () => document.body.dataset.root || '.';
  const publicUnit = D.publicUnit;

  function unitUrl(unit) {
    return unit.site_href ? `${root()}/${unit.site_href}` : `${root()}/unit.html?unit=${encodeURIComponent(unit.slug)}`;
  }

  function renderExternalLink(item) {
    const anchor = item.href.startsWith('#');
    const external = /^https?:\/\//i.test(item.href);
    const note = `<span>${D.escapeHTML(item.note||(external?'前往官方資訊':'查看本站資訊'))}</span>`;
    const href = anchor || external ? item.href : `${root()}/${item.href}`;
    return `<a class="unit-resource-link" href="${D.escapeHTML(href)}"${external ? ' target="_blank" rel="noopener"' : ''}><strong>${D.escapeHTML(item.label)} <span aria-hidden="true">${external ? '↗' : '→'}</span></strong>${note}</a>`;
  }

  function renderSourceFigure(figure, label = `查看原始圖表：${figure.alt.split('：')[0]}`) {
    const src = D.escapeHTML(`${root()}/${figure.src}`);
    const alt = D.escapeHTML(figure.alt);
    return `<details class="unit-source-figure"><summary>${D.escapeHTML(label)}</summary>
      <figure><a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="${alt}" loading="lazy"></a>
      <figcaption>${alt} <a href="${src}" target="_blank" rel="noopener">另開完整原圖 ↗</a></figcaption></figure></details>`;
  }

  function renderIntake(intake) {
    return `<div class="unit-intake">
      <h3>入庫申請</h3>
      <p>${D.escapeHTML(intake.intro)}</p>
      ${intake.documents.length ? `<ul>${intake.documents.map(item => `<li>${D.escapeHTML(item)}</li>`).join('')}</ul>` : ''}
      <details class="unit-source-figure unit-intake-flow">
        <summary>查看收案申請與資格管理流程</summary>
        <h4>收案申請</h4>
        <ol class="unit-intake-steps">${intake.steps.map(({text, note}) => `<li>${D.escapeHTML(text)}${note ? `<span>${D.escapeHTML(note)}</span>` : ''}</li>`).join('')}</ol>
        <h4>收案資格管理</h4>
        <dl class="unit-intake-management">${intake.management.map(({title, text}) => `<div><dt>${D.escapeHTML(title)}</dt><dd>${D.escapeHTML(text)}</dd></div>`).join('')}</dl>
        ${renderSourceFigure(intake.figure, '查看完整流程原圖')}
      </details>
    </div>`;
  }

  function renderSpecialSection(section, index) {
    const sectionClass = index % 2 === 0 ? 'section section-tint' : 'section';
    if (section.intake || section.links || section.tables || section.figures) {
      return `<section class="${sectionClass} unit-detail-section" id="${D.escapeHTML(section.id)}"><div class="container"><div class="section-heading"><div><span class="eyebrow">${D.escapeHTML(section.eyebrow || '單位特色')}</span><h2>${D.escapeHTML(section.title)}</h2><p>${D.escapeHTML(section.intro || '')}</p></div></div>
        ${section.intake ? renderIntake(section.intake) : ''}
        ${(section.items || []).length ? `<ol class="unit-info-list">${section.items.map(item => `<li>${D.escapeHTML(item)}</li>`).join('')}</ol>` : ''}
        ${(section.tables || []).map((table, tableIndex) => `<div class="unit-data-table" role="region" aria-labelledby="${D.escapeHTML(section.id)}-table-${tableIndex}" tabindex="0"><table><caption id="${D.escapeHTML(section.id)}-table-${tableIndex}">${D.escapeHTML(table.caption)}</caption><thead><tr>${table.headers.map(label => `<th scope="col">${D.escapeHTML(label)}</th>`).join('')}</tr></thead><tbody>${table.rows.map(row => `<tr>${row.map((cell, i) => i === 0 ? `<th scope="row">${D.escapeHTML(cell)}</th>` : `<td>${D.escapeHTML(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('')}
        ${(section.links || []).length ? `<div class="unit-resource-grid">${section.links.map(renderExternalLink).join('')}</div>` : ''}
        ${(section.figures || []).map(figure => renderSourceFigure(figure)).join('')}
      </div></section>`;
    }
    return `<section class="${sectionClass}" id="${D.escapeHTML(section.id)}"><div class="container unit-section-grid"><div><span class="eyebrow">${D.escapeHTML(section.eyebrow || '單位特色')}</span><h2>${D.escapeHTML(section.title)}</h2>${section.intro ? `<p>${D.escapeHTML(section.intro)}</p>` : ''}</div><ul class="unit-info-list">${(section.items || []).map((item) => `<li>${D.escapeHTML(item)}</li>`).join('')}</ul></div></section>`;
  }

  function renderNewsArchive(unit, allNews) {
    if (!unit.news_archive) return '';
    const history = D.publicNews(allNews, true).filter(item => item.owner_unit_id === unit.id && item.status === 'expired').sort((a, b) => b.published_at.localeCompare(a.published_at));
    return `<section class="section section-tint" id="unit-history"><div class="container"><div class="section-heading"><div><span class="eyebrow">Archive</span><h2>歷史公告</h2><p>保留原官網 ${history.length} 則公告及原始日期；歷史會議與已屆期許可不作為最新資訊。現行許可效期待院方確認，請洽本庫。</p></div><a href="${root()}/news.html?unit=${encodeURIComponent(unit.id)}&status=expired">歷史消息完整列表 →</a></div><details class="unit-source-figure"><summary>展開全部歷史公告（${history.length} 則）</summary><ul class="unit-history-list">${history.map(item => `<li><time datetime="${D.escapeHTML(item.published_at.slice(0, 10))}">${D.escapeHTML(item.published_at.slice(0, 10))}</time><a href="${root()}/news-detail.html?id=${encodeURIComponent(item.id)}">${D.escapeHTML(item.title)}</a></li>`).join('')}</ul></details></div></section>`;
  }

  function normalizedMember(value = '') {
    return String(value).replace(/[\s（）()、，,・]/g, '');
  }

  function renderMemberCards(unit, people) {
    const verifiedPeople = people.filter((person) => person.unit_id === unit.id && D.isPublic(person));
    const missingSummaries = (unit.members || []).filter((member) => {
      const summary = normalizedMember(member);
      return !verifiedPeople.some((person) => summary.includes(normalizedMember(person.name)));
    });
    const peopleCards = verifiedPeople.map(({name, title, bio}) => window.MedUI.memberCard({name, role:title, bio}));
    const summaryCards = missingSummaries.map(name => window.MedUI.memberCard({name, bio:'姓名與職務依原醫研部官網整理。'}));
    return [...peopleCards, ...summaryCards].join('');
  }

  async function renderUnits() {
    const target = document.getElementById('units-grid');
    if (!target) return;
    const units = await D.getUnits();
    const selected=units.filter(publicUnit).sort((a,b)=>a.display_order-b.display_order);
    const intro=document.querySelector('.page-header .container');
    intro.insertAdjacentHTML('beforeend',`<div class="directory-total"><strong>${selected.length}</strong><span>個專業單位・共同支持研究發展</span></div><div class="directory-intro-line"></div>`);
    target.innerHTML = selected.map((unit,index)=>window.MedUI.unitCard(unit,'h2',index)).join('');
  }

  async function renderUnit() {
    const target = document.getElementById('unit-content');
    if (!target) return;
    const slug = new URLSearchParams(location.search).get('unit') || 'academic-office';
    const [unit, allUnits, allNews, people] = await Promise.all([D.getUnit(slug), D.getUnits(), D.getNews(), D.load('people')]);
    if (!publicUnit(unit)) { target.innerHTML = '<p class="empty-state">找不到公開單位資料。</p>'; return; }
    if (unit.site_href) { location.replace(`${root()}/${unit.site_href}`); return; }

    const publicPeople = people.filter((person) => person.unit_id === unit.id && ['public', 'both'].includes(person.visibility));
    const news = D.publicNews(allNews, false)
      .filter((item) => item.owner_unit_id === unit.id)
      .sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)))
      .slice(0, 3);
    const resources = Array.isArray(unit.resource_links) ? unit.resource_links : [];
    const specialSections = Array.isArray(unit.special_sections) ? unit.special_sections : [];
    const otherUnits = allUnits.filter((entry) => publicUnit(entry) && entry.id !== unit.id);
    const checkedAt = unit.source_checked_at || '2026-09-07';
    const membersMarkup = renderMemberCards(unit, publicPeople);

    document.title = `${unit.name}｜醫學研究部隸屬單位`;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', unit.short_description);
    document.querySelectorAll('[data-unit-page-crumb]').forEach((node) => { node.textContent = unit.name; });

    const navItems = [
      ['單位介紹', '#unit-about'],
      ['主要業務', '#unit-services'],
      ...(specialSections.length ? [['特色資訊', `#${specialSections[0].id}`]] : []),
      ['成員', '#unit-members'],
      ['最新消息', '#unit-news'],
      ['文件下載', '#unit-documents'],
      ...(unit.news_archive ? [['歷史公告', '#unit-history']] : []),
      ['聯絡資訊', '#unit-contact']
    ];

    target.innerHTML = `<div class="unit-subsite">
      <div class="unit-site-bar"><div class="container unit-site-bar-inner"><a class="unit-site-name" href="${root()}/unit.html?unit=${encodeURIComponent(unit.slug)}">${window.MedUI.unitIcon(unit.id)}${D.escapeHTML(unit.name)}</a><nav class="unit-site-nav" aria-label="${D.escapeHTML(unit.name)}網站導覽"><ul>${navItems.map(([label, href]) => `<li><a href="${href}">${D.escapeHTML(label)}</a></li>`).join('')}<li><a href="${root()}/units.html" target="_blank" rel="noopener">其他單位 ↗</a></li></ul></nav></div></div>

      ${unit.id === 'ai-center' ? "<div class=\"ai-original-hero\"><section class=\"ai-hero hero--governance\">\n      <div class=\"hero__grid container\">\n        <div class=\"hero__content\">\n          <p class=\"eyebrow\">Medical AI Governance &amp; Implementation</p>\n          <h1 data-content-name>人工智慧中心</h1>\n          <p class=\"hero__slogan\" data-content-slogan>整合醫療專業與人工智慧，推動安全、可信且可落地的智慧醫療應用</p>\n          <p class=\"lead\" data-content-description>人工智慧中心以落實衛福部「負責任AI執行中心」為目標；院內 AI 應用開發須依制度提出申請與審查，範圍涵蓋適用情境、個資安全、訓練資料集與模型結構。</p>\n          <div class=\"button-group\">\n            <a class=\"button\" href=\"ai-center/about.html\">認識人工智慧中心</a>\n            <a class=\"button button--outline\" href=\"ai-center/contact.html\">提出人工智慧應用需求</a>\n            <a class=\"button button--text\" href=\"ai-center/application.html\">查看申請流程 <span aria-hidden=\"true\">→</span></a>\n          </div>\n        </div>\n\n        <div class=\"governance-map\" aria-label=\"從需求、治理、開發、驗證到落地的協作網絡\">\n          <div class=\"governance-map__center\">\n            <span>AI CENTER</span>\n            <strong>跨域整合</strong>\n          </div>\n          <div class=\"governance-node governance-node--clinical\"><small>CLINICAL</small><strong>臨床</strong></div>\n          <div class=\"governance-node governance-node--admin\"><small>ADMIN</small><strong>行政</strong></div>\n          <div class=\"governance-node governance-node--research\"><small>RESEARCH</small><strong>研究</strong></div>\n          <div class=\"governance-node governance-node--it\"><small>IT &amp; ENG.</small><strong>資訊工程</strong></div>\n          <div class=\"governance-map__line governance-map__line--one\" aria-hidden=\"true\"></div>\n          <div class=\"governance-map__line governance-map__line--two\" aria-hidden=\"true\"></div>\n          <div class=\"governance-map__line governance-map__line--three\" aria-hidden=\"true\"></div>\n          <div class=\"governance-map__line governance-map__line--four\" aria-hidden=\"true\"></div>\n          <div class=\"governance-map__status\"><span></span>標準流程與安全治理</div>\n        </div>\n      </div>\n    </section></div>" : `<section class="unit-hero unit-hero-site"><div class="container unit-hero-grid"><div><span class="eyebrow">亞東紀念醫院・醫學研究部</span><h1>${D.escapeHTML(unit.name)}</h1><p class="hero-statement">${D.escapeHTML(unit.short_description)}</p><div class="button-row"><a class="button" href="#unit-services">查看主要業務</a><a class="button secondary" href="#unit-contact">聯絡單位</a><a class="button ghost" href="${D.escapeHTML(unit.source_url)}" target="_blank" rel="noopener">核對原官網 ↗</a></div></div><aside class="unit-identity-card" aria-label="單位定位"><span class="unit-identity-mark" aria-hidden="true">${window.MedUI.unitIcon(unit.id)}</span><span>${D.escapeHTML(unit.short_name || unit.name.slice(0, 2))}</span><strong>${D.escapeHTML(unit.template_label || '研究支援單位')}</strong><p>${D.escapeHTML(unit.full_description)}</p><small>原頁面更新：${(unit.source_updated_at ? D.formatDate(unit.source_updated_at) : '原站未標示')}</small></aside></div></section>`}

      ${resources.length ? `<section class="unit-quick-section" aria-labelledby="unit-resources-title"><div class="container"><div class="section-heading"><div><span class="eyebrow">Quick Access</span><h2 id="unit-resources-title">常用資訊入口</h2><p>查找單位相關資訊與本站文件表單。部分院內文件須登入。</p></div></div><div class="unit-resource-grid">${resources.map(renderExternalLink).join('')}</div></div></section>` : ''}

      <section class="section" id="unit-about"><div class="container unit-overview-grid"><div><span class="eyebrow">About</span><h2>單位介紹與成立宗旨</h2><p class="unit-lead">${D.escapeHTML(unit.full_description)}</p><div class="unit-purpose-panel"><h3>成立宗旨</h3><p>${D.escapeHTML(unit.purpose)}</p></div></div><div><h3>發展目標</h3><ol class="unit-goal-list">${unit.goals.map((goal, index) => `<li><span>${String(index + 1).padStart(2, '0')}</span><strong>${D.escapeHTML(goal)}</strong></li>`).join('')}</ol><p><a href="${root()}/unit-about.html?unit=${encodeURIComponent(unit.slug)}">閱讀完整單位介紹 →</a></p></div></div></section>

      <section class="section section-tint" id="unit-services"><div class="container"><div class="section-heading"><div><span class="eyebrow">Services</span><h2>${D.escapeHTML(unit.service_heading || '主要業務與服務')}</h2><p>以下項目依原官網業務、辦法或資訊入口歸納，正式申請條件仍以官方公告為準。</p></div></div><div class="grid grid-3">${unit.services.map((service, index) => `<article class="card unit-service-card"><span>${String(index + 1).padStart(2, '0')}</span><h3>${D.escapeHTML(service)}</h3></article>`).join('')}</div></div></section>

      <section class="section highlight-band" id="unit-fields"><div class="container"><div class="section-heading"><div><span class="eyebrow">Focus</span><h2>${D.escapeHTML(unit.name)}重點領域</h2></div></div><div class="stat-line">${unit.research_fields.slice(0, 3).map((field) => `<div><strong>${D.escapeHTML(field)}</strong><span>依公開業務內容整理</span></div>`).join('')}</div></div></section>

      ${specialSections.map(renderSpecialSection).join('')}

      ${renderNewsArchive(unit, allNews)}

      <section class="section" id="unit-members"><div class="container"><div class="section-heading"><div><span class="eyebrow">Team</span><h2>單位成員</h2><p>姓名與職稱依原醫研部官網公開頁面整理。</p></div></div><div class="grid grid-2 unit-member-grid">${membersMarkup}</div></div></section>

      <section class="section section-tint" id="unit-news"><div class="container">
        <div class="section-heading"><div><span class="eyebrow">News</span><h2>${D.escapeHTML(unit.name)}最新消息</h2></div><a href="${root()}/news.html?unit=${encodeURIComponent(unit.id)}&amp;scope=owner">瀏覽本單位消息</a></div>
        ${news.length ? `<div class="grid grid-3">${news.map((item) => window.MedUI.newsCard(item, allUnits)).join('')}</div>` : '<div class="empty-state"><p>目前沒有本單位發布的最新消息。</p></div>'}
      </div></section>

      <section class="section" id="unit-contact"><div class="container unit-contact-grid"><div><span class="eyebrow">Contact</span><h2>聯絡${D.escapeHTML(unit.name)}</h2><p>未在原官網公開的聯絡欄位維持「請依官方頁面洽詢」，不以示意資料代替。</p><div class="unit-source-note"><strong>資料查核</strong>${unit.source_note ? `<span>${D.escapeHTML(unit.source_note)}</span>` : ''}<span>原頁面更新：${(unit.source_updated_at ? D.formatDate(unit.source_updated_at) : '原站未標示')}</span><span>本版查核：${D.formatDate(checkedAt)}</span></div></div><div class="contact-panel"><h3>${D.escapeHTML(unit.contact.person)}</h3><dl class="unit-contact-list"><div><dt>電話</dt><dd>${D.escapeHTML(unit.contact.phone)}</dd></div><div><dt>電子郵件</dt><dd>${D.escapeHTML(unit.contact.email)}</dd></div><div><dt>位置</dt><dd>${D.escapeHTML(unit.contact.address)}</dd></div></dl><p><a class="button secondary" href="${D.escapeHTML(unit.source_url)}" target="_blank" rel="noopener">前往單位原官網 ↗</a></p></div></div></section>

      <section class="unit-network"><div class="container unit-network-inner"><div><span class="eyebrow">Medical Research Network</span><h2>返回醫研部或查看其他單位</h2><p>跨單位連結會另開新分頁，保留目前子站。</p></div><div class="button-row"><a class="button secondary" href="${root()}/index.html" target="_blank" rel="noopener">醫研部首頁 ↗</a><a class="button secondary" href="${root()}/units.html" target="_blank" rel="noopener">全部隸屬單位 ↗</a></div></div><div class="container unit-network-list" aria-label="其他隸屬單位">${otherUnits.map((entry) => `<a href="${unitUrl(entry)}" target="_blank" rel="noopener">${D.escapeHTML(entry.name)} ↗</a>`).join('')}</div></section>
    </div>`;
    if (unit.id === 'ai-center') {
      target.querySelector('[data-content-name]').textContent = unit.name;
      target.querySelector('[data-content-description]').textContent = unit.full_description;
      if (unit.slogan) target.querySelector('[data-content-slogan]').textContent = unit.slogan;
    }
    const downloads=document.createElement('section');downloads.className='section';downloads.id='unit-documents';
    downloads.innerHTML='<div class="container"><p>正在載入文件…</p></div>';
    target.querySelector('#unit-contact').before(downloads);
    try{await window.MedDocuments.render({target:downloads.firstElementChild,D,unitId:unit.id,embedded:true,page:{title:'文件下載',summary:'此區顯示本單位已發布的對外文件與表單；消息附件請至對應消息查閱。'}});}catch{downloads.firstElementChild.textContent='文件暫時無法載入，請稍後重新整理。';}
    window.MedUI.setupPageNavigation(target.querySelector('.unit-subsite'));
  }

  async function renderUnitAbout() {
    const target = document.getElementById('unit-about-content');
    if (!target) return;
    const slug = new URLSearchParams(location.search).get('unit') || 'academic-office';
    const [unit, people] = await Promise.all([D.getUnit(slug), D.load('people')]);
    if (!publicUnit(unit)) { target.innerHTML = '<p class="empty-state">找不到公開單位資料。</p>'; return; }
    const publicPeople = people.filter((person) => person.unit_id === unit.id && ['public', 'both'].includes(person.visibility));
    const membersMarkup = renderMemberCards(unit, publicPeople);
    if (unit.site_about_href) { location.replace(`${root()}/${unit.site_about_href}`); return; }
    document.title = `${unit.name}完整介紹｜醫學研究部`;
    document.querySelector('[data-unit-crumb]').textContent = unit.name;
    target.innerHTML = `<div class="prose"><span class="unit-about-icon" aria-hidden="true">${window.MedUI.unitIcon(unit.id)}</span><span class="eyebrow">單位完整介紹</span><h1>${D.escapeHTML(unit.name)}</h1><p class="page-kicker">${D.escapeHTML(unit.full_description)}</p><h2>成立宗旨</h2><p>${D.escapeHTML(unit.purpose)}</p><h2>發展目標</h2><ul>${unit.goals.map((item) => `<li>${D.escapeHTML(item)}</li>`).join('')}</ul><h2>主要業務與服務內容</h2><ul>${unit.services.map((item) => `<li>${D.escapeHTML(item)}</li>`).join('')}</ul><h2>重點領域與特色</h2><ul>${unit.research_fields.map((item) => `<li>${D.escapeHTML(item)}</li>`).join('')}</ul><h2>主管及成員</h2><div class="unit-about-members">${membersMarkup}</div><p><a class="button secondary" href="${root()}/unit.html?unit=${encodeURIComponent(unit.slug)}">返回單位子站</a></p></div><aside><div class="card source-card"><span class="tag">官方資料</span><h2>資料來源</h2><p>內容依醫學研究部單位原官網整理。</p><p><strong>原頁面更新：</strong>${(unit.source_updated_at ? D.formatDate(unit.source_updated_at) : '原站未標示')}<br><strong>本版查核：</strong>${D.formatDate(unit.source_checked_at || '2026-09-07')}</p><p><a class="button secondary" href="${D.escapeHTML(unit.source_url)}" target="_blank" rel="noopener">前往官方頁面 ↗</a></p></div></aside>`;
    // Full introductions share the same navigation without adding a second right sidebar.
    target.classList.remove('sidebar-layout');
    const article = target.querySelector('.prose');
    article.classList.add('long-content-page');
    const sections = [...article.querySelectorAll(':scope > h2')].map((heading, index) => {
      const section = document.createElement('section');
      section.id = `about-section-${index + 1}`;
      article.insertBefore(section, heading);
      section.append(heading);
      while (section.nextElementSibling && section.nextElementSibling.tagName !== 'H2') section.append(section.nextElementSibling);
      return section;
    });
    article.append(target.querySelector('aside'));
    window.MedUI.setupPageNavigation(article, sections);
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      const params = new URLSearchParams(location.search);
      const page = document.body.dataset.page;
      if (params.get('unit') === 'biobank' && params.get('preview') !== 'legacy' &&
          (page === 'unit' || page === 'unit-about')) {
        const detail = page === 'unit-about' ? '?page=about' : '';
        location.replace(`biobank.html${detail}${location.hash}`);
        return;
      }
      await renderUnits();
      await renderUnit();
      await renderUnitAbout();
    } catch (error) {
      console.error(error);
      const main = document.querySelector('main');
      if (main) main.insertAdjacentHTML('afterbegin', '<div class="container status-message error" role="alert">單位資料暫時無法載入，請稍後再試。</div>');
    }
  });
})();
