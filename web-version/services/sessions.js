import { randomBytes, createHash } from 'node:crypto';
import path from 'node:path';
import { readJson, writeJson } from './jsonFile.js';

export const COOKIE_NAME = 'fish_session';
const REMEMBER_MS = 7 * 24 * 60 * 60 * 1000;
const SHORT_MS = 12 * 60 * 60 * 1000;

function sha256(text) {
  return createHash('sha256').update(text).digest('base64');
}

export class SessionStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'sessions.json');
    this.sessions = new Map(Object.entries(readJson(this.file, {})));
    this.removeExpired();
  }

  save() {
    writeJson(this.file, Object.fromEntries(this.sessions));
  }

  removeExpired() {
    const now = Date.now();
    let changed = false;
    for (const [key, session] of this.sessions) {
      if (session.expires < now) {
        this.sessions.delete(key);
        changed = true;
      }
    }
    if (changed) {
      this.save();
    }
  }

  create(username, remember) {
    this.removeExpired();
    const token = randomBytes(32).toString('base64url');
    const lifetime = remember ? REMEMBER_MS : SHORT_MS;
    this.sessions.set(sha256(token), { username, expires: Date.now() + lifetime });
    this.save();
    return { token, maxAgeMs: remember ? REMEMBER_MS : null };
  }

  find(token) {
    if (typeof token !== 'string' || token === '') {
      return null;
    }
    const key = sha256(token);
    const session = this.sessions.get(key);
    if (!session) {
      return null;
    }
    if (session.expires < Date.now()) {
      this.sessions.delete(key);
      this.save();
      return null;
    }
    return session.username;
  }

  destroy(token) {
    if (typeof token === 'string' && this.sessions.delete(sha256(token))) {
      this.save();
    }
  }
}