import { randomUUID } from 'node:crypto';

const LIFETIME_MS = 5 * 60 * 1000;

export class PuzzleStore {
  constructor() {
    this.puzzles = new Map();
  }

  create(solution, owner) {
    this.removeExpired();
    const id = randomUUID();
    this.puzzles.set(id, { solution, owner, expires: Date.now() + LIFETIME_MS });
    return id;
  }

  check(id, guess, owner) {
    const puzzle = this.puzzles.get(id);
    if (!puzzle || puzzle.owner !== owner || puzzle.expires < Date.now()) {
      if (puzzle && puzzle.expires < Date.now()) {
        this.puzzles.delete(id);
      }
      return { found: false, correct: false };
    }
    const correct = guess === puzzle.solution;
    if (correct) {
      this.puzzles.delete(id);
    }
    return { found: true, correct };
  }

  removeExpired() {
    const now = Date.now();
    for (const [id, puzzle] of this.puzzles) {
      if (puzzle.expires < now) {
        this.puzzles.delete(id);
      }
    }
  }
}