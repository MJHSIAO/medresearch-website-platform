"""Member profiles and independently saved, paginated publication records."""
import copy
import re
import secrets
from urllib.parse import urlsplit
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse

PROFILE_LIMITS = {'english_name':200,'introduction':20000,'positions':10000,'education':10000,
                  'experience':10000,'research_fields':10000,'achievements':20000,'honors':20000,'patents':20000,
                  'legacy_activities':20000,'email':200,'phone':100,'photo_href':2048,'doctor_href':2048}

def web_url(value):
    if not isinstance(value,str) or len(value)>2048 or any(c in value for c in '\\<>\r\n\t\"\'') or value!=value.strip():
        return False
    try:
        parsed=urlsplit(value)
        return parsed.scheme in {'http','https'} and bool(parsed.hostname) and not parsed.username
    except ValueError:return False

def validate_profile(value, state, store):
    profile=value.get('profile')
    if profile is None:return
    if not isinstance(profile,dict) or type(profile.get('enabled',False)) is not bool:
        raise HTTPException(422,'個人介紹格式不正確')
    if 'achievements' in profile and profile.get('sections_version')!=1:
        # Old history restores and existing clients may still send the combined field.
        import json
        from .profile_sections import split_profile
        seed=next((p.get('profile',{}) for p in json.loads((store.source/'people.json').read_text(encoding='utf-8-sig')) if p['id']==value['id']),None)
        profile=split_profile(profile,seed);value['profile']=profile
    for key,limit in PROFILE_LIMITS.items():
        if not isinstance(profile.get(key,''),str) or len(profile.get(key,''))>limit:
            raise HTTPException(422,f'個人介紹 {key} 最多 {limit} 字')
    names=profile.get('author_names',[])
    if not isinstance(names,list) or len(names)>20 or any(not isinstance(n,str) or not 1<=len(n.strip())<=200 for n in names):
        raise HTTPException(422,'作者姓名最多 20 種寫法，每行 1–200 字')
    if profile.get('doctor_href') and not web_url(profile['doctor_href']):
        raise HTTPException(422,'院方醫師介紹只接受完整 HTTP／HTTPS 網址')
    photo=profile.get('photo_href','')
    if photo:
        if photo.startswith('media/'):
            metadata=state['files'].get(photo[6:])
            if not metadata or metadata['unit']!=value['unit_id'] or metadata['mime'] not in {'image/png','image/jpeg'} or not (store.directory/photo[6:]).is_file():
                raise HTTPException(403,'照片必須使用同單位的 PNG 或 JPEG 檔案')
        else:
            import json
            seed=next((p for p in json.loads((store.source/'people.json').read_text(encoding='utf-8-sig')) if p['id']==value['id']),{})
            if photo!=seed.get('profile',{}).get('photo_href') or not (store.source.parent/photo).is_file():
                raise HTTPException(422,'照片請使用本人成員的既有照片或同單位上傳檔案')
    links=profile.get('links',[])
    if not isinstance(links,list) or len(links)>20:
        raise HTTPException(422,'外部連結最多 20 筆')
    for link in links:
        if not isinstance(link,dict) or not isinstance(link.get('label'),str) or not 1<=len(link['label'].strip())<=100 or not web_url(link.get('href')):
            raise HTTPException(422,'外部連結須有 100 字內名稱及有效網址')

def public_member(store,state,identifier):
    person=next((p for p in store.collection(state,'people') if p['id']==identifier),None)
    unit=next((u for u in store.collection(state,'units') if person and u['id']==person.get('unit_id')),None)
    if not person or person.get('visibility') not in {'public','both'} or person.get('status','active') not in {'active','published','expired'} or not unit or unit.get('visibility') not in {'public','both'} or unit.get('status')!='active' or not person.get('profile',{}).get('enabled'):
        raise HTTPException(404,'找不到公開的成員介紹')
    return person,unit

MONTHS = 'january february march april may june july august september october november december'.split()
MONTH_PATTERN = '(' + '|'.join(MONTHS + [name[:3] for name in MONTHS] + ['sept']) + r')\b'


def citation_month(text, year):
    if not year:
        return ''
    # Only infer months adjacent to the recorded year, never from volume/page numbers.
    name = MONTH_PATTERN
    match = re.search(r'\b' + year + r'[,.\s-]+' + name + r'|' + r'\b' + name + r'\.?\s+(?:\d{1,2},?\s+)?' + year + r'\b', text, re.I)
    if match:
        return str(next(i for i,name in enumerate(MONTHS,1) if name.startswith((match[1] or match[2]).lower())))
    match = re.search(r'\b'+year+r'(?:\s*年\s*(0?[1-9]|1[012])\s*月|[-/](0?[1-9]|1[012])(?!\d))', text)
    return str(int(match[1] or match[2])) if match else ''


def ordered_publications(state, items, identifier):
    rows = [dict(p, month=p['month'] if 'month' in p else citation_month(p['citation'], p.get('year')))
            for p in items if p['person_id'] == identifier]
    rows.sort(key=lambda p: (int(p.get('year') or 0), int(p['month'] or 0)), reverse=True)
    # Replace only manually ordered slots. New records still enter by publication date.
    by_id = {p['id']:p for p in rows}
    for year, ids in state.get('publication_order', {}).get(identifier, {}).items():
        manual = [by_id[i] for i in ids if i in by_id and by_id[i].get('year') == year]
        slots = {p['id'] for p in manual}
        sequence = iter(manual)
        rows = [next(sequence) if p['id'] in slots else p for p in rows]
    return rows


def publication_value(value,person_id,identifier):
    if not isinstance(value,dict):raise HTTPException(422,'論文格式不正確')
    citation=value.get('citation','')
    if not isinstance(citation,str) or not 1<=len(citation.strip())<=5000:
        raise HTTPException(422,'每筆論文內容請填寫 1–5000 字')
    year=value.get('year','')
    if year is None:year=''
    if not isinstance(year,str) or (year and not re.fullmatch(r'(18|19|20)\d{2}|2100',year)):
        raise HTTPException(422,'年份請填寫 1800–2100，或留空')
    month=value['month'] if 'month' in value else citation_month(citation,year)
    if not isinstance(month,str) or (month and (not year or not re.fullmatch(r'0?[1-9]|1[012]',month))):
        raise HTTPException(422,'請先填年份，月份須為 1–12 或留空')
    month=str(int(month)) if month else ''
    category=value.get('category','期刊論文')
    if not isinstance(category,str) or not 1<=len(category.strip())<=80:raise HTTPException(422,'成果類型最多 80 字')
    href=value.get('href','')
    if href and not web_url(href):raise HTTPException(422,'論文連結須為完整 HTTP／HTTPS 網址')
    if not isinstance(href,str):raise HTTPException(422,'論文連結格式不正確')
    runs=value.get('runs',[])
    if not isinstance(runs,list) or len(runs)>5000:
        raise HTTPException(422,'成果格式不正確')
    normalized=[]
    for run in runs:
        if not isinstance(run,dict) or set(run)-{'text','bold','underline'} or not isinstance(run.get('text'),str) or any(type(run.get(mark,False)) is not bool for mark in ('bold','underline')):
            raise HTTPException(422,'成果僅支援文字、粗體與底線')
        if len(run['text'])>5000:raise HTTPException(422,'成果格式文字過長')
        normalized.append({'text':run['text'],'bold':run.get('bold',False),'underline':run.get('underline',False)})
    if runs and ''.join(r['text'] for r in normalized)!=citation:
        raise HTTPException(422,'成果格式與引用文字不一致，請重新載入')
    return {'id':identifier,'person_id':person_id,'citation':citation,'year':year,'month':month,'category':category.strip(),'href':href,'runs':normalized}

def install(app,runtime,store,context,body):
    from .management import allowed,revision,audit,now
    def person_scope(request,state,identifier,write=False):
        actor,record=context(request,state,write=write)
        person=next((p for p in store.collection(state,'people') if p['id']==identifier),None)
        if not person:raise HTTPException(404,'成員不存在')
        if not allowed(actor,'people',person):raise HTTPException(403,'未獲授權的成員')
        return actor,person
    def page_result(state,identifier,page,year,q,limit=20,manage=False):
        all_items=ordered_publications(state,store.collection(state,'publications'),identifier)
        years=sorted({p['year'] for p in all_items if p.get('year')},reverse=True)
        selected=[p for p in all_items if (not year or p.get('year')==year) and q.casefold() in p['citation'].casefold()]
        person=next(p for p in store.collection(state,'people') if p['id']==identifier)
        pages=max(1,(len(selected)+limit-1)//limit);page=min(max(page,1),pages)
        extra={}
        if manage:
            extra['order_revision']=revision([(p['id'],p.get('year'),p['month']) for p in all_items])
            extra['order']=[[p['id'],p.get('year')] for p in all_items]
        return {**extra,'items':selected[(page-1)*limit:page*limit],'total':len(selected),'all_total':len(all_items),'page':page,'pages':pages,'years':years,'author_names':[person['name'],*person.get('profile',{}).get('author_names',[])]}
    @app.get('/api/people/{identifier}')
    async def public_profile(identifier:str):
        state=store.read();person,unit=public_member(store,state,identifier)
        safe={k:copy.deepcopy(v) for k,v in person.items() if not k.startswith('profile_source') and k not in {'account_identity','created_by','updated_by','profile_import_note','source_url','source_updated_at','source_checked_at'}}
        return JSONResponse({'person':safe,'unit':{'id':unit['id'],'name':unit['name'],'href':unit.get('site_about_href') or 'unit.html?unit='+unit['id']}},headers={'Cache-Control':'no-store'})
    @app.get('/api/people/{identifier}/publications')
    async def public_publications(identifier:str,page:int=1,year:str='',q:str=''):
        state=store.read();public_member(store,state,identifier)
        return JSONResponse(page_result(state,identifier,page,year,q[:200]),headers={'Cache-Control':'no-store'})
    @app.get('/api/manage/people/{identifier}/publications')
    async def management_publications(identifier:str,request:Request,page:int=1,year:str='',q:str=''):
        state=store.read();person_scope(request,state,identifier)
        data=page_result(state,identifier,page,year,q[:200],manage=True)
        originals={p['id']:p for p in store.collection(state,'publications') if p['person_id']==identifier}
        data['items']=[{'value':p,'revision':revision(originals[p['id']])} for p in data['items']]
        return data
    @app.post('/api/manage/people/{identifier}/publications')
    async def add_publications(identifier:str,request:Request):
        payload=await body(request);incoming=payload.get('items',[])
        if not isinstance(incoming,list) or not 1<=len(incoming)<=50:raise HTTPException(422,'每批請新增 1–50 筆')
        with store.transaction() as state:
            actor,person=person_scope(request,state,identifier,True)
            items=store.collection(state,'publications')
            if sum(p['person_id']==identifier for p in items)+len(incoming)>2000:raise HTTPException(422,'每位成員最多 2000 筆成果')
            added=[]
            for value in incoming:
                item=publication_value(value,identifier,'pub-'+secrets.token_hex(16));item['updated_at']=now();added.append(item)
            state['content']['publications']=items+added
            state['history'].extend({'version':secrets.token_hex(12),'kind':'publications','id':p['id'],'value':copy.deepcopy(p),'time':now()} for p in added)
            audit(state, actor, '新增論文成果', 'people', identifier, person['unit_id'],
                  name=person['name'], after={'publications': added})
        return {'added':len(added)}
    @app.post('/api/manage/people/{identifier}/publications/reorder')
    async def reorder_publications(identifier:str,request:Request):
        payload=await body(request)
        with store.transaction() as state:
            actor,person=person_scope(request,state,identifier,True)
            current=page_result(state,identifier,1,'','',manage=True)
            if payload.get('revision') != current['order_revision']:
                raise HTTPException(409,'成果順序已更新，請重新搜尋後再排序')
            year=payload.get('year')
            before=[i for i,y in current['order'] if y==year]
            after=payload.get('ids')
            if not year or not before or not isinstance(after,list) or not all(isinstance(i,str) for i in after) or sorted(after)!=sorted(before):
                raise HTTPException(422,'只能調整同一成員、同一年度的完整成果清單')
            state.setdefault('publication_order',{}).setdefault(identifier,{})[year]=after
            audit(state,actor,'調整研究成果順序','people',identifier,person['unit_id'],name=person['name'],
                  before={'publication_order':before},after={'publication_order':after})
        return {'ok':True}

    @app.api_route('/api/manage/people/{identifier}/publications/{publication_id}',methods=['PUT','DELETE'])
    async def change_publication(identifier:str,publication_id:str,request:Request):
        payload=await body(request)
        with store.transaction() as state:
            actor,person=person_scope(request,state,identifier,True);items=store.collection(state,'publications')
            old=next((p for p in items if p['id']==publication_id and p['person_id']==identifier),None)
            if not old:raise HTTPException(404,'論文不存在')
            if payload.get('revision')!=revision(old):raise HTTPException(409,'論文已更新，請重新載入')
            value=None if request.method=='DELETE' else {**old,**publication_value(payload.get('value'),identifier,publication_id),'updated_at':now()}
            old_month=old.get('month',citation_month(old['citation'],old.get('year')))
            if not value or (value['year'],value['month']) != (old.get('year'),old_month):
                manual=state.get('publication_order',{}).get(identifier,{}).get(old.get('year'),[])
                if publication_id in manual:
                    manual.remove(publication_id)
            if not any(h['kind']=='publications' and h['id']==publication_id and h['value']==old for h in state['history']):
                state['history'].append({'version':secrets.token_hex(12),'kind':'publications','id':publication_id,'value':copy.deepcopy(old),'time':old.get('updated_at',now())})
            if value:state['history'].append({'version':secrets.token_hex(12),'kind':'publications','id':publication_id,'value':copy.deepcopy(value),'time':now()})
            state['content']['publications']=[value if p['id']==publication_id else p for p in items if value is not None or p['id']!=publication_id]
            audit(state, actor, '刪除論文成果' if value is None else '編輯論文成果',
                  'people', identifier, person['unit_id'], name=person['name'], before=old, after=value)
        return {'ok':True}
