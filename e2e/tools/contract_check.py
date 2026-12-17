import re, sys, os, json
root = sys.argv[1]
app = open(f'{root}/apps/api/src/app.ts').read()
imports = dict(re.findall(r"import (\w+) from './routes/([\w.]+)'", app))
mounts = re.findall(r"app\.use\('(/api/v1/[\w-]+)', (\w+)\)", app)
server = []
for prefix, var in mounts:
    src = open(f"{root}/apps/api/src/routes/{imports[var]}.ts").read()
    for m, p in re.findall(r"router\.(get|post|put|patch|delete)\(\s*['`]([^'`]+)['`]", src):
        server.append((m.upper(), (prefix + ('' if p == '/' else p)).replace('/api/v1', '')))
def rx(path):
    return re.compile('^' + re.sub(r':\w+', '[^/]+', path) + '$')
srv = [(m, p, rx(p)) for m, p in server]
client = []
files = [f'{root}/apps/web/src/lib/api.ts'] + [os.path.join(d, f) for d, _, fs in os.walk(f'{root}/apps/web/src/app') for f in fs if f.endswith('.tsx')]
for f in files:
    s = open(f).read()
    for m, p in re.findall(r"\bapi\.(get|post|put|patch|delete)\(\s*[`']([^`']+)[`']", s):
        p = re.sub(r'\$\{[^}]+\}', 'X', p).split('?')[0]
        client.append((m.upper(), p, os.path.relpath(f, root)))
seen = set(); missing = []; wrongmethod = []
for m, p, f in client:
    if (m, p) in seen: continue
    seen.add((m, p))
    hits = [sm for sm, sp, r in srv if r.match(p)]
    # a literal segment matched only by a param route (e.g. /payslips/me vs /payslips/:id) is suspicious
    literal = [sm for sm, sp, r in srv if r.match(p) and ':' not in sp]
    if m in hits:
        exact = any(sm == m and r.match(p) for sm, sp, r in srv)
        caught = [sp for sm, sp, r in srv if sm == m and r.match(p)]
        if 'X' not in p and all(':' in c for c in caught) and p.split('/')[-1] not in ('',):
            missing.append((m, p, f, 'only matches param route ' + caught[0]))
        continue
    if hits: wrongmethod.append((m, p, f, 'server has ' + '/'.join(sorted(set(hits)))))
    else: missing.append((m, p, f, 'no route'))
print(f'client calls: {len(seen)}  server routes: {len(server)}')
print(f'BROKEN: {len(missing)+len(wrongmethod)}')
for row in missing + wrongmethod: print('  ', *row)
