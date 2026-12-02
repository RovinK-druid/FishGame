import * as THREE from 'three';
import { createWorld } from './world.js';
import { LEVELS, KEEP_CLEAR } from './levels.js';
import { createLevel } from './level.js';
import { Player, PLAYER_RADIUS } from './player.js';
import { resolveCollisions } from './physics.js';
import { updateHazards } from './hazards.js';
import { consumePress, endFrame } from './input.js';
import { askPuzzle, closePuzzle } from './puzzle.js';
import { submitScore, setUnauthorizedHandler } from './api.js';
import { initScreens, showScreen, showStart, openScores, logoutAndShowLogin } from './screens.js';
import * as ui from './ui.js';

const WATER_COLOUR = 0x1a6fa8;
const START_LIVES = 3;
const PROTECTION_SECONDS = 2;

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(WATER_COLOUR);
scene.fog = new THREE.FogExp2(WATER_COLOUR, 0.025);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 300);

const world = createWorld(scene, KEEP_CLEAR);
const levels = LEVELS.map((def) => createLevel(scene, def));

let levelIndex = 0;
let level = levels[0];
let colliders = [];

function selectLevel(index) {
  levelIndex = index;
  levels.forEach((l, i) => l.setActive(i === index));
  level = levels[index];
  colliders = [...world.colliders, ...level.colliders];
}
selectLevel(0);

const player = new Player(scene, level.def.start);
player.snapCamera(camera);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let state = 'menu';
let elapsed = 0;
let mistakes = 0;
let lives = START_LIVES;
let protection = 0;

function resetToMenuState() {
  state = 'menu';
  ui.hideMessage();
  ui.hideComplete();
  ui.hideDead();
  ui.hidePause();
  selectLevel(0);
  level.reset();
  player.reset(level.def.start);
  player.group.visible = true;
}

function restart() {
  player.reset(level.def.start);
  player.group.visible = true;
  player.snapCamera(camera);
  level.reset();
  elapsed = 0;
  mistakes = 0;
  lives = START_LIVES;
  protection = 0;
  state = 'playing';
  ui.hideComplete();
  ui.hideDead();
  ui.hidePause();
}

function startGame(index) {
  selectLevel(index);
  restart();
  showScreen(null);
}

async function solveGate(gate) {
  state = 'puzzle';
  ui.hideMessage();
  const result = await askPuzzle();
  consumePress('Escape');
  if (state !== 'puzzle') {
    return;
  }
  mistakes += result.mistakes;
  if (result.solved) {
    gate.open();
  }
  state = 'playing';
}

function finishLevel() {
  state = 'complete';
  ui.hideMessage();
  const number = levelIndex + 1;
  const hasNext = number < levels.length;
  ui.showComplete({ levelNumber: number, seconds: elapsed, mistakes, hasNext }, {
    onNext: () => startGame(levelIndex + 1),
    onRestart: restart,
    onScores: () => { resetToMenuState(); openScores(number); },
    onMenu: () => { resetToMenuState(); showScreen('menu'); },
  });
  submitScore(number, Math.round(elapsed), mistakes)
    .then((result) => {
      const best = result.personalBest ? '  -  New personal best!' : '';
      const unlocked = result.newlyUnlocked ? `  -  Level ${result.newlyUnlocked} unlocked!` : '';
      ui.setScoreResult(`Score: ${result.score}${best}  (rank ${result.rank})${unlocked}`);
    })
    .catch((error) => ui.setScoreResult(`Score not saved: ${error.message}`));
}

function hurtPlayer(hit) {
  lives -= 1;
  protection = PROTECTION_SECONDS;
  ui.flashDamage();
  player.knockback(hit.from.x, hit.from.y, hit.from.z, hit.kind === 'mine' ? 4 : 5);
  resolveCollisions(player.position, PLAYER_RADIUS, colliders);
  if (lives <= 0) {
    state = 'dead';
    player.group.visible = true;
    ui.hideMessage();
    ui.showDead(hit.kind === 'mine' ? 'You hit a mine!' : 'A predator caught you!', {
      onRetry: restart,
      onMenu: () => { resetToMenuState(); showScreen('menu'); },
    });
  }
}

function pauseGame() {
  if (state !== 'playing') {
    return;
  }
  state = 'paused';
  ui.hideMessage();
  ui.showPause({
    onResume: resumeGame,
    onRestart: restart,
    onMenu: () => { resetToMenuState(); showScreen('menu'); },
    onLogout: () => { resetToMenuState(); logoutAndShowLogin(); },
  });
}

function resumeGame() {
  if (state !== 'paused') {
    return;
  }
  state = 'playing';
  ui.hidePause();
}

window.addEventListener('blur', pauseGame);

function playFrame(dt) {
  if (consumePress('Escape')) {
    pauseGame();
    return;
  }
  elapsed += dt;
  player.update(dt);
  resolveCollisions(player.position, PLAYER_RADIUS, colliders);

  protection = Math.max(0, protection - dt);
  const hit = updateHazards(level, player.position, PLAYER_RADIUS, dt, colliders, protection <= 0);
  if (hit) {
    hurtPlayer(hit);
  }
  player.group.visible = protection <= 0 || Math.floor(protection * 10) % 2 === 0;

  const opened = level.gates.filter((g) => g.opened).length;
  ui.setStatus(levelIndex + 1, lives, opened, level.gates.length, mistakes, elapsed);
  if (state !== 'playing') {
    return;
  }

  const gate = level.gates.find((g) => !g.opened && g.isNear(player.position));
  if (gate) {
    ui.showMessage('Gate locked! Press E and count the fish to open it.');
    if (consumePress('KeyE')) {
      solveGate(gate);
    }
  } else {
    ui.hideMessage();
  }

  if (state === 'playing' && level.chest.isNear(player.position)) {
    finishLevel();
  }
}

function menuCamera(time) {
  const start = level.def.start;
  const radius = 16;
  camera.position.set(
    start.x + Math.cos(time * 0.15) * radius,
    start.y + 3,
    start.z + Math.sin(time * 0.15) * radius,
  );
  camera.lookAt(start.x, start.y, start.z);
}

setUnauthorizedHandler(() => {
  closePuzzle();
  resetToMenuState();
  showScreen('login');
});

initScreens({ onPlay: startGame, onLogout: resetToMenuState });
showStart();

const useTimer = typeof THREE.Timer === 'function';
const clock = useTimer ? new THREE.Timer() : new THREE.Clock();
function frameTime() {
  if (useTimer) {
    clock.update();
    return { delta: clock.getDelta(), total: clock.getElapsed() };
  }
  return { delta: clock.getDelta(), total: clock.elapsedTime };
}

function animate() {
  requestAnimationFrame(animate);
  const frame = frameTime();
  const dt = Math.min(frame.delta, 0.05);
  const time = frame.total;

  world.update(time, dt);
  level.update(time, dt);
  if (state === 'paused' && consumePress('Escape')) {
    resumeGame();
  }
  if (state === 'playing') {
    playFrame(dt);
  }
  if (state === 'menu') {
    menuCamera(time);
  } else {
    player.updateCamera(camera, dt);
  }
  renderer.render(scene, camera);
  endFrame();
}
animate();