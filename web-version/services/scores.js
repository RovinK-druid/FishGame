// High cohesion: this module only handles score storage, ranking and level unlocking.
import path from 'node:path';
import { readJson, writeJson } from './jsonFile.js';
import { LEVEL_COUNT, calculateScore } from './levelRules.js';

export class ScoreStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'scores.json');
    this.levels = new Map();
    const raw = readJson(this.file, {});
    const isOldFormat = Object.values(raw).some((value) => value && typeof value.score === 'number');
    const data = isOldFormat ? { 1: raw } : raw;
    for (const [level, entries] of Object.entries(data)) {
      this.levels.set(Number(level), new Map(Object.entries(entries)));
    }
  }

  save() {
    const data = {};
    for (const [level, entries] of this.levels) {
      data[level] = Object.fromEntries(entries);
    }
    writeJson(this.file, data);
  }

  entries(level) {
    if (!this.levels.has(level)) {
      this.levels.set(level, new Map());
    }
    return this.levels.get(level);
  }

  best(username, level) {
    return this.entries(level).get(username.toLowerCase()) ?? null;
  }

  sorted(level) {
    return [...this.entries(level).values()].sort(
      (a, b) => b.score - a.score || a.seconds - b.seconds || a.date.localeCompare(b.date),
    );
  }

  rankOf(username, level) {
    const list = this.sorted(level);
    const index = list.findIndex((e) => e.username.toLowerCase() === username.toLowerCase());
    return index < 0 ? null : { rank: index + 1, score: list[index].score };
  }

  top(level, n) {
    return this.sorted(level).slice(0, n).map((e, i) => ({
      rank: i + 1, username: e.username, score: e.score, seconds: e.seconds,
    }));
  }

  totals() {
    const totals = new Map();
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      for (const [key, entry] of this.entries(level)) {
        const t = totals.get(key) ?? { username: entry.username, score: 0, levels: 0 };
        t.score += entry.score;
        t.levels += 1;
        totals.set(key, t);
      }
    }
    return [...totals.values()].sort(
      (a, b) => b.score - a.score || b.levels - a.levels || a.username.localeCompare(b.username),
    );
  }

  overall(n) {
    return this.totals().slice(0, n).map((t, i) => ({ rank: i + 1, ...t }));
  }

  overallRank(username) {
    const list = this.totals();
    const index = list.findIndex((t) => t.username.toLowerCase() === username.toLowerCase());
    return index < 0 ? null : { rank: index + 1, score: list[index].score };
  }

  unlockedLevel(username) {
    let unlocked = 1;
    for (let level = 1; level < LEVEL_COUNT; level++) {
      if (this.best(username, level)) {
        unlocked = level + 1;
      } else {
        break;
      }
    }
    return unlocked;
  }

  progress(username) {
    const bests = [];
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      const entry = this.best(username, level);
      bests.push(entry ? entry.score : null);
    }
    return { unlocked: this.unlockedLevel(username), bests };
  }

  submit(username, level, seconds, mistakes) {
    const unlockedBefore = this.unlockedLevel(username);
    const score = calculateScore(level, seconds, mistakes);
    const old = this.best(username, level);
    const personalBest = !old || score > old.score;
    if (personalBest) {
      this.entries(level).set(username.toLowerCase(), {
        username, score, seconds: Math.round(seconds), mistakes, date: new Date().toISOString(),
      });
      this.save();
    }
    const unlockedAfter = this.unlockedLevel(username);
    const rank = this.rankOf(username, level);
    return {
      score,
      personalBest,
      rank: rank ? rank.rank : null,
      newlyUnlocked: unlockedAfter > unlockedBefore ? unlockedAfter : null,
    };
  }
}