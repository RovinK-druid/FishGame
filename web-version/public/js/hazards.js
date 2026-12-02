export function updateHazards(level, playerPos, radius, dt, colliders, vulnerable) {
  for (const predator of level.predators) {
    predator.update(dt, playerPos, colliders);
  }
  if (!vulnerable) {
    return null;
  }
  for (const mine of level.mines) {
    if (mine.touches(playerPos, radius)) {
      mine.explode();
      return { kind: 'mine', from: mine.position.clone() };
    }
  }
  for (const predator of level.predators) {
    if (predator.touches(playerPos, radius)) {
      const from = predator.position.clone();
      predator.retreat(playerPos);
      return { kind: 'predator', from };
    }
  }
  return null;
}