import sys, json, urllib.request
base, tenant = sys.argv[1], sys.argv[2]
spec = json.load(urllib.request.urlopen(base + '/openapi.json'))
comps = spec['components']['schemas']
def sample(s, name=''):
    if '$ref' in s: return sample(comps[s['$ref'].split('/')[-1]])
    if 'allOf' in s: return sample(s['allOf'][0])
    if 'anyOf' in s: return sample(s['anyOf'][0])
    if 'enum' in s: return s['enum'][0]
    t = s.get('type')
    if t == 'object' or 'properties' in s:
        p = s.get('properties', {}); req = s.get('required', list(p))
        return {k: sample(v, k) for k, v in p.items() if k in req}
    if t == 'array': return [sample(s.get('items', {'type': 'string'}))]
    if t == 'integer': return max(1, s.get('minimum', 1))
    if t == 'number': return 1.0
    if t == 'boolean': return False
    return tenant if 'tenant' in name else 'How many employees are active?'
from urllib.parse import urlencode
for path, ops in spec['paths'].items():
    for method, op in ops.items():
        if method != 'post': continue
        rb = op.get('requestBody', {}).get('content', {}).get('application/json', {}).get('schema')
        body = json.dumps(sample(rb)).encode() if rb else None
        q = {p['name']: (tenant if 'tenant' in p['name'] else 'How many employees?') for p in op.get('parameters', []) if p.get('required')}
        req = urllib.request.Request(base + path + ('?' + urlencode(q) if q else ''), data=body or b'', method='POST', headers={'Content-Type': 'application/json'})
        try:
            r = urllib.request.urlopen(req); code, txt = r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            code, txt = e.code, e.read().decode()
        print(f"{code} POST {path}  {txt[:120]}")
