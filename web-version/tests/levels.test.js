import { describe, test, before } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = { addEventListener() {} };

const THREE = await import('three');
const { createWorld } = await import('../public/js/world.js');
const { LEVELS, KEEP_CLEAR } = await import('../public/js/levels.js');
const { createLevel } = await import('../public/js/level.js');
const { resolveCollisions } = await import('../public/js/physics.js');
const { PLAYER_RADIUS } = await import('../public/js/player.js');
const { LEVEL_RULES } = await import('../services/levelRules.js');

const TOP_SPEED = 12;

function isFree(colliders, x, y, z, r = PLAYER_RADIUS) {
  const p = new THREE.Vector3(x, y, z);
  const q = p.clone();
  resolveCollisions(q, r, colliders);
  return q.distanceTo(p) < 1e-9;
}

function shortestSwim(colliders, start, goal, y) {
  const STEP = 2, MIN = -76, N = Math.floor(152 / STEP) + 1;
  const index = (i, j) => i * N + j;
  const cell = (v) => Math.round((v - MIN) / STEP);
  const free = new Uint8Array(N * N);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) free[index(i, j)] = isFree(colliders, MIN + i * STEP, y, MIN + j * STEP) ? 1 : 0;
  }
  const distance = new Float64Array(N * N).fill(Infinity);
  const startCell = index(cell(start.x), cell(start.z));
  if (!free[startCell]) return Infinity;
  distance[startCell] = 0;
  const queue = [[0, startCell]];
  const push = (item) => {
    queue.push(item);
    let k = queue.length - 1;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (queue[parent][0] <= queue[k][0]) break;
      [queue[parent], queue[k]] = [queue[k], queue[parent]];
      k = parent;
    }
  };
  const pop = () => {
    const top = queue[0];
    const last = queue.pop();
    if (queue.length) {
      queue[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < queue.length && queue[l][0] < queue[m][0]) m = l;
        if (r < queue.length && queue[r][0] < queue[m][0]) m = r;
        if (m === k) break;
        [queue[m], queue[k]] = [queue[k], queue[m]];
        k = m;
      }
    }
    return top;
  };
  const goalI = cell(goal.x), goalJ = cell(goal.z);
  while (queue.length) {
    const [d, u] = pop();
    if (d > distance[u]) continue;
    const i = Math.floor(u / N), j = u % N;
    if (Math.abs(i - goalI) <= 2 && Math.abs(j - goalJ) <= 2) return d * STEP;
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N || !free[index(ni, nj)]) continue;
        const next = d + (di && dj ? Math.SQRT2 : 1);
        if (next < distance[index(ni, nj)]) {
          distance[index(ni, nj)] = next;
          push([next, index(ni, nj)]);
        }
      }
    }
  }
  return Infinity;
}

const LAYERS = [6, 12];

describe('levels', () => {
  let levels, world;
  before(() => {
    const scene = new THREE.Scene();
    world = createWorld(scene, KEEP_CLEAR);
    levels = LEVELS.map((def) => createLevel(scene, def));
  });

  test('there are three levels and the server has rules for each', () => {
    assert.equal(LEVELS.length, 3);
    assert.equal(LEVEL_RULES.length, 3);
    LEVELS.forEach((def, i) => assert.equal(def.walls.length, LEVEL_RULES[i].gates, `gates of level ${i + 1}`));
  });

  test('difficulty rises with every level', () => {
    for (let i = 1; i < levels.length; i++) {
      assert.ok(levels[i].gates.length > levels[i - 1].gates.length);
      assert.ok(levels[i].mines.length > levels[i - 1].mines.length);
      assert.ok(levels[i].predators.length > levels[i - 1].predators.length);
    }
  });

  for (let n = 1; n <= 3; n++) {
    describe(`level ${n}`, () => {
      const get = () => {
        const lv = levels[n - 1];
        const colliders = [...world.colliders, ...lv.colliders];
        return { lv, colliders, def: lv.def, rule: LEVEL_RULES[n - 1] };
      };
      const route = (lv, colliders, def, openGates) => {
        lv.gates.forEach((g, i) => (openGates(i) ? g.open() : g.reset()));
        return Math.min(...LAYERS.map((y) => shortestSwim(colliders, def.start, def.chest, y)));
      };

      test('start and chest are in free water', () => {
        const { colliders, def } = get();
        assert.ok(isFree(colliders, def.start.x, def.start.y, def.start.z));
        assert.ok(isFree(colliders, def.chest.x, 5, def.chest.z));
      });

      test('the chest can be reached when all gates are open', () => {
        const { lv, colliders, def, rule } = get();
        const length = route(lv, colliders, def, () => true);
        assert.ok(Number.isFinite(length), 'no route to the chest');
        const fastest = length / TOP_SPEED;
        assert.ok(rule.minSeconds <= fastest * 0.9, `minSeconds ${rule.minSeconds} must be below the fastest run ${fastest.toFixed(1)} s`);
        assert.ok(rule.parSeconds >= fastest * 1.2 && rule.parSeconds <= fastest * 2.5, `par ${rule.parSeconds} s should be 1.2x to 2.5x the fastest run (${fastest.toFixed(1)} s)`);
      });

      test('with every gate closed the chest cannot be reached', () => {
        const { lv, colliders, def } = get();
        assert.equal(route(lv, colliders, def, () => false), Infinity);
      });

      test('every single gate is necessary', () => {
        const { lv, colliders, def } = get();
        lv.gates.forEach((gate, closedIndex) => {
          const length = route(lv, colliders, def, (i) => i !== closedIndex);
          assert.equal(length, Infinity, `the chest was reachable with only gate ${closedIndex + 1} closed`);
        });
        lv.gates.forEach((g) => g.reset());
      });

      test('mines are kept away from the start, the chest and the gates, and float in the water', () => {
        const { lv, colliders, def } = get();
        const near = (m, x, z, d) => Math.hypot(m.position.x - x, m.position.z - z) < d;
        for (const m of lv.mines) {
          assert.ok(!near(m, def.start.x, def.start.z, 12));
          assert.ok(!near(m, def.chest.x, def.chest.z, 12));
          assert.ok(def.walls.every((w) => !near(m, w.gapX, w.z, 12)));
          assert.ok(m.position.y > 3 && m.position.y < 16);
          assert.ok(isFree(colliders, m.position.x, m.position.y, m.position.z, 1.6), 'a mine is buried in a wall');
        }
      });

      test('predators start in free water, far from the start, and are slower than the player', () => {
        const { lv, colliders, def } = get();
        for (const p of lv.predators) {
          assert.ok(isFree(colliders, p.position.x, p.position.y, p.position.z, 1.8));
          assert.ok(Math.hypot(p.position.x - def.start.x, p.position.z - def.start.z) > 25);
          assert.ok(p.chaseSpeed < TOP_SPEED);
        }
      });
    });
  }

  test('only the active level is drawn', () => {
    levels.forEach((l, i) => l.setActive(i === 1));
    assert.ok(!levels[0].group.visible && levels[1].group.visible && !levels[2].group.visible);
  });
});