import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { OrbitControls, OrthographicCamera, Edges, Grid, Html, Environment, Lightformer } from '@react-three/drei'
import { EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { useStore } from './store.js'
import { getWalls, getWall, wallPoint, rayWall, pickWall, round, WALL_THICKNESS } from './geometry.js'
import { carpetTexture } from './textures.js'
import FairHall, { BoothTruss, Person, wallMat } from './FairHall.jsx'

// Lets the HTML side (drag-and-drop, fly-to) reach into the scene.
export const sceneBridge = { camera: null, gl: null, fly: null }

const INK = '#161616'
const BG = '#dedcd6'

function Carpet({ booth }) {
  const tex = useMemo(() => {
    const t = carpetTexture().clone()
    t.repeat.set(booth.width * 1.5, booth.depth * 1.5)
    t.needsUpdate = true
    return t
  }, [booth.width, booth.depth])
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, 0]} receiveShadow>
      <planeGeometry args={[booth.width, booth.depth]} />
      <meshStandardMaterial color={booth.floorColor} roughness={1} bumpMap={tex} bumpScale={1.2} roughnessMap={tex} />
    </mesh>
  )
}

function Walls({ booth }) {
  const T = WALL_THICKNESS
  return getWalls(booth).map((wall) => {
    const mid = wallPoint(wall, wall.length / 2, booth.height / 2, -T / 2)
    return (
      <mesh key={wall.id} position={mid.position} rotation-y={mid.rotationY} material={wallMat(booth.wallColor)} receiveShadow castShadow>
        <boxGeometry args={[wall.length + 2 * T, booth.height, T]} />
      </mesh>
    )
  })
}

const edgeMaterial = new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: 0.85 })

function useImageTexture(dataUrl) {
  return useMemo(() => {
    if (!dataUrl) return null
    const tex = new THREE.TextureLoader().load(dataUrl)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 8
    return tex
  }, [dataUrl])
}

// Where to stand to look at a work: in front of it, at eye height.
export function viewpointFor(work, booth) {
  const wall = getWall(booth, work.placement?.wall)
  if (!wall) return null
  const size = Math.max(work.widthCm, work.heightCm) / 100
  const room = wall.id === 'back' || wall.id === 'front' ? booth.depth : booth.width
  const dist = Math.min(Math.max(size * 1.7, 1.6), room - 0.4)
  const eye = wallPoint(wall, work.placement.u, 1.6, dist).position
  const look = wallPoint(wall, work.placement.u, work.placement.v, 0).position
  return { pos: eye, look }
}

function Artwork({ work }) {
  const booth = useStore((s) => s.booth)
  const dataUrl = useStore((s) => s.images[work.imageId])
  const selected = useStore((s) => s.selectedId === work.id)
  const editing = useStore((s) => s.mode === 'edit')
  const texture = useImageTexture(dataUrl)
  const front = useMemo(() => texture && new THREE.MeshStandardMaterial({ map: texture, roughness: 0.72 }), [texture])
  const drag = useRef(null)

  const onPointerDown = (e) => {
    e.stopPropagation()
    const s = useStore.getState()
    s.select(work.id)
    if (s.mode !== 'edit') {
      const vp = viewpointFor(work, s.booth)
      if (vp && s.view === 'plan') s.setView('overview')
      if (vp) setTimeout(() => sceneBridge.fly?.(vp.pos, vp.look), s.view === 'plan' ? 60 : 0)
      return
    }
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
    if (hit.wall.id !== drag.current.wall) drag.current = { wall: hit.wall.id, du: 0, dv: 0 }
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

  const wall = getWall(booth, work.placement.wall)
  if (!front || !wall) return null
  const w = work.widthCm / 100
  const h = work.heightCm / 100
  const d = Math.max(work.depthCm, 0.5) / 100
  const { position, rotationY } = wallPoint(wall, work.placement.u, work.placement.v, d / 2 + 0.002)
  return (
    <mesh
      position={position}
      rotation-y={rotationY}
      material={[edgeMaterial, edgeMaterial, edgeMaterial, edgeMaterial, front, edgeMaterial]}
      castShadow
      receiveShadow
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerOver={() => (document.body.style.cursor = editing ? 'grab' : 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <boxGeometry args={[w, h, d]} />
      {selected && editing && <Edges color={INK} lineWidth={2} scale={1.012} />}
    </mesh>
  )
}

// Fair lighting: a soft studio environment for reflections and fill,
// one shadow-casting light from above, and the booth's own wall washers.
function Lights({ booth }) {
  const H = booth.height
  return (
    <>
      <Environment resolution={256} frames={1} environmentIntensity={0.55}>
        <color attach="background" args={['#d8d6d0']} />
        {[-12, -4, 4, 12].map((z) => (
          <Lightformer key={z} form="rect" intensity={2.2} color="#fffaf2" position={[0, 9, z]} rotation-x={Math.PI / 2} scale={[40, 1.4, 1]} />
        ))}
        <Lightformer form="rect" intensity={0.6} color="#ffffff" position={[0, 3, 20]} scale={[40, 6, 1]} />
        <Lightformer form="rect" intensity={0.4} color="#ffffff" position={[-20, 3, 0]} rotation-y={Math.PI / 2} scale={[40, 6, 1]} />
      </Environment>
      <hemisphereLight args={['#ffffff', '#8f8c85', 0.25]} />
      <directionalLight
        position={[2.5, 14, 6]}
        intensity={0.9}
        color="#fffaf3"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-bias={-0.0003}
        shadow-normalBias={0.02}
        shadow-radius={6}
      />
      {getWalls(booth).map((wall) => {
        const from = wallPoint(wall, wall.length / 2, H + 0.4, 1.7)
        const to = wallPoint(wall, wall.length / 2, 1.3, 0)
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
      <spotLight ref={light} position={from} angle={1.05} penumbra={1} intensity={5} distance={12} decay={1.5} color="#fff8ee" />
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
      camera.position.set(W * 0.55, 3.4, D / 2 + Math.max(W, D) * 1.15)
      controls?.target.set(0, 1.4, -D * 0.1)
    } else if (view === 'plan') {
      camera.position.set(0, 30, 0.001)
      controls?.target.set(0, 0, 0)
    } else if (view === 'eye') {
      camera.position.set(0, 1.6, D / 2 + 1.8)
      camera.lookAt(0, 1.5, -D / 2)
    }
    controls?.update()
    // only on view change, not on every booth edit
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, controls, camera])
  return null
}

// Smooth camera moves (e.g. to look at a work that was clicked).
function FlyRig() {
  const camera = useThree((s) => s.camera)
  const controls = useThree((s) => s.controls)
  const flight = useRef(null)
  const look = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => {
    sceneBridge.fly = (pos, target) => {
      const dir = new THREE.Vector3()
      camera.getWorldDirection(dir)
      const fromLook = controls?.target ? controls.target.clone() : camera.position.clone().add(dir.multiplyScalar(2))
      flight.current = { fromPos: camera.position.clone(), toPos: new THREE.Vector3(...pos), fromLook, toLook: new THREE.Vector3(...target), t: 0 }
    }
    return () => (sceneBridge.fly = null)
  }, [camera, controls])
  useFrame((_, dt) => {
    const f = flight.current
    if (!f) return
    f.t = Math.min(1, f.t + dt / 1.1)
    const e = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2
    camera.position.lerpVectors(f.fromPos, f.toPos, e)
    look.lerpVectors(f.fromLook, f.toLook, e)
    if (controls?.target) controls.target.copy(look)
    camera.lookAt(look)
    if (f.t >= 1) flight.current = null
  })
  return null
}

// Eye-level walk: drag to look around, W/A/S/D (or arrows when viewing) to walk.
function WalkControls({ booth }) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const keys = useRef({})
  const look = useRef(null)
  const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), [])

  useEffect(() => {
    const el = gl.domElement
    const down = (e) => {
      euler.setFromQuaternion(camera.quaternion)
      look.current = { x: e.clientX, y: e.clientY }
    }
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
    // arrow keys walk only in view mode; in edit mode they nudge the selected work
    const arrows = useStore.getState().mode === 'view'
    const f = (k.KeyW || (arrows && k.ArrowUp) ? 1 : 0) - (k.KeyS || (arrows && k.ArrowDown) ? 1 : 0)
    const r = (k.KeyD || (arrows && k.ArrowRight) ? 1 : 0) - (k.KeyA || (arrows && k.ArrowLeft) ? 1 : 0)
    if (!f && !r) return
    camera.getWorldDirection(fwd)
    fwd.y = 0
    fwd.normalize()
    side.crossVectors(fwd, camera.up).normalize()
    const speed = 1.5 * Math.min(dt, 0.05)
    camera.position.addScaledVector(fwd, f * speed).addScaledVector(side, r * speed)
    const m = 0.3
    camera.position.x = Math.max(-booth.width / 2 + m, Math.min(booth.width / 2 - m, camera.position.x))
    const maxZ = booth.walls.front ? booth.depth / 2 - m : booth.depth / 2 + 3.2
    camera.position.z = Math.max(-booth.depth / 2 + m, Math.min(maxZ, camera.position.z))
    camera.position.y = 1.6
  })
  return null
}

function PlanLabels({ booth }) {
  const W = booth.width
  const D = booth.depth
  const style = { font: '700 12px/1 Protokoll, Helvetica, sans-serif', color: INK, background: '#fafafa', padding: '4px 7px', border: `1px solid ${INK}`, whiteSpace: 'nowrap' }
  return (
    <>
      <Html position={[0, 0.01, D / 2 + 0.45]} center style={style}>{W.toFixed(2)} m</Html>
      <Html position={[W / 2 + 0.8, 0.01, 0]} center style={style}>{D.toFixed(2)} m</Html>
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
  const showFair = useStore((s) => s.showFair)
  const editing = useStore((s) => s.mode === 'edit')
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  sceneBridge.camera = camera
  sceneBridge.gl = gl

  return (
    <>
      <color attach="background" args={[BG]} />
      <fog attach="fog" args={[BG, 24, 70]} />
      <Lights booth={booth} />
      {showFair ? (
        <FairHall booth={booth} showCeiling={view !== 'plan'} />
      ) : (
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.003, 0]} receiveShadow>
          <planeGeometry args={[120, 120]} />
          <meshStandardMaterial color="#a19f99" roughness={0.9} />
        </mesh>
      )}
      <Carpet booth={booth} />
      {showGrid && editing && (
        <Grid
          position={[0, 0.006, 0]}
          args={[booth.width, booth.depth]}
          cellSize={0.5}
          sectionSize={1}
          cellColor="#9d9d99"
          sectionColor="#7f7f7a"
          cellThickness={0.4}
          sectionThickness={0.7}
          fadeDistance={60}
        />
      )}
      <Walls booth={booth} />
      <BoothTruss booth={booth} />
      {works.filter((w) => w.placement).map((w) => (
        <Artwork key={w.id} work={w} />
      ))}
      {showFigure && <Person position={[-booth.width / 2 + 0.9, 0, booth.depth / 2 - 0.6]} rotation={Math.PI * 0.85} height={1.75} color="#55524c" />}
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
          enableDamping
          dampingFactor={0.08}
          maxPolarAngle={Math.PI / 2 - 0.03}
          minDistance={0.5}
          maxDistance={view === 'plan' ? 60 : 16}
          screenSpacePanning
        />
      )}
      <CameraRig booth={booth} view={view} />
      <FlyRig />
      <EffectComposer multisampling={0} enableNormalPass={false}>
        <N8AO aoRadius={0.7} intensity={2.2} distanceFalloff={0.6} quality="medium" halfRes />
        <SMAA />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        <Vignette offset={0.25} darkness={0.35} />
      </EffectComposer>
    </>
  )
}

export default function Scene() {
  return (
    <Canvas
      shadows="soft"
      dpr={[1, 2]}
      camera={{ fov: 45, near: 0.05, far: 200, position: [3, 3.4, 9] }}
      gl={{ preserveDrawingBuffer: true, antialias: false, toneMapping: THREE.NoToneMapping }}
      onPointerMissed={(e) => e.button === 0 && useStore.getState().select(null)}
    >
      <Suspense fallback={null}>
        <SceneContent />
      </Suspense>
    </Canvas>
  )
}
