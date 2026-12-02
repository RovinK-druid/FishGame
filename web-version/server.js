import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchFishPuzzle } from './services/fishApi.js';
import { PuzzleStore } from './services/puzzleStore.js';
import { UserStore } from './services/users.js';
import { SessionStore, COOKIE_NAME } from './services/sessions.js';
import { ScoreStore } from './services/scores.js';
import { LEVEL_RULES, LEVEL_COUNT } from './services/levelRules.js';
import { LoginLimiter } from './services/loginLimiter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

const users = new UserStore(DATA_DIR);
const sessions = new SessionStore(DATA_DIR);
const scores = new ScoreStore(DATA_DIR);
const puzzles = new PuzzleStore();
const limiter = new LoginLimiter();
const solvedPuzzles = new Map();

// Event-driven programming: Express listens for HTTP requests and calls the matching handler.
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules/three/build')));
app.use('/vendor/three-addons', express.static(path.join(__dirname, 'node_modules/three/examples/jsm')));

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function parseCookies(header) {
  const cookies = {};
  for (const part of (header || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) {
      cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
    }
  }
  return cookies;
}

function sendSessionCookie(res, token, maxAgeMs) {
  const parts = [`${COOKIE_NAME}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (maxAgeMs) {
    parts.push(`Max-Age=${Math.floor(maxAgeMs / 1000)}`);
  }
  if (process.env.COOKIE_SECURE === 'true') {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.append('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function requireLogin(req, res, next) {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  const username = sessions.find(token);
  if (!username) {
    return res.status(401).json({ error: 'Please log in.' });
  }
  req.user = username;
  next();
}

app.post('/api/register', async (req, res) => {
  const { username, password } = req.body ?? {};
  const result = await users.register(username, password);
  if (result.error) {
    return res.status(400).json({ error: result.error });
  }
  res.status(201).json({ username: result.username });
});

app.post('/api/login', async (req, res) => {
  const { username, password, remember } = req.body ?? {};
  const key = String(username ?? '').toLowerCase();

  if (limiter.isBlocked(key)) {
    return res.status(429).json({ error: 'Too many wrong passwords. Please wait a few minutes.' });
  }
  const name = await users.verify(username, password);
  if (!name) {
    limiter.recordFailure(key);
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  limiter.clear(key);

  const session = sessions.create(name, remember === true);
  sendSessionCookie(res, session.token, session.maxAgeMs);
  res.json({ username: name });
});

app.post('/api/logout', (req, res) => {
  sessions.destroy(parseCookies(req.headers.cookie)[COOKIE_NAME]);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/me', requireLogin, (req, res) => {
  res.json({ username: req.user });
});

app.post('/api/puzzle', requireLogin, async (req, res) => {
  try {
    const puzzle = await fetchFishPuzzle();
    const id = puzzles.create(puzzle.solution, req.user);
    res.json({ id, image: `data:${puzzle.mime};base64,${puzzle.imageBase64}` });
  } catch (error) {
    console.error('Fish API problem:', error.message);
    res.status(502).json({ error: 'The Fish puzzle service is not available right now.' });
  }
});

app.post('/api/puzzle/:id/answer', requireLogin, (req, res) => {
  const guess = req.body?.guess;
  if (!Number.isInteger(guess) || guess < 0 || guess > 9) {
    return res.status(400).json({ error: 'The answer must be a whole number from 0 to 9.' });
  }
  const result = puzzles.check(req.params.id, guess, req.user);
  if (!result.found) {
    return res.status(404).json({ error: 'That puzzle has expired. Please try the gate again.' });
  }
  if (result.correct) {
    solvedPuzzles.set(req.user, (solvedPuzzles.get(req.user) ?? 0) + 1);
  }
  res.json({ correct: result.correct });
});

app.post('/api/scores', requireLogin, (req, res) => {
  const { level, seconds, mistakes } = req.body ?? {};
  if (!Number.isInteger(level) || level < 1 || level > LEVEL_COUNT) {
    return res.status(400).json({ error: 'Unknown level.' });
  }
  const rule = LEVEL_RULES[level - 1];
  if (level > scores.unlockedLevel(req.user)) {
    return res.status(403).json({ error: 'That level is still locked.' });
  }
  if (!Number.isFinite(seconds) || seconds < rule.minSeconds || seconds > 3600
      || !Number.isInteger(mistakes) || mistakes < 0 || mistakes > 100) {
    return res.status(400).json({ error: 'That result does not look valid.' });
  }
  const solved = solvedPuzzles.get(req.user) ?? 0;
  if (solved < rule.gates) {
    return res.status(400).json({ error: `Solve all ${rule.gates} gate puzzles before saving a score.` });
  }
  solvedPuzzles.set(req.user, solved - rule.gates);
  res.json(scores.submit(req.user, level, seconds, mistakes));
});

app.get('/api/scores', requireLogin, (req, res) => {
  const which = String(req.query.level ?? '1');
  if (which === 'all') {
    return res.json({ level: 'all', scores: scores.overall(10), me: scores.overallRank(req.user) });
  }
  const level = Number(which);
  if (!Number.isInteger(level) || level < 1 || level > LEVEL_COUNT) {
    return res.status(400).json({ error: 'Unknown level.' });
  }
  res.json({ level, scores: scores.top(level, 10), me: scores.rankOf(req.user, level) });
});

app.get('/api/progress', requireLogin, (req, res) => {
  res.json(scores.progress(req.user));
});

app.use((error, req, res, next) => {
  res.status(error.status || 500).json({ error: 'Bad request.' });
});

app.listen(PORT, () => {
  console.log(`Fish Counter is running at http://localhost:${PORT}`);
});