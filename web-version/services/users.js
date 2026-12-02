// Virtual identity: players are identified by accounts (not real names).
import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import path from 'node:path';
import { readJson, writeJson } from './jsonFile.js';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;
const USERNAME_RULE = /^[A-Za-z0-9_]{3,20}$/;
const DUMMY_SALT = randomBytes(16);

function hashPassword(password, salt) {
  return scryptAsync(password, salt, KEY_LENGTH);
}

export class UserStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'users.json');
    this.users = new Map(Object.entries(readJson(this.file, {})));
  }

  save() {
    writeJson(this.file, Object.fromEntries(this.users));
  }

  async register(username, password) {
    if (typeof username !== 'string' || !USERNAME_RULE.test(username)) {
      return { error: 'Username must be 3-20 letters, numbers or _.' };
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 100) {
      return { error: 'Password must be 8 to 100 characters.' };
    }
    const key = username.toLowerCase();
    if (this.users.has(key)) {
      return { error: 'That username is already taken.' };
    }

    const salt = randomBytes(16);
    const hash = await hashPassword(password, salt);
    if (this.users.has(key)) {
      return { error: 'That username is already taken.' };
    }
    this.users.set(key, {
      username,
      salt: salt.toString('base64'),
      hash: hash.toString('base64'),
      created: new Date().toISOString(),
    });
    this.save();
    return { username };
  }

  async verify(username, password) {
    const user = typeof username === 'string' ? this.users.get(username.toLowerCase()) : undefined;
    const salt = user ? Buffer.from(user.salt, 'base64') : DUMMY_SALT;
    const hash = await hashPassword(typeof password === 'string' ? password : '', salt);
    if (!user) {
      return null;
    }
    const expected = Buffer.from(user.hash, 'base64');
    if (expected.length === hash.length && timingSafeEqual(expected, hash)) {
      return user.username;
    }
    return null;
  }
}