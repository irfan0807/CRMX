// Stand-ins for a customer's SAP SuccessFactors and Salesforce, built from the synthetic
// company files. They answer the way the real APIs are documented to:
//
//   SAP SuccessFactors OData v2: GET {base}/odata/v2/User, HTTP Basic "user@companyId",
//     JSON under d.results, more pages through d.__next, dates as "/Date(ms)/", status 't'/'f',
//     manager expanded as { userId }.
//   Salesforce REST: POST {base}/services/oauth2/token (client credentials, form encoded),
//     then GET {base}/services/data/v60.0/query?q=SOQL with a Bearer token, answering
//     { totalSize, done, records, nextRecordsUrl }.
//
// Each company is served under its own prefix: /sf/<company>/... and /sfdc/<company>/...
// The test changes the data between syncs through /control/<company>.
//
// Usage: MOCK_SF_SECRET=... MOCK_SFDC_SECRET=... node simulation/lib/hr-systems-mock.mjs <port>
import http from 'http';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2] || 8100);
// The logins the stand-ins accept. The test starts this server with fresh random values.
const MOCK_LOGINS = {
  sf: { companyId: process.env.MOCK_SF_COMPANY || 'SUPERMOLOGYP', username: process.env.MOCK_SF_USER || 'crmx_api', password: process.env.MOCK_SF_SECRET },
  sfdc: { clientId: process.env.MOCK_SFDC_CLIENT || 'kairos.connected.app', clientSecret: process.env.MOCK_SFDC_SECRET },
};
if (!MOCK_LOGINS.sf.password || !MOCK_LOGINS.sfdc.clientSecret) throw new Error('Set MOCK_SF_SECRET and MOCK_SFDC_SECRET');

const companies = {};
function load(name) {
  if (companies[name]) return companies[name];
  const data = JSON.parse(readFileSync(join(HERE, '..', 'data', `${name}.json`), 'utf8'));
  const deptName = Object.fromEntries(data.departments.map((d) => [d.code, d.name]));
  const people = data.employees.map((e, i) => ({
    ...e,
    sfUserId: String(100100 + i),
    sfdcId: `005${name === 'kairos' ? 'Kr' : 'Sp'}${String(i).padStart(10, '0')}AAA`.slice(0, 18),
    deptName: deptName[e.deptCode],
    active: true,
  }));
  const byKey = Object.fromEntries(people.map((p) => [p.key, p]));
  companies[name] = { people, byKey };
  return companies[name];
}

const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
};
const readBody = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => r(b)); });
const sapDate = (iso) => (iso ? `/Date(${Date.parse(`${iso}T00:00:00Z`)})/` : null);
const tokens = new Map();
let calls = { sf: 0, sfdc: 0 };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const parts = url.pathname.split('/').filter(Boolean);
  const [system, company] = parts;
  try {
    if (system === 'health') return send(res, 200, { ok: true, calls });

    // Test hook: change the source data between syncs.
    if (system === 'control') {
      const c = load(company);
      const body = JSON.parse((await readBody(req)) || '{}');
      if (body.leave) for (const k of body.leave) c.byKey[k].active = false;
      if (body.move) for (const [k, dept] of Object.entries(body.move)) c.byKey[k].deptName = dept;
      if (body.hire) for (const h of body.hire) { const p = { ...h, sfUserId: String(900000 + c.people.length), sfdcId: `005NEW${String(c.people.length).padStart(9, '0')}AAA`, active: true }; c.people.push(p); c.byKey[p.key] = p; }
      return send(res, 200, { people: c.people.length });
    }

    // ---------------- SAP SuccessFactors ----------------
    if (system === 'sf' && parts.slice(2).join('/') === 'odata/v2/User') {
      calls.sf++;
      const L = MOCK_LOGINS.sf;
      const expected = 'Basic ' + Buffer.from(`${L.username}@${L.companyId}:${L.password}`).toString('base64');
      if (req.headers.authorization !== expected) {
        return send(res, 401, { error: { code: 'LGN0011', message: { lang: 'en-US', value: 'Invalid user name or password' } } });
      }
      const c = load(company);
      const top = Math.min(Number(url.searchParams.get('$top') || 1000), 1000);
      const skip = Number(url.searchParams.get('$skip') || 0);
      const slice = c.people.slice(skip, skip + top);
      const results = slice.map((p) => ({
        __metadata: { uri: `${url.origin}/sf/${company}/odata/v2/User('${p.sfUserId}')`, type: 'SFOData.User' },
        userId: p.sfUserId,
        empId: p.employeeNumber,
        username: p.email.split('@')[0],
        firstName: p.firstName,
        lastName: p.lastName,
        email: p.email,
        department: p.deptName,
        division: null,
        title: p.designation,
        hireDate: sapDate(p.hireDate),
        dateOfBirth: sapDate(p.dateOfBirth),
        gender: p.gender === 'FEMALE' ? 'F' : p.gender === 'MALE' ? 'M' : 'U',
        status: p.active ? 't' : 'f',
        location: p.city,
        country: 'India',
        cellPhone: p.phone,
        employeeClass: p.employmentType === 'CONTRACT' ? 'Contractor' : 'Regular',
        manager: p.managerKey ? { __metadata: { type: 'SFOData.User' }, userId: c.byKey[p.managerKey].sfUserId } : { userId: 'NO_MANAGER' },
      }));
      const next = skip + top < c.people.length
        ? `${url.origin}/sf/${company}/odata/v2/User?$format=json&$expand=manager&$top=${top}&$skip=${skip + top}&$select=${encodeURIComponent(url.searchParams.get('$select') || '')}`
        : undefined;
      return send(res, 200, { d: { results, ...(next ? { __next: next } : {}) } });
    }

    // ---------------- Salesforce ----------------
    if (system === 'sfdc' && parts.slice(2).join('/') === 'services/oauth2/token' && req.method === 'POST') {
      calls.sfdc++;
      const form = new URLSearchParams(await readBody(req));
      const L = MOCK_LOGINS.sfdc;
      if (form.get('grant_type') !== 'client_credentials' || form.get('client_id') !== L.clientId || form.get('client_secret') !== L.clientSecret) {
        return send(res, 400, { error: 'invalid_client', error_description: 'invalid client credentials' });
      }
      const token = `00D${Math.random().toString(36).slice(2)}!sim`;
      tokens.set(token, company);
      return send(res, 200, { access_token: token, instance_url: `${url.origin}/sfdc/${company}`, token_type: 'Bearer', issued_at: String(Date.now()) });
    }
    if (system === 'sfdc' && parts[2] === 'services' && parts[3] === 'data') {
      calls.sfdc++;
      const tok = (req.headers.authorization || '').replace(/^Bearer /, '');
      if (tokens.get(tok) !== company) return send(res, 401, [{ message: 'Session expired or invalid', errorCode: 'INVALID_SESSION_ID' }]);
      const rest = parts.slice(5).join('/'); // after services/data/v60.0
      if (rest === 'limits') return send(res, 200, { DailyApiRequests: { Max: 15000, Remaining: 14990 } });
      const c = load(company);
      const PAGE = 200;
      let offset = 0;
      if (rest === 'query') {
        const q = url.searchParams.get('q') || '';
        if (!/FROM User/i.test(q)) return send(res, 400, [{ message: 'unsupported query', errorCode: 'MALFORMED_QUERY' }]);
      } else if (rest.startsWith('query/')) {
        offset = Number(rest.split('-')[1]);
      } else return send(res, 404, [{ message: 'not found', errorCode: 'NOT_FOUND' }]);
      const slice = c.people.slice(offset, offset + PAGE);
      const records = slice.map((p) => ({
        attributes: { type: 'User', url: `/services/data/v60.0/sobjects/User/${p.sfdcId}` },
        Id: p.sfdcId,
        FirstName: p.firstName,
        LastName: p.lastName,
        Email: p.email,
        EmployeeNumber: p.employeeNumber,
        Department: p.deptName,
        Division: null,
        Title: p.designation,
        ManagerId: p.managerKey ? c.byKey[p.managerKey].sfdcId : null,
        IsActive: p.active,
        Phone: null,
        MobilePhone: p.phone,
        City: p.city,
        Country: 'India',
      }));
      const done = offset + PAGE >= c.people.length;
      return send(res, 200, { totalSize: c.people.length, done, records, ...(done ? {} : { nextRecordsUrl: `/services/data/v60.0/query/01gSIM0000-${offset + PAGE}` }) });
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    return send(res, 500, { error: String(e?.message || e) });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`HR systems stand-in on ${PORT}`));
