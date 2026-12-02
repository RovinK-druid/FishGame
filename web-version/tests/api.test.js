import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startFakeFishApi, startGameServer, Client } from './helpers.js';

describe('virtual identity: accounts, sessions and cookies', () => {
  let fish, server, sam;
  before(async () => {
    fish = await startFakeFishApi();
    server = await startGameServer({ fishUrl: fish.url });
    sam = new Client(server.base);
  });
  after(async () => { await server.stop(); await fish.close(); });

  test('protected routes need a login (401)', async () => {
    const stranger = new Client(server.base);
    assert.equal((await stranger.call('GET', '/api/me')).status, 401);
    assert.equal((await stranger.call('POST', '/api/puzzle')).status, 401);
    assert.equal((await stranger.call('GET', '/api/scores')).status, 401);
    assert.equal((await stranger.call('GET', '/api/progress')).status, 401);
  });

  test('registration rules', async () => {
    const bad = [
      { username: 'ab', password: 'longenough1' },
      { username: 'sam smith', password: 'longenough1' },
      { username: 'sam', password: 'short' },
      { username: 'sam', password: 12345678 },
    ];
    for (const body of bad) {
      assert.equal((await sam.call('POST', '/api/register', body)).status, 400, JSON.stringify(body));
    }
    const ok = await sam.call('POST', '/api/register', { username: 'Sam', password: 'correct horse' });
    assert.equal(ok.status, 201);
    const dup = await sam.call('POST', '/api/register', { username: 'SAM', password: 'another pass1' });
    assert.equal(dup.status, 400, 'usernames are unique, whatever the capital letters');
    const proto = await sam.call('POST', '/api/register', { username: '__proto__', password: 'prototype pass' });
    assert.ok([201, 400].includes(proto.status), 'a strange username must not crash the server');
  });

  test('passwords are never stored: only a salt and a hash', () => {
    const file = fs.readFileSync(path.join(server.dataDir, 'users.json'), 'utf8');
    assert.ok(!file.includes('correct horse'));
    assert.match(file, /"salt"/);
    assert.match(file, /"hash"/);
  });

  test('login: wrong password and unknown user give the same message', async () => {
    const wrong = await sam.call('POST', '/api/login', { username: 'Sam', password: 'wrong password 1' });
    const unknown = await sam.call('POST', '/api/login', { username: 'nobody', password: 'wrong password 1' });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.data.error, unknown.data.error);
  });

  test('normal login sets an HttpOnly, SameSite session cookie without Max-Age', async () => {
    const res = await sam.call('POST', '/api/login', { username: 'sam', password: 'correct horse' });
    assert.equal(res.status, 200);
    assert.equal(res.data.username, 'Sam');
    const cookie = sam.setCookies.join('|');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.doesNotMatch(cookie, /Max-Age/i, 'a normal login uses a session cookie');
    assert.equal((await sam.call('GET', '/api/me')).data.username, 'Sam');
  });

  test('the server stores only a HASH of the session token', () => {
    const token = sam.cookie.split('=')[1];
    const file = fs.readFileSync(path.join(server.dataDir, 'sessions.json'), 'utf8');
    assert.ok(token.length > 30);
    assert.ok(!file.includes(token));
  });

  test('"Remember me" makes the cookie last 7 days', async () => {
    const alex = new Client(server.base);
    await alex.join('Alex', true);
    assert.match(alex.setCookies.join('|'), /Max-Age=604800/);
  });

  test('a remembered session survives a server restart', async () => {
    const mia = new Client(server.base);
    await mia.join('Mia', true);
    await server.restart();
    assert.equal((await mia.call('GET', '/api/me')).data.username, 'Mia');
  });

  test('logout removes the cookie and kills the session', async () => {
    const old = new Client(server.base);
    old.cookie = sam.cookie;
    assert.equal((await old.call('GET', '/api/me')).status, 200);
    await sam.call('POST', '/api/logout');
    assert.match(sam.setCookies.join('|'), /Max-Age=0/);
    assert.equal((await sam.call('GET', '/api/me')).status, 401);
    assert.equal((await old.call('GET', '/api/me')).status, 401, 'a copied token is dead after logout');
  });

  test('five wrong passwords lock the username (429), even for the right password', async () => {
    const attacker = new Client(server.base);
    let last;
    for (let i = 0; i < 6; i++) {
      last = await attacker.call('POST', '/api/login', { username: 'Sam', password: `guess number ${i}` });
    }
    assert.equal(last.status, 429);
    const right = await attacker.call('POST', '/api/login', { username: 'Sam', password: 'correct horse' });
    assert.equal(right.status, 429);
  });

  test('general: broken JSON, caching and headers', async () => {
    const broken = await fetch(`${server.base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
    assert.equal(broken.status, 400);
    const res = await fetch(`${server.base}/api/me`);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal((await fetch(`${server.base}/vendor/three/three.module.js`)).status, 200, 'Three.js is served');
  });
});

describe('interoperability: puzzles from the Fish API', () => {
  let fish, server, sam, alex;
  before(async () => {
    fish = await startFakeFishApi();
    server = await startGameServer({ fishUrl: fish.url });
    sam = new Client(server.base);
    alex = new Client(server.base);
    await sam.join('Sam');
    await alex.join('Alex');
  });
  after(async () => { await server.stop(); await fish.close(); });

  test('the browser only gets a picture and an id, never the answer', async () => {
    const res = await sam.call('POST', '/api/puzzle');
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.data).sort(), ['id', 'image']);
    assert.match(res.data.image, /^data:image\/png;base64,/);
  });

  test('answers: wrong, right, reused, invalid, and someone else\'s puzzle', async () => {
    const puzzle = (await sam.call('POST', '/api/puzzle')).data;
    const answer = (client, guess) => client.call('POST', `/api/puzzle/${puzzle.id}/answer`, { guess });
    assert.equal((await answer(alex, 4)).status, 404, 'a puzzle belongs to the player who asked');
    assert.equal((await answer(sam, 1)).data.correct, false);
    assert.equal((await answer(sam, 11)).status, 400);
    assert.equal((await answer(sam, '4')).status, 400);
    assert.equal((await answer(sam, 4)).data.correct, true);
    assert.equal((await answer(sam, 4)).status, 404, 'a solved puzzle cannot be used again');
  });

  test('the server copes with extra values and a data: prefix in the Fish API reply', async () => {
    fish.reply = `data:image/png;base64,${'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='},4,99,7`;
    const puzzle = (await sam.call('POST', '/api/puzzle')).data;
    assert.match(puzzle.image, /^data:image\/png;base64,iVBOR/);
    assert.equal((await sam.call('POST', `/api/puzzle/${puzzle.id}/answer`, { guess: 4 })).data.correct, true);
  });

  test('if the Fish API is broken or down the server answers 502, not a crash', async () => {
    fish.reply = 'hello world';
    assert.equal((await sam.call('POST', '/api/puzzle')).status, 502);
    fish.reply = '';
    fish.status = 500;
    assert.equal((await sam.call('POST', '/api/puzzle')).status, 502);
    await fish.close();
    assert.equal((await sam.call('POST', '/api/puzzle')).status, 502);
    fish = await startFakeFishApi();
  });
});

describe('scores, levels and progress', () => {
  let fish, server, sam, alex;
  before(async () => {
    fish = await startFakeFishApi();
    server = await startGameServer({ fishUrl: fish.url });
    sam = new Client(server.base);
    alex = new Client(server.base);
    await sam.join('Sam');
    await alex.join('Alex');
  });
  after(async () => { await server.stop(); await fish.close(); });

  test('a new player has only level 1 unlocked', async () => {
    const res = await sam.call('GET', '/api/progress');
    assert.equal(res.data.unlocked, 1);
    assert.deepEqual(res.data.bests, [null, null, null]);
  });

  test('locked and invalid levels are refused', async () => {
    await sam.solve(4);
    assert.equal((await sam.score(2, 60, 0)).status, 403, 'level 2 is locked');
    for (const level of [0, 4, 1.5, '1', null]) {
      assert.equal((await sam.score(level, 60, 0)).status, 400, `level ${JSON.stringify(level)}`);
    }
  });

  test('level 1: impossible times are refused, the score is calculated by the server', async () => {
    assert.equal((await sam.score(1, 5, 0)).status, 400, 'faster than possible');
    const res = await sam.call('POST', '/api/scores', { level: 1, seconds: 40, mistakes: 0, score: 99999 });
    assert.equal(res.status, 200);
    assert.equal(res.data.score, 940, '1000 - 3 x (40 - par 20)');
    assert.equal(res.data.newlyUnlocked, 2);
    assert.equal(res.data.personalBest, true);
  });

  test('a score needs the gate puzzles of that level to be solved on the server', async () => {
    const res = await sam.score(2, 60, 0);
    assert.equal(res.status, 400);
    assert.match(res.data.error, /all 3/);
  });

  test('levels 2 and 3 unlock in order and score with their own par times', async () => {
    await sam.solve(4);
    const two = await sam.score(2, 50, 1);
    assert.equal(two.data.score, 890, '1000 - 3 x (50 - 30) - 50');
    assert.equal(two.data.newlyUnlocked, 3);
    await sam.solve(4);
    const three = await sam.score(3, 60, 0);
    assert.equal(three.data.score, 955, '1000 - 3 x (60 - 45)');
    assert.equal(three.data.newlyUnlocked, null, 'there is nothing after the last level');
  });

  test('a player cannot jump to level 3 without finishing 1 and 2', async () => {
    await alex.solve(4);
    assert.equal((await alex.score(3, 60, 0)).status, 403);
  });

  test('a slower run does not replace the best score', async () => {
    await sam.solve(2);
    const res = await sam.score(1, 90, 0);
    assert.equal(res.data.personalBest, false);
  });

  test('high score tables: per level and overall', async () => {
    await alex.score(1, 50, 2);
    const one = await alex.call('GET', '/api/scores?level=1');
    assert.deepEqual(one.data.scores.map((s) => s.username), ['Sam', 'Alex']);
    assert.equal(one.data.me.rank, 2);
    assert.equal((await alex.call('GET', '/api/scores?level=3')).data.me, null);
    const all = await alex.call('GET', '/api/scores?level=all');
    assert.equal(all.data.scores[0].username, 'Sam');
    assert.equal(all.data.scores[0].score, 940 + 890 + 955);
    assert.equal(all.data.scores[0].levels, 3);
    assert.equal(all.data.scores[1].score, 810);
    assert.equal((await alex.call('GET', '/api/scores?level=9')).status, 400);
    assert.equal((await alex.call('GET', '/api/scores?level=abc')).status, 400);
    assert.equal((await alex.call('GET', '/api/scores')).data.level, 1, 'level 1 is the default');
  });

  test('scores are saved per level, and an old flat scores.json is read as level 1', async () => {
    const saved = JSON.parse(fs.readFileSync(path.join(server.dataDir, 'scores.json'), 'utf8'));
    assert.deepEqual(Object.keys(saved).sort(), ['1', '2', '3']);
    const old = { sam: { username: 'Sam', score: 700, seconds: 60, mistakes: 0, date: '2026-10-01T10:00:00Z' } };
    fs.writeFileSync(path.join(server.dataDir, 'scores.json'), JSON.stringify(old));
    await server.restart();
    const res = await sam.call('GET', '/api/scores?level=1');
    assert.equal(res.data.scores[0].score, 700);
  });
});