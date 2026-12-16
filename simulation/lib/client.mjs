// HTTP client for the CRMX API that records every call for the final report.
export class Metrics {
  constructor() { this.calls = []; this.samples = new Map(); }
  record(method, url, status, ms, body) {
    const route = `${method} ${url.replace(/\?.*$/, '').replace(/[0-9a-f]{24}/g, ':id')}`;
    this.calls.push({ route, status, ms });
    if (status >= 500 || status === 0) {
      const k = `${route} ${status}`;
      if (!this.samples.has(k)) this.samples.set(k, typeof body === 'string' ? body.slice(0, 300) : JSON.stringify(body).slice(0, 300));
    }
  }
  summary() {
    const by = new Map();
    for (const c of this.calls) {
      if (!by.has(c.route)) by.set(c.route, { route: c.route, n: 0, s2: 0, s4: 0, s5: 0, net: 0, ms: [] });
      const r = by.get(c.route);
      r.n++; r.ms.push(c.ms);
      if (c.status === 0) r.net++; else if (c.status >= 500) r.s5++; else if (c.status >= 400) r.s4++; else r.s2++;
    }
    const pct = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0; };
    const rows = [...by.values()].map((r) => ({ route: r.route, requests: r.n, ok: r.s2, client4xx: r.s4, server5xx: r.s5, networkErr: r.net, p50: Math.round(pct(r.ms, 0.5)), p95: Math.round(pct(r.ms, 0.95)), max: Math.round(Math.max(...r.ms)) }));
    rows.sort((a, b) => b.p95 - a.p95);
    const total = this.calls.length;
    const s5 = this.calls.filter((c) => c.status >= 500 || c.status === 0).length;
    const s4 = this.calls.filter((c) => c.status >= 400 && c.status < 500).length;
    return { total, server5xx: s5, client4xx: s4, rows, errorSamples: Object.fromEntries(this.samples) };
  }
}

export class Api {
  constructor(base, metrics) { this.base = base; this.metrics = metrics; }
  async call(method, path, { token, body, query } = {}) {
    const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null)).toString() : '';
    const url = `${this.base}${path}${qs}`;
    const t0 = performance.now();
    let status = 0; let data = null;
    try {
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(120000),
      });
      status = res.status;
      const text = await res.text();
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    } catch (err) {
      data = { networkError: String(err?.cause?.code || err?.message || err) };
    }
    const ms = performance.now() - t0;
    this.metrics.record(method, path, status, ms, data);
    return { status, data, ms, ok: status >= 200 && status < 300 };
  }
  get(p, o) { return this.call('GET', p, o); }
  post(p, o) { return this.call('POST', p, o); }
  put(p, o) { return this.call('PUT', p, o); }
  patch(p, o) { return this.call('PATCH', p, o); }
  del(p, o) { return this.call('DELETE', p, o); }
}

/** Runs fn over items with at most `limit` in flight. */
export async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; out[idx] = await fn(items[idx], idx); }
  });
  await Promise.all(workers);
  return out;
}
