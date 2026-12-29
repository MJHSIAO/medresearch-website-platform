(function () {
  'use strict';
  const D = window.MedData;
  const e = D.escapeHTML;
  const number = new Intl.NumberFormat('zh-TW');
  const fmt = value => typeof value === 'number' ? number.format(value) : e(value);
  const sum = rows => rows.reduce((total, [, value]) => total + value, 0);
  const host = document.querySelector('#biobank-content');
  const query = new URLSearchParams(location.search);
  const preview = location.pathname.endsWith('/biobank-demo.html');
  const filename = preview ? 'biobank-demo.html' : 'biobank.html';
  const route = page => page ? filename + '?page=' + page : filename;
  let groups;
  let pages;
  const icons = {
    book:'M4 19a2 2 0 0 1 2-2h14M6 3h14v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 5h8M8 12h6',
    layers:'m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
    clipboard:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8m-8 4h6',
    shield:'m12 3 8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6l8-3Zm-3 9 2 2 4-4',
    chart:'M3 3v18h18M8 16v-4m5 4V7m5 9V5',
    news:'M4 4h16v16H4zM8 8h8M8 12h8m-8 4h5',
    mail:'M3 5h18v14H3zM3 6l9 7 9-7',
    people:'M10 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M17 5a3 3 0 0 1 0 6m1 2a5 5 0 0 1 3 5v2',
    network:'M10 3h4v4h-4zM3 16h5v5H3zm13 0h5v5h-5zM12 7v5m-6 4v-4h12v4',
    sample:'M5 3h6M6 3v15a2 2 0 0 0 4 0V3m3 0h6m-5 0v15a2 2 0 0 0 4 0V3M6 11h4m4 0h4',
    data:'M19 6c0 1.7-3.1 3-7 3s-7-1.3-7-3 3.1-3 7-3 7 1.3 7 3ZM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
    download:'M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4',
    coins:'M16 7c0 2-3 3-6 3S4 9 4 7s3-3 6-3 6 1 6 3ZM4 7v10c0 2 3 3 6 3 1 0 2 0 3-.4M4 12c0 2 3 3 6 3m6-8v3m1 2h4m-3.5 3h2a1.5 1.5 0 0 1 0 3h-2m1-7v8',
    heart:'M12 20 4.5 12.5a4.5 4.5 0 0 1 6.4-6.4L12 7.2l1.1-1.1a4.5 4.5 0 0 1 6.4 6.4L12 20Z',
    phone:'M6 3h4l2 5-3 2a14 14 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2C10 20 4 14 4 5a2 2 0 0 1 2-2Z',
    pin:'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
    lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4m-4 4v2',
    microscope:'M9 3h4v7H9zM11 10v2m3-5a6 6 0 0 1 0 12M4 21h16M6 16h7m-4 0v5',
    scales:'M12 3v17m-5 1h10M4 6h16M5 6l-3 8h6L5 6Zm14 0-3 8h6l-3-8Z'
  };
  const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + icons[name] + '"/></svg>';
  const homeIcons = {
    about:['book'], organization:['network','people','shield'], resources:['people','sample','data'],
    recruitment:['layers','clipboard','people'], application:['clipboard','network'], forms:['news','download'],
    fees:['clipboard','sample','data'], consent:['people','shield'], faq:['news'], utilization:['sample','data'],
    projects:['clipboard','book'], benefits:['coins','heart'], laws:['book','shield'], news:['news'], contact:['mail']
  };
  const homeIcon = name => `<span class="bb-home-icon">${icon(name)}</span>`;
  const itemLink = (href, title) => `<a class="bb-link" href="${e(href)}">${e(title)} <span aria-hidden="true">→</span></a>`;
  const readMore = (page, title = pages.get(page).title, hash = '') => itemLink(route(page) + hash, title);
  const section = (title, html, id = '') => `<section class="bb-detail-section"${id ? ` id="${e(id)}"` : ''}><h2>${e(title)}</h2>${html}</section>`;
  const note = text => `<p class="bb-note">${e(text)}</p>`;
  const date = value => `<p class="bb-date">統計截至 <time datetime="${e(value)}">${e(value.replace(/-(\d{2})-(\d{2})$/, ' 年 $1 月 $2 日'))}</time></p>`;
  const steps = items => `<ol class="bb-steps">${items.map(item => Array.isArray(item)
    ? `<li><strong>${e(item[0])}</strong><span>${e(item[1])}</span></li>` : `<li>${e(item)}</li>`).join('')}</ol>`;
  const cards = entries => `<div class="bb-cards">${entries.map(([title, text]) => `<article class="bb-card"><h3>${e(title)}</h3><p>${e(text)}</p></article>`).join('')}</div>`;
  const metric = ([label, value, unit = ''], symbol) => `<div class="bb-metric">${symbol ? homeIcon(symbol) : ''}<span>${e(label)}</span><div><strong>${fmt(value)}</strong> <span>${e(unit)}</span></div></div>`;
  const metrics = (items, symbols) => `<div class="bb-metrics">${items.map((item, index) => metric(item, symbols?.[index])).join('')}</div>`;
  const table = (title, heads, rows) => `<div class="bb-table-scroll" tabindex="0" role="region" aria-label="${e(title)}"><table><caption>${e(title)}</caption><thead><tr>${heads.map(h => `<th scope="col">${e(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(([first, ...cells]) => `<tr><th scope="row">${fmt(first)}</th>${cells.map(c => `<td>${fmt(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const bars = (rows, unit, max = Math.max(...rows.map(([, count]) => count), 1)) => `<ul class="bb-bars">${rows.map(([label, count]) => `<li><div><span>${e(label)}</span><strong>${fmt(count)} ${e(unit)}</strong></div><meter min="0" max="${max}" value="${count}" aria-label="${e(label)}">${fmt(count)} ${e(unit)}</meter></li>`).join('')}</ul>`;
  const faq = entries => `<div class="bb-faq">${entries.map(([question, answer]) => `<details><summary>${e(question)}</summary><p>${e(answer)}</p></details>`).join('')}</div>`;

  function nav(current) {
    const links = groups.map(group => {
      if (group.pages.length === 1) {
        const [id] = group.pages[0];
        return `<li><a class="bb-nav-label" href="${route(id)}"${current === id ? ' aria-current="page"' : ''}>${e(group.title)}</a></li>`;
      }
      return `<li><details${group.pages.some(([id]) => current === id) ? ' class="bb-active"' : ''}>
        <summary class="bb-nav-label">${e(group.title)}</summary>
        <ul>${group.pages.map(([id, title]) => `<li><a href="${route(id)}"${current === id ? ' aria-current="page"' : ''}>${e(title)}</a></li>`).join('')}</ul>
      </details></li>`;
    }).join('');
    const element = document.querySelector('#biobank-navigation');
    element.innerHTML = `<nav class="bb-nav" aria-label="人體生物資料庫導覽"><div class="container bb-nav-inner">
      <a class="bb-wordmark" href="${route()}"${!current ? ' aria-current="page"' : ''}>${window.MedUI.unitIcon('biobank')}<span>人體生物資料庫</span></a>
      <button class="bb-nav-toggle" type="button" aria-expanded="false" aria-controls="bb-nav-links">本庫選單</button>
      <ul id="bb-nav-links">${links}</ul>
    </div></nav>`;
    const button = element.querySelector('.bb-nav-toggle');
    const menus = [...element.querySelectorAll('details')];
    const closeMenus = except => menus.forEach(menu => { if (menu !== except) menu.open = false; });
    element.addEventListener('click', event => {
      const summary = event.target.closest('summary');
      if (summary) closeMenus(summary.parentElement);
      if (event.target === button) {
        const expanded = button.getAttribute('aria-expanded') === 'true';
        button.setAttribute('aria-expanded', String(!expanded));
        if (expanded) closeMenus();
      }
    });
    document.addEventListener('click', event => { if (!element.contains(event.target)) closeMenus(); });
    element.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      const menu = event.target.closest('details[open]');
      if (menu) {
        menu.open = false;
        menu.querySelector('summary').focus();
      } else if (button.getAttribute('aria-expanded') === 'true') {
        button.setAttribute('aria-expanded', 'false');
        button.focus();
      } else return;
      event.preventDefault();
    });
  }

  const resourceMetrics = m => [['累計登錄人次', m.resources.registrations, '人次'], ['生物檢體', m.resources.specimens, '件'], ['生物資料', '待核對']];
  const useMetrics = m => [['累計審查通過案件', sum(m.utilization.applications), '件'], ['生物檢體累計出庫', m.utilization.specimens, '管'], ['生物資料累計出庫', m.utilization.data, '筆']];
  const benefitMetrics = m => [['累計收取商業運用回饋金', m.benefits.reduce((total, record) => total + record.received, 0), '元'],
    ['累計已捐贈金額', m.benefits.reduce((total, record) => total + record.donated, 0), '元']];

  function contactInfo(contact, full = false, showIcons = false, hours) {
    const [line, inlineExtension] = contact.phone.split(/\s*(?:ext\.?|分機|#)\s*/i);
    const phone = line.replace(/\D/g, '');
    const extension = (inlineExtension || contact.extension).match(/\d+/)?.[0] || '';
    const telephone = phone ? `<a href="tel:${phone}${extension ? ';ext=' + extension : ''}">${e(contact.phone)}</a>${!inlineExtension && extension ? ' 分機 ' + e(extension) : ''}` : e(contact.phone);
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)
      ? `<a href="mailto:${e(contact.email)}">${e(contact.email)}</a>` : e(contact.email);
    return `<dl class="bb-contact"><div><dt>${showIcons ? homeIcon('phone') : ''}聯絡電話</dt><dd>${telephone}</dd></div>
      <div><dt>${showIcons ? homeIcon('mail') : ''}電子郵件</dt><dd>${email}</dd></div>
      <div><dt>${showIcons ? homeIcon('pin') : ''}${full ? '聯絡地址' : '聯絡位置'}</dt><dd>${e(full ? contact.address : contact.location)}</dd></div>
      ${hours!==undefined?`<div><dt>${homeIcon('clipboard')}服務時間</dt><dd>${e(hours||'請洽本庫確認。')}</dd></div>`:''}</dl>`;
  }

  function newsList(items) {
    if (!items.length) return '<p class="bb-empty">目前沒有符合條件的對外公告。</p>';
    return `<ul class="bb-news">${items.map(item => `<li><time datetime="${e(item.published_at.slice(0, 10))}">${e(item.published_at.slice(0, 10))}</time><span>${e(item.category)}</span>
      <a href="news-detail.html?id=${encodeURIComponent(item.id)}">${e(item.title)}</a></li>`).join('')}</ul>`;
  }

  function homeCards(unit, m, news, cardSettings) {
    const announcements = news.filter(n => n.status === 'published').slice(0, 3);
    const tiles = id => `<div class="bb-home-tiles">${(cardSettings[id]?.tiles || []).map(([title, description], index) =>
      `<div>${homeIcon(homeIcons[id][index])}<strong>${e(title)}</strong><p>${e(description)}</p></div>`).join('')}</div>`;
    const recruitment = preview ? m.recruitment.map(row => [row.label,row.total,'人次']) : recruitmentMetrics(m.stats);
    const utilization = preview ? useMetrics(m).slice(1) : utilizationMetrics(m.stats);
    const faqs = preview ? unit.biobank_faq ?? m.faq : publishedFaq(unit);
    return {
      about: {intro:m.intro, body:`<div class="bb-home-purpose">${homeIcon('shield')}<strong>成立宗旨</strong>${publishedText(m.purpose)}</div>`},
      organization: {body:tiles('organization')},
      resources: {body:publishedSummary(unit, 'resources', homeIcons.resources) || (preview ? metrics(resourceMetrics(m), homeIcons.resources) + date(m.statisticsDate) : publicResourceSummary(m.stats, homeIcons.resources))},
      recruitment: {body:publishedSummary(unit, 'recruitment', homeIcons.recruitment) ||
        metricsIfPresent(recruitment, homeIcons.recruitment) + statisticsDate(preview ? m.statisticsDate : historicalDate(m.stats))},
      application: {body:tiles('application')},
      forms: {body:tiles('forms')},
      fees: {body:tiles('fees')},
      consent: {body:tiles('consent')},
      faq: {body:faqs.length ? faq(faqs.slice(0, 4)) : ''},
      utilization: {body:(!preview && publishedSummary(unit, 'utilization', homeIcons.utilization)) ||
        (utilization.length ? metrics(utilization, homeIcons.utilization) + (preview ? date(m.statisticsDate) : '') : '')},
      projects: {body:(!preview && publishedSummary(unit, 'projects', homeIcons.projects)) || tiles('projects')},
      benefits: {body:preview ? metrics(benefitMetrics(m), homeIcons.benefits) : publishedSummary(unit, 'benefits', homeIcons.benefits) || metricsIfPresent(historicalMetrics(m.stats, [
        ['商業運用回饋金入帳', /商業運用回饋金入帳\s*([\d,]+)\s*筆/, '筆']
      ]), homeIcons.benefits)},
      laws: {body:tiles('laws')},
      news: {body:newsList(announcements)},
      contact: {body:contactInfo(m.contact, false, true)}
    };
  }

  function home(unit, m, news) {
    const cardSettings = Object.fromEntries(groups.flatMap(group => group.pages.map(([id, title, intro]) =>
      [id, {title,intro,...group.homeCards?.[id],...unit.biobank_home_copy?.[id]}])));
    const content = homeCards(unit, m, news, cardSettings);
    return `<section class="bb-hero"><div class="container bb-hero-inner"><div class="bb-hero-copy">
      <span class="bb-preview">${preview ? '院外網站改版預覽' : '亞東紀念醫院・醫學研究部'}</span>
      <h1>${e(unit.name)}</h1><p class="bb-hero-english" lang="en">Far Eastern Memorial Hospital Biobank</p>
      <p class="bb-hero-description">${e(m.intro)}</p>
      <div class="bb-actions"><a class="bb-primary" href="${route('application')}">研究運用申請 <span aria-hidden="true">→</span></a>
      <a class="bb-secondary" href="${route('consent')}">參與與同意變更 <span aria-hidden="true">→</span></a></div>
    </div></div></section>
    <div class="container bb-home">${groups.map(group => `<section class="bb-home-section" id="section-${group.id}">
      <div class="bb-section-heading"><span class="bb-icon">${icon(group.icon)}</span><h2>${e(group.title)}</h2></div>
      <div class="bb-entry-grid">${group.pages.filter(([id]) => id !== 'rights').map(([id, , , english]) => {
        const card = content[id] || {};
        const heading = cardSettings[id].title;
        return `<article class="bb-entry">
          <header class="bb-entry-heading">
            ${homeIcon(homeIcons[id]?.[0] ?? group.icon)}
            <div><span class="bb-entry-kicker" lang="en">${e(english)}</span><h3>${e(heading)}</h3></div>
          </header>
          ${publishedText(card.intro ?? cardSettings[id].intro)}
          ${card.body || ''}
          <div class="bb-entry-footer"><a class="bb-link" href="${route(id)}" aria-label="更多資訊：${e(heading)}">更多資訊 <span aria-hidden="true">→</span></a></div>
        </article>`;
      }).join('')}</div>
    </section>`).join('')}<p class="bb-legacy">${sourceLink('人體生物資料庫原官網',unit.source_url)}${preview ? ' · <a href="unit.html?unit=biobank&amp;preview=legacy">比對舊版版型</a>' : ''}</p></div>`;
  }

  const localAsset = href => typeof href === 'string' && /^(?:assets\/(?:images|documents)\/biobank\/[\w.-]+|media\/[a-f0-9]{32}\.(?:pdf|png|jpg))$/.test(href);
  const official = href => typeof href === 'string' && /^https:\/\//.test(href);
  const sourceLink = (label, href) => official(href) || localAsset(href)
    ? `<a href="${e(href)}" target="_blank" rel="noopener">${e(label)} ↗</a>` : e(label);

  const publishedText = text => text ? `<p>${e(text)}</p>` : '';
  const publishedList = items => items?.length ? `<ul>${items.map(item => `<li>${e(item)}</li>`).join('')}</ul>` : '';
  const publicBlock = item => ['public','both'].includes(item.visibility ?? 'public') &&
    ['active','published'].includes(item.status ?? 'active');
  const documentDownload = doc => itemLink('api/documents/' + encodeURIComponent(doc.id) + '/download', doc.title);
  const figureList = figures => (figures || []).filter(f => publicBlock(f) && localAsset(f.src)).map(f =>
    `<details class="bb-disclosure"><summary>${e(f.alt)}</summary><figure>
    <a href="${e(f.src)}" target="_blank" rel="noopener"><img src="${e(f.src)}" alt="${e(f.alt)}" loading="lazy"></a>
    </figure></details>`).join('');
  const linksList = links => (links || []).filter(link => publicBlock(link) && (official(link.href) || localAsset(link.href))).map(link =>
    `<p>${sourceLink(link.label, link.href)}${link.note ? ' · ' + e(link.note) : ''}</p>`).join('');

  function historicalMetrics(source, specs) {
    const text = (source?.items || []).join(' ');
    return specs.flatMap(([title, pattern, unit]) => {
      const match = text.match(pattern);
      return match ? [[title, Number(match[1].replace(/,/g, '')), unit]] : [];
    });
  }

  function publicResourceSummary(stats, symbols) {
    const data = historicalMetrics(stats, [
      ['登錄案例人次', /登錄案例人次\s*([\d,]+)\s*例/, '例'],
      ['生物檢體', /生物檢體\s*([\d,]+)\s*管/, '管'],
      ['生物資料', /生物資料\s*([\d,]+)\s*筆/, '筆']
    ]);
    return data.length ? metrics(data, symbols) + statisticsDate(historicalDate(stats)) : '';
  }
  const historicalDate = stats => stats?.intro?.match(/統計自成立至\s*(\d{4}-\d{2}-\d{2})/)?.[1];
  const statisticsDate = stamp => stamp ? date(stamp) : '';
  const metricsIfPresent = (entries, symbols) => entries.length ? metrics(entries, symbols) : '';
  function publishedSummary(unit, group, symbols) {
    const summary = unit.biobank_home_statistics;
    if (!summary?.[group]?.length) return '';
    const dated = ['resources', 'recruitment', 'utilization'].includes(group);
    return metrics(summary[group], symbols) + (dated ? statisticsDate(summary.as_of) : '');
  }
  const publishedFaq = unit => unit.biobank_faq ?? groups.find(group => group.id === 'participants').defaultFaq;
  const recruitmentMetrics = stats => historicalMetrics(stats, [
    ['開刀房各科部', /開刀房各科部累計收案\s*([\d,]+)\s*例/, '例'],
    ['個人型研究計畫', /個人型研究計畫\s*([\d,]+)\s*例/, '例'],
    ['全院型研究計畫', /全院型研究計畫\s*([\d,]+)\s*例/, '例']
  ]);
  const utilizationMetrics = stats => historicalMetrics(stats, [
    ['生物檢體出庫運用累計', /生物檢體出庫運用累計\s*([\d,]+)\s*例/, '例'],
    ['生物資料累計出庫', /生物資料累計\s*([\d,]+)\s*例/, '例']
  ]);

  function publicDetails(page, unit, old, documents) {
    const flow = old('flow');
    const stats = old('statistics');
    const research = old('research');
    const fee = old('fees');
    const consent = documents.find(doc => doc.id === 'biobank-consent');
    const benefits = documents.find(doc => doc.id === 'biobank-benefit-sharing');
    const catalogue = '<section class="bb-detail-section" id="unit-documents"><div id="bb-documents"></div></section>';
    const inquiries = readMore('contact', '聯絡人體生物資料庫');
    const general = {
      application: () => {
        const intake = flow?.intake && publicBlock(flow.intake) ? flow.intake : null;
        return section('研究運用及出庫流程', publishedText(flow?.intro) + steps(flow?.items || []) +
          linksList(flow?.links) + figureList(flow?.figures))
          + (intake ? section('入庫申請與收案資格管理', publishedText(intake.intro) + publishedList(intake.documents) +
            steps(intake.steps.map(({text,note}) => note ? [text,note] : text)) +
            cards(intake.management.map(({title,text}) => [title,text])) + figureList([intake.figure]), 'intake') : '');
      },
      fees: () => section('收費基準', publishedText(fee?.intro) + (fee?.tables || []).filter(publicBlock).map(t => table(t.caption,t.headers,t.rows)).join('') +
        publishedList(fee?.items) + figureList(fee?.figures)) + section('繳費諮詢', inquiries),
      forms: () => publishedText(old('forms')?.intro) + catalogue,
      rights: () => section('參與者權益與保障', (consent ? publishedText(consent.summary) + documentDownload(consent) : '') +
        readMore('laws') + inquiries),
      consent: () => section('參與方式', consent ? documentDownload(consent) : inquiries)
        + section('退出及同意變更', '<p>若要辦理退出或變更同意使用範圍，請聯絡本庫取得適用表單及說明。</p>' + inquiries),
      faq: () => faq(publishedFaq(unit)) + readMore('consent') + inquiries,
      utilization: () => {
        const data = historicalMetrics(stats, [['院內', /院內\s*([\d,]+)\s*件/, '件'],
          ['院外', /院外\s*([\d,]+)\s*件/, '件'], ['整合平台出庫案', /整合平台出庫案\s*([\d,]+)\s*件/, '件']]);
        return publishedSummary(unit,'utilization') + section('歷史運用統計', publishedText(stats?.intro) + (data.length ? metrics(data) + bars(data,'件') : '') +
          publishedList(stats?.items?.slice(2)) + figureList(stats?.figures?.slice(1)));
      },
      projects: () => publishedSummary(unit,'projects') +
        section('研究成果', publishedText(research?.intro) + publishedList(research?.items) + figureList(research?.figures)),
      benefits: () => publishedSummary(unit,'benefits') + section('商業運用利益回饋', (benefits ? documentDownload(benefits) : '') +
        linksList(old('laws')?.links?.filter(link => link.label.includes('商業運用利益回饋'))) + figureList(stats?.figures?.slice(1))),
      laws: () => publishedText(old('laws')?.intro) + laws(old),
      news: newsPage,
      contact: () => section('聯絡資訊', contactInfo({...unit.contact,extension:'',location:unit.contact.address}, true)) +
        section('服務諮詢', readMore('application') + readMore('rights'))
    };
    return general[page]();
  }

  const aboutSection = (title, english, body, id) => `<section class="bb-about-section"${id ? ` id="${id}"` : ''}>
    <p class="bb-entry-kicker" lang="en">${e(english)}</p><h2>${e(title)}</h2>${body}</section>`;

  const iconCards = (entries, symbols, variant = '') => `<div class="bb-about-cards ${variant}">${entries.map(([title, text], index) =>
    `<article class="bb-card">${homeIcon(symbols[index % symbols.length])}<h3>${e(title)}</h3>${publishedText(text)}</article>`).join('')}</div>`;

  function about(unit, sample) {
    const hasPhoto = localAsset(unit.hero_image);
    const photo = hasPhoto ? unit.hero_image : 'assets/images/biobank/entrance-sign.jpg';
    const alt = hasPhoto ? (unit.hero_alt || unit.name) : '人體生物資料庫入口門牌';
    const paragraphs = sample?.aboutIntroduction || [unit.full_description];
    const values = pages.get('about').group.values;
    return `<figure class="bb-about-photo"><img src="${e(photo)}" alt="${e(alt)}"${hasPhoto ? '' : ' width="969" height="475"'}></figure>`
      + aboutSection('單位介紹', 'Introduction', paragraphs.map(publishedText).join(''))
      + aboutSection('成立宗旨', 'Our mission', publishedText(sample?.purpose || unit.purpose), 'about-mission')
      + aboutSection('核心價值','Our values',iconCards(values,['shield','sample','lock','microscope']));
  }

  function organizationChart(sample) {
    return `<figure class="bb-governance-chart" aria-label="人體生物資料庫組織架構">
      <div class="bb-chart-chain"><div>亞東紀念醫院</div><div>醫學研究部</div>
        <div class="bb-chart-core"><strong>人體生物資料庫</strong><span class="bb-chart-ethics">人體生物資料庫倫理委員會<span class="bb-chart-ethics-note">倫理監督</span></span></div>
        <div>生物醫學主管、資訊主管</div></div>
      <div class="bb-chart-branches"><div><strong>檢體管理組</strong><div>檢體管理人員</div></div>
        <div><strong>${sample ? '資訊管理組' : '資料管理組'}</strong><div>資訊管理人員</div><div>硬體管理人員</div></div></div>
      <figcaption><span>實線｜組織隸屬及管理</span><span>虛線｜倫理監督</span></figcaption></figure>`;
  }

  function teamCards(people, unit) {
    const definitions = [
      ['leadership','管理主管', /主管|代表人/], ['administration','行政管理', /專責|管理師/],
      ['specimen','檢體管理組', /檢體|研究助理/], ['information','資訊管理組', /資訊|硬體/], ['other','其他公開成員']
    ];
    const members = people.filter(person => person.unit_id === unit.id && D.isPublic(person));
    const groups = new Map(definitions.map(([id]) => [id, []]));
    const card = (role, name, job) => `<div class="bb-card bb-team-card"><span>${e(role)}</span><strong>${e(name)}</strong>${publishedText(job)}</div>`;
    for (const person of members) {
      const [job, role] = (person.title || '').split('｜');
      const group = groups.has(person.biobank_group) ? person.biobank_group :
        definitions.find(([, , pattern]) => pattern?.test(person.title))?.[0] || 'other';
      groups.get(group).push(card(role || job, person.name, role ? job : ''));
    }
    return definitions.filter(([id]) => groups.get(id).length).map(([id, title]) =>
      `<div class="bb-team-group"><h3>${e(title)}</h3><div class="bb-about-cards">${groups.get(id).join('')}</div></div>`).join('')
      || '<p>目前沒有已公開的成員資料。</p>';
  }

  function committeeSummary(committee) {
    const percent = count => (count / committee.total * 100).toFixed(1);
    const titles = ['院內外組成', '性別組成', '專業背景'];
    const pairs = titles.map((title,index) => {
      const [[left,a],[right,b]] = committee.composition.slice(index * 2,index * 2 + 2);
      return `<div class="bb-card bb-committee-pair"><h4>${title}</h4><div><span>${e(left)}<strong>${fmt(a)} 人</strong></span>
        <span>${e(right)}<strong>${fmt(b)} 人</strong></span></div><span class="bb-committee-ratio" aria-hidden="true" style="--share:${percent(a)}%"></span>
        <div><span>${percent(a)}%</span><span>${percent(b)}%</span></div></div>`;
    }).join('');
    return note('以下委員人數、任期與比例依附件示意，待院方確認。')
      + metrics([['本屆委員人數', committee.total, '位'], ['本屆委員任期', committee.term]])
      + `<h3>委員組成概況</h3><div class="bb-committee-pairs">${pairs}</div>`
      + '<h3>委員專業領域分布</h3>' + bars(committee.fields, '人', committee.total)
      + `<p class="bb-committee-total"><strong>合計</strong><span>${fmt(committee.total)} 人</span></p>`;
  }

  function organization(unit, people, record, sample) {
    const roster = record?.links?.find(link => publicBlock(link) && /委員會名單/.test(link.label) && localAsset(link.href));
    const original = publishedList(record?.items) + figureList(record?.figures);
    return aboutSection('組織架構', 'Organizational structure', publishedText(sample?.organizationIntroduction || record?.intro) + (record || sample ? organizationChart(sample) : '')
      + (original ? `<details class="bb-disclosure"><summary>查看既有組織說明與原圖</summary>${original}</details>` : ''))
      + aboutSection('主管及成員','Our team', teamCards(people,unit))
      + aboutSection('倫理監督機制','Ethical oversight',publishedText(sample?.oversightIntroduction || record?.intro)
        + (sample ? iconCards(sample.oversight,['clipboard','news','shield','scales'],'bb-about-tinted') : ''))
      + aboutSection('倫理委員會組成及委員名單','Ethics committee', (sample ? publishedText(sample.committeeIntroduction) + committeeSummary(sample.committee) : '')
        + (roster ? `<div class="bb-committee-file">${homeIcon('news')}<div><strong>${e(roster.label)}</strong><p>PDF 文件</p></div>
          <a class="bb-link" href="${e(roster.href)}" target="_blank" rel="noopener">查看名單 <span aria-hidden="true">↗</span></a></div>` : '')
        + linksList(record?.links?.filter(link => link !== roster)));
  }

  const resourceActions = () => aboutSection('資源查詢及研究運用', 'Research enquiries',
    note('本頁所列資源數量僅供參考，實際可供研究運用的資源種類與數量，以本庫評估結果為準。')
    + `<div class="bb-resource-actions"><a class="bb-primary" href="${route('application')}">研究運用申請流程 →</a>
      <a class="bb-secondary" href="${route('contact')}">聯絡我們 →</a></div>`);

  function resources(unit, detail, history) {
    const totals = unit.biobank_home_statistics?.resources || [];
    const totalLine = (label, metric) => metric ? `<p class="bb-resource-total"><strong>${label}</strong><span>${fmt(metric[1])} ${e(metric[2])}</span></p>` : '';
    const specimens = detail?.groups.map(({label,items},index) => `<article class="bb-specimen-list"><header><h3>${homeIcon(['sample','microscope','sample','layers'][index % 4])}${e(label)}</h3>
      <strong>${fmt(sum(items))} 件</strong></header><dl>${items.map(([name,count]) => `<div><dt>${e(name)}</dt><dd>${fmt(count)} 件</dd></div>`).join('')}</dl></article>`).join('');
    const data = detail?.data.map(([label,count],index) => `<article class="bb-card bb-data-card">${homeIcon(['data','layers','microscope'][index % 3])}
      <h3>${e(label)}</h3><p>資料數量</p><strong>${fmt(count)} 筆</strong></article>`).join('');
    return `<section id="resources" class="bb-about-section bb-resource-summary" aria-label="資源統計摘要">${publishedSummary(unit,'resources',homeIcons.resources) || publicResourceSummary(history,homeIcons.resources)}</section>`
      + (detail ? aboutSection('生物檢體資源','Biospecimens',(specimens || '<p>目前沒有檢體明細。</p>') + totalLine('生物檢體總數',totals[1]),'specimens')
        + aboutSection('生物資料資源','Biological data',(data ? `<div class="bb-resource-data">${data}</div>` : '<p>目前沒有資料明細。</p>') + totalLine('生物資料總數',totals[2]),'data')
        : aboutSection('生物檢體與生物資料歷史資料','Historical records',publishedList(unit.research_fields) + publishedText(history?.intro) + figureList(history?.figures?.slice(0,1)),'specimens'))
      + resourceActions();
  }

  function recruitment(unit, detail, history) {
    const totals = unit.biobank_home_statistics?.recruitment || recruitmentMetrics(history);
    const stamp = unit.biobank_home_statistics?.as_of || historicalDate(history);
    if (!detail) return aboutSection('歷年收案統計','Recruitment statistics',metrics(totals,homeIcons.recruitment) + statisticsDate(stamp)
      + publishedText(history?.intro) + publishedList(history?.items?.slice(0,2)) + figureList(history?.figures?.slice(0,1)));
    const chart = (rows,label) => `<div class="bb-recruit-chart"><p class="bb-resource-total"><span>${label}</span><span>累計登錄人次</span></p>
      ${rows.length ? bars(rows,'人次') : '<p>目前沒有明細。</p>'}</div>`;
    const [departments, individual, hospital] = detail.groups;
    return aboutSection('歷年科部收案統計','Department statistics',metrics(totals.slice(0,1),homeIcons.recruitment) + chart(departments,'科部'))
      + aboutSection('歷年研究計畫收案統計','Research project statistics',metrics(totals.slice(1),homeIcons.recruitment.slice(1))
        + `<div class="bb-card"><h3>個人型研究計畫</h3>${chart(individual,'計畫')}</div>
          <div class="bb-card"><h3>全院型研究計畫</h3>${chart(hospital,'研究計畫')}</div>${statisticsDate(stamp)}`);
  }

  function researchEligibility(model) {
    if (!model?.eligibility.length && !model?.eligibilityNote) return '';
    return aboutSection('申請資格','Eligibility',
      iconCards(model.eligibility,['clipboard','people','network'],'bb-about-tinted bb-research-eligibility')
      + (model.eligibilityNote ? note(model.eligibilityNote) : ''));
  }

  const researchFlow = rows => rows.length ? `<ol class="bb-research-flow" role="list">${rows.map(text=>`<li>${e(text)}</li>`).join('')}</ol>` : '';

  function researchApplication(model, old) {
    const intake = old('flow')?.intake;
    const track = (title, subtitle, rows) => `<article class="bb-review-track"><header><h3>${title}</h3><p>${subtitle}</p></header>${researchFlow(rows)}</article>`;
    const review = `<div class="bb-two bb-review-tracks">${track('院內／外申請案','一般審查',model.normal)}
      ${track('整合平台申請案','簡易審查',model.platform)}</div>`;
    const delivery = researchFlow(model.release)
      + iconCards(model.delivery,['sample','data'])
      + (model.receipt ? researchFlow([model.receipt]) : '');
    const follow = `<div class="bb-about-cards">${model.followUp.map(([title,period,text]) =>
      `<article class="bb-card bb-follow-card"><h3>${e(title)}</h3><strong>${e(period)}</strong>${publishedText(text)}</article>`).join('')}</div>`;
    return researchEligibility(model)
      + aboutSection('申請與審查','Application & review',review + `<div class="bb-review-outcome">${researchFlow(model.approved)}</div>`)
      + aboutSection('出庫與交付','Release & delivery',delivery)
      + aboutSection('出庫後追蹤及研究成果管理','Research follow-up',follow)
      + (intake ? aboutSection('入庫申請與收案資格管理','Intake application',
        `<details class="bb-disclosure"><summary>查看現行入庫申請流程</summary>${publishedText(intake.intro)}
        ${publishedList(intake.documents)}${steps(intake.steps.map(({text,note})=>note?[text,note]:text))}
        ${cards(intake.management.map(({title,text})=>[title,text]))}${figureList([intake.figure])}</details>`,'intake') : '');
  }

  function researchDocuments(ids, documents, empty = '目前未提供可下載文件。') {
    const records = ids.map(id=>documents.find(doc=>doc.id===id)).filter(Boolean);
    return records.length ? records.map(doc=>`<div class="bb-research-document">${homeIcon('news')}
      <div><strong>${e(doc.title)}</strong>${publishedText([doc.version,doc.document_date].filter(Boolean).join(' · '))}</div>
      ${itemLink('api/documents/'+encodeURIComponent(doc.id)+'/download','下載文件')}</div>`).join('')
      : publishedText(empty);
  }

  function researchFees(model, documents) {
    const columns = ['檢體蒐集者','院內申請者','院內與學術單位合作','院內與產業界合作'];
    const feeTable = (title,headers,rows)=>rows.length?table(title,headers,rows):'<p>目前未提供收費項目。</p>';
    return aboutSection('倫理委員會審查費用','Review fees',
      (model.review.length?metrics(model.review.map(row=>[...row,'元／案'])):'<p>目前未提供審查金額。</p>') + publishedText(model.reviewNote))
      + aboutSection('生物檢體使用收費基準','Biospecimen fees',feeTable('收費金額（新臺幣／元）',['服務名稱','規格與單位',...columns],model.specimens))
      + aboutSection('生物資料使用收費基準','Biological data fees',
        feeTable('收費金額（新臺幣／元；例／case）',['服務名稱',...columns],model.data)
        + (model.notes.length?`<aside class="bb-note"><h3>收費說明</h3>${publishedList(model.notes)}</aside>`:''))
      + aboutSection('繳費方式','Payment methods',publishedText(model.paymentIntro) + iconCards(model.payment,['coins','clipboard'])
        + researchDocuments(model.feeDocs,documents,'目前未提供正式收費說明檔案。'));
  }

  function formCard([title, id, originalId], documents, availability = 'Word 正式檔待提供') {
    const original = documents.find(doc => doc.id === originalId);
    return `<div class="bb-form"><strong>${e(title)}</strong><span>${e(id)} · ${e(availability)}</span>${original ? itemLink('api/documents/' + encodeURIComponent(original.id) + '/download', '下載現有 PDF') : ''}</div>`;
  }

  function researchForms(model, eligibility, documents) {
    const files = key => researchDocuments(model[key],documents);
    const review = model.periods.map(([name,first,second])=>`<article class="bb-card"><h3>${e(name)}</h3>
      <dl class="bb-review-period"><div><dt>初審</dt><dd>${e(first)}</dd></div><div><dt>複審</dt><dd>${e(second)}</dd></div></dl></article>`).join('');
    return researchEligibility(eligibility)
      + aboutSection('新申請案','New applications','<h3>院內／外申請案</h3>' + publishedText(model.newIntro)
        + files('newDocs') + (model.irb ? note(model.irb) : '') + '<h3>整合平台申請案</h3>' + publishedText(model.platformIntro)
        + (official(model.platformUrl) ? `<p>${sourceLink('前往國家級人體生物資料庫整合平台',model.platformUrl)}</p>` : ''))
      + aboutSection('審查方式及相關規定','Review guidelines',`<div class="bb-about-cards">${review}</div>` + publishedText(model.reviewNote)
        + (model.responses.length?table('審查意見回覆及修正期限',['項目','期限'],model.responses):''))
      + aboutSection('修正案','Amendment',publishedText(model.amendIntro)
        + (model.amendments.length?table('修正案件審查方式',['修正事項','審查方式'],model.amendments):'') + files('amendDocs'))
      + aboutSection('撤案','Withdrawal',publishedText(model.withdrawIntro) + files('withdrawDocs'))
      + aboutSection('結案及研究成果回報','Project completion',publishedText(model.completion) + files('completionDocs'))
      + '<section class="bb-about-section" id="unit-documents"><div id="bb-documents"></div></section>';
  }

  function consent(model, documents, contact) {
    return aboutSection('如何參與','How to participate',publishedText(model.participationIntro) + steps(model.participate))
      + aboutSection('退出或變更同意使用範圍','Withdrawal & consent changes',publishedText(model.changesIntro) + iconCards(model.changes,['shield','clipboard']))
      + aboutSection('申請流程','Application process',researchFlow(model.process))
      + aboutSection('生物檢體及生物資料之處理','Specimen & data disposal',
        (model.disposalPeriod ? metrics([['處理期限',model.disposalPeriod]]) : '') + publishedText(model.disposal)
        + (model.exceptions.length ? '<h3>依法得保留之情形</h3>' + steps(model.exceptions) : ''))
      + aboutSection('申請表單下載','Application form',researchDocuments(model.consentDocs,documents) + publishedText(model.formNote))
      + aboutSection('申請寄送及聯絡資訊','Contact information',contactInfo(contact,true,true));
  }

  function annualChart(use) {
    const series = use.applications.map(([label]) => label);
    const annual = use.annual;
    const total = row => row.slice(1).reduce((value,count) => value + count,0);
    const max = Math.max(1,...annual.map(total));
    return `<figure class="bb-annual-chart"><figcaption>歷年出庫案件（件）</figcaption>
      <div class="bb-chart-viewport" tabindex="0" role="region" aria-label="年度堆疊長條圖">
        <div class="bb-chart-years" style="--years:${annual.length}" aria-hidden="true">${annual.map(row => `<div class="bb-chart-year">
          <div class="bb-chart-stack"><div class="bb-chart-parts" style="--share:${total(row)/max*100}%">
          <span class="bb-chart-count">${total(row)}</span>${row.slice(1).map((count,index) =>
            count ? `<span class="bb-chart-segment bb-series-${index}" style="flex:${count}"></span>` : '').join('')}
          </div></div><span>${e(row[0])}</span></div>`).join('')}</div>
      </div>
      <ul class="bb-chart-legend">${series.map((label,index)=>`<li><span class="bb-series-${index}" aria-hidden="true"></span>${e(label)}</li>`).join('')}</ul>
      <details class="bb-disclosure"><summary>查看年度圖表數值</summary>
        ${table('歷年出庫案件（件）',['年度',...series,'合計'],annual.map(row=>[String(row[0]),...row.slice(1),total(row)]))}
      </details></figure>`;
  }

  function utilization(model, unit) {
    const summary=unit.biobank_home_statistics;
    const totals=summary?.utilization || [];
    const tile=(cases,total)=>metricsIfPresent([...(cases==null?[]:[['累計出庫例數',cases,'例']]),...(total?[['累計出庫數量',...total.slice(1)]]:[])]);
    return aboutSection('生物檢體運用情形','Biospecimen utilization',tile(model.specimenCases,totals[0])
      + '<h3>生物檢體運用分布</h3>' + bars(model.specimenShare,'%',100))
      + aboutSection('生物資料運用情形','Biological data utilization',tile(model.dataCases,totals[1])
        + '<h3>生物資料運用分布</h3>' + bars(model.dataShare,'%',100) + statisticsDate(summary?.as_of));
  }

  function projects(model) {
    const years=rows=>[...new Set(rows.map(([year])=>year))].sort((a,b)=>b.localeCompare(a,'zh-TW',{numeric:true}));
    const annual=[...model.annual].sort(([a],[b])=>a.localeCompare(b,'zh-TW',{numeric:true}));
    const applications=['院內申請案','院外申請案','整合平台申請案'].map((label,i)=>[label,annual.reduce((total,row)=>total+row[i+1],0)]);
    const records=years([...model.records,...annual.filter(row=>row.slice(1).some(Boolean))]).map((year,index)=>{
      const rows=model.records.filter(row=>row[0]===year).map(row=>row.slice(1));
      const stats=annual.find(row=>row[0]===year);
      const count=rows.length ? `${fmt(rows.length)} 筆計畫` : `出庫 ${fmt(stats.slice(1).reduce((total,count)=>total+count,0))} 件`;
      return `<details class="bb-project-year bb-disclosure"${index===0?' open':''}><summary>${e(year)} 年 <span>${count}</span></summary>
        ${rows.length?table(year+' 年研究計畫',['申請類型','研究計畫名稱'],rows):'<p>這一年度尚無可公開的計畫明細。</p>'}</details>`;
    }).join('');
    const publications=years(model.publications).map(year=>`<h3>${e(year)} 年</h3><div class="bb-publications">
      ${model.publications.filter(row=>row[0]===year).map(([,title,journal,project,investigator,url])=>`<article class="bb-card"><h4>${e(title)}</h4>
        <p><cite>${e(journal)}</cite></p>${project?publishedText('研究計畫　'+project):''}${investigator?publishedText('計畫主持人　'+investigator):''}
        ${official(url)?sourceLink('閱讀期刊論文',url):''}</article>`).join('')}</div>`).join('');
    return aboutSection('歷年出庫案件統計','Approved applications',annual.length ? metrics(applications.map(row=>[...row,'件']))
        + annualChart({applications,annual}) + publishedText('累計審查通過案件 '+fmt(sum(applications))+' 件') : '<p>目前無統計資料。</p>')
      + aboutSection('歷年審查通過研究計畫','Research projects',records
        ? `<button class="bb-secondary" type="button" id="bb-expand-years" aria-expanded="false">展開全部年度</button>${records}` : '<p>目前無公開計畫。</p>','projects')
      + aboutSection('研究成果','Publications',publications || '<p>目前無公開研究成果。</p>','publications');
  }

  function benefits(model, documents, old) {
    const law=old('laws')?.links?.find(link=>publicBlock(link)&&link.label.includes('商業運用利益回饋'));
    return aboutSection('商業運用利益回饋原則','Benefit sharing principles',publishedText(model.principles))
      + aboutSection('歷年商業運用利益回饋情形','Benefit sharing records',model.records.length
        ? table('利益回饋及捐贈紀錄',['入帳年度','出庫案號','回饋金','捐贈團體','捐贈金額','完成日期'],
          model.records.map(([year,ref,received,org,donated,completed])=>[year,ref,fmt(received)+' 元',org,fmt(donated)+' 元',completed])) : '<p>目前無公開紀錄。</p>')
      + aboutSection('相關法規','Related regulations',lawCards(model.regulations.length?model.regulations:law?[[law.label,law.href]]:[],'scales')
        + (model.benefitDocs.length?researchDocuments(model.benefitDocs,documents):''));
  }

  const lawCards = (rows,symbol) => rows.length ? `<div class="bb-about-cards">${rows.map(([label,href])=>
    `<article class="bb-card">${homeIcon(symbol)}<h3>${e(label)}</h3>${sourceLink(localAsset(href)?'文件下載':'法規原文',href)}</article>`).join('')}</div>` : '';

  function laws(old, model, documents=[]) {
    const links = (old('laws')?.links || []).filter(publicBlock);
    const divisions = [
      ['人體生物資料庫相關法規','Biobank regulations','biobankLaws','scales',link => link.label.startsWith('人體生物資料庫') && !link.label.includes('資訊安全規範')],
      ['人體研究及個人資料保護','Research & privacy','privacyLaws','shield',link => /^(人體研究法|個人資料保護法)/.test(link.label)],
      ['相關規範及指引','Guidelines','guidelines','news',link => /資訊安全規範|研究用人體檢體/.test(link.label)]
    ];
    const other=links.filter(link=>!divisions.some(([, , , ,match])=>match(link)));
    if(!model&&other.length)divisions.push(['其他相關法規','Other regulations','','book',link=>other.includes(link)]);
    return divisions.map(([title,english,key,symbol,match])=>aboutSection(title,english,
      lawCards(model?.[key] ?? links.filter(match).map(({label,href})=>[label,href]),symbol)
      + (key==='guidelines'&&model?.guidelineDocs.length?researchDocuments(model.guidelineDocs,documents):''))).join('')
      + `<div class="bb-about-section">${note(model?.note||'法規如有修訂，以主管機關及全國法規資料庫最新公告為準。')}</div>`;
  }

  function contactDetail(contact, model) {
    const inquiry=(title,key,symbol,target,link)=>`<article class="bb-card">${homeIcon(symbol)}<h3>${title}</h3>
      ${publishedText(model?.[key])}${readMore(target,link)}</article>`;
    return aboutSection('亞東紀念醫院人體生物資料庫','Far Eastern Memorial Hospital Biobank',contactInfo(contact,true,true,model?.hours||''))
      + aboutSection('服務諮詢','Service inquiries',`<div class="bb-about-cards">
        ${inquiry('研究人員','researchers','microscope','application','前往研究人員專區')}
        ${inquiry('參與者及一般民眾','participants','people','consent','前往參與者專區')}</div>`);
  }

  function newsPage() {
    return `<form class="bb-news-filter" id="bb-news-filter">
      <label>公告年度<select name="year"><option value="">全部年度</option></select></label>
      <label>公告類別<select name="category"><option value="">全部類別</option></select></label>
      <label>公告範圍<select name="archive"><option value="published">最新公告</option><option value="expired">歷史公告</option></select></label>
      <label class="bb-news-query">公告關鍵字<input name="keyword" type="search" placeholder="輸入公告關鍵字"></label>
      </form><p id="bb-news-count" role="status"></p><div class="bb-news-head" aria-hidden="true"><span>公告日期</span><span>公告類別</span><span>公告標題</span></div><div id="bb-news-results"></div>
      <nav class="bb-news-pages" id="bb-news-pages" aria-label="公告分頁"><button type="button" data-page="-1">上一頁</button><span></span><button type="button" data-page="1">下一頁</button></nav>
      <p class="bb-legacy">${itemLink('news.html?unit=biobank&status=expired', '現行歷史公告列表')}</p>`;
  }

  function setupNews(news) {
    const form = document.querySelector('#bb-news-filter');
    if (!form) return;
    const {year,category,archive,keyword} = form.elements;
    const pagination=document.querySelector('#bb-news-pages');
    let page=1;
    const options = (select, values) => {
      const previous = select.value;
      select.options.length = 1;
      for (const value of values) select.add(new Option(value,value));
      select.value = values.includes(previous) ? previous : '';
    };
    const draw = () => {
      const scoped = news.filter(item => item.status === archive.value);
      options(year, [...new Set(scoped.map(item => item.published_at.slice(0, 4)))]);
      options(category, [...new Set(scoped.map(item => item.category))].sort());
      const term=keyword.value.trim().toLocaleLowerCase('zh-TW');
      const filtered = scoped.filter(item => (!year.value || item.published_at.startsWith(year.value)) && (!category.value || item.category === category.value)
        && (!term || `${item.title} ${item.summary || ''}`.toLocaleLowerCase('zh-TW').includes(term)));
      const pageCount=Math.max(1,Math.ceil(filtered.length/5));
      page=Math.min(pageCount,Math.max(page,1));
      document.querySelector('#bb-news-count').textContent = `共 ${filtered.length} 則公告`;
      document.querySelector('#bb-news-results').innerHTML = newsList(filtered.slice((page-1)*5,page*5));
      pagination.hidden=pageCount<=1;
      pagination.querySelector('span').textContent=`第 ${page}／${pageCount} 頁`;
      pagination.querySelector('[data-page="-1"]').disabled=page===1;
      pagination.querySelector('[data-page="1"]').disabled=page===pageCount;
    };
    if (query.get('status') === 'expired' || (preview && !news.some(item=>item.status==='published'))) archive.value = 'expired';
    const applyFilters=()=>{page=1;draw();};
    form.addEventListener('change', applyFilters);
    keyword.addEventListener('input',applyFilters);
    form.addEventListener('submit',event=>event.preventDefault());
    pagination.addEventListener('click',event=>{const button=event.target.closest('[data-page]');if(button){page+=Number(button.dataset.page);draw();}});
    draw();
  }

  function detail(page, unit, m, documents, people) {
    const { group, title, description, english } = pages.get(page);
    const old = suffix => unit.special_sections?.find(item => item.id === 'biobank-' + suffix && publicBlock(item));
    const render = {
      rights: () => section('四項核心權益','<p>本庫尊重參與者自主意願，依相關法規及倫理規範辦理生物檢體與生物資料的蒐集、保存、管理及研究運用。</p>' + cards(m.rights))
    };
    const related = group.pages.filter(([id]) => id !== page).map(([id]) => id);
    if (page === 'resources') related.push('application','contact');
    if (page === 'application' || page === 'forms' || page === 'consent') related.push('contact');
    const breadcrumb = `<nav class="bb-breadcrumb" aria-label="麵包屑"><ol><li><a href="${route()}">本庫首頁</a></li><li><a href="${route()}#section-${group.id}">${e(group.title)}</a></li><li aria-current="page">${e(title)}</li></ol></nav>`;
    const structured=(preview?m.researchDetails:unit.biobank_research_details)?.[page];
    const contact={...unit.contact,phone:unit.contact?.phone||'',email:unit.contact?.email||'',extension:'',location:unit.contact?.address||''};
    const remaining = {
      consent:()=>structured?consent(structured,documents,contact):null,
      faq:()=>aboutSection('問答','Questions & answers',faq(preview?unit.biobank_faq??m.faq:publishedFaq(unit))),
      utilization:()=>structured?utilization(structured,unit):null,
      projects:()=>structured?projects(structured):null,
      benefits:()=>structured?benefits(structured,documents,old):null,
      laws:()=>laws(old,structured,documents),
      news:()=>`<div class="bb-about-section">${newsPage()}</div>`,
      contact:()=>contactDetail(contact,structured)
    };
    if(Object.hasOwn(remaining,page)){
      const body=remaining[page]();
      const intro=structured?.intro||unit.biobank_home_copy?.[page]?.intro||description;
      const demoLabel=preview&&((structured&&!structured.published)||(page==='faq'&&!unit.biobank_faq));
      return `<div class="container bb-about-wrap"><article class="bb-about-sheet bb-resource-sheet bb-research-sheet bb-remaining-sheet"><header class="bb-about-header">${breadcrumb}
        <p class="bb-entry-kicker" lang="en">${e(english)}</p><h1>${e(title)}</h1>${publishedText(intro)}
        ${demoLabel?'<p class="bb-about-preview">本機示範內容，正式資料由管理員維護。</p>':''}</header>
        ${body??`<div class="bb-about-section">${publicDetails(page,unit,old,documents)}</div>`}
        ${related.length?`<nav class="bb-about-related" aria-label="相關頁面">${[...new Set(related)].map(id=>`<div>${readMore(id)}</div>`).join('')}</nav>`:''}
        </article>${itemLink(route(),'返回本庫首頁')}</div>`;
    }
    if (group.id === 'researchers') {
      const details = preview ? m.researchDetails : unit.biobank_research_details;
      const data = details?.[page];
      const content = !data ? publicDetails(page,unit,old,documents)
        : page==='application' ? researchApplication(data,old)
        : page==='forms' ? researchForms(data,details.application,documents) : researchFees(data,documents);
      return `<div class="container bb-about-wrap"><article class="bb-about-sheet bb-resource-sheet bb-research-sheet"><header class="bb-about-header">${breadcrumb}
        <p class="bb-entry-kicker" lang="en">${e(({application:'Research application',forms:'Application guidelines & forms',fees:'Fee schedule'})[page])}</p>
        <h1>${e(title)}</h1><p class="bb-about-english" lang="en">${e(english)}</p>
        ${preview && !data?.published ? '<p class="bb-about-preview">示範內容，正式流程、期限與費用由管理員維護。</p>' : ''}</header>
        <div class="${data?'bb-research-content':'bb-about-section'}">${content}</div>
        <nav class="bb-about-related" aria-label="相關頁面">${[...new Set([...related,'contact'])].map(id=>`<div>${readMore(id)}</div>`).join('')}</nav>
        </article>${itemLink(route(),'返回本庫首頁')}</div>`;
    }
    if (group.id === 'resources') {
      const details = (preview ? m.resourceDetails : unit.biobank_resource_details)?.[page];
      const history = old('statistics');
      return `<div class="container bb-about-wrap"><article class="bb-about-sheet bb-resource-sheet"><header class="bb-about-header">${breadcrumb}
        <p class="bb-entry-kicker" lang="en">${page === 'resources' ? 'Biobank resources' : 'Recruitment overview'}</p><h1>${e(title)}</h1>
        ${publishedText(details?.intro || description)}${preview && !details?.published ? '<p class="bb-about-preview">明細為本機示範</p>' : ''}</header>
        ${page === 'resources' ? resources(unit,details,history) : recruitment(unit,details,history)}</article>
        ${related.slice(0,1).map(id => readMore(id)).join('')}${itemLink(route(),'返回本庫首頁')}</div>`;
    }
    if (group.id === 'about') {
      const sample = preview ? m : null;
      const content = page === 'about' ? about(unit,sample) : organization(unit,people,old('organization'),sample);
      return `<div class="container bb-about-wrap"><article class="bb-about-sheet"><header class="bb-about-header">${breadcrumb}
        <p class="bb-entry-kicker" lang="en">${page === 'about' ? 'About us' : 'Governance'}</p><h1>${e(title)}</h1>
        <p class="bb-about-english" lang="en">${e(english)}</p>${sample ? '<p class="bb-about-preview">內頁版型示範</p>' : ''}</header>${content}
        ${page === 'organization' ? `<nav class="bb-about-related" aria-label="延伸閱讀"><div><span>延伸閱讀</span>${readMore('about')}</div></nav>` : ''}
      </article>${itemLink(route(),'返回本庫首頁')}</div>`;
    }
    return `<div class="bb-detail-hero"><div class="container">${breadcrumb}
      <div class="bb-title-line"><span class="bb-icon">${icon(group.icon)}</span><h1>${e(title)}</h1></div>
      <p class="bb-detail-english" lang="en">${e(english)}</p><p>${e(description)}</p>${preview ? '<span class="bb-preview">院外網站改版預覽</span>' : ''}</div></div>
      <div class="container bb-detail">${preview ? render[page]() : publicDetails(page,unit,old,documents)}
      <nav class="bb-related" aria-label="相關頁面">${related.map(id => readMore(id)).join('')}${itemLink(route(),'返回本庫首頁')}</nav></div>`;
  }

  const legacy = {
    '#biobank-organization':'organization','#biobank-flow':'application','#biobank-fees':'fees',
    '#biobank-forms':'forms','#unit-documents':'forms#unit-documents','#biobank-laws':'laws',
    '#biobank-statistics':'resources','#biobank-research':'projects','#unit-history':'news&status=expired',
    '#unit-about':'about','#unit-services':'application','#unit-members':'organization',
    '#unit-news':'news','#unit-contact':'contact','#unit-fields':'about'
  };

  async function mount() {
    const target = query.get('page');
    if (!target && legacy[location.hash]) {
      location.replace(route(legacy[location.hash]));
      return;
    }
    const [unit, content, allNews, records, people] = await Promise.all([
      D.getUnit('biobank'),
      preview ? fetch('biobank-preview-data.json').then(response => {
        if (!response.ok) throw new Error('Biobank preview data is unavailable');
        return response.json();
      }) : D.load('biobank-navigation'),
      D.getNews(),
      D.load('documents'),
      D.load('people')
    ]);
    if (!unit || !D.publicUnit(unit)) throw new Error('Biobank is unavailable');
    groups = preview ? content.navigation : content;
    const model = preview ? content : {
      intro:unit.short_description, purpose:unit.purpose,
      contact:{...unit.contact,extension:'',location:unit.contact.address},
      stats:unit.special_sections?.find(item => item.id === 'biobank-statistics' && publicBlock(item))
    };
    pages = new Map(groups.flatMap(group => group.pages.map(([id, title, description, english]) => [id, { group, title, description, english }])));
    nav(target);
    if (target && !pages.has(target)) {
      host.innerHTML = '<div class="container bb-detail"><h1>找不到此頁面</h1>' + itemLink(route(),'返回本庫首頁') + '</div>';
      return;
    }
    const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Taipei'}).format(new Date());
    const news = D.publicNews(allNews).filter(item => item.owner_unit_id === unit.id)
      .map(item => item.status === 'published' && item.expires_at && item.expires_at.slice(0,10) < today ? {...item, status:'expired'} : item)
      .sort((a,b) => b.published_at.localeCompare(a.published_at));
    const documents = records.filter(record => record.owner_unit_id === unit.id && record.status === 'published' && record.visibility === 'public');
    document.title = target ? pages.get(target).title + '｜' + unit.name : unit.name + (preview ? '｜院外網站改版預覽' : '｜醫學研究部');
    host.innerHTML = target ? detail(target,unit,model,documents,people) : home(unit,model,news);
    setupNews(news);
    const expand = document.querySelector('#bb-expand-years');
    if (expand) {
      const years = [...document.querySelectorAll('.bb-project-year')];
      const sync = () => {
        const open = years.every(year => year.open);
        expand.setAttribute('aria-expanded', String(open));
        expand.textContent = open ? '收合全部年度' : '展開全部年度';
      };
      expand.addEventListener('click', () => {
        const open = !years.every(year => year.open);
        years.forEach(year => { year.open = open; });
        sync();
      });
      years.forEach(year => year.addEventListener('toggle', sync));
    }
    const catalogue = document.querySelector('#bb-documents');
    if (catalogue) await window.MedDocuments.render({ target:catalogue, D, unitId:unit.id, embedded:true,
      page:{ title:'現有公開文件',summary:'沿用本庫已發布的文件紀錄。申請前請確認適用版本。' } });
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }

  mount().catch(error => {
    console.error(error);
    host.innerHTML = '<p class="container bb-note" role="alert">人體生物資料庫暫時無法載入。</p>';
  });
})();
