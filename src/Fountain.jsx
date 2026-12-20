import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

// The plumbing of a wall-mounted fountain sculpture: clear PVC tubes that loop
// out of the back of the work, run down the wall and into a plastic bucket of
// water on the floor, plus water dripping from the work.
// Coordinates are local to the work's mount: x along the wall, y up from the
// work's centre, z out from the wall; the wall face is at z = wallZ and the
// floor at y = -height.

const tubeMat = new THREE.MeshPhysicalMaterial({
  color: '#eef3ee',
  roughness: 0.12,
  metalness: 0,
  transparent: true,
  opacity: 0.5,
  clearcoat: 1,
  clearcoatRoughness: 0.1,
  depthWrite: false,
})
const bucketMat = new THREE.MeshStandardMaterial({ color: '#efece2', roughness: 0.55, side: THREE.DoubleSide })
const waterMat = new THREE.MeshPhysicalMaterial({ color: '#8f8460', roughness: 0.05, transparent: true, opacity: 0.85, clearcoat: 1 })
const dropMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0, transparent: true, opacity: 0.7, clearcoat: 1 })

const v = (x, y, z) => new THREE.Vector3(x, y, z)

function Tube({ points, radius = 0.0045 }) {
  const geom = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal')
    return new THREE.TubeGeometry(curve, Math.max(64, points.length * 24), radius, 10, false)
  }, [points, radius])
  return <mesh geometry={geom} material={tubeMat} castShadow />
}

// An oval builder's bucket, about 30 cm tall, with a little water in it.
function Bucket({ position }) {
  const H = 0.3
  const shell = useMemo(() => {
    const pts = [v(0, 0, 0), v(0.115, 0, 0), v(0.118, 0.005, 0), v(0.145, H, 0), v(0.152, H + 0.006, 0), v(0.146, H + 0.01, 0)].map((p) => new THREE.Vector2(p.x, p.y))
    return new THREE.LatheGeometry(pts, 48)
  }, [])
  const handle = useMemo(() => {
    const curve = new THREE.EllipseCurve(0, 0, 0.15, 0.13, 0, Math.PI, false)
    const pts = curve.getPoints(40).map((p) => v(p.x, p.y, 0))
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.003, 6, false)
  }, [])
  return (
    <group position={position} scale={[1.12, 1, 0.9]}>
      <mesh geometry={shell} material={bucketMat} castShadow receiveShadow />
      <mesh position={[0, 0.11, 0]} rotation-x={-Math.PI / 2} material={waterMat}>
        <circleGeometry args={[0.128, 40]} />
      </mesh>
      {/* the handle, folded down against the side */}
      <mesh geometry={handle} position={[0, H - 0.135, 0]} rotation-x={-1.35} material={bucketMat} castShadow />
    </group>
  )
}

// A few drops falling from the work's lowest point, on a loop.
function Drips({ from, floorY }) {
  const refs = [useRef(), useRef(), useRef()]
  const fall = from[1] - floorY
  useFrame(({ clock }) => {
    refs.forEach((r, i) => {
      if (!r.current) return
      const t = (clock.elapsedTime * 0.45 + i / 3) % 1
      // hang and swell for a while, then fall under gravity
      const hang = 0.55
      if (t < hang) {
        r.current.position.set(from[0] + (i - 1) * 0.012, from[1], from[2])
        r.current.scale.setScalar(0.4 + (t / hang) * 0.6)
      } else {
        const ft = (t - hang) / (1 - hang)
        r.current.position.set(from[0] + (i - 1) * 0.012, from[1] - Math.min(fall, 4.9 * ft * ft * 0.7), from[2])
        r.current.scale.set(0.8, 1.4, 0.8)
      }
    })
  })
  return refs.map((r, i) => (
    <mesh key={i} ref={r} material={dropMat}>
      <sphereGeometry args={[0.004, 10, 8]} />
    </mesh>
  ))
}

export default function Fountain({ dims, wallZ, height, bucket = true, drips = true, side = 0.15 }) {
  const floor = -height
  const back = -dims.z / 2 + 0.01 // where the tubes leave the back of the work
  const bx = side
  const bz = wallZ + 0.2
  const rimY = floor + 0.315
  const tubes = useMemo(() => {
    const down = (x, dz) => [v(x, -0.35, wallZ + dz), v(x + 0.01, floor + 0.55, wallZ + dz + 0.005)]
    const toBucket = (dx, depth) => [v(bx - 0.12 + dx, floor + 0.36, bz - 0.12), v(bx - 0.06 + dx, rimY + 0.03, bz - 0.06), v(bx - 0.02 + dx, rimY - 0.02, bz - 0.04), v(bx + dx, floor + depth, bz)]
    return [
      // a loop that swings out and back before dropping down the wall
      [v(-0.01, 0, back), v(-0.05, 0.05, back - 0.03), v(-0.09, 0.02, wallZ + 0.08), v(-0.07, -0.06, wallZ + 0.04), v(-0.05, -0.14, wallZ + 0.025), ...down(-0.045, 0.02), ...toBucket(0, 0.07)],
      [v(0.01, -0.01, back), v(0.04, -0.06, back - 0.02), v(0.03, -0.12, wallZ + 0.05), v(0.0, -0.2, wallZ + 0.03), ...down(-0.015, 0.03), ...toBucket(0.03, 0.09)],
      // a shorter loop that hangs below the bracket
      [v(0, 0.01, back), v(-0.02, -0.04, back - 0.04), v(-0.04, -0.16, wallZ + 0.06), v(-0.01, -0.22, wallZ + 0.05), v(0.02, -0.13, wallZ + 0.035), v(0.005, -0.05, wallZ + 0.02)],
    ]
  }, [back, wallZ, floor, bx, bz, rimY])
  return (
    <group>
      {tubes.map((pts, i) => (
        <Tube key={i} points={pts} />
      ))}
      {bucket && <Bucket position={[bx, floor + 0.002, bz]} />}
      {drips && <Drips from={[0.02, -dims.y / 2, dims.z * 0.15]} floorY={floor} />}
    </group>
  )
}
