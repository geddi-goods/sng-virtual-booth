import { useMemo } from 'react'
import * as THREE from 'three'
import { rng, concreteTexture, artTextures, plasterTexture } from './textures.js'
import { WALL_THICKNESS } from './geometry.js'

// The fair around the booth: neighbouring stands, aisles, the hall and its visitors.
// Everything is generated from a fixed seed so it looks the same on every visit.

export const AISLE = 3.6
const T = WALL_THICKNESS
const unitBox = new THREE.BoxGeometry(1, 1, 1)

const matCache = {}
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts)
  if (!matCache[key]) matCache[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...opts })
  return matCache[key]
}
const wallMat = (color) => {
  const key = 'wall' + color
  if (!matCache[key]) {
    const bump = plasterTexture().clone()
    bump.repeat.set(3, 3)
    bump.needsUpdate = true
    matCache[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.93, bumpMap: bump, bumpScale: 0.4 })
  }
  return matCache[key]
}
export { wallMat }

function Box({ position, size, material, cast = true, receive = true }) {
  return <mesh geometry={unitBox} material={material} position={position} scale={size} castShadow={cast} receiveShadow={receive} />
}

const WALL_COLORS = ['#f4f3ef', '#f4f3ef', '#f4f3ef', '#f4f3ef', '#e7e4dc', '#d8d6d0', '#3e4a5c', '#6d5a4b', '#2f3a33']
const SCULPT_MATS = [
  { color: '#8a6a3f', metalness: 0.8, roughness: 0.35 },
  { color: '#d9d4c8', roughness: 0.6 },
  { color: '#2a2a2a', metalness: 0.2, roughness: 0.5 },
  { color: '#b3402a', roughness: 0.45 },
]

// One neighbouring stand: back wall + two side walls, open towards `facing` (+1 = +z, -1 = -z).
function NeighbourBooth({ x0, x1, zBack, depth, facing, H, seed }) {
  const items = useMemo(() => {
    const r = rng(seed)
    const arts = artTextures()
    const wallColor = WALL_COLORS[Math.floor(r() * WALL_COLORS.length)]
    const w = x1 - x0
    const zFront = zBack + facing * depth
    const cx = (x0 + x1) / 2
    const zc = (zBack + zFront) / 2
    const out = { wallColor, walls: [], art: [], plinths: [] }
    out.walls.push({ p: [cx, H / 2, zBack - (facing * T) / 2], s: [w + 2 * T, H, T] })
    out.walls.push({ p: [x0 - T / 2, H / 2, zc], s: [T, H, depth] })
    out.walls.push({ p: [x1 + T / 2, H / 2, zc], s: [T, H, depth] })
    // paintings on the back wall
    const n = 1 + Math.floor(r() * 4)
    for (let i = 0; i < n; i++) {
      const aw = 0.5 + r() * 1.4
      const ah = aw * (0.7 + r() * 0.7)
      const ax = x0 + (w * (i + 0.5)) / n + (r() - 0.5) * 0.3
      out.art.push({ p: [ax, 1.45 + (r() - 0.5) * 0.2, zBack + facing * 0.025], s: [Math.min(aw, w / n - 0.3), ah, 0.04], rot: facing > 0 ? 0 : Math.PI, tex: arts[Math.floor(r() * arts.length)] })
    }
    // paintings on the side walls
    for (const side of [-1, 1]) {
      if (r() < 0.35) continue
      const aw = 0.5 + r() * 1.2
      const ah = aw * (0.7 + r() * 0.6)
      const x = side < 0 ? x0 + 0.025 : x1 - 0.025
      out.art.push({ p: [x, 1.45, zBack + facing * depth * (0.35 + r() * 0.3)], s: [aw, ah, 0.04], rot: side < 0 ? Math.PI / 2 : -Math.PI / 2, tex: arts[Math.floor(r() * arts.length)] })
    }
    // the odd plinth with a sculpture
    if (r() < 0.45) {
      const ph = 0.6 + r() * 0.5
      out.plinths.push({
        p: [cx + (r() - 0.5) * w * 0.4, ph / 2, zc + (r() - 0.5) * depth * 0.3],
        h: ph,
        kind: Math.floor(r() * 3),
        m: SCULPT_MATS[Math.floor(r() * SCULPT_MATS.length)],
      })
    }
    return out
  }, [x0, x1, zBack, depth, facing, H, seed])

  return (
    <group>
      {items.walls.map((wl, i) => (
        <Box key={i} position={wl.p} size={wl.s} material={wallMat(items.wallColor)} />
      ))}
      {items.art.map((a, i) => (
        <mesh key={i} position={a.p} rotation-y={a.rot} castShadow>
          <boxGeometry args={a.s} />
          <meshStandardMaterial attach="material-4" map={a.tex} roughness={0.8} />
          <meshStandardMaterial attach="material-0" color="#eeeae2" />
          <meshStandardMaterial attach="material-1" color="#eeeae2" />
          <meshStandardMaterial attach="material-2" color="#eeeae2" />
          <meshStandardMaterial attach="material-3" color="#eeeae2" />
          <meshStandardMaterial attach="material-5" color="#eeeae2" />
        </mesh>
      ))}
      {items.plinths.map((pl, i) => (
        <group key={i}>
          <Box position={pl.p} size={[0.5, pl.h, 0.5]} material={mat('#f6f5f1')} />
          <mesh position={[pl.p[0], pl.h + 0.25, pl.p[2]]} castShadow>
            {pl.kind === 0 && <torusKnotGeometry args={[0.13, 0.045, 120, 16]} />}
            {pl.kind === 1 && <sphereGeometry args={[0.2, 32, 24]} />}
            {pl.kind === 2 && <cylinderGeometry args={[0.05, 0.14, 0.5, 24]} />}
            <meshStandardMaterial {...pl.m} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// A stylised visitor, like the figures in an architectural model.
export function Person({ position, rotation = 0, height = 1.72, color = '#3b3b3b', legs = '#2a2a2a' }) {
  const k = height / 1.72
  return (
    <group position={position} rotation-y={rotation} scale={k}>
      <mesh position={[-0.085, 0.43, 0]} castShadow>
        <capsuleGeometry args={[0.065, 0.72, 4, 10]} />
        <meshStandardMaterial color={legs} roughness={0.9} />
      </mesh>
      <mesh position={[0.085, 0.43, 0]} castShadow>
        <capsuleGeometry args={[0.065, 0.72, 4, 10]} />
        <meshStandardMaterial color={legs} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.13, 0]} scale={[1, 1, 0.68]} castShadow>
        <capsuleGeometry args={[0.175, 0.42, 4, 14]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.6, 0.01]} castShadow>
        <sphereGeometry args={[0.1, 20, 16]} />
        <meshStandardMaterial color="#cbbfb2" roughness={0.7} />
      </mesh>
    </group>
  )
}

const COATS = ['#2b2b2b', '#3d4250', '#6b5d4f', '#1e2a3a', '#8b8478', '#4a3a33', '#c9c2b5', '#1a1a1a', '#5a6155']

function layoutRow({ fromX, toX, zBack, depth, facing, seed, skip }) {
  const r = rng(seed)
  const booths = []
  let x = fromX
  while (x < toX) {
    const w = 4 + Math.round(r() * 7) / 2
    const x0 = x
    const x1 = x + w
    if (!skip || x1 < skip[0] || x0 > skip[1]) booths.push({ x0: x0 + T, x1: x1 - T, zBack, depth, facing, seed: seed * 100 + booths.length })
    x = x1
  }
  return booths
}

export default function FairHall({ booth, showCeiling = true }) {
  const W = booth.width
  const D = booth.depth
  const H = booth.height

  const { booths, people } = useMemo(() => {
    const span = 34
    const all = []
    // our row: stands either side of ours, all open to the same aisle
    const left = layoutRow({ fromX: -span, toX: -W / 2 - T, zBack: -D / 2, depth: D, facing: 1, seed: 11 })
    // trim the last left stand so it ends at our wall
    if (left.length) left[left.length - 1].x1 = Math.min(left[left.length - 1].x1, -W / 2 - 2 * T)
    all.push(...left.filter((b) => b.x1 - b.x0 > 1.5))
    all.push(...layoutRow({ fromX: W / 2 + 2 * T, toX: span, zBack: -D / 2, depth: D, facing: 1, seed: 12 }))
    // back-to-back row behind us, facing the next aisle
    all.push(...layoutRow({ fromX: -span, toX: span, zBack: -D / 2 - 2 * T, depth: 5, facing: -1, seed: 13 }))
    // the row across the aisle, facing us
    const zAcross = D / 2 + AISLE + 5
    all.push(...layoutRow({ fromX: -span, toX: span, zBack: zAcross, depth: 5, facing: -1, seed: 14 }))
    // and the row behind that one
    all.push(...layoutRow({ fromX: -span, toX: span, zBack: zAcross + 2 * T, depth: 5, facing: 1, seed: 15 }))

    const r = rng(99)
    const ppl = []
    // visitors in our aisle
    for (let i = 0; i < 22; i++) {
      const x = (r() - 0.5) * 40
      if (Math.abs(x) < W / 2 + 1.5) continue // keep the view into our booth clear
      ppl.push({ position: [x, 0, D / 2 + 0.6 + r() * (AISLE - 1.2)], rotation: r() * Math.PI * 2, height: 1.58 + r() * 0.3, color: COATS[Math.floor(r() * COATS.length)] })
    }
    // the far aisle
    for (let i = 0; i < 8; i++) {
      ppl.push({ position: [(r() - 0.5) * 40, 0, -D / 2 - 5 - 0.6 - r() * (AISLE - 1.2)], rotation: r() * Math.PI * 2, height: 1.58 + r() * 0.3, color: COATS[Math.floor(r() * COATS.length)] })
    }
    // a few people inside neighbouring stands
    for (const b of all) {
      if (r() < 0.55) continue
      const zc = b.zBack + b.facing * (b.depth * (0.4 + r() * 0.4))
      ppl.push({ position: [b.x0 + 0.6 + r() * (b.x1 - b.x0 - 1.2), 0, zc], rotation: b.facing > 0 ? Math.PI + (r() - 0.5) : (r() - 0.5), height: 1.58 + r() * 0.3, color: COATS[Math.floor(r() * COATS.length)] })
    }
    return { booths: all, people: ppl }
  }, [W, D])

  const floorTex = useMemo(() => {
    const t = concreteTexture().clone()
    t.repeat.set(14, 14)
    t.needsUpdate = true
    return t
  }, [])

  const ceilingY = 11
  const trusses = []
  for (let z = -40; z <= 40; z += 8) trusses.push(z)

  return (
    <group>
      {/* hall floor */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.003, 0]} receiveShadow>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial map={floorTex} roughness={0.55} metalness={0.05} envMapIntensity={0.8} />
      </mesh>
      {/* tent ceiling, trusses and light lines */}
      {showCeiling && (<>
      <mesh rotation-x={Math.PI / 2} position={[0, ceilingY, 0]}>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial color="#f2f1ec" roughness={1} />
      </mesh>
      {trusses.map((z) => (
        <group key={z}>
          <mesh geometry={unitBox} material={mat('#c9c9c6', { metalness: 0.6, roughness: 0.4 })} position={[0, ceilingY - 1.2, z]} scale={[160, 0.35, 0.35]} />
          <mesh geometry={unitBox} position={[0, ceilingY - 1.55, z + 1.2]} scale={[150, 0.05, 0.25]}>
            <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={2.2} />
          </mesh>
        </group>
      ))}
      </>)}
      {booths.map((b) => (
        <NeighbourBooth key={b.seed} {...b} H={H} />
      ))}
      {people.map((p, i) => (
        <Person key={i} {...p} />
      ))}
    </group>
  )
}

// Frieze's standard stand lighting: a truss across the booth with LED wall washers.
export function BoothTruss({ booth }) {
  const W = booth.width
  const D = booth.depth
  const y = booth.height + 0.45
  const fixtures = []
  const n = Math.max(3, Math.round(W / 1.1))
  for (let i = 0; i < n; i++) fixtures.push(-W / 2 + (W * (i + 0.5)) / n)
  const metal = mat('#9a9a98', { metalness: 0.8, roughness: 0.35 })
  const fixture = mat('#1e1e1e', { metalness: 0.4, roughness: 0.5 })
  return (
    <group>
      {[-D * 0.12, D * 0.32].map((z, k) => (
        <group key={k}>
          <mesh geometry={unitBox} material={metal} position={[0, y, z]} scale={[W + 0.4, 0.08, 0.08]} castShadow />
          <mesh geometry={unitBox} material={metal} position={[0, y - 0.1, z]} scale={[W + 0.4, 0.03, 0.03]} />
          {fixtures.map((x, i) => (
            <mesh key={i} position={[x, y - 0.2, z]} rotation-x={k === 0 ? -0.6 : 0.6} material={fixture} castShadow>
              <cylinderGeometry args={[0.045, 0.055, 0.18, 16]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

