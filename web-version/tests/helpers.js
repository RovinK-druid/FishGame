import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

export async function startFakeFishApi() {
  const fake = { reply: `${PNG},4,11`, status: 200 };
  const server = http.createServer((req, res) => {
    res.statusCode = fake.status;
    res.end(fake.reply);
  });
  const port = await freePort();
  await new Promise((resolve) => server.listen(port, resolve));
  fake.url = `http://localhost:${port}/api`;
  fake.close = () => new Promise((resolve) => server.close(resolve));
  return fake;
}

async function waitUntilUp(base) {
  for (let i = 0; i < 150; i++) {
    try {
      await fetch(`${base}/`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error('the game server did not start');
}

export async function startGameServer({ fishUrl, dataDir } = {}) {
  const port = await freePort();
  const dir = dataDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'fish-test-'));
  const base = `http://localhost:${port}`;
  let child = null;

  const launch = async () => {
    child = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port), DATA_DIR: dir, FISH_API_URL: fishUrl },
      stdio: 'ignore',
    });
    await waitUntilUp(base);
  };
  const stop = () => new Promise((resolve) => {
    if (!child) { resolve(); return; }
    child.once('exit', resolve);
    child.kill();
    child = null;
  });

  await launch();
  return {
    base,
    dataDir: dir,
    stop,
    async restart() { await stop(); await launch(); },
  };
}

export class Client {
  constructor(base) {
    this.base = base;
    this.cookie = '';
    this.setCookies = [];
  }

  async call(method, url, body) {
    const res = await fetch(this.base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(this.cookie ? { Cookie: this.cookie } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    this.setCookies = res.headers.getSetCookie();
    for (const header of this.setCookies) {
      this.cookie = /Max-Age=0/i.test(header) ? '' : header.split(';')[0];
    }
    let data = null;
    try { data = await res.json(); } catch {}
    return { status: res.status, data, headers: res.headers };
  }

  async join(name, remember = false) {
    await this.call('POST', '/api/register', { username: name, password: `${name} password` });
    return this.call('POST', '/api/login', { username: name, password: `${name} password`, remember });
  }

  async solve(n) {
    for (let i = 0; i < n; i++) {
      const puzzle = await this.call('POST', '/api/puzzle');
      await this.call('POST', `/api/puzzle/${puzzle.data.id}/answer`, { guess: 4 });
    }
  }

  score(level, seconds, mistakes) {
    return this.call('POST', '/api/scores', { level, seconds, mistakes });
  }
}