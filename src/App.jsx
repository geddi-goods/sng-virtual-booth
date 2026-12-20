import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import Scene, { sceneBridge } from './Scene.jsx'
import Sidebar from './Sidebar.jsx'
import { useStore } from './store.js'
import { pickWall, getWall, round } from './geometry.js'
import { loadImageFile, titleFromFilename } from './images.js'

const VIEWS = [
  ['overview', 'Overview'],
  ['eye', 'Eye level'],
  ['plan', 'Plan'],
]

const HINTS = {
  overview: 'Drag to orbit · right-drag to pan · scroll to zoom · drag a work to move it',
  eye: 'Drag to look around · W A S D to walk · drag a work to move it',
  plan: 'Drag to pan · scroll to zoom',
}

// Where on the walls a screen point lands.
function wallAt(clientX, clientY) {
  const { camera, gl } = sceneBridge
  if (!camera || !gl) return null
  const rect = gl.domElement.getBoundingClientRect()
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  )
  const ray = new THREE.Raycaster()
  ray.setFromCamera(ndc, camera)
  return pickWall(ray.ray, useStore.getState().booth)
}

function useKeyboard() {
  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      const s = useStore.getState()
      const work = s.works.find((w) => w.id === s.selectedId)
      if (e.key === 'Escape') return s.select(null)
      if (!work?.placement) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        return s.unhangWork(work.id)
      }
      const step = e.shiftKey ? 0.1 : 0.01
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key]
      if (!d) return
      e.preventDefault()
      const { u, v, wall } = work.placement
      s.updateWork(work.id, { placement: { wall, u: round(u + d[0]), v: round(v + d[1]) } })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export default function App() {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const [dropActive, setDropActive] = useState(false)
  const stage = useRef()
  useKeyboard()

  const onDrop = async (e) => {
    e.preventDefault()
    setDropActive(false)
    const s = useStore.getState()
    const hit = wallAt(e.clientX, e.clientY)
    const v = (hit && !s.lockHeight) ? hit.v : undefined
    const workId = e.dataTransfer.getData('text/work-id')
    if (workId) {
      s.hangWork(workId, hit?.wall.id, hit?.u, v)
      return
    }
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))
    let offset = 0
    for (const file of files) {
      const { dataUrl, aspect } = await loadImageFile(file)
      const id = await s.addWork(dataUrl, aspect, titleFromFilename(file.name))
      s.hangWork(id, hit?.wall.id, hit ? hit.u + offset : undefined, v)
      offset += 0.8
    }
  }

  return (
    <div className="app">
      <main
        className={'stage' + (dropActive ? ' drop' : '')}
        ref={stage}
        onDragOver={(e) => {
          e.preventDefault()
          setDropActive(true)
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={onDrop}
      >
        <Scene />
        <div className="views">
          {VIEWS.map(([id, label]) => (
            <button key={id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="hint">{HINTS[view]}</div>
        <SelectionBadge />
      </main>
      <Sidebar />
    </div>
  )
}

function SelectionBadge() {
  const work = useStore((s) => s.works.find((w) => w.id === s.selectedId))
  const booth = useStore((s) => s.booth)
  if (!work?.placement) return null
  const wall = getWall(booth, work.placement.wall)
  if (!wall) return null
  const left = (work.placement.u - work.widthCm / 200) * 100
  const bottom = (work.placement.v - work.heightCm / 200) * 100
  return (
    <div className="badge">
      <b>{work.title}</b> · {Math.round(left)} cm from left · bottom {Math.round(bottom)} cm · centre{' '}
      {Math.round(work.placement.v * 100)} cm
      <span className="keys">← → ↑ ↓ nudge 1 cm (shift 10 cm) · Delete takes it off the wall</span>
    </div>
  )
}
