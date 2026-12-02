import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startFakeFishApi } from './helpers.js';

const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'fish-unit-'));

describe('UserStore (salted scrypt hashes)', () => {
  test('register, verify, and reject a wrong password', async () => {
    const { UserStore } = await import('../services/users.js');
    const users = new UserStore(tempDir());
    assert.deepEqual(await users.register('Sam', 'correct horse'), { username: 'Sam' });
    assert.equal(await users.verify('sam', 'correct horse'), 'Sam');
    assert.equal(await users.verify('Sam', 'wrong one 123'), null);
    assert.equal(await users.verify('nobody', 'correct horse'), null);
    assert.equal(await users.verify(undefined, undefined), null);
  });

  test('the same password gets a different salt and hash for every player', async () => {
    const { UserStore } = await import('../services/users.js');
    const dir = tempDir();
    const users = new UserStore(dir);
    await users.register('Aaa', 'same password');
    await users.register('Bbb', 'same password');
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'users.json'), 'utf8'));
    assert.notEqual(saved.aaa.salt, saved.bbb.salt);
    assert.notEqual(saved.aaa.hash, saved.bbb.hash);
  });

  test('accounts are loaded again from the file', async () => {
    const { UserStore } = await import('../services/users.js');
    const dir = tempDir();
    await new UserStore(dir).register('Sam', 'correct horse');
    assert.equal(await new UserStore(dir).verify('Sam', 'correct horse'), 'Sam');
  });
});

describe('SessionStore (login cookies)', () => {
  test('create, find and destroy a session', async () => {
    const { SessionStore } = await import('../services/sessions.js');
    const sessions = new SessionStore(tempDir());
    const { token, maxAgeMs } = sessions.create('Sam', false);
    assert.equal(maxAgeMs, null);
    assert.equal(sessions.find(token), 'Sam');
    assert.equal(sessions.find('not a real token'), null);
    sessions.destroy(token);
    assert.equal(sessions.find(token), null);
  });

  test('"remember me" lasts 7 days and tokens are long and random', async () => {
    const { SessionStore } = await import('../services/sessions.js');
    const sessions = new SessionStore(tempDir());
    const a = sessions.create('Sam', true);
    const b = sessions.create('Sam', true);
    assert.equal(a.maxAgeMs, 7 * 24 * 60 * 60 * 1000);
    assert.notEqual(a.token, b.token);
    assert.ok(a.token.length >= 40);
  });

  test('an expired session is not accepted', async () => {
    const { SessionStore } = await import('../services/sessions.js');
    const sessions = new SessionStore(tempDir());
    const { token } = sessions.create('Sam', false);
    for (const session of sessions.sessions.values()) session.expires = Date.now() - 1000;
    assert.equal(sessions.find(token), null);
  });
});

describe('LoginLimiter', () => {
  test('blocks after 5 failures and clears after a good login', async () => {
    const { LoginLimiter } = await import('../services/loginLimiter.js');
    const limiter = new LoginLimiter();
    for (let i = 0; i < 4; i++) limiter.recordFailure('sam');
    assert.equal(limiter.isBlocked('sam'), false);
    limiter.recordFailure('sam');
    assert.equal(limiter.isBlocked('sam'), true);
    assert.equal(limiter.isBlocked('someone else'), false);
    limiter.clear('sam');
    assert.equal(limiter.isBlocked('sam'), false);
  });
});

describe('PuzzleStore', () => {
  test('answers belong to the player who asked, and a solved puzzle is used up', async () => {
    const { PuzzleStore } = await import('../services/puzzleStore.js');
    const puzzles = new PuzzleStore();
    const id = puzzles.create(4, 'Sam');
    assert.deepEqual(puzzles.check(id, 4, 'Alex'), { found: false, correct: false });
    assert.deepEqual(puzzles.check(id, 1, 'Sam'), { found: true, correct: false });
    assert.deepEqual(puzzles.check(id, 4, 'Sam'), { found: true, correct: true });
    assert.deepEqual(puzzles.check(id, 4, 'Sam'), { found: false, correct: false });
  });

  test('an expired puzzle is gone', async () => {
    const { PuzzleStore } = await import('../services/puzzleStore.js');
    const puzzles = new PuzzleStore();
    const id = puzzles.create(4, 'Sam');
    puzzles.puzzles.get(id).expires = Date.now() - 1;
    assert.equal(puzzles.check(id, 4, 'Sam').found, false);
  });
});

describe('ScoreStore and level rules', () => {
  test('score formula: par time, mistakes, never below 0', async () => {
    const { calculateScore } = await import('../services/levelRules.js');
    assert.equal(calculateScore(1, 10, 0), 1000, 'faster than par gives no bonus');
    assert.equal(calculateScore(1, 20, 0), 1000);
    assert.equal(calculateScore(1, 40, 0), 940);
    assert.equal(calculateScore(2, 50, 1), 890);
    assert.equal(calculateScore(3, 60, 0), 955);
    assert.equal(calculateScore(1, 3000, 40), 0);
  });

  test('best score per level, ranking, totals and unlocking', async () => {
    const { ScoreStore } = await import('../services/scores.js');
    const scores = new ScoreStore(tempDir());
    assert.equal(scores.unlockedLevel('Sam'), 1);
    assert.equal(scores.submit('Sam', 1, 40, 0).score, 940);
    assert.equal(scores.unlockedLevel('Sam'), 2);
    assert.equal(scores.submit('Sam', 1, 90, 0).personalBest, false);
    scores.submit('Alex', 1, 30, 0);
    assert.deepEqual(scores.top(1, 5).map((e) => e.username), ['Alex', 'Sam']);
    scores.submit('Sam', 2, 50, 1);
    assert.deepEqual(scores.overall(5).map((e) => [e.username, e.score, e.levels]), [['Sam', 1830, 2], ['Alex', 970, 1]]);
    assert.deepEqual(scores.progress('Sam'), { unlocked: 3, bests: [940, 890, null] });
  });

  test('unlocking needs the levels in order', async () => {
    const { ScoreStore } = await import('../services/scores.js');
    const scores = new ScoreStore(tempDir());
    scores.submit('Sam', 3, 60, 0);
    assert.equal(scores.unlockedLevel('Sam'), 1);
  });
});

describe('fishApi.js: reading the Fish API reply', () => {
  let fish, fetchFishPuzzle;
  before(async () => {
    fish = await startFakeFishApi();
    process.env.FISH_API_URL = fish.url;
    ({ fetchFishPuzzle } = await import('../services/fishApi.js'));
  });
  after(async () => { await fish.close(); });

  test('picture, answer and an extra value (the real format)', async () => {
    fish.reply = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ==,2,11';
    const puzzle = await fetchFishPuzzle();
    assert.equal(puzzle.solution, 2);
    assert.equal(puzzle.mime, 'image/png');
    assert.ok(!puzzle.imageBase64.includes(','));
  });

  test('only picture and answer, and a data: prefix', async () => {
    fish.reply = 'data:image/jpeg;base64,/9j/4AAQ,7';
    const puzzle = await fetchFishPuzzle();
    assert.equal(puzzle.solution, 7);
    assert.equal(puzzle.mime, 'image/jpeg');
    assert.equal(puzzle.imageBase64, '/9j/4AAQ');
  });

  test('bad replies are errors', async () => {
    for (const reply of ['hello world', '', ',5', 'abc,x', 'abc,12']) {
      fish.reply = reply;
      await assert.rejects(fetchFishPuzzle(), undefined, `reply ${JSON.stringify(reply)}`);
    }
    fish.reply = 'abc,4';
    fish.status = 500;
    await assert.rejects(fetchFishPuzzle());
  });
});