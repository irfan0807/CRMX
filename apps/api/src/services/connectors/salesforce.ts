/**
 * Salesforce, read through its REST API. Login is the OAuth 2.0 client credentials flow of a
 * connected app (POST /services/oauth2/token); people are read from the User object with SOQL,
 * following "nextRecordsUrl" for more pages.
 *
 * Credentials: { instanceUrl: 'https://yourcompany.my.salesforce.com', clientId, clientSecret }
 */
import { outbound } from './outbound';
import type { IncomingEmployee } from '../employee-sync';

const API = 'v60.0';
const SOQL = "SELECT Id, FirstName, LastName, Email, EmployeeNumber, Department, Division, Title, ManagerId, IsActive, Phone, MobilePhone, City, Country FROM User WHERE UserType = 'Standard' ORDER BY CreatedDate";

async function token(c: Record<string, any>) {
  if (!c.instanceUrl || !c.clientId || !c.clientSecret) throw new Error('Salesforce needs the My Domain address, client ID and client secret');
  const base = String(c.instanceUrl).replace(/\/+$/, '');
  const r: any = await outbound({
    method: 'POST',
    url: `${base}/services/oauth2/token`,
    data: new URLSearchParams({ grant_type: 'client_credentials', client_id: c.clientId, client_secret: c.clientSecret }).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  if (!r.data?.access_token) throw new Error('Salesforce did not return an access token');
  // Stay on the address the customer gave; ignore a different instance_url in the answer.
  return { base, accessToken: r.data.access_token as string };
}

export async function testSalesforce(c: Record<string, any>) {
  const { base, accessToken } = await token(c);
  const r = await outbound({ method: 'GET', url: `${base}/services/data/${API}/limits`, headers: { Authorization: `Bearer ${accessToken}` } });
  return { ok: r.status === 200, message: 'Connected to Salesforce' };
}

export async function fetchSalesforceEmployees(c: Record<string, any>): Promise<IncomingEmployee[]> {
  const { base, accessToken } = await token(c);
  const headers = { Authorization: `Bearer ${accessToken}` };
  const out: IncomingEmployee[] = [];
  let path: string | null = `/services/data/${API}/query?q=${encodeURIComponent(SOQL)}`;
  let pages = 0;
  while (path && pages++ < 500) {
    if (!path.startsWith('/services/data/')) throw new Error('Salesforce returned an unexpected next page');
    const r: any = await outbound({ method: 'GET', url: `${base}${path}`, headers });
    for (const u of r.data?.records || []) {
      out.push({
        externalId: u.Id,
        employeeNumber: u.EmployeeNumber || undefined,
        firstName: u.FirstName,
        lastName: u.LastName,
        email: u.Email,
        phone: u.MobilePhone || u.Phone,
        departmentName: u.Department || u.Division,
        jobTitle: u.Title,
        status: u.IsActive === false ? 'TERMINATED' : 'ACTIVE',
        city: u.City,
        country: u.Country,
        managerRef: u.ManagerId || undefined,
        label: `Salesforce user ${u.Id}`,
      });
    }
    path = r.data?.done === false ? r.data?.nextRecordsUrl || null : null;
  }
  return out;
}
