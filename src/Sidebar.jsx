import { useEffect, useRef, useState } from 'react'
import { useStore } from './store.js'
import { getWalls, getWall, WALL_LABELS, round } from './geometry.js'
import { loadImageFile, titleFromFilename } from './images.js'

// Number input that lets you type freely and commits on blur / Enter.
function NumField({ label, value, onChange, step = 1, min, max, suffix, digits = 1 }) {
  const fmt = (v) => (Number.isFinite(v) ? String(Math.round(v * 10 ** digits) / 10 ** digits) : '')
  const [text, setText] = useState(fmt(value))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(fmt(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const commit = () => {
    const n = parseFloat(text.replace(',', '.'))
    if (!Number.isFinite(n)) return setText(fmt(value))
    const c = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
    onChange(c)
    setText(fmt(c))
  }
  return (
    <label className="field">
      <span>{label}</span>
      <div className="num">
        <input
          inputMode="decimal"
          value={text}
          step={step}
          onFocus={() => (focused.current = true)}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            focused.current = false
            commit()
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.target.blur()}
        />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  )
}

function TextField({ label, value, onChange, placeholder }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function Toggle({ label, checked, onChange }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

const WALL_SWATCHES = ['#ffffff', '#f3f0ea', '#d9d6cf', '#0b1660', '#1f1f1f']
const FLOOR_SWATCHES = ['#b9b9b6', '#8d8c88', '#d8d3c8', '#6b6157']

function Swatches({ label, value, options, onChange }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="swatches">
        {options.map((c) => (
          <button
            key={c}
            className={'sw' + (c === value ? ' on' : '')}
            style={{ background: c }}
            onClick={() => onChange(c)}
            title={c}
          />
        ))}
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} title="Custom colour" />
      </div>
    </div>
  )
}

function BoothPanel() {
  const booth = useStore((s) => s.booth)
  const setBooth = useStore((s) => s.setBooth)
  const showFigure = useStore((s) => s.showFigure)
  const showGrid = useStore((s) => s.showGrid)
  const showFair = useStore((s) => s.showFair)
  const set = useStore((s) => s.set)
  const area = booth.width * booth.depth
  return (
    <details className="panel" open>
      <summary>Booth</summary>
      <div className="grid3">
        <NumField label="Width" suffix="m" digits={2} min={1} max={30} value={booth.width} onChange={(width) => setBooth({ width })} />
        <NumField label="Depth" suffix="m" digits={2} min={1} max={30} value={booth.depth} onChange={(depth) => setBooth({ depth })} />
        <NumField label="Wall height" suffix="m" digits={2} min={1.5} max={8} value={booth.height} onChange={(height) => setBooth({ height })} />
      </div>
      <p className="note">
        Floor area <b>{area.toFixed(1)} m²</b>
      </p>
      <div className="field">
        <span>Walls</span>
        <div className="walls">
          {['back', 'left', 'right', 'front'].map((id) => (
            <Toggle key={id} label={WALL_LABELS[id].replace(' wall', '')} checked={booth.walls[id]} onChange={(on) => setBooth({ walls: { [id]: on } })} />
          ))}
        </div>
      </div>
      <Swatches label="Wall colour" value={booth.wallColor} options={WALL_SWATCHES} onChange={(wallColor) => setBooth({ wallColor })} />
      <Swatches label="Floor" value={booth.floorColor} options={FLOOR_SWATCHES} onChange={(floorColor) => setBooth({ floorColor })} />
      <NumField
        label="Hanging line (centre of works)"
        suffix="cm"
        digits={0}
        min={50}
        max={booth.height * 100}
        value={booth.centreLine * 100}
        onChange={(cm) => setBooth({ centreLine: cm / 100 })}
      />
      <div className="row">
        <Toggle label="Visitor for scale" checked={showFigure} onChange={(showFigure) => set({ showFigure })} />
        <Toggle label="Floor grid (50 cm)" checked={showGrid} onChange={(showGrid) => set({ showGrid })} />
        <Toggle label="Fair around the booth" checked={showFair} onChange={(showFair) => set({ showFair })} />
      </div>
    </details>
  )
}

function placementLabel(work) {
  if (!work.placement) return 'In storage'
  return WALL_LABELS[work.placement.wall]
}

function WorksPanel() {
  const works = useStore((s) => s.works)
  const images = useStore((s) => s.images)
  const selectedId = useStore((s) => s.selectedId)
  const select = useStore((s) => s.select)
  const addWork = useStore((s) => s.addWork)
  const hangWork = useStore((s) => s.hangWork)
  const unhangWork = useStore((s) => s.unhangWork)
  const fileInput = useRef()
  const [busy, setBusy] = useState(false)

  const addFiles = async (files) => {
    setBusy(true)
    try {
      for (const file of files) {
        if (!file.type.startsWith('image/')) continue
        const { dataUrl, aspect } = await loadImageFile(file)
        const id = await addWork(dataUrl, aspect, titleFromFilename(file.name))
        select(id)
      }
    } finally {
      setBusy(false)
    }
  }

  const hung = works.filter((w) => w.placement).length
  return (
    <details className="panel" open>
      <summary>
        Works <small>{hung} of {works.length} hung</small>
      </summary>
      <div
        className="dropzone"
        onClick={() => fileInput.current.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          addFiles([...e.dataTransfer.files])
        }}
      >
        {busy ? 'Adding…' : 'Add photos of works'}
        <small>Click or drop images here. Then drag them onto a wall.</small>
        <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles([...e.target.files])} />
      </div>
      <ul className="works">
        {works.map((w) => (
          <li
            key={w.id}
            className={(w.id === selectedId ? 'on ' : '') + (w.placement ? '' : 'stored')}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('text/work-id', w.id)
              e.dataTransfer.effectAllowed = 'move'
            }}
            onClick={() => select(w.id)}
          >
            <img src={images[w.imageId]} alt="" draggable={false} />
            <div>
              <b>{w.title}</b>
              <small>
                {w.heightCm} × {w.widthCm} cm · {placementLabel(w)}
              </small>
            </div>
            {w.placement ? (
              <button className="mini" title="Take off the wall" onClick={(e) => (e.stopPropagation(), unhangWork(w.id))}>
                Off
              </button>
            ) : (
              <button className="mini" title="Hang on the back wall" onClick={(e) => (e.stopPropagation(), hangWork(w.id))}>
                Hang
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}

// Clear wall space either side of the selected work, to the next work or the wall end.
function gaps(work, works, wall) {
  const half = work.widthCm / 200
  const l = work.placement.u - half
  const r = work.placement.u + half
  let left = l
  let right = wall.length - r
  for (const o of works) {
    if (o.id === work.id || o.placement?.wall !== work.placement.wall) continue
    const oh = o.widthCm / 200
    const ol = o.placement.u - oh
    const or = o.placement.u + oh
    if (or <= l + 0.001) left = Math.min(left, l - or)
    else if (ol >= r - 0.001) right = Math.min(right, ol - r)
    else return { overlap: true, left, right }
  }
  return { left, right }
}

function SelectedPanel() {
  const work = useStore((s) => s.works.find((w) => w.id === s.selectedId))
  const works = useStore((s) => s.works)
  const booth = useStore((s) => s.booth)
  const lockHeight = useStore((s) => s.lockHeight)
  const update = useStore((s) => s.updateWork)
  const hangWork = useStore((s) => s.hangWork)
  const unhangWork = useStore((s) => s.unhangWork)
  const deleteWork = useStore((s) => s.deleteWork)
  const set = useStore((s) => s.set)
  const [keepRatio, setKeepRatio] = useState(true)
  if (!work) return null

  const wall = work.placement && getWall(booth, work.placement.wall)
  const setSize = (key, val) => {
    if (!keepRatio) return update(work.id, { [key]: val })
    const r = work.aspect || work.widthCm / work.heightCm
    if (key === 'widthCm') update(work.id, { widthCm: val, heightCm: round(val / r, 0.1) })
    else update(work.id, { heightCm: val, widthCm: round(val * r, 0.1) })
  }
  const setPlacement = (patch) => update(work.id, { placement: { ...work.placement, ...patch } })
  const g = wall && gaps(work, works, wall)

  return (
    <details className="panel selected" open>
      <summary>Selected work</summary>
      <TextField label="Title" value={work.title} onChange={(title) => update(work.id, { title })} />
      <div className="grid2">
        <TextField label="Artist" value={work.artist} onChange={(artist) => update(work.id, { artist })} />
        <TextField label="Year" value={work.year} onChange={(year) => update(work.id, { year })} />
      </div>
      <div className="grid3">
        <NumField label="Height" suffix="cm" min={1} max={1000} value={work.heightCm} onChange={(v) => setSize('heightCm', v)} />
        <NumField label="Width" suffix="cm" min={1} max={2000} value={work.widthCm} onChange={(v) => setSize('widthCm', v)} />
        <NumField label="Depth" suffix="cm" min={0} max={200} value={work.depthCm} onChange={(depthCm) => update(work.id, { depthCm })} />
      </div>
      <Toggle label="Keep the photo's proportions" checked={keepRatio} onChange={setKeepRatio} />

      {wall ? (
        <>
          <div className="field">
            <span>Wall</span>
            <select value={wall.id} onChange={(e) => setPlacement({ wall: e.target.value })}>
              {getWalls(booth).map((w) => (
                <option key={w.id} value={w.id}>
                  {WALL_LABELS[w.id]} ({w.length.toFixed(2)} m)
                </option>
              ))}
            </select>
          </div>
          <div className="grid2">
            <NumField
              label="Left edge from wall end"
              suffix="cm"
              digits={0}
              value={(work.placement.u - work.widthCm / 200) * 100}
              onChange={(cm) => setPlacement({ u: cm / 100 + work.widthCm / 200 })}
            />
            <NumField
              label="Centre height"
              suffix="cm"
              digits={0}
              value={work.placement.v * 100}
              onChange={(cm) => setPlacement({ v: cm / 100 })}
            />
          </div>
          {g && (
            <p className={'note' + (g.overlap ? ' warn' : '')}>
              {g.overlap
                ? 'Overlaps another work on this wall.'
                : `Space to the left ${Math.round(g.left * 100)} cm · to the right ${Math.round(g.right * 100)} cm`}
            </p>
          )}
          <div className="row">
            <button onClick={() => setPlacement({ u: wall.length / 2 })}>Centre on wall</button>
            <button onClick={() => setPlacement({ v: booth.centreLine })}>On hanging line</button>
          </div>
          <Toggle label="Keep height while dragging" checked={lockHeight} onChange={(lockHeight) => set({ lockHeight })} />
          <div className="row">
            <button onClick={() => unhangWork(work.id)}>Take off wall</button>
            <button className="danger" onClick={() => confirm(`Delete “${work.title}” from this booth?`) && deleteWork(work.id)}>
              Delete
            </button>
          </div>
        </>
      ) : (
        <div className="row">
          {getWalls(booth).map((w) => (
            <button key={w.id} onClick={() => hangWork(work.id, w.id)}>
              Hang on {WALL_LABELS[w.id].replace(' wall', '').toLowerCase()}
            </button>
          ))}
          <button className="danger" onClick={() => confirm(`Delete “${work.title}” from this booth?`) && deleteWork(work.id)}>
            Delete
          </button>
        </div>
      )}
    </details>
  )
}

function FilePanel() {
  const exportPreset = useStore((s) => s.exportPreset)
  const importPreset = useStore((s) => s.importPreset)
  const reset = useStore((s) => s.reset)
  const booth = useStore((s) => s.booth)
  const input = useRef()

  const save = () => {
    const blob = new Blob([JSON.stringify(exportPreset())], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = (booth.name || 'booth').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') + '.booth.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const open = async (file) => {
    try {
      await importPreset(JSON.parse(await file.text()))
    } catch (err) {
      alert('Could not open this file: ' + err.message)
    }
  }
  return (
    <div className="files">
      <button onClick={save}>Save preset</button>
      <button onClick={() => input.current.click()}>Open preset</button>
      <button className="ghost" onClick={() => confirm('Start a new, empty booth? Unsaved work will be lost.') && reset()}>
        New
      </button>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files[0] && open(e.target.files[0])} />
    </div>
  )
}

export default function Sidebar() {
  const name = useStore((s) => s.booth.name)
  const setBooth = useStore((s) => s.setBooth)
  const selectedId = useStore((s) => s.selectedId)
  const scroller = useRef()
  useEffect(() => {
    if (selectedId) scroller.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [selectedId])
  return (
    <aside className="sidebar">
      <header>
        <div className="logo">SASKIA NEUMAN GALLERY</div>
        <h3>Virtual Booth</h3>
        <input className="title" value={name} onChange={(e) => setBooth({ name: e.target.value })} />
      </header>
      <div className="scroll" ref={scroller}>
        <SelectedPanel />
        <WorksPanel />
        <BoothPanel />
      </div>
      <FilePanel />
    </aside>
  )
}
