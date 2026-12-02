function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pushOutOfSphere(p, radius, c) {
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const dz = p.z - c.z;
  const minDist = c.r + radius;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= minDist * minDist) {
    return;
  }
  const d = Math.sqrt(d2);
  if (d < 1e-6) {
    p.y += minDist;
    return;
  }
  const push = (minDist - d) / d;
  p.x += dx * push;
  p.y += dy * push;
  p.z += dz * push;
}

function pushOutOfBox(p, radius, c) {
  const cx = clamp(p.x, c.x - c.hx, c.x + c.hx);
  const cy = clamp(p.y, c.y - c.hy, c.y + c.hy);
  const cz = clamp(p.z, c.z - c.hz, c.z + c.hz);
  const dx = p.x - cx;
  const dy = p.y - cy;
  const dz = p.z - cz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= radius * radius) {
    return;
  }
  const d = Math.sqrt(d2);
  if (d > 1e-6) {
    const push = (radius - d) / d;
    p.x += dx * push;
    p.y += dy * push;
    p.z += dz * push;
  } else {
    p.z = p.z >= c.z ? c.z + c.hz + radius : c.z - c.hz - radius;
  }
}

export function resolveCollisions(position, radius, colliders) {
  for (const c of colliders) {
    if (c.enabled === false) {
      continue;
    }
    if (c.type === 'sphere') {
      pushOutOfSphere(position, radius, c);
    } else if (c.type === 'box') {
      pushOutOfBox(position, radius, c);
    }
  }
}