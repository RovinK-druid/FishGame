let onUnauthorized = null;

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

async function request(method, url, body) {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    throw new Error('Cannot reach the game server.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // the reply had no JSON; handled below
  }
  if (!response.ok) {
    const error = new Error((data && data.error) || `Server error (${response.status}).`);
    error.status = response.status;
    const isLoginCheck = url === '/api/login' || url === '/api/me';
    if (response.status === 401 && !isLoginCheck && onUnauthorized) {
      onUnauthorized();
    }
    throw error;
  }
  return data;
}

export const register = (username, password) => request('POST', '/api/register', { username, password });
export const login = (username, password, remember) => request('POST', '/api/login', { username, password, remember });
export const logout = () => request('POST', '/api/logout');
export const getMe = () => request('GET', '/api/me');

export const requestPuzzle = () => request('POST', '/api/puzzle');
export const submitAnswer = (id, guess) => request('POST', `/api/puzzle/${encodeURIComponent(id)}/answer`, { guess });

export const submitScore = (level, seconds, mistakes) => request('POST', '/api/scores', { level, seconds, mistakes });
export const getScores = (level) => request('GET', `/api/scores?level=${encodeURIComponent(level)}`);
export const getProgress = () => request('GET', '/api/progress');