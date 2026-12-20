import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import Scene, { sceneBridge } from './Scene.jsx'
import Sidebar from './Sidebar.jsx'
import { useStore } from './store.js'
import { FIXTURE_PRESETS } from './Fixtures.jsx'
import { pickWall, getWall, round } from './geometry.js'
import { loadImageFile, titleFromFilename, fileToDataUrl } from './images.js'

const VIEWS = [
  ['overview', 'Overview'],
  ['eye', 'Eye level'],
  ['plan', 'Plan'],
]

const HINTS = {
  overview: 'Drag to orbit · right-drag to pan · scroll to zoom · drag a work to move it · ⌥-click floor or wall to add',
  eye: 'Drag to look around · W A S D to walk · drag a work to move it · ⌥-click floor or wall to add',
  viewOverview: 'Drag to orbit · scroll to zoom · click a work to go to it',
  viewEye: 'Drag to look around · arrow keys or W A S D to walk · click a work to go to it',
  plan: 'Drag to pan · scroll to zoom · ⌥-click floor to add',
  viewPlan: 'Drag to pan · scroll to zoom',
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
      if (e.key === 'Escape') return s.set({ selectedId: null, menu: null })
      if (s.mode !== 'edit' || !work?.placement) return
      if (work.placement.floor) {
        const step = e.shiftKey ? 0.1 : 0.01
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
        if (e.key === 'Delete' || e.key === 'Backspace') return e.preventDefault(), s.unhangWork(work.id)
        if (!d) return
        e.preventDefault()
        return s.updateWork(work.id, { placement: { floor: true, x: work.placement.x + d[0], z: work.placement.z + d[1] } })
      }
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
  const mode = useStore((s) => s.mode)
  const set = useStore((s) => s.set)
  const hint = mode === 'view' ? HINTS[{ eye: 'viewEye', plan: 'viewPlan', overview: 'viewOverview' }[view]] : HINTS[view]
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
    const files = [...e.dataTransfer.files]
    let offset = 0
    for (const file of files) {
      if (/\.(glb|gltf)$/i.test(file.name)) {
        const id = await s.addObject(await fileToDataUrl(file), titleFromFilename(file.name))
        s.hangWork(id, hit?.wall.id, hit ? hit.u + offset : undefined, v)
        offset += 0.5
        continue
      }
      if (!file.type.startsWith('image/')) continue
      const { dataUrl, aspect } = await loadImageFile(file)
      const id = await s.addWork(dataUrl, aspect, titleFromFilename(file.name))
      s.hangWork(id, hit?.wall.id, hit ? hit.u + offset : undefined, v)
      offset += 0.8
    }
  }

  return (
    <div className={'app ' + mode}>
      <main
        className={'stage' + (dropActive ? ' drop' : '')}
        ref={stage}
        onDragOver={(e) => {
          e.preventDefault()
          setDropActive(true)
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={mode === 'edit' ? onDrop : undefined}
      >
        <Scene />
        <div className="views">
          {VIEWS.map(([id, label]) => (
            <button key={id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="hint">{hint}</div>
        <button className="mode" onClick={() => set({ mode: mode === 'edit' ? 'view' : 'edit', selectedId: null })}>
          {mode === 'edit' ? 'Preview' : 'Edit'}
        </button>
        {mode === 'edit' ? <SelectionBadge /> : <ViewerOverlay />}
        {mode === 'edit' && <AddMenu />}
      </main>
      {mode === 'edit' && <Sidebar />}
    </div>
  )
}

function SelectionBadge() {
  const work = useStore((s) => s.works.find((w) => w.id === s.selectedId))
  const booth = useStore((s) => s.booth)
  if (!work?.placement || work.placement.floor) return null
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

// Viewer mode: gallery wordmark, booth title and a caption for the chosen work.
function ViewerOverlay() {
  const booth = useStore((s) => s.booth)
  const work = useStore((s) => s.works.find((w) => w.id === s.selectedId))
  return (
    <>
      <div className="masthead">
        <div className="logo">SASKIA NEUMAN GALLERY</div>
        <div>{booth.name}</div>
      </div>
      {work && (
        <div className="caption">
          {work.artist && <b>{work.artist}</b>}
          <div>
            <i>{work.title}</i>
            {work.year ? `, ${work.year}` : ''}
          </div>
          <div className="dim">
            {work.heightCm} × {work.widthCm}
            {work.depthCm > 4 ? ` × ${work.depthCm}` : ''} cm
          </div>
        </div>
      )}
    </>
  )
}

// The menu that opens where you click on the floor or a wall.
function AddMenu() {
  const menu = useStore((s) => s.menu)
  const works = useStore((s) => s.works)
  const fileRef = useRef()
  if (!menu) return null
  const s = useStore.getState()
  const close = () => s.set({ menu: null })
  const addBlock = (preset) => {
    const { label, ...f } = FIXTURE_PRESETS[preset]
    s.addFixture({ ...f, placement: { floor: true, x: menu.at.x, z: menu.at.z } })
  }
  const addText = (preset = 'text') => {
    const { label, ...f } = FIXTURE_PRESETS[preset]
    s.addFixture({ ...f, placement: { wall: menu.at.wall, u: menu.at.u, v: menu.at.v } })
  }
  const addImage = async (file) => {
    if (!file) return
    const dataUrl = await fileToDataUrl(file)
    const imageId = await s.addGraphicImage(dataUrl)
    s.addFixture({ type: 'graphic', imageId, title: titleFromFilename(file.name), widthCm: 60, heightCm: 30, depthCm: 0.2, color: '#161616', placement: { wall: menu.at.wall, u: menu.at.u, v: menu.at.v } })
  }
  const stored = works.filter((w) => !w.placement && (menu.kind === 'wall' ? !(w.kind === 'object' && w.mount === 'floor') : w.kind === 'object' && w.mount === 'floor'))
  const place = (w) => {
    if (menu.kind === 'wall') s.hangWork(w.id, menu.at.wall, menu.at.u, s.lockHeight ? undefined : menu.at.v)
    else s.hangWork(w.id, null, menu.at.x, menu.at.z)
    close()
  }
  return (
    <div className="addmenu" style={{ left: menu.x, top: menu.y }} onPointerDown={(e) => e.stopPropagation()}>
      <h3>{menu.kind === 'wall' ? 'Add to this wall' : 'Add to the floor'}</h3>
      {menu.kind === 'floor' ? (
        <>
          <button onClick={() => addBlock('plinth')}>Plinth</button>
          <button onClick={() => addBlock('podium')}>Podium</button>
        </>
      ) : (
        <>
          <button onClick={() => addText('logo')}>Gallery logo</button>
          <button onClick={() => addText('text')}>Text</button>
          <button onClick={() => fileRef.current.click()}>Upload a graphic…</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => addImage(e.target.files[0])} />
        </>
      )}
      {stored.length > 0 && (
        <>
          <h3>{menu.kind === 'wall' ? 'Hang here' : 'Place here'}</h3>
          {stored.slice(0, 8).map((w) => (
            <button key={w.id} className="work" onClick={() => place(w)}>
              {w.title}
            </button>
          ))}
        </>
      )}
      <button className="ghost" onClick={close}>Cancel</button>
    </div>
  )
}
