const statusEl = document.getElementById('status');
const messageEl = document.getElementById('message');
const flashEl = document.getElementById('damage-flash');
const overlayEl = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const overlayScore = document.getElementById('overlay-score');
const nextButton = document.getElementById('complete-next');
const restartButton = document.getElementById('restart');
const scoresButton = document.getElementById('complete-scores');
const menuButton = document.getElementById('complete-menu');
const deadEl = document.getElementById('dead');
const deadText = document.getElementById('dead-text');
const deadRetry = document.getElementById('dead-retry');
const deadMenu = document.getElementById('dead-menu');
const pauseEl = document.getElementById('pause');
const pauseResume = document.getElementById('pause-resume');
const pauseRestart = document.getElementById('pause-restart');
const pauseMenu = document.getElementById('pause-menu');
const pauseLogout = document.getElementById('pause-logout');

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function setStatus(levelNumber, lives, gatesOpened, gatesTotal, mistakes, seconds) {
  const hearts = lives > 0 ? '\u2665 '.repeat(lives).trim() : '-';
  statusEl.textContent = `Level ${levelNumber}   |   Lives ${hearts}   |   Gates ${gatesOpened}/${gatesTotal}`
    + `   |   Mistakes ${mistakes}   |   Time ${formatTime(seconds)}`;
}

export function showMessage(text) {
  messageEl.textContent = text;
  messageEl.classList.add('visible');
}

export function hideMessage() {
  messageEl.classList.remove('visible');
}

export function flashDamage() {
  flashEl.classList.remove('active');
  void flashEl.offsetWidth;
  flashEl.classList.add('active');
}

export function showComplete(info, handlers) {
  const plural = info.mistakes === 1 ? 'mistake' : 'mistakes';
  overlayTitle.textContent = info.hasNext ? `Level ${info.levelNumber} complete!` : 'You conquered the reef!';
  overlayText.textContent =
    `You reached the treasure in ${formatTime(info.seconds)} with ${info.mistakes} ${plural}.`;
  overlayScore.textContent = 'Saving your score...';
  nextButton.style.display = info.hasNext ? '' : 'none';
  overlayEl.classList.add('visible');
  nextButton.onclick = () => { nextButton.blur(); handlers.onNext(); };
  restartButton.onclick = () => { restartButton.blur(); handlers.onRestart(); };
  scoresButton.onclick = () => { scoresButton.blur(); handlers.onScores(); };
  menuButton.onclick = () => { menuButton.blur(); handlers.onMenu(); };
}

export function setScoreResult(text) {
  overlayScore.textContent = text;
}

export function hideComplete() {
  overlayEl.classList.remove('visible');
}

export function showDead(text, handlers) {
  deadText.textContent = text;
  deadEl.classList.add('visible');
  deadRetry.onclick = () => { deadRetry.blur(); handlers.onRetry(); };
  deadMenu.onclick = () => { deadMenu.blur(); handlers.onMenu(); };
}

export function hideDead() {
  deadEl.classList.remove('visible');
}

export function showPause(handlers) {
  pauseEl.classList.add('visible');
  pauseResume.onclick = () => { pauseResume.blur(); handlers.onResume(); };
  pauseRestart.onclick = () => { pauseRestart.blur(); handlers.onRestart(); };
  pauseMenu.onclick = () => { pauseMenu.blur(); handlers.onMenu(); };
  pauseLogout.onclick = () => { pauseLogout.blur(); handlers.onLogout(); };
}

export function hidePause() {
  pauseEl.classList.remove('visible');
}