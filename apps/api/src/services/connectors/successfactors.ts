/**
 * SAP SuccessFactors Employee Central, read through its OData v2 API (the "User" entity).
 * Login is HTTP Basic with "username@companyId", as SAP documents for API users.
 * Pages follow the "__next" link SAP returns; dates come as "/Date(ms)/".
 *
 * Credentials: { apiUrl: 'https://api4.successfactors.com', companyId, username, password }
 */
import { outbound } from './outbound';
import type { IncomingEmployee } from '../employee-sync';

const SELECT = 'userId,empId,username,firstName,lastName,email,department,division,title,hireDate,dateOfBirth,gender,status,location,country,cellPhone,businessPhone,employeeClass,manager/userId';

function auth(c: Record<string, any>) {
  if (!c.apiUrl || !c.companyId || !c.username || !c.password) throw new Error('SuccessFactors needs the API address, company ID, username and password');
  return { username: `${c.username}@${c.companyId}`, password: String(c.password) };
}
const base = (c: Record<string, any>) => String(c.apiUrl).replace(/\/+$/, '');

const sapDate = (v: any): Date | null => {
  const m = typeof v === 'string' && v.match(/\/Date\((-?\d+)/);
  return m ? new Date(Number(m[1])) : null;
};

export async function testSuccessFactors(c: Record<string, any>) {
  const r = await outbound({ method: 'GET', url: `${base(c)}/odata/v2/User`, params: { $top: 1, $format: 'json', $select: 'userId' }, auth: auth(c) });
  return { ok: r.status === 200, message: 'Connected to SAP SuccessFactors' };
}

export async function fetchSuccessFactorsEmployees(c: Record<string, any>): Promise<IncomingEmployee[]> {
  const out: IncomingEmployee[] = [];
  let url: string | null = `${base(c)}/odata/v2/User`;
  let params: Record<string, any> | undefined = { $format: 'json', $select: SELECT, $expand: 'manager', $top: 500, $filter: "status in 't','f','T','F','e','d'" };
  let pages = 0;
  while (url && pages++ < 200) {
    const r: any = await outbound({ method: 'GET', url, params, auth: auth(c) });
    const d = r.data?.d;
    for (const u of d?.results || []) {
      const st = String(u.status || '').toLowerCase();
      out.push({
        externalId: u.userId,
        employeeNumber: u.empId || u.userId,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        phone: u.cellPhone || u.businessPhone,
        departmentName: u.department || u.division,
        jobTitle: u.title,
        hireDate: sapDate(u.hireDate),
        dateOfBirth: sapDate(u.dateOfBirth),
        gender: u.gender,
        status: ['f', 'inactive', 'd'].includes(st) ? 'TERMINATED' : 'ACTIVE',
        employmentType: u.employeeClass,
        city: u.location,
        country: u.country,
        managerRef: u.manager?.userId && u.manager.userId !== 'NO_MANAGER' ? u.manager.userId : undefined,
        label: `SAP user ${u.userId}`,
      });
    }
    // __next is a full link that already carries the query; only follow it on the same server.
    const next: string | undefined = d?.__next;
    if (next && new URL(next, base(c)).origin !== new URL(base(c)).origin) throw new Error('SuccessFactors pointed the next page at another server');
    url = next ? new URL(next, base(c)).toString() : null;
    params = undefined;
  }
  return out;
}
