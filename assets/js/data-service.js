(function () {
  'use strict';

  const cache = new Map();
  const departmentChart = 'assets/images/department-organization.png';
  const oldFormBase = 'https://depart.femh.org.tw/medresearch/';
  const formTopics = {
    research: {label:'學術研發室表單',legacy:'ResearchTable.html',unit:'academic-office',intranet:true,
      extraSource:{label:'約用助理人員相關注意事項',legacy:'Doc/'+encodeURIComponent('約用助理人員相關注意事項')+'.pdf'}},
    'core-lab': {label:'共同研究室表單',legacy:'CoreLabTable.html',unit:'core-laboratory',intranet:true},
    'clinical-trial': {label:'臨床試驗中心表單',legacy:'ClinicalTable.html',unit:'clinical-trial-center'},
    ethics: {label:'學術倫理表單',legacy:'EthicsTable.html',keyword:'學術倫理'},
    ithenticate: {label:'iThenticate 申請',legacy:'iThenticate.html',keyword:'iThenticate',intranet:true,
      service:{label:'前往院方 iThenticate 登入',href:'https://femh.turnitin.com/home/sign-in'}},
    animal: {label:'動物實驗室表單',legacy:'AnimalTable.html',unit:'animal-laboratory'},
    biosafety: {label:'生物安全申請表單',legacy:'BiosafeTable.html',keyword:'生物安全'},
    biobank: {label:'人體生物資料庫表單',unit:'biobank'},
    consultation: {label:'研究諮詢申請文件',legacy:'Doc/'+encodeURIComponent('博士研究協助申請單')+'.doc',keyword:'博士研究協助',special:true},
  };
  const formDirectoryHref = topic => 'content-page.html?page=downloads'+(Object.hasOwn(formTopics,topic)?'&topic='+encodeURIComponent(topic):'');
  const formSource = legacy => new URL(legacy,oldFormBase).href;

  function siteFormHref(href) {
    if(typeof href!=='string'||!href) return href;
    let url,path;
    try {
      url=new URL(href,oldFormBase);
      path=decodeURIComponent(url.pathname).toLowerCase();
    }catch{return href;}
    if(!['http:','https:'].includes(url.protocol)||url.hostname!=='depart.femh.org.tw')return href;
    if(path==='/medresearch/document.html')return formDirectoryHref();
    if(path==='/medresearch/request.html')return formDirectoryHref('consultation');
    if(path==='/medresearch/doc/博士研究協助申請單.doc')return formDirectoryHref('consultation');
    if(path==='/medresearch/doc/約用助理人員相關注意事項.pdf')return formDirectoryHref('research');
    const topic=Object.keys(formTopics).find(key=>formTopics[key].legacy&&
      !formTopics[key].special&&path==='/medresearch/'+formTopics[key].legacy.toLowerCase());
    return topic?formDirectoryHref(topic):href;
  }

  function normalizeFormLinks(value) {
    if(Array.isArray(value))return value.map(normalizeFormLinks);
    if(value&&typeof value==='object'){
      const normalized=Object.fromEntries(Object.entries(value).map(
        ([key,child])=>[key,key==='href'?siteFormHref(child):normalizeFormLinks(child)]
      ));
      if(normalized.href!==value.href&&normalized.href===formDirectoryHref('consultation')&&value.label)
        normalized.label='查看研究諮詢申請文件';
      if(normalized.href!==value.href&&normalized.href===formDirectoryHref('research')&&value.label==='開啟官方 PDF')
        normalized.label='查看學術研發室文件表單';
      if (normalized.note === '原醫研部官網公開入口' && typeof normalized.href === 'string' &&
          normalized.href.startsWith(formDirectoryHref()) &&
          /^(?:&|#|$)/.test(normalized.href.slice(formDirectoryHref().length))) {
        normalized.note = '查看本站文件表單';
      }
      return normalized;
    }
    return value;
  }
  const root = () => document.body.dataset.root || '.';
  async function load(name) {
    if (cache.has(name)) return cache.get(name);
    const response = await fetch(`${root()}/data/${name}.json`);
    if (!response.ok) throw new Error(`無法載入 ${name} 資料`);
    const data = await response.json();
    const value = ['site','units','news','pages','services','organization'].includes(name)?normalizeFormLinks(data):data;
    cache.set(name, value);
    return value;
  }

  async function getUnits() { return await load('units'); }
  async function getUnit(id = 'ai-center') {
    const units = await getUnits();
    return units.find(unit => unit.id === id || unit.slug === id);
  }
  function supervisedNewsUnits(organization) {
    return (organization.supervised || []).filter(item => item.status === 'active' && isPublic(item))
      .map(item => ({id:item.id, name:item.label, visibility:item.visibility, status:item.status}));
  }
  async function getNewsUnits() {
    const [units, organization] = await Promise.all([getUnits(), load('organization').catch(() => ({}))]);
    return units.concat(supervisedNewsUnits(organization));
  }
  async function getNews() { return await load('news'); }

  function isPublic(item) {
    return ['public', 'both'].includes(item.visibility) &&
      (!item.status || ['active', 'published', 'expired'].includes(item.status));
  }

  function publicUnit(unit) {
    return unit.id !== 'medresearch' && isPublic(unit) && unit.status === 'active';
  }

  function publicNews(items, includeExpired = true) {
    return items.filter((item) => isPublic(item) && (item.status === 'published' || (includeExpired && item.status === 'expired')));
  }

  function escapeHTML(value = '') {
    return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
  }

  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  }

  function resolveUnitCards(page, units, people) {
    if(page.id==='department-about' && people){
      const department=units.find(u=>u.id==='medresearch'&&isPublic(u)&&u.status==='active');
      if(!department)return {...page,summary:'目前未公開本部資料。',sections:[],groups:[]};
      const members=people.filter(p=>p.unit_id==='medresearch'&&isPublic(p)).sort((a,b)=>(a.display_order??0)-(b.display_order??0));
      const card=p=>({title:p.name,text:p.bio||'',tag:p.title||'',actions:p.profile?.enabled?[{label:'查看介紹',href:'person.html?id='+encodeURIComponent(p.id)}]:p.profile?[]:p.profile_href?[{label:'查看公開介紹',href:p.profile_href}]:[],contact:''});
      const leaders=members.filter(p=>p.department_group==='leadership');
      const others=members.filter(p=>p.department_group!=='leadership');
      const original=page.groups||[];
      const organisation=original.find(g=>g.title==='組織與主管');
      const preserved=(organisation?.cards||[]).filter(c=>!c.person_id&&!['研究副院長','部主任'].includes(c.tag)).map(c=>({...c,actions:(c.actions||[]).map(a=>a.href==='https://depart.femh.org.tw/medresearch/structure.html'?{...a,href:departmentChart}:a)}));
      page={...page,summary:department.short_description,
        sections:[{title:'本部簡介',content:department.full_description},{title:'本部執掌',content:department.purpose},{title:'發展目標',content:(department.goals||[]).join('；')}],
        groups:[{title:'本部介紹',text:department.full_description,cards:[{title:'本部執掌',text:department.purpose,actions:[]},{title:'發展目標',text:(department.goals||[]).join('；'),actions:[]}]},
          {title:'組織與主管',text:'',cards:[...leaders.map(card),...preserved]},
          {id:'department-members',title:'本部成員',text:'',cards:others.map(card)},
          ...original.filter(g=>!['本部介紹','組織與主管','本部成員'].includes(g.title))]};
    }
    return {...page, groups:(page.groups||[]).map(group=>({...group,cards:(group.cards||[]).map(card=>{
      // Only the dedicated unit directory cards use the unit summary. Other service
      // cards may link to a unit while explaining a different service.
      if(page.id!=='department-about')return card;
      const href=card.actions?.find(a=>/^unit\.html\?unit=/.test(a.href))?.href;
      const id=href?.match(/^unit\.html\?unit=([a-z0-9-]+)(?:[&#]|$)/)?.[1];
      const unit=units.find(u=>(u.id===id||u.slug===id)&&publicUnit(u));
      return id?(unit?{...card,title:unit.name,text:unit.short_description,icon_unit_id:unit.id}:null):card;
    }).filter(Boolean)}))};
  }

  const statusLabels = { draft: '草稿', pending_review: '待確認', published: '已發布', expired: '已過期', archived: '已封存' };

  window.MedData = {
    load, getUnits, getUnit, getNewsUnits, supervisedNewsUnits, getNews, publicNews, isPublic, publicUnit,
    escapeHTML, formatDate, statusLabels, resolveUnitCards, departmentChart,
    formTopics, formDirectoryHref, formSource, siteFormHref
  };
})();
