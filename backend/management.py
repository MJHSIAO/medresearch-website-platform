"""Management API: verified identity, server scope, CSRF, revisions and private storage."""
import copy
import hashlib
import json
import re
import secrets
from datetime import date, datetime, timezone
from urllib.parse import urlsplit, unquote
from fastapi import HTTPException, Request
from fastapi.responses import JSONResponse, FileResponse, Response
from .personnel import ordered_people, sync_members, validate_person, clear_links
from .documents import active_units, file_usages, imported_files, validate_file_scope
from .identity import oauth_display_name
from .audit_detail import audit_changes, audit_name
from .store import SUPERVISED_FIELDS

KINDS = {'units', 'news', 'people', 'pages', 'services', 'site', 'theme', 'documents', 'supervised'}
MANAGERS = {'unit_admin', 'site_admin', 'system_admin'}
LABELS = {'internal_user': '一般院內人員', 'unit_admin': '單位管理員', 'site_admin': '醫研部總管理員', 'system_admin': '系統管理員'}
UPLOAD_LIMIT_MB = 15
UPLOAD_LIMIT_BYTES = UPLOAD_LIMIT_MB * 1024 * 1024


def now():
    return datetime.now(timezone.utc).isoformat()


def revision(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def profile(claims, settings, state):
    identity = claims.get(settings.admin_identity_claim)
    identity = identity if isinstance(identity, str) else ''
    if identity and identity in settings.system_admin_ids:
        return {'identity': identity, 'role': 'system_admin', 'units': [], 'bootstrap': True}
    grant = state['grants'].get(identity, {}) if identity else {}
    return {'identity': identity, 'role': grant.get('role', 'internal_user') if grant.get('active') else 'internal_user',
            'units': grant.get('units', []), 'bootstrap': False,
            'supervised_units': grant.get('supervised_units', []) if grant.get('active') and grant.get('role') == 'unit_admin' else []}


def owner(kind, item):
    return item.get('id') if kind == 'units' else item.get('unit_id') if kind == 'people' else item.get('owner_unit_id', 'medresearch')


def news_owners(state, store):
    return {u['id'] for kind in ('units', 'supervised') for u in store.collection(state, kind)} | {'medresearch'}


def allowed(actor, kind, item):
    if actor['role'] == 'system_admin':
        return True
    if kind == 'theme':
        return False
    if actor['role'] == 'site_admin':
        return True
    if kind == 'news' and owner(kind, item) in actor.get('supervised_units', []):
        return actor['role'] == 'unit_admin'
    if kind == 'supervised':
        return actor['role'] == 'unit_admin' and item.get('id') in actor.get('supervised_units', [])
    return actor['role'] == 'unit_admin' and kind in {'units', 'people', 'news', 'documents'} and owner(kind, item) in actor['units']


def visible(item, kind):
    if kind == 'documents':
        return item.get('visibility') == 'public' and item.get('status') == 'published'
    return item.get('visibility', 'public') in {'public', 'both'} and item.get('status', 'active') in {'active', 'published', 'expired'}


def audit(state, actor, action, kind, identifier, unit=None, *, before=None, after=None, name=''):
    entry = {'time': now(), 'actor': actor['identity'], 'action': action, 'kind': kind,
             'id': identifier, 'unit': unit, 'record_id': secrets.token_hex(16),
             'target_name': name or audit_name(after) or audit_name(before)}
    if before is not None or after is not None:
        entry['changes'] = audit_changes(before, after)
    if actor.get('name') and actor['name'].casefold() != actor['identity'].casefold():
        entry['actor_name'] = actor['name']
        entry['actor_name_claim'] = actor['name_claim']
    state['audit'].append(entry)


def validate(value):
    """Content is plain text. URLs cannot introduce executable or protocol-relative links."""
    if isinstance(value, dict):
        for key, child in value.items():
            if key in {'href', 'url', 'src', 'cover_image', 'hero_image', 'source_url', 'site_href', 'site_about_href', 'profile_href'} and isinstance(child, str) and child:
                if any(c in child for c in '\\<>\r\n\t\"\'') or child.startswith('//') or child != child.strip():
                    raise HTTPException(422, '連結格式不正確')
                scheme = urlsplit(child).scheme
                if scheme and scheme not in {'https', 'http', 'mailto', 'tel'}:
                    raise HTTPException(422, '連結協定不允許')
            validate(child)
    elif isinstance(value, list):
        for child in value:
            validate(child)
    elif isinstance(value, str) and ('<' in value or '>' in value):
        raise HTTPException(422, '請輸入純文字，不接受 HTML 標籤')


def supervised_text(value):
    """Validate the introduction fields independently of chart structure."""
    result = {}
    for key, label, maximum in (('summary', '摘要', 300), ('introduction', '單位介紹', 5000)):
        text = value.get(key)
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= maximum:
            raise HTTPException(422, f'{label}請填寫 1–{maximum} 字')
        result[key] = text.strip()
    tasks = value.get('responsibilities')
    if not isinstance(tasks, list) or not 1 <= len(tasks) <= 20 or any(
        not isinstance(task, str) or not 1 <= len(task.strip()) <= 500 for task in tasks
    ):
        raise HTTPException(422, '主要任務請填寫 1–20 項，每項最多 500 字')
    result['responsibilities'] = [task.strip() for task in tasks]
    for key, label, maximum, fields in (
        ('members', '委員／成員', 80, {'name': (100, True), 'role': (160, False), 'bio': (2000, False), 'href': (2048, False)}),
        ('supplementary', '補充區塊', 12, {'title': (120, True), 'text': (4000, True)}),
        ('resource_links', '相關連結', 30, {'label': (150, True), 'href': (2048, True)}),
    ):
        if key not in value:
            continue
        rows = value[key]
        if not isinstance(rows, list) or len(rows) > maximum:
            raise HTTPException(422, f'{label}最多 {maximum} 筆')
        result[key] = []
        for row in rows:
            if not isinstance(row, dict) or row.keys() - fields.keys():
                raise HTTPException(422, f'{label}欄位格式不正確')
            item = {}
            for field, (limit, required) in fields.items():
                text = row.get(field, '')
                if not isinstance(text, str) or len(text.strip()) > limit or (required and not text.strip()):
                    raise HTTPException(422, f'{label}有必填欄位空白或超過字數上限')
                item[field] = text.strip()
            if item.get('href'):
                link = item['href']
                try:
                    url = urlsplit(link)
                except ValueError:
                    raise HTTPException(422, '請輸入有效的公開連結')
                decoded = unquote(url.path)
                if (re.search(r'[\x00-\x20\\<>"\x27]', link) or url.username is not None
                    or (url.scheme and (url.scheme not in {'http', 'https'} or not url.hostname))
                    or (not url.scheme and (url.netloc or decoded.startswith(('/', '\\'))
                                            or '\\' in decoded or '..' in decoded.split('/') or not decoded))):
                    raise HTTPException(422, '請輸入公開 HTTP／HTTPS 網址或本站相對路徑')
            result[key].append(item)
    validate(result)
    return result


def validate_biobank_resource_details(value):
    def valid_text(text, limit):
        return isinstance(text, str) and 0 < len(text.strip()) <= limit

    def valid_rows(rows):
        return isinstance(rows, list) and len(rows) <= 60 and all(
            isinstance(row, list) and len(row) == 2 and valid_text(row[0], 120)
            and type(row[1]) is int and 0 <= row[1] <= 999_999_999 for row in rows
        )

    if isinstance(value, dict) and not value.keys() - {'resources', 'recruitment'}:
        for page, detail in value.items():
            fields = {'published', 'intro', 'groups'} | ({'data'} if page == 'resources' else set())
            if not isinstance(detail, dict) or detail.keys() != fields or type(detail['published']) is not bool:
                break
            if not valid_text(detail['intro'], 1000) or not isinstance(detail['groups'], list):
                break
            groups = detail['groups']
            if page == 'resources':
                if len(groups) > 12 or not valid_rows(detail['data']) or not all(
                    isinstance(group, dict) and group.keys() == {'label', 'items'}
                    and valid_text(group['label'], 120) and valid_rows(group['items']) for group in groups
                ):
                    break
            elif len(groups) != 3 or not all(valid_rows(rows) for rows in groups):
                break
        else:
            return
    raise HTTPException(422, '本庫資源明細格式不正確。請確認名稱、說明及非負整數數量。')


def validate_biobank_research_details(value, source):
    groups = json.loads((source / 'biobank-navigation.json').read_text(encoding='utf-8-sig'))
    schema = {page: fields for group in groups for page, fields in group.get('researchEditor', {}).items()}

    def nonempty(text, limit=2000):
        return isinstance(text, str) and 0 < len(text.strip()) <= limit

    def valid(key, item, kind, columns=(), number_at=None):
        if kind == 'text':
            return isinstance(item, str) and len(item) <= 3000
        if kind == 'url':
            return isinstance(item, str) and (item == '' or (len(item) <= 2048 and item.startswith('https://')))
        limit = 100 if key in {'specimenShare', 'dataShare'} else 999_999_999
        if kind == 'count':
            return item is None or type(item) is int and 0 <= item <= limit
        if not isinstance(item, list) or len(item) > 60:
            return False
        if kind in {'list', 'docs'}:
            return all(nonempty(entry, 120 if kind == 'docs' else 2000) for entry in item)
        def cell_ok(index, cell):
            numeric = index in number_at if isinstance(number_at, list) else number_at is not None and index >= number_at
            if numeric:
                return type(cell) is int and 0 <= cell <= limit
            return nonempty(cell) or (key == 'publications' and index >= 3 and cell == '')
        return all(isinstance(row, list) and len(row) == len(columns) and all(
            cell_ok(index, cell) for index, cell in enumerate(row)
        ) for row in item)

    if isinstance(value, dict) and not value.keys() - schema.keys():
        for page, detail in value.items():
            fields = schema[page]
            if not isinstance(detail, dict) or detail.keys() != {'published', *(f[0] for f in fields)}:
                break
            if type(detail['published']) is not bool or not all(valid(key, detail[key], kind, *extra) for key, _, kind, *extra in fields):
                break
        else:
            return
    raise HTTPException(422, '研究人員專區欄位格式不正確，請確認文字、網址與金額。')


def validate_unit_sections(sections):
    """Optional unit modules have different shapes; validate each by its fields."""
    def fail():
        raise HTTPException(422, '單位特色區塊格式不正確')
    def strings(value):
        return isinstance(value, list) and all(isinstance(item, str) for item in value)
    def fields(value, *keys):
        return isinstance(value, dict) and all(isinstance(value.get(key), str) and value[key].strip() for key in keys)
    if not isinstance(sections, list):
        fail()
    ids = set()
    for section in sections:
        if not isinstance(section, dict) or not isinstance(section.get('id'), str) or not re.fullmatch(r'[a-zA-Z][a-zA-Z0-9_-]*', section['id']):
            fail()
        if section['id'] in ids or not isinstance(section.get('title'), str) or not section['title'].strip():
            fail()
        ids.add(section['id'])
        if any(key in section and not isinstance(section[key], str) for key in ('intro', 'eyebrow')) or not strings(section.get('items', [])):
            fail()
        for collection, keys in (('links', ('label', 'href')), ('figures', ('src', 'alt'))):
            if not isinstance(section.get(collection, []), list):
                fail()
            for item in section.get(collection, []):
                if not fields(item, *keys):
                    fail()
                if 'note' in item and not isinstance(item['note'], str):
                    fail()
        if 'intake' in section:
            intake = section['intake']
            if not fields(intake, 'intro') or not strings(intake.get('documents')) or not fields(intake.get('figure'), 'src', 'alt'):
                fail()
            steps = intake.get('steps')
            if not isinstance(steps, list) or not steps or any(
                not fields(step, 'text') or not isinstance(step.get('note', ''), str) for step in steps
            ):
                fail()
            management = intake.get('management')
            if not isinstance(management, list) or not management or any(not fields(item, 'title', 'text') for item in management):
                fail()
        if not isinstance(section.get('tables', []), list):
            fail()
        for table in section.get('tables', []):
            if not isinstance(table, dict) or not isinstance(table.get('caption'), str) or not strings(table.get('headers')) or not table['headers'] or not isinstance(table.get('rows'), list):
                fail()
            if any(not strings(row) or len(row) != len(table['headers']) for row in table['rows']):
                fail()


def install(app, runtime, store):
    def context(request, state, manager=True, write=False):
        record = runtime.sessions.get(request.session.get('session_id'))
        if not record:
            raise HTTPException(401, '請重新登入')
        actor = profile(record['claims'], runtime.settings, state)
        actor['name'] = oauth_display_name(record['claims'], runtime.settings)
        actor['name_claim'] = runtime.settings.oidc_name_claim
        if manager and actor['role'] not in MANAGERS:
            raise HTTPException(403, '沒有管理權限')
        if write:
            token = record.get('csrf', '')
            if not token or not secrets.compare_digest(request.headers.get('x-csrf-token', ''), token):
                raise HTTPException(403, '驗證碼失效，請重新載入頁面')
            origin = request.headers.get('origin')
            base = urlsplit(runtime.settings.app_base_url)
            if origin and origin != f'{base.scheme}://{base.netloc}':
                raise HTTPException(403, '來源不符')
        return actor, record

    async def body(request):
        data = bytearray()
        async for chunk in request.stream():
            data.extend(chunk)
            if len(data) > 1024 * 1024:
                raise HTTPException(413, '資料超過 1 MB')
        try:
            result = json.loads(data)
        except (ValueError, UnicodeError):
            raise HTTPException(422, 'JSON 格式不正確')
        if not isinstance(result, dict):
            raise HTTPException(422, '資料必須為物件')
        return result

    @app.get('/api/manage')
    async def overview(request: Request):
        state = store.read()
        actor, record = context(request, state)
        record.setdefault('csrf', secrets.token_urlsafe(32))
        supervised = store.collection(state, 'supervised')
        supervised_choices = [{'id': item['id'], 'name': item['label']}
                              for item in supervised if allowed(actor, 'supervised', item)]
        kinds = ['units', 'news', 'people', 'documents'] if actor['role'] == 'unit_admin' else [
            kind for kind in sorted(KINDS - {'supervised'}) if kind != 'theme' or actor['role'] == 'system_admin']
        if supervised_choices:
            kinds.append('supervised')
        return {'profile': actor, 'label': LABELS[actor['role']], 'csrf': record['csrf'],
                'units': [{'id': u['id'], 'name': u['name'] + ('（本部）' if u['id']=='medresearch' else '')} for u in store.collection(state, 'units') if allowed(actor, 'units', u)],
                'kinds': kinds, 'supervised_units': supervised_choices,
                'biobank_ui_preview': getattr(runtime, 'BIOBANK_UI_PREVIEW', False)}

    @app.get('/api/manage/grants')
    async def grants(request: Request):
        state = store.read()
        actor, _ = context(request, state)
        if actor['role'] not in {'site_admin', 'system_admin'}:
            raise HTTPException(403)
        people = store.collection(state, 'people')
        entries = [{'identity': key, **value, 'name': value.get('name') or next((p['name'] for p in people if p.get('account_identity') == key), ''), 'revision': revision(value)} for key, value in state['grants'].items()
                   if actor['role'] == 'system_admin' or value['role'] == 'unit_admin']
        return {'items': entries, 'bootstrap': list(runtime.settings.system_admin_ids) if actor['role'] == 'system_admin' else []}

    @app.put('/api/manage/grants')
    async def grant(request: Request):
        payload = await body(request)
        with store.transaction() as state:
            actor, _ = context(request, state, write=True)
            identity = payload.get('identity')
            role = payload.get('role')
            units = payload.get('units', [])
            active = payload.get('active', True)
            if not isinstance(identity, str) or not identity.strip() or len(identity) > 160 or identity != identity.strip():
                raise HTTPException(422, '請填寫完整員工識別值')
            old = state['grants'].get(identity)
            name = payload.get('name', (old or {}).get('name', ''))
            if not isinstance(name, str) or len(name) > 120:
                raise HTTPException(422, '姓名最多 120 字')
            validate(name)
            if role not in MANAGERS or not isinstance(active, bool) or not isinstance(units, list):
                raise HTTPException(422, '角色或單位格式不正確')
            if actor['role'] != 'system_admin' and (actor['role'] != 'site_admin' or role != 'unit_admin' or (old and old['role'] != 'unit_admin')):
                raise HTTPException(403, '只有系統管理員可管理高階角色')
            if identity in runtime.settings.system_admin_ids:
                raise HTTPException(409, '此帳號為伺服器保留管理員，請由維運設定調整')
            if payload.get('revision') != (revision(old) if old else None):
                raise HTTPException(409, '授權已更新，請重新載入')
            known = {u['id'] for u in store.collection(state, 'units')}
            if any(not isinstance(u, str) or u not in known for u in units) or (role == 'unit_admin' and not units):
                raise HTTPException(422, '請選擇有效的管理單位')
            previous_scope = (old or {}).get('supervised_units', [])
            supervised_scope = payload.get('supervised_units', previous_scope)
            if actor['role'] != 'system_admin' and supervised_scope != previous_scope:
                raise HTTPException(403, '只有系統管理員可設定督導單位編輯授權')
            if role != 'unit_admin':
                supervised_scope = []
            elif 'supervised_units' in payload:
                known_supervised = {item['id'] for item in store.collection(state, 'supervised')}
                if not isinstance(supervised_scope, list) or any(
                    not isinstance(unit, str) or unit not in known_supervised for unit in supervised_scope
                ):
                    raise HTTPException(422, '請選擇有效的督導單位')
            if old and old['role'] == 'system_admin' and old['active'] and (not active or role != 'system_admin'):
                others = any(k != identity and v['role'] == 'system_admin' and v['active'] for k, v in state['grants'].items())
                if not others and not runtime.settings.system_admin_ids:
                    raise HTTPException(409, '不能停用最後一位系統管理員')
            state['grants'][identity] = {'role': role, 'units': sorted(set(units)) if role == 'unit_admin' else [], 'active': active}
            if supervised_scope:
                state['grants'][identity]['supervised_units'] = sorted(set(supervised_scope))
            if name:
                state['grants'][identity]['name'] = name.strip()
            if old:
                removed = set(old['units']) - set(units) if role == 'unit_admin' else set()
                if old['role'] != 'unit_admin' and role == 'unit_admin':
                    removed |= {p.get('unit_id') for p in store.collection(state, 'people')} - set(units)
                clear_links(state, store, identity, removed)
            audit(state, actor, '設定授權' if active else '停用授權', 'grants', identity,
                  before=old, after=state['grants'][identity])
        return {'ok': True}

    @app.get('/api/manage/content/{kind}')
    async def content(kind: str, request: Request):
        if kind not in KINDS:
            raise HTTPException(404)
        state = store.read()
        actor, _ = context(request, state)
        collection = store.collection(state, kind)
        if kind == 'people':
            collection = ordered_people(collection)
        items = collection if isinstance(collection, list) else [dict(collection, id=kind)]
        return {'items': [{'value': item, 'revision': revision(item)} for item in items if allowed(actor, kind, item)]}

    def save(state, actor, kind, identifier, payload):
        collection = store.collection(state, kind)
        singleton = not isinstance(collection, list)
        items = [dict(collection, id=kind)] if singleton else collection
        old = next((i for i in items if i['id'] == identifier), None)
        if old and not allowed(actor, kind, old):
            raise HTTPException(403, '不能修改其他單位內容')
        if payload.get('revision') != (revision(old) if old else None):
            raise HTTPException(409, '內容已被其他人更新，請重新載入後再編輯')
        value = payload.get('value')
        if not isinstance(value, dict):
            raise HTTPException(422, '內容格式不正確')
        if kind == 'supervised':
            if not old:
                raise HTTPException(404, '找不到督導單位')
            if value.keys() - set(SUPERVISED_FIELDS):
                raise HTTPException(422, '此欄位不屬於督導介紹可編輯範圍')
            value = supervised_text(value)
        value = copy.deepcopy(value)
        if old:
            value = {**old, **value}
        value['id'] = identifier
        if old:
            # Ownership is immutable through editing and history restore.
            for key in ('owner_unit_id', 'unit_id'):
                if key in old:
                    value[key] = old[key]
        elif kind in {'news', 'people', 'documents'}:
            unit = payload.get('unit')
            if unit is None and kind == 'documents' and actor['role'] == 'unit_admin' and len(actor['units']) == 1:
                unit = actor['units'][0]
            known = news_owners(state, store) if kind == 'news' else {u['id'] for u in store.collection(state, 'units')} | {'medresearch'}
            if not isinstance(unit, str) or unit not in known:
                raise HTTPException(403, '未獲授權的單位')
            value['unit_id' if kind == 'people' else 'owner_unit_id'] = unit
        elif not old:
            raise HTTPException(422, '此資料類型請編輯既有項目')
        if not allowed(actor, kind, value):
            raise HTTPException(403)
        if actor['role'] == 'unit_admin':
            if kind == 'units':
                for key in ('name', 'slug', 'status', 'visibility', 'display_order', 'site_href', 'site_about_href', 'template_label', 'is_department'):
                    if value.get(key) != old.get(key):
                        raise HTTPException(403, '單位結構欄位須由總管理員維護')
            if kind == 'news':
                value['featured'] = old.get('featured', False) if old else False
                value['related_unit_ids'] = old.get('related_unit_ids', []) if old else []
        validate(value)
        # Preserve established data shapes so malformed edits cannot break public templates.
        def shape(before, after):
            if isinstance(before, dict):
                if not isinstance(after, dict):
                    raise HTTPException(422, '物件欄位格式不正確')
                for key, child in before.items():
                    if before is old and kind == 'units' and key == 'short_name' and key not in after:
                        continue
                    if key in {'created_by', 'updated_by'}:
                        continue
                    if key not in after:
                        raise HTTPException(422, f'缺少欄位：{key}')
                    # Existing and newly uploaded files may carry different optional metadata.
                    # Validate these collections below instead of treating the first old file as a schema.
                    if before is old and kind == 'news' and key in {'attachments', 'gallery'}:
                        continue
                    if before is old and kind == 'people' and key == 'profile':
                        continue
                    if before is old and kind == 'documents' and key == 'file':
                        continue
                    if before is old and kind == 'pages' and key == 'groups':
                        continue
                    if before is old and kind == 'units' and key in {'special_sections', 'biobank_preview', 'biobank_home_statistics', 'biobank_home_copy', 'biobank_resource_details', 'biobank_research_details'}:
                        continue
                    shape(child, after[key])
            elif isinstance(before, list):
                if not isinstance(after, list):
                    raise HTTPException(422, '清單欄位格式不正確')
                if before:
                    for child in after:
                        shape(before[0], child)
            elif before is not None and type(before) is not type(after):
                raise HTTPException(422, '欄位資料型別不正確')
        if old:
            shape(old, value)
        if kind == 'news':
            for key in ('attachments', 'gallery'):
                if key in value and (not isinstance(value[key], list) or any(not isinstance(x, dict) for x in value[key])):
                    raise HTTPException(422, '附件或圖集格式不正確')
        if kind == 'documents':
            from .documents import validate_document
            value = validate_document(value, old, state, store)
        if kind == 'pages' and 'groups' in value:
            from .resources import validate_groups
            validate_groups(value['groups'])
        if kind == 'units' and 'special_sections' in value:
            validate_unit_sections(value['special_sections'])
        if kind == 'units' and 'biobank_faq' in value:
            faq = value['biobank_faq']
            if identifier != 'biobank' or not isinstance(faq,list) or len(faq)>50 or any(
                not isinstance(row,list) or len(row)!=2 or
                any(not isinstance(text,str) or not 1<=len(text.strip())<=limit
                    for text,limit in zip(row,(300,3000))) for row in faq):
                raise HTTPException(422,'常見問題最多 50 組，每組須填寫問題（300 字內）及回答（3000 字內）')
        if kind == 'units' and 'biobank_home_copy' in value:
            home_copy = value['biobank_home_copy']
            if identifier != 'biobank' or not isinstance(home_copy, dict):
                raise HTTPException(422, '首頁卡片文字只適用於人體生物資料庫')
            groups = json.loads((store.source / 'biobank-navigation.json').read_text(encoding='utf-8-sig'))
            cards = {page[0]: group.get('homeCards', {}).get(page[0], {}) for group in groups
                     for page in group['pages'] if page[0] != 'rights'}
            for page, copy_fields in home_copy.items():
                if page not in cards or not isinstance(copy_fields, dict) or copy_fields.keys() - {'title', 'intro', 'tiles'}:
                    raise HTTPException(422, '首頁卡片欄位不正確')
                for field, limit in (('title', 100), ('intro', 500)):
                    if field in copy_fields and (not isinstance(copy_fields[field], str) or len(copy_fields[field]) > limit
                            or (field == 'title' and not copy_fields[field].strip())):
                        raise HTTPException(422, '首頁卡片小標須填寫，摘要最多 500 字')
                if 'tiles' not in copy_fields:
                    continue
                tiles = copy_fields['tiles']
                if (not cards[page].get('tiles') or not isinstance(tiles, list) or len(tiles) != len(cards[page]['tiles']) or any(
                        not isinstance(row, list) or len(row) != 2 or any(
                            not isinstance(text, str) or len(text) > limit for text, limit in zip(row, (100, 500))
                        ) for row in tiles)):
                    raise HTTPException(422, '首頁卡片重點須保留原欄位數量，小標最多 100 字，說明最多 500 字')
        if kind == 'units' and 'biobank_home_statistics' in value:
            stats = value['biobank_home_statistics']
            groups = {'resources', 'recruitment', 'utilization', 'projects', 'benefits'}
            if identifier != 'biobank' or not isinstance(stats, dict) or stats.keys() != groups | {'as_of'}:
                raise HTTPException(422, '生物資料庫首頁統計欄位不正確')
            try:
                stamp = stats['as_of']
                if date.fromisoformat(stamp).isoformat() != stamp:
                    raise ValueError()
            except (TypeError, ValueError):
                raise HTTPException(422, '統計日期須為 YYYY-MM-DD') from None
            if any(not isinstance(stats[group], list) or len(stats[group]) > 10 or any(
                    not isinstance(row, list) or len(row) != 3 or
                    not isinstance(row[0], str) or not row[0].strip() or
                    type(row[1]) is not int or not 0 <= row[1] <= 999_999_999 or
                    not isinstance(row[2], str) or not row[2].strip()
                    for row in stats[group]) for group in groups):
                raise HTTPException(422, '首頁統計須填寫名稱、非負整數及單位')
        if kind == 'units' and 'biobank_resource_details' in value:
            if identifier != 'biobank':
                raise HTTPException(422, '本庫資源明細只適用於人體生物資料庫')
            validate_biobank_resource_details(value['biobank_resource_details'])
        if kind == 'units' and 'biobank_research_details' in value:
            if identifier != 'biobank':
                raise HTTPException(422, '研究人員專區明細只適用於人體生物資料庫')
            validate_biobank_research_details(value['biobank_research_details'], store.source)
        if kind == 'units' and 'biobank_preview' in value:
            if identifier != 'biobank' or not getattr(runtime, 'BIOBANK_UI_PREVIEW', False):
                if value['biobank_preview'] != (old or {}).get('biobank_preview'):
                    raise HTTPException(422, '此欄位只用於人體生物資料庫預覽')
            else:
                from .biobank_preview import validate_overrides
                validate_overrides(value['biobank_preview'])
        if kind == 'units' and value.get('status') not in {'active', 'inactive', 'archived'}:
            raise HTTPException(422, '單位狀態不正確')
        if kind == 'units' and (not isinstance(value.get('short_description'), str) or not 1 <= len(value['short_description'].strip()) <= 100):
            raise HTTPException(422, '單位摘要請填寫 1–100 字')
        if kind == 'units' and 'short_name' in value:
            short_name = value['short_name']
            if not isinstance(short_name, str) or len(short_name.strip()) > 6 or any(ord(c) < 32 for c in short_name):
                raise HTTPException(422, '單位簡稱請填寫 6 字以內的單行文字，或留空使用預設')
            value['short_name'] = short_name.strip()
        validate_file_scope(kind, value, state, store)
        if kind == 'people':
            validate_person(value, old, actor, state, store, runtime.settings.system_admin_ids)
        # Referencing an unpublished upload cannot be used to publish another unit's file.
        serialized = json.dumps(value, ensure_ascii=False)
        for file_id, metadata in state['files'].items():
            if f'media/{file_id}' in serialized and actor['role'] == 'unit_admin' and kind != 'news' and metadata['unit'] not in actor['units']:
                raise HTTPException(403, '不能引用其他單位的上傳檔案')
        if kind == 'theme':
            if not re.fullmatch(r'#[0-9a-fA-F]{6}', str(value.get('accent', ''))) or str(value.get('width')) not in {'1100', '1200', '1320'}:
                raise HTTPException(422, '請選擇有效的色碼與版面寬度')
        elif kind != 'supervised':
            required = 'name' if kind in {'units', 'people', 'site'} else 'title'
            if not isinstance(value.get(required), str) or not value[required].strip():
                raise HTTPException(422, '名稱／標題不可空白')
            if value.get('visibility', 'public') not in {'public', 'both', 'internal'}:
                raise HTTPException(422, '顯示範圍不正確')
            if kind == 'news':
                if value.get('status') not in {'draft', 'pending_review', 'published', 'expired', 'archived'}:
                    raise HTTPException(422, '消息狀態不正確')
                if not isinstance(value.get('content'), list) or not all(isinstance(x, str) for x in value['content']):
                    raise HTTPException(422, '本文必須為段落陣列')
                for key in ('published_at', 'expires_at', 'event_date'):
                    if value.get(key):
                        try:
                            datetime.fromisoformat(value[key].replace('Z', '+00:00'))
                        except (ValueError, TypeError, AttributeError):
                            raise HTTPException(422, '日期格式不正確')
                if value['status'] == 'published' and not value.get('published_at'):
                    value['published_at'] = now()
        value['updated_at'] = now()
        # Employee identifiers are kept in private audit only, not public content.
        value.pop('updated_by', None)
        value.pop('created_by', None)
        state['history'].append({'version': secrets.token_hex(12), 'kind': kind, 'id': identifier, 'value': copy.deepcopy(value), 'time': now()})
        if old and not any(h['kind'] == kind and h['id'] == identifier and h['value'] == old for h in state['history']):
            state['history'].append({'version': secrets.token_hex(12), 'kind': kind, 'id': identifier, 'value': old, 'time': old.get('updated_at', '原始版本')})
        if singleton:
            state['content'][kind] = value
        elif kind == 'supervised':
            saved = state['content'].setdefault(kind, [])
            saved[:] = [item for item in saved if item['id'] != identifier]
            saved.append({key: value[key] for key in ('id', *SUPERVISED_FIELDS, 'updated_at') if key in value})
        else:
            state['content'][kind] = [value if i['id'] == identifier else i for i in items] if old else items + [value]
        if kind == 'people':
            sync_members(state, store, value['unit_id'])
        audit(state, actor, '儲存內容', kind, identifier, owner(kind, value),
              before=old, after=value, name=value['label'] if kind == 'supervised' else '共用外觀設定' if kind == 'theme' else '')
        return {'value': value, 'revision': revision(value)}

    def announcement_actor(request, state, write=False):
        actor, _ = context(request, state, write=write)
        if actor['role'] not in {'system_admin', 'site_admin'}:
            raise HTTPException(403, '只有系統管理員及醫研部總管理員可管理全站公告')
        return actor

    @app.get('/api/announcements')
    async def public_announcements():
        items = store.collection(store.read(), 'announcements')
        return JSONResponse({'items': [{k: i.get(k, '') for k in ('id', 'text', 'href')} for i in items if i.get('active')]}, headers={'Cache-Control': 'no-store'})

    @app.get('/api/manage/announcements')
    async def announcements(request: Request):
        state = store.read()
        announcement_actor(request, state)
        return {'items': [{'value': i, 'revision': revision(i)} for i in store.collection(state, 'announcements')]}

    @app.api_route('/api/manage/announcements/{identifier}', methods=['PUT', 'DELETE'])
    async def change_announcement(identifier: str, request: Request):
        if not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}', identifier):
            raise HTTPException(404)
        payload = await body(request)
        with store.transaction() as state:
            actor = announcement_actor(request, state, write=True)
            items = store.collection(state, 'announcements')
            old = next((i for i in items if i['id'] == identifier), None)
            if payload.get('revision') != (revision(old) if old else None):
                raise HTTPException(409, '公告已更新，請重新載入後再操作')
            if request.method == 'DELETE':
                if not old:
                    raise HTTPException(404, '公告不存在')
                state['content']['announcements'] = [i for i in items if i['id'] != identifier]
                value = old
            else:
                value = payload.get('value')
                if not isinstance(value, dict) or not isinstance(value.get('text'), str) or not 1 <= len(value['text'].strip()) <= 200 or type(value.get('active')) is not bool or not isinstance(value.get('href', ''), str):
                    raise HTTPException(422, '公告須為 1–200 字，並選擇啟用狀態')
                href = value.get('href', '').strip()
                try:
                    parsed = urlsplit(href)
                    invalid_url = parsed.scheme not in {'', 'https', 'http'} or (parsed.scheme and not parsed.hostname)
                except ValueError:
                    invalid_url = True
                if len(href) > 500 or invalid_url:
                    raise HTTPException(422, '連結只接受網站相對路徑或 HTTP／HTTPS 網址')
                validate({'text': value['text'], 'href': href})
                value = {'id': identifier, 'text': value['text'].strip(), 'href': href, 'active': value['active'], 'updated_at': now()}
                if not old and len(items) >= 100:
                    raise HTTPException(422, '公告最多 100 則，請先刪除不需要的內容')
                state['content']['announcements'] = [value if i['id'] == identifier else i for i in items] if old else [value] + items
            state['history'].append({'version': secrets.token_hex(12), 'kind': 'announcements', 'id': identifier, 'value': copy.deepcopy(value), 'time': now()})
            audit(state, actor, '刪除公告' if request.method == 'DELETE' else '儲存公告',
                  'announcements', identifier, 'medresearch', before=old,
                  after=None if request.method == 'DELETE' else value)
        return {'value': value, 'revision': revision(value)}

    @app.put('/api/manage/content/{kind}/{identifier}')
    async def write(kind: str, identifier: str, request: Request):
        if kind not in KINDS or not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}', identifier):
            raise HTTPException(404)
        payload = await body(request)
        with store.transaction() as state:
            actor, _ = context(request, state, write=True)
            return save(state, actor, kind, identifier, payload)

    @app.get('/api/manage/history/{kind}/{identifier}')
    async def history(kind: str, identifier: str, request: Request):
        state = store.read()
        actor, _ = context(request, state)
        return {'items': [h for h in state['history'] if h['kind'] == kind and h['id'] == identifier and allowed(actor, kind, h['value'])]}

    @app.get('/api/manage/audit')
    async def logs(request: Request):
        state = store.read()
        actor, _ = context(request, state)
        items = []
        sources = {}
        for record in reversed(state['audit']):
            if not audit_visible(actor, record):
                continue
            item = {k: v for k, v in record.items() if k != 'changes'}
            item['change_count'] = len(record['changes']) if 'changes' in record else None
            kind, identifier = record['kind'], record['id']
            if not item.get('target_name') and kind in KINDS | {'announcements'}:
                if kind not in sources:
                    collection = store.collection(state, kind)
                    sources[kind] = ({v['id']: v for v in collection} if isinstance(collection, list)
                                     else {kind: collection})
                value = sources[kind].get(identifier)
                if value and allowed(actor, kind, value):
                    item['target_name'] = audit_name(value)
            if not item.get('target_name') and kind == 'files':
                file = state['files'].get(identifier, {})
                if file.get('unit') == record['unit']:
                    item['target_name'] = file.get('name', '')
            items.append(item)
            if len(items) == 500:
                break
        return {'items': items}

    def audit_visible(actor, record):
        if record['kind'] in {'news', 'files'}:
            return allowed(actor, 'news', {'owner_unit_id': record.get('unit')})
        if record['kind'] == 'supervised':
            return allowed(actor, 'supervised', {'id': record['id']})
        return actor['role'] in {'site_admin', 'system_admin'} or record.get('unit') in actor['units']

    @app.get('/api/manage/audit/{record_id}')
    async def audit_detail(record_id: str, request: Request):
        state = store.read()
        actor, _ = context(request, state)
        for record in reversed(state['audit']):
            if record.get('record_id') == record_id and audit_visible(actor, record):
                return {'changes': record.get('changes')}
        raise HTTPException(404, '找不到可查看的操作紀錄')

    @app.get('/data/{kind}.json')
    async def public_data(kind: str):
        if kind == 'biobank-navigation':
            return FileResponse(store.source / 'biobank-navigation.json', media_type='application/json',
                                headers={'Cache-Control': 'no-cache'})
        if kind == 'organization':
            chart = store.organization(store.read())
            chart['supervised'] = [item for item in chart['supervised']
                                   if item.get('status') == 'active' and visible(item, 'supervised')]
            return JSONResponse(chart, headers={'Cache-Control': 'no-cache'})
        if kind not in KINDS | {'media'} or kind in {'theme', 'supervised'}:
            raise HTTPException(404)
        state = store.read()
        value = store.collection(state, kind)
        if kind == 'people':
            value = ordered_people(value)
        if isinstance(value, list):
            value = [item for item in value if visible(item, kind)]
            if kind == 'people':
                unit_ids={u['id'] for u in store.collection(state,'units') if visible(u,'units') and u.get('status')=='active'}
                value=[p for p in value if p.get('unit_id') in unit_ids]
                for person in value:
                    if person.get('profile') and not person['profile'].get('enabled'):
                        person['profile']={'enabled':False}
            if kind == 'documents':
                value = [item for item in value if item.get('owner_unit_id') in active_units(state, store)]
            if kind == 'news':
                for item in value:
                    expires = item.get('expires_at', '')
                    if expires and expires[:10] < now()[:10] and item['status'] == 'published':
                        item['status'] = 'expired'
        def clean(item):
            if isinstance(item, dict):
                detail_keys = {'biobank_resource_details', 'biobank_research_details'}
                result = {k: clean(v) for k, v in item.items() if k not in detail_keys | {'created_by', 'updated_by', 'account_identity', 'profile_import_note', 'biobank_preview'}}
                if kind == 'units' and item.get('id') == 'biobank':
                    for key in detail_keys & item.keys():
                        result[key] = {page: clean(detail) for page, detail in item[key].items() if detail.get('published') is True}
                return result
            return [clean(x) for x in item] if isinstance(item, list) else item
        return JSONResponse(clean(value), headers={'Cache-Control': 'no-store'})

    @app.get('/api/internal/news')
    async def internal_news(request: Request):
        state = store.read()
        context(request, state, manager=False)
        return {'items': [i for i in store.collection(state, 'news') if i.get('status') in {'published', 'expired'} and i.get('visibility') in {'internal', 'both'}]}

    @app.post('/api/manage/files/{unit}')
    @app.post('/api/manage/files')
    async def upload(request: Request, unit: str = ''):
        state = store.read()
        actor, _ = context(request, state, write=True)
        if not unit and actor['role'] == 'unit_admin' and len(actor['units']) == 1:
            unit = actor['units'][0]
        if not allowed(actor, 'news', {'owner_unit_id': unit}) or unit not in news_owners(state, store):
            raise HTTPException(403)
        data = bytearray()
        async for chunk in request.stream():
            data.extend(chunk)
            if len(data) > UPLOAD_LIMIT_BYTES:
                raise HTTPException(413, f'檔案上限為 {UPLOAD_LIMIT_MB} MB')
        mime = request.headers.get('content-type', '')
        signatures = {'image/png': (b'\x89PNG\r\n\x1a\n', '.png'), 'image/jpeg': (b'\xff\xd8\xff', '.jpg'), 'application/pdf': (b'%PDF-', '.pdf')}
        if mime not in signatures or not data.startswith(signatures[mime][0]):
            raise HTTPException(422, '只接受 PNG、JPEG 或 PDF，且內容須與格式一致')
        identifier = secrets.token_hex(16) + signatures[mime][1]
        filename = unquote(request.headers.get('x-file-name', ''), errors='replace').replace('\\', '/').rsplit('/', 1)[-1]
        filename = ''.join(c for c in filename if ord(c) >= 32 and ord(c) != 127)[:255] or identifier
        with store.transaction() as state:
            actor, _ = context(request, state, write=True)
            if not allowed(actor, 'news', {'owner_unit_id': unit}):
                raise HTTPException(403)
            store.directory.mkdir(parents=True, exist_ok=True)
            (store.directory / identifier).write_bytes(data)
            state['files'][identifier] = {'unit': unit, 'mime': mime, 'name': filename, 'size': len(data), 'uploaded_at': now()}
            audit(state, actor, '上傳檔案', 'files', identifier, unit, after=state['files'][identifier])
        return {'url': f'media/{identifier}', 'size': len(data)}

    @app.get('/api/manage/files')
    async def file_library(request: Request, unit: str = '', include_imported: bool = True):
        state = store.read()
        actor, _ = context(request, state)
        if unit and not allowed(actor, 'news', {'owner_unit_id': unit}):
            raise HTTPException(403)
        # Recover readable names for older uploads from content the actor may manage.
        names = {}
        for item in store.collection(state, 'news'):
            if allowed(actor, 'news', item):
                for attachment in item.get('attachments', []):
                    if isinstance(attachment, dict) and isinstance(attachment.get('name'), str) and isinstance(attachment.get('href'), str):
                        names[attachment['href'].lstrip('/')] = attachment['name']
        items = []
        def usages(url):
            return [use for use in file_usages(state, store, url)
                    if allowed(actor, use['kind'], {'id': use['id'], 'owner_unit_id': use['unit'], 'unit_id': use['unit']})]
        for identifier, metadata in state['files'].items():
            if unit and metadata['unit'] != unit:
                continue
            if not allowed(actor, 'news', {'owner_unit_id': metadata['unit']}):
                continue
            path = store.directory / identifier
            if not path.is_file():
                continue
            url = f'media/{identifier}'
            items.append({'id': identifier, 'url': url, 'unit': metadata['unit'], 'mime': metadata['mime'],
                          'source': 'uploaded',
                          'name': metadata.get('name') or names.get(url) or identifier,
                          'size': metadata.get('size', path.stat().st_size), 'uploaded_at': metadata.get('uploaded_at', ''),
                          'usages': usages(url)})
        if include_imported:
            for item in imported_files(store):
                if unit and item['unit'] != unit:
                    continue
                if not allowed(actor, 'documents', {'owner_unit_id': item['unit']}):
                    continue
                items.append({**item, 'usages': usages(item['url'])})
        return JSONResponse({'items': sorted(items, key=lambda item: item['uploaded_at'], reverse=True)}, headers={'Cache-Control': 'no-store'})

    @app.get('/api/internal/documents')
    async def internal_documents(request: Request):
        state = store.read()
        context(request, state, manager=False)
        return JSONResponse({'items': [i for i in store.collection(state, 'documents')
                                      if i.get('status') == 'published' and i.get('visibility') == 'internal'
                                      and i.get('owner_unit_id') in active_units(state, store)]}, headers={'Cache-Control': 'no-store'})

    @app.get('/media/{identifier}')
    async def download(identifier: str, request: Request, inline: bool = False):
        state = store.read()
        metadata = state['files'].get(identifier)
        if not metadata:
            raise HTTPException(404)
        ref = f'media/{identifier}'
        public_units={u['id'] for u in store.collection(state,'units') if visible(u,'units') and u.get('status')=='active'}
        public = any((item.get('file', {}).get('href') == ref if kind == 'documents' else ref in json.dumps(item, ensure_ascii=False)) and visible(item, kind)
                     and (kind != 'people' or item.get('unit_id') in public_units and (item.get('profile',{}).get('photo_href')!=ref or item.get('profile',{}).get('enabled')))
                     and (kind != 'documents' or item.get('owner_unit_id') in active_units(state, store))
                     for kind in ('news', 'units', 'people', 'pages', 'documents') for item in store.collection(state, kind))
        if not public:
            actor, _ = context(request, state, manager=False)
            internal = any(ref in json.dumps(i) and i.get('status') in {'published', 'expired'} and i.get('visibility') in {'internal', 'both'}
                           and (kind != 'documents' or i.get('owner_unit_id') in active_units(state, store))
                           for kind in ('news', 'documents') for i in store.collection(state, kind))
            if not internal and not allowed(actor, 'news', {'owner_unit_id': metadata['unit']}):
                raise HTTPException(403)
        # Browser PDF viewers cannot run inside a CSP sandbox. Inline responses are
        # limited to the upload endpoint's PDF/image MIME allowlist, never HTML.
        inline = inline and metadata['mime'] in {'application/pdf', 'image/png', 'image/jpeg'}
        policy = "default-src 'none'; frame-ancestors 'self'" if inline else "sandbox; default-src 'none'"
        return FileResponse(store.directory / identifier, media_type=metadata['mime'], filename=metadata.get('name') or identifier,
                            content_disposition_type='inline' if inline else 'attachment',
                            headers={'Cache-Control': 'no-store', 'Content-Security-Policy': policy})

    @app.get('/theme.css')
    async def theme():
        value = store.collection(store.read(), 'theme')
        return Response(f":root{{--green-700:{value['accent']};--green-800:{value['accent']};}} .container{{max-width:{value['width']}px;}}", media_type='text/css', headers={'Cache-Control': 'no-store'})

    from .analytics import install as install_analytics
    runtime.analytics = install_analytics(app, runtime, store, context)
    from .personnel import install as install_personnel
    install_personnel(app, runtime, store, context, body)
    from .member_profiles import install as install_member_profiles
    install_member_profiles(app, runtime, store, context, body)
