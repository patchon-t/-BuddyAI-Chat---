// เซิร์ฟเวอร์ทดสอบในเครื่อง (ไม่ต้องติดตั้งอะไร): npm run dev แล้วเปิด http://localhost:8787
// อ่าน key จากไฟล์ .dev.vars เหมือน wrangler
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';

const root = resolve(import.meta.dirname, '..');
const publicDir = join(root, 'public');
const PORT = Number(process.env.PORT) || 8787;

const env = {};
const toml = readFileSync(join(root, 'wrangler.toml'), 'utf8');
for (const k of ['PROVIDER_ORDER', 'AUX_PROVIDER_ORDER', 'PREMIUM_MODELS']) {
  const m = toml.match(new RegExp(`^${k}\\s*=\\s*"([^"]*)"`, 'm'));
  if (m) env[k] = m[1];
}
const varsFile = join(root, '.dev.vars');
if (existsSync(varsFile)) {
  for (const line of readFileSync(varsFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && m[2]) env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
}

// D1 จำลองด้วย SQLite ของ Node (ข้อมูลเก็บที่ .dev-data.sqlite)
class D1Statement {
  constructor(db, sql, params = []) { this.db = db; this.sql = sql; this.params = params; }
  bind(...params) { return new D1Statement(this.db, this.sql, params); }
  stmt() { return this.db.prepare(this.sql); }
  async first() { return this.stmt().get(...this.params) ?? null; }
  async all() { return { results: this.stmt().all(...this.params), success: true }; }
  async run() { const r = this.stmt().run(...this.params); return { success: true, meta: { changes: r.changes } }; }
  // คืนผลแบบเดียวกับ D1 จริง: { results, success, meta }
  exec() {
    if (/^\s*(select|with)/i.test(this.sql)) return { results: this.stmt().all(...this.params), success: true, meta: {} };
    const r = this.stmt().run(...this.params);
    return { results: [], success: true, meta: { changes: r.changes } };
  }
}
class D1Shim {
  constructor(file) { this.db = new DatabaseSync(file); }
  prepare(sql) { return new D1Statement(this.db, sql); }
  async batch(stmts) {
    this.db.exec('BEGIN');
    try { const out = stmts.map((s) => s.exec()); this.db.exec('COMMIT'); return out; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
}
env.CF_VERSION_METADATA = { id: 'dev', tag: '', timestamp: process.env.DEV_VERSION || new Date().toISOString() };
if (process.env.ADMIN_USERNAMES) env.ADMIN_USERNAMES = process.env.ADMIN_USERNAMES;
for (const k of ['ADS_PUBLISHER_ID', 'ADS_REWARDED_UNIT', 'ADMOB_REWARDED_UNIT', 'PROMPTPAY_ID', 'SLIP_VERIFY_KEY', 'SLIP_VERIFY_URL', 'TOPUP_RECEIVER_NAME', 'TOPUP_RECEIVER_ACCOUNT', 'PREMIUM_MODELS']) if (process.env[k]) env[k] = process.env[k];
env.DB = new D1Shim(process.env.DEV_DB || join(root, '.dev-data.sqlite'));

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

env.ASSETS = {
  async fetch(req) {
    let path = decodeURIComponent(new URL(req.url).pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(publicDir, path));
    if (!file.startsWith(publicDir)) return new Response('Forbidden', { status: 403 });
    try {
      return new Response(await readFile(file), { headers: { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' } });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  },
};

http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
  });
  const response = await worker.fetch(request, env);
  // Set-Cookie หลายตัวต้องส่งแยกบรรทัด (Object.fromEntries จะรวมเป็นบรรทัดเดียว เบราว์เซอร์อ่านไม่ได้)
  const headers = Object.fromEntries([...response.headers].filter(([k]) => k !== 'set-cookie'));
  const cookies = response.headers.getSetCookie();
  if (cookies.length) headers['Set-Cookie'] = cookies;
  res.writeHead(response.status, headers);
  if (!response.body) return res.end();
  for await (const chunk of response.body) res.write(chunk); // คำตอบแบบสตรีมส่งออกทีละส่วน
  res.end();
}).listen(PORT, () => {
  const n = Object.keys(env).filter((k) => k.endsWith('_API_KEY')).length;
  console.log(`Buddy Chat AI: http://localhost:${PORT}  (${n ? n + ' API key' : 'โหมดเดโม ไม่มี API key'})`);
});
