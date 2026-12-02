const MAX_FAILS = 5;
const WINDOW_MS = 10 * 60 * 1000;

export class LoginLimiter {
  constructor() {
    this.attempts = new Map();
  }

  isBlocked(key) {
    const entry = this.attempts.get(key);
    if (!entry) {
      return false;
    }
    if (Date.now() - entry.first > WINDOW_MS) {
      this.attempts.delete(key);
      return false;
    }
    return entry.fails >= MAX_FAILS;
  }

  recordFailure(key) {
    const now = Date.now();
    const entry = this.attempts.get(key);
    if (!entry || now - entry.first > WINDOW_MS) {
      this.attempts.set(key, { fails: 1, first: now });
    } else {
      entry.fails += 1;
    }
  }

  clear(key) {
    this.attempts.delete(key);
  }
}