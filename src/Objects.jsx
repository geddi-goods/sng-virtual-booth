import { useEffect, useMemo, useState } from 'react'
import { Edges } from '@react-three/drei'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { useStore } from './store.js'
import { getWall, wallPoint } from './geometry.js'
import { useWorkPointer } from './interaction.js'
import Fountain from './Fountain.jsx'

const INK = '#161616'
const steel = new THREE.MeshStandardMaterial({ color: '#b9bbbd', metalness: 0.9, roughness: 0.3 })
const plinthMat = new THREE.MeshStandardMaterial({ color: '#f6f5f1', roughness: 0.85 })
const pickMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })

const modelCache = new Map()
function loadModel(dataUrl) {
  if (!modelCache.has(dataUrl)) {
    modelCache.set(
      dataUrl,
      fetch(dataUrl)
        .then((r) => r.arrayBuffer())
        .then((buf) => new Promise((res, rej) => new GLTFLoader().parse(buf, '', (g) => res(g.scene), rej))),
    )
  }
  return modelCache.get(dataUrl)
}

function useModel(dataUrl) {
  const [scene, setScene] = useState(null)
  useEffect(() => {
    let alive = true
    if (dataUrl) loadModel(dataUrl).then((s) => alive && setScene(s), (err) => console.error('Model failed to load', err))
    return () => (alive = false)
  }, [dataUrl])
  return scene
}

// The model, centred, turned by the work's rotation and scaled so its longest side is sizeCm.
// Returns the prepared object and its real dimensions (in the mount's frame).
function usePreparedModel(scene, sizeCm, rotation) {
  return useMemo(() => {
    if (!scene) return null
    const root = new THREE.Group()
    const model = scene.clone(true)
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true
        o.receiveShadow = true
      }
    })
    const turn = new THREE.Group()
    turn.rotation.set(...rotation.map((d) => THREE.MathUtils.degToRad(d)))
    turn.add(model)
    root.add(turn)
    let box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const k = sizeCm / 100 / Math.max(size.x, size.y, size.z, 1e-6)
    root.scale.setScalar(k)
    root.updateMatrixWorld(true)
    box = new THREE.Box3().setFromObject(root)
    const centre = box.getCenter(new THREE.Vector3())
    root.position.sub(centre)
    const dims = box.getSize(new THREE.Vector3())
    return { root, dims }
  }, [scene, sizeCm, rotation])
}

export default function ObjectWork({ work }) {
  const booth = useStore((s) => s.booth)
  const dataUrl = useStore((s) => s.images[work.imageId])
  const selected = useStore((s) => s.selectedId === work.id)
  const editing = useStore((s) => s.mode === 'edit')
  const updateWork = useStore((s) => s.updateWork)
  const scene = useModel(dataUrl)
  const prepared = usePreparedModel(scene, work.sizeCm, work.rotation)
  const pointer = useWorkPointer(work)

  // keep the work's listed dimensions in step with the model
  useEffect(() => {
    if (!prepared) return
    const r = (x) => Math.round(x * 1000) / 10
    const d = { widthCm: r(prepared.dims.x), heightCm: r(prepared.dims.y), depthCm: r(prepared.dims.z) }
    if (d.widthCm !== work.widthCm || d.heightCm !== work.heightCm || d.depthCm !== work.depthCm) updateWork(work.id, d)
  }, [prepared, work.id, work.widthCm, work.heightCm, work.depthCm, updateWork])

  if (!prepared || !work.placement) return null
  const { dims } = prepared
  const picker = (
    <mesh material={pickMat} {...pointer}>
      <boxGeometry args={[dims.x, dims.y, dims.z]} />
      {selected && editing && <Edges color={INK} lineWidth={1.5} scale={1.04} />}
    </mesh>
  )

  if (work.placement.floor) {
    const p = work.plinth?.on ? work.plinth : null
    const ph = p ? p.heightCm / 100 : 0
    return (
      <group position={[work.placement.x, 0, work.placement.z]}>
        {p && (
          <mesh material={plinthMat} position={[0, ph / 2, 0]} castShadow receiveShadow {...pointer}>
            <boxGeometry args={[p.widthCm / 100, ph, p.depthCm / 100]} />
          </mesh>
        )}
        <group position={[0, ph + dims.y / 2, 0]}>
          <primitive object={prepared.root} />
          {picker}
        </group>
      </group>
    )
  }

  const wall = getWall(booth, work.placement.wall)
  if (!wall) return null
  const arm = work.bracketCm / 100
  const { position, rotationY } = wallPoint(wall, work.placement.u, work.placement.v, arm + dims.z / 2)
  // steel L-bracket: a plate screwed to the wall, an arm reaching into the back of the work
  const armLen = arm + dims.z * 0.25
  return (
    <group position={position} rotation-y={rotationY}>
      <primitive object={prepared.root} />
      {picker}
      {arm > 0 && (
        <group position={[0, -dims.y * 0.05, -dims.z / 2 - arm]}>
          <mesh material={steel} position={[0, -0.045, 0.002]} castShadow>
            <boxGeometry args={[0.03, 0.12, 0.004]} />
          </mesh>
          <mesh material={steel} position={[0, 0, armLen / 2]} castShadow>
            <boxGeometry args={[0.03, 0.004, armLen]} />
          </mesh>
        </group>
      )}
      {work.fountain?.on && (
        <Fountain
          dims={dims}
          wallZ={-dims.z / 2 - arm}
          height={work.placement.v}
          bucket={work.fountain.bucket !== false}
          drips={work.fountain.drips !== false}
          side={(work.fountain.sideCm ?? 15) / 100}
        />
      )}
    </group>
  )
}
