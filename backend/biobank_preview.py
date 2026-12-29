"""Content overrides for the isolated biobank UI preview."""

import json
from datetime import date

from fastapi import HTTPException


def validate_overrides(value):
    if value is None:
        return
    if not isinstance(value, dict) or value.keys() - {'statisticsDate', 'registrations', 'specimens', 'faq'}:
        raise HTTPException(422, '生物資料庫預覽欄位格式不正確')
    if 'statisticsDate' in value:
        stamp = value['statisticsDate']
        try:
            if not isinstance(stamp, str) or date.fromisoformat(stamp).isoformat() != stamp:
                raise ValueError()
        except ValueError:
            raise HTTPException(422, '統計截止日期格式不正確') from None
    for field in ('registrations', 'specimens'):
        if field in value and (type(value[field]) is not int or not 0 <= value[field] <= 999_999_999):
            raise HTTPException(422, '統計數量須為 0 至 999,999,999 的整數')
    if 'faq' in value:
        items = value['faq']
        if not isinstance(items, list) or len(items) > 30:
            raise HTTPException(422, '常見問題最多 30 筆')
        for item in items:
            if (not isinstance(item, list) or len(item) != 2 or
                    any(not isinstance(text, str) or not text.strip() or len(text) > limit
                        for text, limit in zip(item, (160, 1200)))):
                raise HTTPException(422, '常見問題須填寫題目與答案，分別限 160 及 1200 字')


def preview_content(source, unit):
    model = json.loads((source / 'biobank-demo.json').read_text(encoding='utf-8-sig'))
    model['navigation'] = json.loads((source / 'biobank-navigation.json').read_text(encoding='utf-8-sig'))
    seeds = json.loads((source / 'units.json').read_text(encoding='utf-8-sig'))
    original = next(item for item in seeds if item['id'] == 'biobank')
    for field, target in (('full_description', 'intro'), ('purpose', 'purpose')):
        if unit[field] != original[field]:
            model[target] = unit[field]
    if unit['full_description'] != original['full_description']:
        model['aboutIntroduction'] = [unit['full_description']]
    if unit['goals'] != original['goals']:
        model['goals'] = [[goal, ''] for goal in unit['goals']]
    for field in ('phone', 'email', 'address'):
        value = unit.get('contact', {}).get(field, '')
        if value and value != original['contact'][field]:
            model['contact'][field] = value
            if field == 'address':
                model['contact']['location'] = value
            if field == 'phone':
                model['contact']['extension'] = ''
    overrides = unit.get('biobank_preview') or {}
    for field in ('statisticsDate', 'faq'):
        if field in overrides:
            model[field] = overrides[field]
    for field in ('registrations', 'specimens'):
        if field in overrides:
            model['resources'][field] = overrides[field]
    model['resourceDetails'] = {
        'resources': {
            'published': False, 'intro': '本庫依參與者同意內容蒐集及保存生物檢體與生物資料，提供研究人員申請運用。',
            'groups': [{key: group[key] for key in ('label', 'items')} for group in model['resources']['groups']],
            'data': model['resources']['data'],
        },
        'recruitment': {
            'published': False, 'intro': '本庫透過科部及研究計畫進行收案，以下呈現歷年各類收案來源之累計登錄人次。',
            'groups': [group['items'] for group in model['recruitment']],
        },
        **unit.get('biobank_resource_details', {}),
    }
    docs = model['forms']
    fee = model['fees']
    use = model['utilization']
    model['researchDetails'] = {
        'application': {
            **model['researchCopy']['application'], 'published': False, 'eligibility': model['eligibility'],
            'normal': model['reviews'][0][2][:-1], 'platform': model['reviews'][1][2][:-1],
            'approved': ['審查通過', '核發審查結果證明'], 'release': model['release'][:3], 'receipt': model['release'][-1],
        },
        'forms': {
            **model['researchCopy']['forms'], 'published': False, 'newDocs': [row[2] for row in docs[:3]],
            'amendDocs': [docs[0][2]], 'withdrawDocs': [], 'completionDocs': [], 'periods': model['reviewPeriods'],
            'responses': model['responsePeriods'], 'amendments': model['amendments'],
        },
        'fees': {
            **model['researchCopy']['fees'], 'published': False, 'review': fee['review'], 'specimens': fee['specimens'],
            'data': fee['data'], 'notes': fee['notes'], 'payment': [['銀行匯款', '請向本庫確認繳費資訊。'], ['現金繳納', fee['cash']]],
            'feeDocs': [],
        },
        'consent': {
            **model['remainingCopy']['consent'], 'published': False, 'participate': model['participate'],
            'process': model['withdrawal'], 'exceptions': model['exceptions'], 'consentDocs': ['biobank-consent'],
        },
        'utilization': {
            'published': False, 'specimenCases': use['specimenCases'], 'specimenShare': use['specimenShare'],
            'dataCases': use['dataCases'], 'dataShare': use['dataShare'],
        },
        'projects': {
            'published': False, 'annual': [[str(year), *counts] for year, *counts in use['annual']],
            'records': [[str(row['year']), row['type'], row['title']] for row in model['projectRecords']],
            'publications': [[str(row['year']), row['title'], row['journal'], row.get('project', ''), row.get('investigator', ''), row.get('url', '')]
                             for row in model['publications']],
        },
        'benefits': {
            **model['remainingCopy']['benefits'], 'published': False,
            'records': [[str(row['year']), row['reference'], row['received'], row['organization'], row['donated'], row['completed']]
                        for row in model['benefits']], 'benefitDocs': ['biobank-benefit-sharing'],
        },
        'contact': {**model['remainingCopy']['contact'], 'published': False},
        **unit.get('biobank_research_details', {}),
    }
    return model
