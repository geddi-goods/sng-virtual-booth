import { useRef } from 'react'
import * as THREE from 'three'
import { useStore } from './store.js'
import { getWall, wallPoint, rayWall, pickWall, round } from './geometry.js'

// Lets the HTML side (drag-and-drop, fly-to) reach into the scene.
export const sceneBridge = { camera: null, gl: null, fly: null, capture: null }

// Where to stand to look at a work: in front of it, at eye height.
export function viewpointFor(work, booth) {
  const size = Math.max(work.widthCm, work.heightCm) / 100
  if (work.placement?.floor) {
    const { x, z } = work.placement
    const top = (work.plinth?.on ? work.plinth.heightCm / 100 : 0) + work.heightCm / 200
    const dist = Math.max(size * 2.2, 1.4)
    return { pos: [x + dist * 0.35, 1.6, Math.min(z + dist, booth.depth / 2 + 2)], look: [x, top, z] }
  }
  const wall = getWall(booth, work.placement?.wall)
  if (!wall) return null
  const room = wall.id === 'back' || wall.id === 'front' ? booth.depth : booth.width
  if (work.kind === 'object') {
    // sculptures sticking out of the wall read best from a three-quarter angle, close up
    const out = work.bracketCm / 100 + work.depthCm / 100
    const dist = Math.min(Math.max(size * 3, 0.9), room - 0.4)
    const eye = wallPoint(wall, work.placement.u - dist * 0.55, Math.min(1.6, work.placement.v + 0.25), out + dist * 0.8).position
    const look = wallPoint(wall, work.placement.u, work.placement.v, out / 2).position
    return { pos: eye, look }
  }
  const dist = Math.min(Math.max(size * 1.7, 1.6), room - 0.4)
  const eye = wallPoint(wall, work.placement.u, 1.6, dist).position
  const look = wallPoint(wall, work.placement.u, work.placement.v, 0).position
  return { pos: eye, look }
}

const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
const hitPoint = new THREE.Vector3()

// Pointer handling shared by pictures and objects: click to select (and, when
// viewing, fly to the work); drag along the walls, or across the floor.
export function useWorkPointer(work, collection = 'works') {
  const isFixture = collection === 'fixtures'
  const drag = useRef(null)

  const onPointerDown = (e) => {
    e.stopPropagation()
    const s = useStore.getState()
    if (s.mode !== 'edit' && isFixture) return
    s.select(work.id)
    s.set({ menu: null })
    if (s.mode !== 'edit') {
      const vp = viewpointFor(work, s.booth)
      if (vp && s.view === 'plan') s.setView('overview')
      if (vp) setTimeout(() => sceneBridge.fly?.(vp.pos, vp.look), s.view === 'plan' ? 60 : 0)
      return
    }
    if (work.placement?.floor) {
      if (!e.ray.intersectPlane(floorPlane, hitPoint)) return
      drag.current = { floor: true, dx: work.placement.x - hitPoint.x, dz: work.placement.z - hitPoint.z }
    } else {
      const wall = getWall(s.booth, work.placement.wall)
      const hit = wall && rayWall(e.ray, wall, s.booth.height)
      if (!hit) return
      drag.current = { wall: wall.id, du: work.placement.u - hit.u, dv: work.placement.v - hit.v }
    }
    e.target.setPointerCapture(e.pointerId)
    s.set({ dragging: true })
    document.body.style.cursor = 'grabbing'
  }

  const onPointerMove = (e) => {
    if (!drag.current) return
    e.stopPropagation()
    const s = useStore.getState()
    const current = s[collection].find((w) => w.id === work.id)
    const update = isFixture ? s.updateFixture : s.updateWork
    if (!current?.placement) return
    if (drag.current.floor) {
      if (!e.ray.intersectPlane(floorPlane, hitPoint)) return
      update(work.id, { placement: { floor: true, x: round(hitPoint.x + drag.current.dx), z: round(hitPoint.z + drag.current.dz) } })
      return
    }
    const hit = pickWall(e.ray, s.booth)
    if (!hit) return
    if (hit.wall.id !== drag.current.wall) drag.current = { wall: hit.wall.id, du: 0, dv: 0 }
    const u = round(hit.u + drag.current.du)
    const v = s.lockHeight && !isFixture ? current.placement.v : round(hit.v + drag.current.dv)
    update(work.id, { placement: { wall: hit.wall.id, u, v } })
  }

  const onPointerUp = (e) => {
    if (!drag.current) return
    e.target.releasePointerCapture?.(e.pointerId)
    drag.current = null
    useStore.getState().set({ dragging: false })
    document.body.style.cursor = 'grab'
  }

  const editing = () => useStore.getState().mode === 'edit'
  return {
    onClick: (e) => e.stopPropagation(),
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerOver: () => (document.body.style.cursor = editing() ? 'grab' : 'pointer'),
    onPointerOut: () => (document.body.style.cursor = ''),
  }
}
