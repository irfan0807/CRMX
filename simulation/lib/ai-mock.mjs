#!/usr/bin/env node
// Stands in for CRMX's AI service (no LLM key here). Answers the four paths the API
// calls with canned replies and logs what the API sent, so the API's AI routes can be
// exercised under load.  Usage: node lib/ai-mock.mjs [port]
import { createServer } from 'node:http';
const port = parseInt(process.argv[2] || '8001', 10);
let n = 0;
createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    n++;
    const url = new URL(req.url, 'http://x');
    const reply = (obj) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    // a little latency, like a real model call
    setTimeout(() => {
      if (url.pathname === '/api/insights/ask') return reply({ success: true, answer: 'Mock answer (no LLM key in this test).', category: 'general', data_sources: ['employees'] });
      if (url.pathname === '/api/predict/attrition') return reply({ predictions: [], overall_risk: 'medium', risk_score: 0.31 });
      if (url.pathname === '/api/predict/headcount') return reply({ predictions: [{ month: '2027-01', headcount: 660 }], recommendations: ['mock'] });
      if (url.pathname === '/api/insights/generate') return reply({ insights: [{ title: 'Mock insight', description: 'mock', category: 'general' }], summary: 'mock' });
      if (url.pathname === '/health') return reply({ status: 'ok', calls: n });
      res.writeHead(404); res.end('{}');
    }, 150 + Math.random() * 350);
  });
}).listen(port, '127.0.0.1', () => console.log(`AI mock on ${port}`));
