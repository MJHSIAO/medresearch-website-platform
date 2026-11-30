"""Capture business-field changes at the time of a management write."""
import copy

_OMIT = {'id', 'updated_at', 'updated_by', 'created_by', 'uploaded_at',
         'account_identity', 'profile_import_note', 'sections_version',
         'password', 'token', 'secret', 'csrf', 'api_key', 'access_token', 'refresh_token'}


def audit_name(value):
    for key in ('name', 'title', 'text', 'citation'):
        label = (value or {}).get(key)
        if isinstance(label, str) and label.strip():
            return label.strip()[:200]
    return ''


def _clean(value):
    if isinstance(value, dict):
        return {k: _clean(v) for k, v in value.items() if k.casefold() not in _OMIT}
    if isinstance(value, list):
        return [_clean(v) for v in value]
    return copy.deepcopy(value)


def audit_changes(before, after):
    changes = []

    def compare(old, new, path):
        if type(old) is type(new) and old == new:
            return
        if isinstance(old, dict) and isinstance(new, dict):
            for key in dict.fromkeys([*old, *new]):
                compare(old.get(key), new.get(key), [*path, key])
            return
        # A newly added or removed structured field still has useful named leaves.
        if old is None and isinstance(new, dict):
            compare({}, new, path)
        elif new is None and isinstance(old, dict):
            compare(old, {}, path)
        else:
            changes.append({'path': path, 'before': old, 'after': new})

    compare(_clean(before or {}), _clean(after or {}), [])
    return changes
