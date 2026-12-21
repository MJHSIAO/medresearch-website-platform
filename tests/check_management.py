"""Offline end-to-end tests against the actual API, with isolated runtime storage."""
from dataclasses import replace
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import quote
from fastapi.testclient import TestClient
from tests.check_backend import app, settings, sessions, signed_session_cookie
from backend.main import store


def main():
    config = replace(settings, admin_identity_claim='employee_id', system_admin_ids=('TEST_ROOT',))
    with TemporaryDirectory() as directory, patch.object(store, 'directory', Path(directory)), patch('backend.main.settings', config):
        def client(identity):
            c = TestClient(app, follow_redirects=False)
            sid = sessions.create({'name': identity}, {'sub': identity, 'employee_id': identity})
            c.cookies.set('medresearch_session', signed_session_cookie(sid))
            return c
        root = client('TEST_ROOT')
        token = root.get('/api/manage').json()['csrf']
        root.headers['x-csrf-token'] = token
        def grant(identity, role, units, active=True):
            entries = root.get('/api/manage/grants').json()['items']
            old = next((i for i in entries if i['identity'] == identity), {})
            return root.put('/api/manage/grants', json={'identity': identity, 'role': role, 'units': units, 'active': active, 'revision': old.get('revision')})
        assert grant('UNIT_A', 'unit_admin', ['ai-center']).status_code == 200
        assert grant('DEPT', 'site_admin', []).status_code == 200
        a, dept, ordinary = client('UNIT_A'), client('DEPT'), client('ORDINARY')
        for c in (a, dept):
            c.headers['x-csrf-token'] = c.get('/api/manage').json()['csrf']
            assert c.get('/admin').status_code == 200
        assert ordinary.get('/admin').status_code == 403
        assert ordinary.get('/api/manage').status_code == 403
        assert a.get('/api/manage/grants').status_code == 403
        supervised_route = '/api/manage/content/supervised'
        assert 'supervised' not in a.get('/api/manage').json()['kinds']
        assert a.get(supervised_route).json()['items'] == []
        assert ordinary.get(supervised_route).status_code == 403
        choices = root.get('/api/manage').json()['supervised_units']
        assert len(choices) == 7
        assert len(dept.get(supervised_route).json()['items']) == 7
        first, second = [item['value']['id'] for item in root.get(supervised_route).json()['items'][:2]]
        def supervised_grant(c, scope):
            old = next(item for item in c.get('/api/manage/grants').json()['items'] if item['identity'] == 'UNIT_A')
            return c.put('/api/manage/grants', json={'identity': 'UNIT_A', 'role': 'unit_admin',
                         'units': ['ai-center'], 'active': True, 'supervised_units': scope, 'revision': old['revision']})
        assert supervised_grant(dept, [first]).status_code == 403
        assert supervised_grant(root, ['unknown']).status_code == 422
        assert supervised_grant(root, [first]).status_code == 200
        scope = a.get('/api/manage').json()
        assert 'supervised' in scope['kinds'] and [item['id'] for item in scope['supervised_units']] == [first]
        items = a.get(supervised_route).json()['items']
        assert [item['value']['id'] for item in items] == [first]
        entry = items[0]
        edits = {'summary': '督導授權同步測試', 'introduction': '單位介紹測試', 'responsibilities': ['工作項目'],
                 'members': [{'name': '示意委員甲', 'role': '示意召集人', 'bio': '示意內容', 'href': ''}],
                 'supplementary': [{'title': '示意章程', 'text': '示意內容'}],
                 'resource_links': [{'label': '示意資料', 'href': 'https://example.test/guide'}]}
        payload = {'value': edits, 'revision': entry['revision']}
        assert a.put(f'{supervised_route}/{second}', json=payload).status_code == 403
        missing_csrf = {'x-csrf-token': ''}
        assert a.put(f'{supervised_route}/{first}', json=payload, headers=missing_csrf).status_code == 403
        assert a.put(f'{supervised_route}/{first}', json={**payload, 'value': {**edits, 'visibility': 'internal'}}).status_code == 422
        assert a.put(f'{supervised_route}/{first}', json={**payload, 'value': {**edits, 'responsibilities': ['<script>']}}).status_code == 422
        for invalid in (
            {'members': [{'name': '', 'role': '委員'}]},
            {'members': [{'name': '示意委員', 'href': 'javascript:alert(1)'}]},
            {'members': [{'name': '示意委員', 'private_email': 'example@example.test'}]},
            {'resource_links': [{'label': '錯誤連結', 'href': 'https://user:pass@example.test/'}]},
            {'resource_links': [{'label': '錯誤連結', 'href': '../admin'}]},
        ):
            assert a.put(f'{supervised_route}/{first}', json={**payload, 'value': {**edits, **invalid}}).status_code == 422
        assert a.put(f'{supervised_route}/{first}', json=payload).status_code == 200
        assert a.put(f'{supervised_route}/{first}', json=payload).status_code == 409
        chart = TestClient(app).get('/data/organization.json').json()
        public_item = next(item for item in chart['supervised'] if item['id'] == first)
        assert all(public_item[key] == val for key, val in edits.items())
        assert public_item['rect'] == entry['value']['rect'] and public_item['source_url'] == entry['value']['source_url']
        assert 'supervised_units' not in public_item
        latest = a.get(supervised_route).json()['items'][0]
        legacy_value = {key: edits[key] for key in ('summary', 'introduction', 'responsibilities')}
        saved = a.put(f'{supervised_route}/{first}', json={'value': legacy_value, 'revision': latest['revision']})
        assert saved.status_code == 200 and saved.json()['value']['members'] == edits['members']
        cleared = a.put(f'{supervised_route}/{first}', json={'value': {**legacy_value, 'members': []},
                                                           'revision': saved.json()['revision']})
        assert cleared.status_code == 200 and cleared.json()['value']['members'] == []
        assert TestClient(app).get('/data/supervised.json').status_code == 404
        chart['supervised'] += [
            {**public_item, 'id': 'internal-probe', 'visibility': 'internal'},
            {**public_item, 'id': 'draft-probe', 'status': 'draft'},
        ]
        with patch.object(store, 'organization', return_value=chart):
            published_ids = [item['id'] for item in TestClient(app).get('/data/organization.json').json()['supervised']]
            assert 'internal-probe' not in published_ids and 'draft-probe' not in published_ids
        assert a.get(f'/api/manage/history/supervised/{first}').json()['items']
        assert any(row['kind'] == 'supervised' and row['id'] == first for row in a.get('/api/manage/audit').json()['items'])
        route = '/api/manage/content/news/supervised-test'
        upload = a.post('/api/manage/files/' + first, content=b'%PDF-1.4 test', headers={'content-type':'application/pdf'})
        assert upload.status_code == 200, upload.text
        news = {'unit': first, 'value': {'title': 'Supervised news', 'content': ['Test'],
                'visibility': 'public', 'status': 'published',
                'attachments': [{'name': 'Test PDF', 'href': upload.json()['url']}]}}
        assert a.put(route, json={**news, 'unit': second}).status_code == 403
        assert a.put('/api/manage/content/documents/not-allowed', json=news).status_code == 403
        assert a.put(route, json={**news, 'unit': 'ai-center'}).status_code == 403
        result = a.put(route, json=news)
        assert result.status_code == 200, result.text
        assert result.json()['value']['owner_unit_id'] == first
        assert 'supervised-test' in TestClient(app).get('/data/news.json').text
        assert any(row['id'] == 'supervised-test' for row in a.get('/api/manage/audit').json()['items'])
        assert supervised_grant(root, []).status_code == 200
        assert a.put(route, json=result.json()).status_code == 403
        assert a.get('/api/manage/files?unit=' + first).status_code == 403
        assert 'supervised-test' not in a.get('/api/manage/content/news').text
        assert a.get(supervised_route).json()['items'] == []
        assert a.get(f'/api/manage/history/supervised/{first}').json()['items'] == []
        assert a.put(f'{supervised_route}/{first}', json=payload).status_code == 403
        assert dept.put('/api/manage/grants', json={'identity':'ESCALATE','role':'system_admin','units':[],'active':True}).status_code == 403
        assert a.get('/api/manage/content/site').json()['items'] == []
        own = a.get('/api/manage/content/units').json()['items']
        assert len(own) == 1 and own[0]['value']['id'] == 'ai-center'
        malformed = {'value': {**own[0]['value'], 'services': 'invalid'}, 'revision': own[0]['revision']}
        assert a.put('/api/manage/content/units/ai-center', json=malformed).status_code == 422
        structure = {'value': {**own[0]['value'], 'name': 'unauthorized rename'}, 'revision': own[0]['revision']}
        assert a.put('/api/manage/content/units/ai-center', json=structure).status_code == 403
        changed = {'value': {**own[0]['value'], 'full_description': 'Verified unit content'}, 'revision': own[0]['revision']}
        assert a.put('/api/manage/content/units/ai-center', json=changed).status_code == 200
        assert 'Verified unit content' in TestClient(app).get('/data/units.json').text
        foreign = next(i for i in root.get('/api/manage/content/units').json()['items'] if i['value']['id'] == 'core-laboratory')
        assert a.put('/api/manage/content/units/core-laboratory', json=foreign).status_code == 403
        payload = {'value':{'title':'API regression','content':['Public body'],'visibility':'public','status':'draft','attachments':[]},'unit':'ai-center','revision':None}
        assert a.put('/api/manage/content/news/test-news', json={**payload,'unit':'core-laboratory'}).status_code == 403
        saved = a.put('/api/manage/content/news/test-news', json=payload)
        assert saved.status_code == 200, saved.text
        item = saved.json()
        assert item['value']['owner_unit_id'] == 'ai-center'
        assert 'test-news' not in root.get('/data/news.json').text
        item['value']['status'] = 'published'
        published = a.put('/api/manage/content/news/test-news', json=item)
        assert published.status_code == 200, published.text
        assert 'test-news' in ordinary.get('/data/news.json').text
        assert a.put('/api/manage/content/news/test-news', json=item).status_code == 409
        item = published.json()
        item['value']['visibility'] = 'internal'
        private = a.put('/api/manage/content/news/test-news', json=item).json()
        assert 'test-news' not in TestClient(app).get('/data/news.json').text
        assert 'test-news' in ordinary.get('/api/internal/news').text
        assert TestClient(app).get('/api/internal/news').status_code == 401
        bad = dict(private, value={**private['value'], 'cover_image':'javascript:alert(1)'})
        assert a.put('/api/manage/content/news/test-news', json=bad).status_code == 422
        a.headers['x-csrf-token'] = 'forged'
        assert a.put('/api/manage/content/news/test-news', json=private).status_code == 403
        a.headers['x-csrf-token'] = a.get('/api/manage').json()['csrf']
        assert a.put('/api/manage/content/news/test-news', json=private, headers={'origin':'https://evil.test'}).status_code == 403
        versions = a.get('/api/manage/history/news/test-news').json()['items']
        original = next(h['value'] for h in versions if h['value']['status'] == 'draft')
        assert a.put('/api/manage/content/news/test-news', json={'value':original,'revision':private['revision']}).status_code == 200
        assert a.post('/api/manage/files/ai-center', content=b'bad', headers={'content-type':'image/png'}).status_code == 422
        upload = a.post('/api/manage/files/ai-center', content=b'%PDF-1.4\n test', headers={'content-type':'application/pdf', 'x-file-name':quote('測試附件.pdf')})
        assert upload.status_code == 200, upload.text
        url = '/'+upload.json()['url']
        assert TestClient(app).get(url).status_code == 401
        assert a.get(url).status_code == 200
        assert ordinary.get(url).status_code == 403
        assert TestClient(app).get('/api/manage/files').status_code == 401
        assert ordinary.get('/api/manage/files').status_code == 403
        library = a.get('/api/manage/files').json()['items']
        assert len(library) == 1 and library[0]['name'] == '測試附件.pdf'
        assert library[0]['size'] == len(b'%PDF-1.4\n test')
        assert quote('測試附件.pdf') in a.get(url).headers['content-disposition']
        foreign_upload = root.post('/api/manage/files/core-laboratory', content=b'%PDF-1.4\n other', headers={'content-type':'application/pdf'})
        assert foreign_upload.status_code == 200
        assert len(root.get('/api/manage/files').json()['items']) == 12
        assert len(dept.get('/api/manage/files').json()['items']) == 12
        assert len(root.get('/api/manage/files?include_imported=false').json()['items']) == 3
        assert len(a.get('/api/manage/files').json()['items']) == 1
        assert a.get('/' + foreign_upload.json()['url']).status_code == 403
        current = next(i for i in a.get('/api/manage/content/news').json()['items'] if i['value']['id'] == 'test-news')
        current['value'].update(status='published', visibility='public', attachments=[{'name':'Document','href':url.lstrip('/')}])
        file_news=a.put('/api/manage/content/news/test-news',json=current)
        assert file_news.status_code == 200, file_news.text
        assert TestClient(app).get(url).status_code == 200
        # Old metadata is readable without a migration; recover its attachment name.
        with store.transaction() as state:
            metadata = state['files'][url.rsplit('/', 1)[-1]]
            for key in ('name', 'size', 'uploaded_at'):
                metadata.pop(key, None)
        recovered_file = next(i for i in a.get('/api/manage/files').json()['items'] if '/' + i['url'] == url)
        assert recovered_file['name'] == 'Document' and recovered_file['size'] > 0
        archived=file_news.json();archived['value']['status']='archived'
        assert a.put('/api/manage/content/news/test-news',json=archived).status_code == 200
        assert TestClient(app).get(url).status_code == 401
        assert grant('UNIT_A','unit_admin',['ai-center'],False).status_code == 200
        assert a.get('/api/manage').status_code == 403
        assert a.get('/api/manage/files').status_code == 403
        assert a.get(url).status_code == 403
        assert a.get('/api/me').json()['user']['role'] == 'internal_user'
        # Import preserves the old URL ID, persists on disk and never overwrites on retry.
        legacy_id = 'demo-news-1234567890000'
        legacy_payload = {'value': {'title': 'Legacy recovery fixture', 'summary': 'Recovered body',
                                   'content': ['Original paragraph'], 'status': 'draft', 'visibility': 'public',
                                   'published_at': '2026-10-01T09:00:00+08:00', 'attachments': []},
                          'unit': 'ai-center', 'revision': None}
        assert a.put(f'/api/manage/content/news/{legacy_id}', json=legacy_payload).status_code == 403
        imported = root.put(f'/api/manage/content/news/{legacy_id}', json=legacy_payload)
        assert imported.status_code == 200, imported.text
        from backend.store import Store
        fresh_store = Store(directory, store.source)
        recovered = next(i for i in fresh_store.collection(fresh_store.read(), 'news') if i['id'] == legacy_id)
        assert recovered['content'] == ['Original paragraph'] and recovered['status'] == 'draft'
        assert recovered['published_at'] == '2026-10-01T09:00:00+08:00'
        assert legacy_id not in TestClient(app).get('/data/news.json').text
        assert root.put(f'/api/manage/content/news/{legacy_id}', json=legacy_payload).status_code == 409
        publish = imported.json(); publish['value']['status'] = 'published'
        assert root.put(f'/api/manage/content/news/{legacy_id}', json=publish).status_code == 200
        assert legacy_id in TestClient(app).get('/data/news.json').text
        assert any(i['value']['id'] == legacy_id for i in dept.get('/api/manage/content/news').json()['items'])
        # News form can append a new upload to older attachment metadata without losing it.
        legacy_attachment = root.put('/api/manage/content/news/attachment-shape-fixture', json={
            'value': {'title': 'Attachment compatibility', 'summary': 'Fixture', 'content': ['Body'],
                      'visibility': 'public', 'status': 'draft', 'published_at': '2026-10-15T09:31:45+08:00',
                      'gallery': [{'src': 'assets/images/news/research-integrity-66-statistics.png', 'alt': 'Existing image'}],
                      'attachments': [{'name': 'Original attachment', 'href': 'assets/original.pdf', 'legacy_note': 'preserve'}]},
            'unit': 'ai-center', 'revision': None})
        assert legacy_attachment.status_code == 200, legacy_attachment.text
        updated = legacy_attachment.json()
        updated['value']['attachments'].append({'name': 'New attachment', 'href': url.lstrip('/'), 'type': 'PDF', 'mime': 'application/pdf', 'size': '1 KB'})
        updated['value']['status'] = 'published'
        result = root.put('/api/manage/content/news/attachment-shape-fixture', json=updated)
        assert result.status_code == 200, result.text
        assert result.json()['value']['published_at'] == '2026-10-15T09:31:45+08:00'
        assert result.json()['value']['attachments'][0]['legacy_note'] == 'preserve'
        assert len(result.json()['value']['gallery']) == 1
        assert 'attachment-shape-fixture' in TestClient(app).get('/data/news.json').text
        assert Path(directory,'state.json').exists()
        # Runtime reload preserves grants and content, and bootstrap account cannot be removed.
        from backend.store import Store
        persisted=Store(directory,store.source).read()
        assert persisted['grants']['UNIT_A']['active'] is False
        assert persisted['history'] and persisted['audit']
        assert grant('TEST_ROOT','unit_admin',['ai-center']).status_code == 409
        assert grant('LAST_ADMIN','system_admin',[]).status_code == 200
        last=client('LAST_ADMIN');last.headers['x-csrf-token']=last.get('/api/manage').json()['csrf']
        with patch('backend.main.settings',replace(config,system_admin_ids=())):
            entry=next(i for i in last.get('/api/manage/grants').json()['items'] if i['identity']=='LAST_ADMIN')
            assert last.put('/api/manage/grants',json={**entry,'active':False}).status_code==409
        assert TestClient(app).get('/var/state.json').status_code == 404
        assert TestClient(app).get('/data/../var/state.json').status_code == 404
        assert TestClient(app).get('/data/theme.json').status_code == 404
        print('PASS management: role hierarchy, unit scope, persistence, CSRF/origin, conflicts, history, public filtering, uploads, revocation, last-admin protection')


if __name__ == '__main__':
    main()
