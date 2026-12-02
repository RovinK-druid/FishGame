export const LEVEL_RULES = [
  { gates: 2, parSeconds: 20, minSeconds: 8 },
  { gates: 3, parSeconds: 30, minSeconds: 12 },
  { gates: 4, parSeconds: 45, minSeconds: 20 },
];

export const LEVEL_COUNT = LEVEL_RULES.length;

export function calculateScore(level, seconds, mistakes) {
  const rule = LEVEL_RULES[level - 1];
  const slowSeconds = Math.max(0, Math.round(seconds) - rule.parSeconds);
  return Math.max(0, 1000 - slowSeconds * 3 - mistakes * 50);
}