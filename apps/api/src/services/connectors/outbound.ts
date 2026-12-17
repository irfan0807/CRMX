/**
 * Calls out to a customer's own SAP or Salesforce. The address comes from the customer, so in
 * production it must be https and must not point inside our own network (cloud metadata,
 * databases, other services). Tests and local runs may use http and localhost stand-ins.
 */
import axios, { AxiosRequestConfig } from 'axios';
import dns from 'dns/promises';
import net from 'net';

const PRIVATE_V4 = [/^0\./, /^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
const isPrivate = (ip: string) =>
  net.isIPv4(ip) ? PRIVATE_V4.some((r) => r.test(ip)) : /^(::1|::|fc|fd|fe80|::ffff:(10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i.test(ip);

const strict = () => process.env.NODE_ENV === 'production' && process.env.CONNECTOR_ALLOW_PRIVATE !== 'true';

export async function checkOutboundUrl(raw: string): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error(`"${raw}" is not a web address`); }
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Only https addresses are allowed');
  if (url.username || url.password) throw new Error('Put the login in the username and password fields, not in the address');
  if (!strict()) return url;
  if (url.protocol !== 'https:') throw new Error('The address must start with https://');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (!addresses.length || addresses.some(isPrivate)) throw new Error('That address points inside a private network');
  return url;
}

export async function outbound<T = any>(cfg: AxiosRequestConfig & { url: string }) {
  await checkOutboundUrl(cfg.url);
  return axios.request<T>({ timeout: 20000, maxRedirects: 0, ...cfg });
}
