(function () {
  'use strict';

  const D = window.MedData;
  const root = () => document.body.dataset.root || '.';
  const assetUrl = (value = '') => /^(?:https?:|data:|blob:)/i.test(value)
    ? value
    : `${root()}/${String(value).replace(/^\.?\//, '')}`;


  const drawings = { 'biobank': 'M9 3h6m-5 0v9l-4 6a2 2 0 0 0 2 3h8a2 2 0 0 0 2-3l-4-6V3M8 16h8m-6 2h1m2-3h1' };
  const referenceIconIds = new Set(['academic-office','clinical-trial-center','core-laboratory','animal-laboratory','cell-therapy-center','ai-center','innovation-ip-center']);
  function unitIcon(id) {
    if (referenceIconIds.has(id)) return `<svg class="unit-reference-icon" viewBox="0 0 74 74" aria-hidden="true" focusable="false"><use href="${assetUrl('assets/images/unit-icons.svg')}#${id}"></use></svg>`;
    return `<svg class="unit-reference-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" focusable="false"><path d="${drawings[id]||''}"></path></svg>`;
  }
  function unitCard(unit, heading='h2', index=0) {
    const tag=heading==='h3'?'h3':'h2';
    const href=unit.site_href?`${root()}/${unit.site_href}`:`${root()}/unit.html?unit=${encodeURIComponent(unit.slug)}`;
    const name=D.escapeHTML(unit.name);
    return `<article class="directory-card"><div class="directory-card-top"><span class="directory-icon" aria-hidden="true">${unitIcon(unit.id)}</span><span class="directory-number" aria-hidden="true">${String(index+1).padStart(2,'0')}</span></div><${tag}><a href="${D.escapeHTML(href)}" target="_blank" rel="noopener" aria-label="${name}（另開新分頁）">${name}</a></${tag}><p>${D.escapeHTML(unit.short_description)}</p><div class="directory-card-footer"><a class="directory-primary" href="${D.escapeHTML(href)}" target="_blank" rel="noopener" aria-label="認識${name}（另開新分頁）">認識單位<span class="directory-arrow" aria-hidden="true">→</span></a><a class="directory-source" href="${D.escapeHTML(unit.source_url)}" target="_blank" rel="noopener" aria-label="${name}原官網（外部連結，另開新分頁）">原官網<span class="external-label">（外部連結）</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M14 3h7v7M10 14 21 3M21 14v6H4V3h6"/></svg></a></div></article>`;
  }

  function currentFile() {
    const file = location.pathname.split('/').pop() || 'index.html';
    return file || 'index.html';
  }

  async function renderAuthNavigation(item) {
    if (!item) return;
    const login = document.createElement('a');
    login.href = assetUrl('auth/login');
    const loginUrl = new URL(login.href, location.href);
    loginUrl.searchParams.set('next', location.pathname + location.search + location.hash);
    login.href = loginUrl.href;
    login.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M15 3h5v18h-5M3 12h12m-4-4 4 4-4 4"/></svg><span>院內人員登入</span>';
    item.append(login);

    // Avoid requesting a backend endpoint on the static-only GitHub Pages demo.
    // This cookie is only a UI hint; /api/me remains the source of truth.
    if (!document.cookie.split(';').some((part) => part.trim() === 'medresearch_auth=1')) return;

    try {
      const response = await fetch(assetUrl('api/me'), {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
      const result = await response.json();
      if (!result.authenticated || !result.user) return;

      item.replaceChildren();
      const name = document.createElement('span');
      name.className = 'auth-user-name';
      const identity = [...new Set([result.user.id, result.user.name]
        .filter(value => typeof value === 'string' && value.trim())
        .map(value => value.trim()))].join('　');
      name.textContent = identity || '院內使用者';
      name.title = name.textContent;
      item.append(name);
      if (['unit_admin', 'site_admin', 'system_admin'].includes(result.user.role)) {
        const internal = document.createElement('a');
        internal.href = assetUrl('internal');
        internal.textContent = '院內專區';
        internal.title = '查看可用的管理入口';
        item.append(internal);
        const admin = document.createElement('a');
        admin.href = assetUrl('admin');
        admin.textContent = '管理中心';
        item.append(admin);
      }
      const logout = document.createElement('a');
      logout.href = assetUrl('auth/logout');
      logout.textContent = '登出';
      item.append(logout);
    } catch {
      // GitHub Pages and other static-only hosts have no /api/me endpoint.
    }
  }

  async function renderShell() {
    const site = await D.load('site');
    const primaryNavigation=[...site.navigation];
    // Existing private site settings may predate the new public directory.
    if(!primaryNavigation.some(n=>n.href==='content-page.html?page=governance')){
      const index=primaryNavigation.findIndex(n=>n.href==='units.html');
      primaryNavigation.splice(index<0?primaryNavigation.length:index+1,0,{label:'督導單位',href:'content-page.html?page=governance'});
    }
    const header = document.getElementById('site-header');
    const footer = document.getElementById('site-footer');
    if (header) {
      const current = currentFile();
      const navigation = [...primaryNavigation, { label: '全站搜尋', href: 'search.html' }];
      const links = navigation.map((item) => {
        const targetQuery=new URLSearchParams(item.href.split('?')[1]||'');
        const currentQuery=new URLSearchParams(location.search);
        const active = (current === item.href.split('?')[0] && [...targetQuery].every(([key,value])=>currentQuery.get(key)===value)) || (current === 'unit.html' && item.href === 'units.html');
        return `<li><a href="${root()}/${item.href}"${active ? ' aria-current="page"' : ''}>${D.escapeHTML(item.label)}</a></li>`;
      }).join('');
      header.innerHTML = `
        <div class="utility-bar"><div class="container utility-row"><div id="announcement-slot" class="announcement-slot"></div><div class="account-actions" aria-label="院內登入與帳號"></div></div></div>
        <div class="site-header"><div class="container header-row">
          <a class="brand" href="${root()}/index.html" aria-label="${D.escapeHTML(site.name)}首頁">
            <img class="hospital-logo" src="${root()}/assets/images/femh-logo-official.svg" alt="亞東紀念醫院 Far Eastern Memorial Hospital" width="260" height="53">
            <span class="department-brand"><strong>醫學研究部</strong><span>Department of<br>Medical Research</span></span>
          </a>
          <button class="menu-toggle" type="button" aria-label="開啟主選單" aria-expanded="false" aria-controls="main-navigation"><span aria-hidden="true">☰</span><span class="menu-label">選單</span></button>
          <nav class="main-nav" id="main-navigation" aria-label="主要導覽"><ul>${links}</ul></nav>
        </div></div>`;
      renderAuthNavigation(header.querySelector('.account-actions'));
      const mountAnnouncements=()=>window.MedAnnouncements.mount(header.querySelector('#announcement-slot'),new URL(assetUrl(''),location.href));
      if(window.MedAnnouncements)mountAnnouncements();
      else {const script=document.createElement('script');script.src=assetUrl('assets/js/announcements.js');script.onload=mountAnnouncements;document.head.append(script);}
      header.dataset.ready = 'true';
      const measureHeader = () => {
        document.documentElement.style.setProperty('--header-height', `${Math.ceil(header.getBoundingClientRect().height)}px`);
        document.dispatchEvent(new Event('header-resized'));
      };
      measureHeader();
      if ('ResizeObserver' in window) new ResizeObserver(measureHeader).observe(header);
      else window.addEventListener('resize', measureHeader);
      const toggle = header.querySelector('.menu-toggle');
      const nav = header.querySelector('.main-nav');
      const syncMenu = () => {
        const mobile = matchMedia('(max-width: 70rem)').matches;
        nav.hidden = mobile && toggle.getAttribute('aria-expanded') !== 'true';
      };
      toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? '關閉主選單' : '開啟主選單');
        document.body.classList.toggle('menu-open', open);
        syncMenu();
      });
      toggle.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle.click();
        }
      });
      nav.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          toggle.setAttribute('aria-expanded', 'false');
          toggle.setAttribute('aria-label', '開啟主選單');
          document.body.classList.remove('menu-open');
          syncMenu();
          toggle.focus();
        }
      });
      matchMedia('(max-width: 70rem)').addEventListener('change', () => {
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', '開啟主選單');
        document.body.classList.remove('menu-open');
        syncMenu();
      });
      syncMenu();
    }
    if (footer) {
      const memberPage = document.body.dataset.page === 'member-profile';
      footer.innerHTML = `<div class="site-footer"><div class="container footer-grid">
        <div><h2>${D.escapeHTML(site.name)}</h2><p>${D.escapeHTML(site.description)}</p>${memberPage?'':'<p><strong>資料說明：</strong>本版依醫學研究部原官網整理，最新規章、表單及聯絡資訊仍以官方來源為準。</p>'}</div>
        <div><h3>網站導覽</h3><ul>${primaryNavigation.map((item) => `<li><a href="${root()}/${item.href}">${D.escapeHTML(item.label)}</a></li>`).join('')}</ul></div>
        <div><h3>聯絡資訊</h3><ul><li>${D.escapeHTML(site.contact.unit)}</li><li>${D.escapeHTML(site.contact.address)}</li><li>${D.escapeHTML(site.contact.phone)}</li><li><a href="${D.escapeHTML(site.source_url)}" target="_blank" rel="noopener">醫學研究部${memberPage?'相關資訊':'原官網'} ↗</a></li></ul></div>
      </div><div class="container footer-bottom">© 2026 亞東紀念醫院 醫學研究部 人工智慧中心</div></div>`;
    }
  }

  function setupPageNavigation(subsite, sections = [...subsite.querySelectorAll(':scope > section[id]')]) {
    if (document.body.dataset.page === 'home' || sections.length < 3) return;
    const layout = document.createElement('div');
    layout.className = 'unit-reading-layout';
    const content = document.createElement('div');
    content.className = 'unit-reading-content';
    const sidebar = document.createElement('aside');
    sidebar.className = 'page-navigation';
    sidebar.innerHTML = `<strong>本頁導覽</strong><button class="page-nav-toggle" type="button" aria-expanded="false" aria-controls="page-sections">本頁導覽 <span aria-hidden="true">▾</span></button><nav id="page-sections" aria-label="本頁快捷導覽"><ul>${sections.map((section) => {
      section.classList.add('section-anchor');
      section.tabIndex = -1;
      return `<li><a href="#${encodeURIComponent(section.id)}">${D.escapeHTML(section.querySelector('h2')?.textContent || section.id)}</a></li>`;
    }).join('')}</ul></nav>`;
    // One set of links: sticky on desktop, a disclosure on narrow screens.
    subsite.insertBefore(layout, sections[0]);
    layout.append(sidebar, content);
    sections.forEach((section) => content.append(section));
    const links = [...sidebar.querySelectorAll('a')];
    const toggle = sidebar.querySelector('.page-nav-toggle');
    const nav = sidebar.querySelector('nav');
    const narrow = matchMedia('(max-width: 62rem)');
    const sync = () => { nav.hidden = narrow.matches && toggle.getAttribute('aria-expanded') !== 'true'; };
    toggle.addEventListener('click', () => {
      toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
      sync();
    });
    sidebar.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && narrow.matches) {
        toggle.setAttribute('aria-expanded', 'false');
        sync();
        toggle.focus();
      }
    });
    links.forEach((link, index) => link.addEventListener('click', () => {
      sections[index].focus({ preventScroll: true });
      if (narrow.matches) { toggle.setAttribute('aria-expanded', 'false'); sync(); }
    }));
    narrow.addEventListener('change', () => {
      if (narrow.matches && nav.contains(document.activeElement)) toggle.focus();
      toggle.setAttribute('aria-expanded', 'false');
      sync();
    });
    sync();
    if ('IntersectionObserver' in window) {
      let observer;
      const updateActive = () => {
        const edge = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 80) + 24;
        const atBottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
        const current = atBottom ? sections[sections.length - 1] : sections.filter((section) => section.getBoundingClientRect().top <= edge).pop() || sections[0];
        links.forEach((link, index) => {
          const active = sections[index] === current;
          link.classList.toggle('is-active', active);
          if (active) link.setAttribute('aria-current', 'location');
          else link.removeAttribute('aria-current');
        });
      };
      const observe = () => {
        observer?.disconnect();
        const height = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) || 80;
        observer = new IntersectionObserver(updateActive, { rootMargin: `-${height + 24}px 0px -55% 0px`, threshold: [0, 0.1, 0.5, 1] });
        sections.forEach((section) => observer.observe(section));
        updateActive();
      };
      observe();
      document.addEventListener('header-resized', observe);
      // Long sections can cross the reading edge without crossing an observer threshold.
      let scheduled = false;
      window.addEventListener('scroll', () => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => { updateActive(); scheduled = false; });
      }, { passive: true });
    }
    // Initial hashes arrive before JSON and the header. Align after both have settled.
    if (location.hash) {
      let id;
      try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
      const anchor = document.getElementById(id);
      if (!anchor) return;
      const align = () => {
        if (!document.getElementById('site-header')?.dataset.ready) return;
        document.removeEventListener('header-resized', align);
        requestAnimationFrame(() => requestAnimationFrame(() => anchor.scrollIntoView({ behavior: 'instant', block: 'start' })));
      };
      document.addEventListener('header-resized', align);
      if (document.readyState === 'complete') align();
      else window.addEventListener('load', align, { once: true });
    }
  }

  function newsCard(item, units) {
    const owner = item.owner_unit_id === 'medresearch' ? '醫學研究部' : (units.find((unit) => unit.id === item.owner_unit_id)?.name || '醫學研究部');
    const media = item.cover_image
      ? `<div class="news-card-media"><img src="${D.escapeHTML(assetUrl(item.cover_image))}" alt="${D.escapeHTML(item.cover_alt)}" loading="lazy"></div>`
      : `<div class="news-card-media news-card-fallback" role="img" aria-label="${D.escapeHTML(item.cover_alt || `${item.category}消息`)}"><span>${D.escapeHTML(item.category)}</span></div>`;
    return `<article class="card interactive news-card">${media}
      <div class="card-meta"><span class="tag ${item.status}">${D.statusLabels[item.status]}</span><span>${D.escapeHTML(item.category)}</span><span>${D.escapeHTML(owner)}</span></div>
      <h3><a href="${root()}/news-detail.html?id=${encodeURIComponent(item.id)}">${D.escapeHTML(item.title)}</a></h3>
      <p>${D.escapeHTML(item.summary)}</p>
      <div class="card-meta"><span>資料日期 ${D.formatDate(item.published_at)}</span>${item.event_date ? `<span>活動 ${D.formatDate(item.event_date)}</span>` : ''}</div>
    </article>`;
  }

  async function renderHome() {
    const [services, units, rawNews] = await Promise.all([D.load('services'), D.getUnits(), D.getNews()]);
    const serviceGrid = document.getElementById('service-grid');
    const newsGrid = document.getElementById('home-news');
    const unitGrid = document.getElementById('home-units');
    if (serviceGrid) {
      serviceGrid.innerHTML = services.map((service) => `<article class="card service-card interactive"><span class="service-number">${D.escapeHTML(service.icon)} / RESOURCE</span><div><h3><a href="${root()}/${service.href}">${D.escapeHTML(service.title)}</a></h3><p>${D.escapeHTML(service.description)}</p></div></article>`).join('');
    }
    const homeNews = D.publicNews(rawNews, false).sort((a, b) => (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0)).slice(0, 3);
    if (newsGrid) {
      const owners = await D.getNewsUnits();
      newsGrid.innerHTML = homeNews.map((item) => newsCard(item, owners)).join('');
    }
    if (unitGrid) {
      document.querySelectorAll('[data-unit-count]').forEach(node => { node.textContent = `${units.filter(D.publicUnit).length} 個隸屬單位`; });
      unitGrid.innerHTML = units
        .filter(D.publicUnit)
        .sort((a, b) => a.display_order - b.display_order)
        .map((unit,index) => unitCard(unit,'h3',index))
        .join('');
    }
  }

  async function renderContentPage() {
    const id = new URLSearchParams(location.search).get('page') || 'research-services';
    const pages = await D.load('pages');
    const page = pages.find((entry) => entry.id === id) || pages[0];
    document.title = `${page.title}｜醫學研究部`;
    document.querySelectorAll('[data-page-title]').forEach((node) => { node.textContent = page.title; });
    const target = document.getElementById('content-page-body');
    if (target && page.groups) {
      let resolved=D.resolveUnitCards(page,await D.getUnits(),id==='department-about'?await D.load('people'):undefined);
      if(window.MedDepartmentDirectory)resolved=await window.MedDepartmentDirectory.prepare(resolved);
      window.MedResourceDirectory.render(target,resolved);
      window.MedDepartmentDirectory?.finish(target,resolved);
      return;
    }
    if (target && id === 'downloads') return window.MedDocuments.render({target,page,D});
    if (target) {
      const formPage=D.siteFormHref(page.source_url);
      const hasLocalForms=formPage&&formPage!==page.source_url;
      const sourceLink=`<a href="${D.escapeHTML(page.source_url)}" target="_blank" rel="noopener">前往官方來源（另開新分頁）</a>`;
      target.innerHTML = `<span class="eyebrow">${D.escapeHTML(page.eyebrow)}</span><h1>${D.escapeHTML(page.title)}</h1><p class="page-kicker">${D.escapeHTML(page.summary)}</p>${hasLocalForms?`<p><a class="button" href="${D.escapeHTML(formPage)}">查看本站文件表單</a></p>`:''}${page.sections.map((section) => `<section><h2>${D.escapeHTML(section.title)}</h2><p>${D.escapeHTML(section.content)}</p></section>`).join('')}<div class="callout"><strong>資料來源</strong><p>本頁依醫學研究部官網整理，查核日期為 2026-09-01。正式規章、表單版本及申請方式請向承辦單位確認。</p>${hasLocalForms?`<details><summary>原官網備用來源</summary><p>${sourceLink}</p></details>`:`<p>${sourceLink}</p>`}</div>`;
      const sections = [...target.querySelectorAll(':scope > section')];
      if (sections.length >= 4) {
        sections.forEach((section, index) => { section.id = `content-section-${index + 1}`; });
        target.classList.add('long-content-page');
        setupPageNavigation(target, sections);
      }
    }
  }

  async function renderContact() {
    const site = await D.load('site');
    const target = document.getElementById('contact-details');
    if (target) {
      target.innerHTML = `<dl class="detail-list"><div><dt>聯絡單位</dt><dd>${D.escapeHTML(site.contact.unit)}</dd></div><div><dt>洽詢方式</dt><dd>${D.escapeHTML(site.contact.person)}</dd></div><div><dt>電話及分機</dt><dd>${D.escapeHTML(site.contact.phone)}</dd></div><div><dt>電子郵件</dt><dd>${D.escapeHTML(site.contact.email)}</dd></div><div><dt>地址</dt><dd>${D.escapeHTML(site.contact.address)}</dd></div><div><dt>交通資訊</dt><dd>${D.escapeHTML(site.contact.transport)}</dd></div></dl><p><a class="button secondary" href="${D.escapeHTML(site.source_url)}" target="_blank" rel="noopener">前往醫學研究部原官網 ↗</a></p>`;
    }
    const form = document.getElementById('contact-form');
    form?.addEventListener('submit', (event) => {
      event.preventDefault();
      const status = document.getElementById('contact-status');
      status.hidden = false;
      status.textContent = '此表單為前端介面展示，尚未連接院方寄信系統；請先使用上方官方聯絡資訊。';
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await renderShell();
      const page = document.body.dataset.page;
      if (page === 'home') await renderHome();
      if (page === 'content') await renderContentPage();
      if (page === 'contact') await renderContact();
    } catch (error) {
      console.error(error);
      const main = document.querySelector('main');
      if (main) main.insertAdjacentHTML('afterbegin', '<div class="container status-message error" role="alert">頁面資料暫時無法載入，請稍後再試。</div>');
    }
  });

  function memberCard({name, role, bio, id, actions = ''}) {
    const e = D.escapeHTML;
    return `<article class="card unit-member-card"${id ? ` id="${e(id)}"` : ''}><h3>${e(name)}</h3>${role ? `<p class="unit-member-role">${e(role)}</p>` : ''}${bio ? `<p class="unit-member-bio">${e(bio)}</p>` : ''}${actions}</article>`;
  }

  window.MedUI = { unitCard, unitIcon, newsCard, memberCard, renderShell, assetUrl, setupPageNavigation };
})();


(function(){const base=new URL('../../',document.currentScript.src);const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('theme.css',base);document.head.append(link);})();
