// Booth coordinates (metres): floor spans x ∈ [-W/2, W/2], z ∈ [-D/2, D/2].
// The back wall is at z = -D/2; the aisle (visitors) is on the +z side.
// Each wall runs left → right as seen from inside the booth, so a work's
// `u` is its centre's distance from the wall's left end.

export const WALL_THICKNESS = 0.1

export const WALL_LABELS = {
  back: 'Back wall',
  left: 'Left wall',
  right: 'Right wall',
  front: 'Front wall',
}

export function getWalls(booth) {
  const W = booth.width
  const D = booth.depth
  const all = [
    { id: 'back', start: [-W / 2, -D / 2], dir: [1, 0], normal: [0, 1], length: W },
    { id: 'left', start: [-W / 2, D / 2], dir: [0, -1], normal: [1, 0], length: D },
    { id: 'right', start: [W / 2, -D / 2], dir: [0, 1], normal: [-1, 0], length: D },
    { id: 'front', start: [W / 2, D / 2], dir: [-1, 0], normal: [0, -1], length: W },
  ]
  return all.filter((w) => booth.walls[w.id])
}

export function getWall(booth, id) {
  return getWalls(booth).find((w) => w.id === id)
}

// World position + Y rotation of a point on a wall's inner surface.
export function wallPoint(wall, u, v, offset = 0) {
  const x = wall.start[0] + wall.dir[0] * u + wall.normal[0] * offset
  const z = wall.start[1] + wall.dir[1] * u + wall.normal[1] * offset
  return { position: [x, v, z], rotationY: Math.atan2(wall.normal[0], wall.normal[1]) }
}

// Intersect a ray with a wall's inner plane. Returns { u, v, t } or null.
export function rayWall(ray, wall, height) {
  const n = wall.normal
  const denom = ray.direction.x * n[0] + ray.direction.z * n[1]
  if (Math.abs(denom) < 1e-6) return null
  // plane: (p - start) · n = 0
  const t =
    ((wall.start[0] - ray.origin.x) * n[0] + (wall.start[1] - ray.origin.z) * n[1]) / denom
  if (t <= 0) return null
  const px = ray.origin.x + ray.direction.x * t
  const py = ray.origin.y + ray.direction.y * t
  const pz = ray.origin.z + ray.direction.z * t
  const u = (px - wall.start[0]) * wall.dir[0] + (pz - wall.start[1]) * wall.dir[1]
  if (u < -0.05 || u > wall.length + 0.05 || py < -0.05 || py > height + 0.05) return null
  return { u, v: py, t }
}

// The nearest wall a ray hits, facing the viewer.
export function pickWall(ray, booth) {
  let best = null
  for (const wall of getWalls(booth)) {
    const facing = ray.direction.x * wall.normal[0] + ray.direction.z * wall.normal[1]
    if (facing >= 0) continue // looking at the back of this wall
    const hit = rayWall(ray, wall, booth.height)
    if (hit && (!best || hit.t < best.t)) best = { ...hit, wall }
  }
  return best
}

export function clampPlacement(wall, booth, work, u, v) {
  const w = work.widthCm / 100
  const h = work.heightCm / 100
  const cu = Math.min(Math.max(u, Math.min(w / 2, wall.length / 2)), Math.max(wall.length - w / 2, wall.length / 2))
  const cv = Math.min(Math.max(v, Math.min(h / 2, booth.height / 2)), Math.max(booth.height - h / 2, booth.height / 2))
  return { u: cu, v: cv }
}

export const round = (x, step = 0.01) => Math.round(x / step) * step
