import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls, OrthographicCamera, Edges, Grid, Html } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from './store.js'
import { getWalls, getWall, wallPoint, rayWall, pickWall, round, WALL_THICKNESS } from './geometry.js'

// Lets the HTML side (drag-and-drop from the sidebar) raycast into the scene.
export const sceneBridge = { camera: null, gl: null }

const ACCENT = '#161616'

function Floor({ booth }) {
  return (
    <group>
      {/* hall floor around the booth */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#8e8d89" roughness={0.95} />
      </mesh>
      {/* booth carpet */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[booth.width, booth.depth]} />
        <meshStandardMaterial color={booth.floorColor} roughness={1} />
      </mesh>
    </group>
  )
}

function Walls({ booth }) {
  const walls = getWalls(booth)
  const T = WALL_THICKNESS
  return walls.map((wall) => {
    const len = wall.length + 2 * T // overlap the corners
    const mid = wallPoint(wall, wall.length / 2, booth.height / 2, -T / 2)
    return (
      <mesh key={wall.id} position={mid.position} rotation-y={mid.rotationY} receiveShadow castShadow>
        <boxGeometry args={[len, booth.height, T]} />
        <meshStandardMaterial color={booth.wallColor} roughness={0.92} />
      </mesh>
    )
  })
}

const sideMaterial = new THREE.MeshStandardMaterial({ color: '#efede8', roughness: 0.8 })

function ArtworkMesh({ work, texture, selected, booth, onPointerDown, onPointerMove, onPointerUp }) {
  const front = useMemo(
    () => new THREE.MeshStandardMaterial({ map: texture, roughness: 0.75 }),
    [texture],
  )
  const wall = getWall(booth, work.placement.wall)
  if (!wall) return null
  const w = work.widthCm / 100
  const h = work.heightCm / 100
  const d = Math.max(work.depthCm, 0.5) / 100
  const { position, rotationY } = wallPoint(wall, work.placement.u, work.placement.v, d / 2 + 0.001)
  const materials = [sideMaterial, sideMaterial, sideMaterial, sideMaterial, front, sideMaterial]
  return (
    <mesh
      position={position}
      rotation-y={rotationY}
      material={materials}
      castShadow
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerOver={() => (document.body.style.cursor = 'grab')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <boxGeometry args={[w, h, d]} />
      {selected && <Edges color={ACCENT} lineWidth={2} scale={1.01} />}
    </mesh>
  )
}

function useImageTexture(dataUrl) {
  return useMemo(() => {
    if (!dataUrl) return null
    const tex = new THREE.TextureLoader().load(dataUrl)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    return tex
  }, [dataUrl])
}

function Artwork({ work }) {
  const booth = useStore((s) => s.booth)
  const dataUrl = useStore((s) => s.images[work.imageId])
  const selected = useStore((s) => s.selectedId === work.id)
  const texture = useImageTexture(dataUrl)
  const drag = useRef(null)

  const onPointerDown = (e) => {
    e.stopPropagation()
    const s = useStore.getState()
    s.select(work.id)
    const wall = getWall(s.booth, work.placement.wall)
    const hit = wall && rayWall(e.ray, wall, s.booth.height)
    if (!hit) return
    e.target.setPointerCapture(e.pointerId)
    drag.current = { wall: wall.id, du: work.placement.u - hit.u, dv: work.placement.v - hit.v }
    s.set({ dragging: true })
    document.body.style.cursor = 'grabbing'
  }

  const onPointerMove = (e) => {
    if (!drag.current) return
    e.stopPropagation()
    const s = useStore.getState()
    const current = s.works.find((w) => w.id === work.id)
    const hit = pickWall(e.ray, s.booth)
    if (!hit || !current?.placement) return
    if (hit.wall.id !== drag.current.wall) {
      // moved onto another wall: centre the work under the cursor
      drag.current = { wall: hit.wall.id, du: 0, dv: 0 }
    }
    const u = round(hit.u + drag.current.du)
    const v = s.lockHeight ? current.placement.v : round(hit.v + drag.current.dv)
    s.updateWork(work.id, { placement: { wall: hit.wall.id, u, v } })
  }

  const onPointerUp = (e) => {
    if (!drag.current) return
    e.target.releasePointerCapture?.(e.pointerId)
    drag.current = null
    useStore.getState().set({ dragging: false })
    document.body.style.cursor = 'grab'
  }

  if (!texture) return null
  return (
    <ArtworkMesh
      work={work}
      texture={texture}
      selected={selected}
      booth={booth}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    />
  )
}

// A 1.75 m visitor for scale, standing in the aisle.
function Figure({ booth }) {
  const x = -booth.width / 2 + 0.9
  const z = booth.depth / 2 - 0.6
  return (
    <group position={[x, 0, z]} rotation-y={Math.PI}>
      <mesh position={[0, 0.78, 0]} castShadow>
        <capsuleGeometry args={[0.15, 1.05, 6, 16]} />
        <meshStandardMaterial color="#9b9a95" roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.62, 0]} castShadow>
        <sphereGeometry args={[0.11, 20, 16]} />
        <meshStandardMaterial color="#9b9a95" roughness={0.9} />
      </mesh>
    </group>
  )
}

function Lights({ booth }) {
  const H = booth.height
  return (
    <>
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#ffffff', '#9a9a96', 0.7]} />
      <directionalLight
        position={[1.5, H + 4, booth.depth / 2 + 4]}
        intensity={1.1}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
        shadow-bias={-0.0004}
      />
      {/* wall washers on the truss */}
      {getWalls(booth).map((wall) => {
        const from = wallPoint(wall, wall.length / 2, H + 0.4, 1.6)
        const to = wallPoint(wall, wall.length / 2, 1.4, 0)
        return <WallWasher key={wall.id} from={from.position} to={to.position} />
      })}
    </>
  )
}

function WallWasher({ from, to }) {
  const light = useRef()
  const target = useMemo(() => new THREE.Object3D(), [])
  useEffect(() => {
    target.position.set(...to)
    target.updateMatrixWorld()
    if (light.current) light.current.target = target
  }, [to, target])
  return (
    <>
      <primitive object={target} />
      <spotLight ref={light} position={from} angle={1.1} penumbra={1} intensity={6} distance={12} decay={1.6} />
    </>
  )
}

function CameraRig({ booth, view }) {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls)
  useEffect(() => {
    const D = booth.depth
    const W = booth.width
    if (view === 'overview') {
      camera.position.set(W * 0.35, booth.height + 1.6, D / 2 + Math.max(W, D) * 1.05)
      controls?.target.set(0, 1.2, -D * 0.1)
    } else if (view === 'plan') {
      camera.position.set(0, 30, 0.001)
      controls?.target.set(0, 0, 0)
    } else if (view === 'eye') {
      camera.position.set(0, 1.6, D / 2 + 1.6)
      camera.rotation.set(0, 0, 0)
      camera.lookAt(0, 1.5, -D / 2)
    }
    controls?.update()
    // only on view change, not on every booth edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, controls, camera])
  return null
}

// Eye-level walk: drag to look around, W/A/S/D to walk.
function WalkControls({ booth }) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const keys = useRef({})
  const look = useRef(null)
  const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), [])

  useEffect(() => {
    euler.setFromQuaternion(camera.quaternion)
    const el = gl.domElement
    const down = (e) => (look.current = { x: e.clientX, y: e.clientY })
    const move = (e) => {
      if (!look.current || useStore.getState().dragging) return
      const dx = e.clientX - look.current.x
      const dy = e.clientY - look.current.y
      look.current = { x: e.clientX, y: e.clientY }
      euler.y += dx * 0.0035
      euler.x = Math.max(-1.2, Math.min(1.2, euler.x + dy * 0.0035))
      camera.quaternion.setFromEuler(euler)
    }
    const up = () => (look.current = null)
    const typing = (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)
    const kd = (e) => !typing(e) && (keys.current[e.code] = true)
    const ku = (e) => (keys.current[e.code] = false)
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
    }
  }, [camera, gl, euler])

  const fwd = useMemo(() => new THREE.Vector3(), [])
  const side = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, dt) => {
    const k = keys.current
    const f = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0)
    const r = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0)
    if (!f && !r) return
    camera.getWorldDirection(fwd)
    fwd.y = 0
    fwd.normalize()
    side.crossVectors(fwd, camera.up).normalize()
    const speed = 1.5 * Math.min(dt, 0.05)
    camera.position.addScaledVector(fwd, f * speed).addScaledVector(side, r * speed)
    const m = 0.3
    camera.position.x = Math.max(-booth.width / 2 + m, Math.min(booth.width / 2 - m, camera.position.x))
    const maxZ = booth.walls.front ? booth.depth / 2 - m : booth.depth / 2 + 5
    camera.position.z = Math.max(-booth.depth / 2 + m, Math.min(maxZ, camera.position.z))
    camera.position.y = 1.6
  })
  return null
}

function PlanLabels({ booth }) {
  const W = booth.width
  const D = booth.depth
  const style = { font: '700 12px/1 Protokoll, Helvetica, sans-serif', color: '#161616', background: '#fafafa', padding: '4px 7px', border: '1px solid #161616', whiteSpace: 'nowrap' }
  return (
    <>
      <Html position={[0, 0.01, D / 2 + 0.35]} center style={style}>{W.toFixed(2)} m</Html>
      <Html position={[W / 2 + 0.7, 0.01, 0]} center style={style}>{D.toFixed(2)} m</Html>
    </>
  )
}

function SceneContent() {
  const booth = useStore((s) => s.booth)
  const works = useStore((s) => s.works)
  const view = useStore((s) => s.view)
  const dragging = useStore((s) => s.dragging)
  const showFigure = useStore((s) => s.showFigure)
  const showGrid = useStore((s) => s.showGrid)
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  sceneBridge.camera = camera
  sceneBridge.gl = gl

  return (
    <>
      <color attach="background" args={['#e9e9e7']} />
      <fog attach="fog" args={['#e9e9e7', 18, 45]} />
      <Lights booth={booth} />
      <Floor booth={booth} />
      {showGrid && (
        <Grid
          position={[0, 0.003, 0]}
          args={[booth.width, booth.depth]}
          cellSize={0.5}
          sectionSize={1}
          cellColor="#a3a39f"
          sectionColor="#8a8a85"
          cellThickness={0.4}
          sectionThickness={0.7}
          fadeDistance={60}
        />
      )}
      <Walls booth={booth} />
      {works.filter((w) => w.placement).map((w) => (
        <Artwork key={w.id} work={w} />
      ))}
      {showFigure && <Figure booth={booth} />}
      {view === 'plan' && (
        <>
          <OrthographicCamera
            makeDefault
            position={[0, 30, 0.001]}
            near={0.1}
            far={100}
            zoom={Math.min(size.width / (booth.width + 2.5), size.height / (booth.depth + 2.5))}
          />
          <PlanLabels booth={booth} />
        </>
      )}
      {view === 'eye' ? (
        <WalkControls booth={booth} />
      ) : (
        <OrbitControls
          makeDefault
          enabled={!dragging}
          enableRotate={view !== 'plan'}
          maxPolarAngle={Math.PI / 2 - 0.02}
          minDistance={0.5}
          maxDistance={30}
          screenSpacePanning
        />
      )}
      <CameraRig booth={booth} view={view} />
    </>
  )
}

export default function Scene() {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ fov: 50, near: 0.05, far: 200, position: [3, 4, 9] }}
      gl={{ preserveDrawingBuffer: true, toneMapping: THREE.NeutralToneMapping }}
      onPointerMissed={(e) => e.button === 0 && useStore.getState().select(null)}
    >
      <Suspense fallback={null}>
        <SceneContent />
      </Suspense>
    </Canvas>
  )
}
