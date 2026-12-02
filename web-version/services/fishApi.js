// Interoperability: talks to the external Fish Game API.
// Low coupling: only this file knows the Fish API's data format.

const FISH_API_URL = process.env.FISH_API_URL || 'https://marcconrad.com/uob/fish/api.php?out=csv&base64=yes';
const TIMEOUT_MS = 8000;

function detectMime(base64) {
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  return 'image/png';
}

export async function fetchFishPuzzle() {
  const response = await fetch(FISH_API_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`The Fish API answered with status ${response.status}`);
  }

  const text = (await response.text()).trim().replace(/^data:[^;]+;base64,/, '');

  const parts = text.split(',');
  if (parts.length < 2) {
    throw new Error('Unexpected reply from the Fish API (expected picture,answer)');
  }
  const imageBase64 = parts[0].trim();
  const solution = Number.parseInt(parts[1].trim(), 10);

  if (!imageBase64 || !Number.isInteger(solution) || solution < 0 || solution > 9) {
    throw new Error('Unexpected reply from the Fish API (bad picture or answer)');
  }
  return { imageBase64, mime: detectMime(imageBase64), solution };
}