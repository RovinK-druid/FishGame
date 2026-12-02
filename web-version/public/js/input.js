// Event-driven programming: the whole module reacts to browser key events (keydown/keyup/blur).

const held = new Set();
const justPressed = new Set();

const GAME_KEYS = [
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'Space', 'ShiftLeft', 'ShiftRight',
];

function typingInField(event) {
  const tag = event.target && event.target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

window.addEventListener('keydown', (event) => {
  if (typingInField(event)) {
    return;
  }
  if (GAME_KEYS.includes(event.code)) {
    event.preventDefault();
  }
  if (!held.has(event.code)) {
    justPressed.add(event.code);
  }
  held.add(event.code);
});

window.addEventListener('keyup', (event) => {
  held.delete(event.code);
});

window.addEventListener('blur', () => held.clear());

export function isDown(code) {
  return held.has(code);
}

export function consumePress(code) {
  return justPressed.delete(code);
}

export function endFrame() {
  justPressed.clear();
}