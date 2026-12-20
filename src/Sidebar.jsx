import { useEffect, useRef, useState } from 'react'
import { useStore } from './store.js'
import { getWalls, getWall, WALL_LABELS, round } from './geometry.js'
import { loadImageFile, titleFromFilename, fileToDataUrl } from './images.js'
import { IMAGE_SIZES, saveImage, saveFloorPlan, floorPlanUrl } from './exports.js'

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
  if (work.placement.floor) return work.plinth?.on ? 'On a plinth' : 'On the floor'
  return WALL_LABELS[work.placement.wall]
}

function WorksPanel() {
  const works = useStore((s) => s.works)
  const images = useStore((s) => s.images)
  const selectedId = useStore((s) => s.selectedId)
  const select = useStore((s) => s.select)
  const addWork = useStore((s) => s.addWork)
  const addObject = useStore((s) => s.addObject)
  const hangWork = useStore((s) => s.hangWork)
  const unhangWork = useStore((s) => s.unhangWork)
  const fileInput = useRef()
  const [busy, setBusy] = useState(false)

  const addFiles = async (files) => {
    setBusy(true)
    try {
      for (const file of files) {
        if (/\.(glb|gltf)$/i.test(file.name)) {
          select(await addObject(await fileToDataUrl(file), titleFromFilename(file.name)))
          continue
        }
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
        {busy ? 'Adding…' : 'Add works'}
        <small>Photos of paintings, or 3D models (.glb) of sculptures. Click or drop them here, then drag them onto a wall.</small>
        <input ref={fileInput} type="file" accept="image/*,.glb,.gltf" multiple hidden onChange={(e) => addFiles([...e.target.files])} />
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
            {w.kind === 'object' ? <div className="thumb3d">3D</div> : <img src={images[w.imageId]} alt="" draggable={false} />}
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
              <button className="mini" title="Put it in the booth" onClick={(e) => (e.stopPropagation(), hangWork(w.id))}>
                {w.kind === 'object' && w.mount === 'floor' ? 'Place' : 'Hang'}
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

function ObjectFields({ work, update, hangWork }) {
  const setMount = (mount) => {
    update(work.id, { mount, placement: null })
    setTimeout(() => hangWork(work.id), 0)
  }
  const setRot = (i, deg) => update(work.id, { rotation: work.rotation.map((r, k) => (k === i ? ((deg % 360) + 360) % 360 : r)) })
  const plinth = work.plinth || { on: false, widthCm: 40, depthCm: 40, heightCm: 90 }
  return (
    <>
      <NumField label="Real size (longest side)" suffix="cm" min={1} max={1000} value={work.sizeCm} onChange={(sizeCm) => update(work.id, { sizeCm })} />
      <p className="note">
        {work.widthCm} w × {work.heightCm} h × {work.depthCm} d cm
      </p>
      <div className="field">
        <span>Turn the model upright (degrees)</span>
        <div className="grid3">
          {['Tilt', 'Turn', 'Roll'].map((label, i) => (
            <div key={label} className="rot">
              <NumField label={label} suffix="°" digits={0} value={work.rotation[i]} onChange={(d) => setRot(i, d)} />
              <button className="mini" onClick={() => setRot(i, work.rotation[i] + 90)}>+90°</button>
            </div>
          ))}
        </div>
      </div>
      <div className="field">
        <span>Mounted</span>
        <select value={work.mount} onChange={(e) => setMount(e.target.value)}>
          <option value="wall">On the wall, on a bracket</option>
          <option value="floor">On the floor or a plinth</option>
        </select>
      </div>
      {work.mount === 'wall' ? (
        <>
          <NumField label="Distance from wall (bracket)" suffix="cm" digits={0} min={0} max={200} value={work.bracketCm} onChange={(bracketCm) => update(work.id, { bracketCm })} />
          <Toggle label="Tubes running down to the floor" checked={!!work.fountain?.on} onChange={(on) => update(work.id, { fountain: { bucket: true, drips: true, sideCm: 15, ...work.fountain, on } })} />
          {work.fountain?.on && (
            <div className="row">
              <Toggle label="Bucket of water" checked={work.fountain.bucket !== false} onChange={(bucket) => update(work.id, { fountain: { ...work.fountain, bucket } })} />
              <Toggle label="Dripping water" checked={work.fountain.drips !== false} onChange={(drips) => update(work.id, { fountain: { ...work.fountain, drips } })} />
              <NumField label="Bucket to the side" suffix="cm" digits={0} min={-100} max={100} value={work.fountain.sideCm ?? 15} onChange={(sideCm) => update(work.id, { fountain: { ...work.fountain, sideCm } })} />
            </div>
          )}
        </>
      ) : (
        <>
          <Toggle label="On a plinth" checked={plinth.on} onChange={(on) => update(work.id, { plinth: { ...plinth, on } })} />
          {plinth.on && (
            <div className="grid3">
              <NumField label="Plinth w" suffix="cm" digits={0} min={5} value={plinth.widthCm} onChange={(widthCm) => update(work.id, { plinth: { ...plinth, widthCm } })} />
              <NumField label="Plinth d" suffix="cm" digits={0} min={5} value={plinth.depthCm} onChange={(depthCm) => update(work.id, { plinth: { ...plinth, depthCm } })} />
              <NumField label="Plinth h" suffix="cm" digits={0} min={1} value={plinth.heightCm} onChange={(heightCm) => update(work.id, { plinth: { ...plinth, heightCm } })} />
            </div>
          )}
        </>
      )}
    </>
  )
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

  const onFloor = work.placement?.floor
  const wall = work.placement && !onFloor && getWall(booth, work.placement.wall)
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
      {work.kind === 'object' ? (
        <ObjectFields work={work} update={update} hangWork={hangWork} />
      ) : (
        <>
          <div className="grid3">
            <NumField label="Height" suffix="cm" min={1} max={1000} value={work.heightCm} onChange={(v) => setSize('heightCm', v)} />
            <NumField label="Width" suffix="cm" min={1} max={2000} value={work.widthCm} onChange={(v) => setSize('widthCm', v)} />
            <NumField label="Depth" suffix="cm" min={0} max={200} value={work.depthCm} onChange={(depthCm) => update(work.id, { depthCm })} />
          </div>
          <Toggle label="Keep the photo's proportions" checked={keepRatio} onChange={setKeepRatio} />
        </>
      )}

      {onFloor ? (
        <>
          <div className="grid2">
            <NumField label="From centre, across" suffix="cm" digits={0} value={work.placement.x * 100} onChange={(cm) => setPlacement({ x: cm / 100 })} />
            <NumField label="From centre, depth" suffix="cm" digits={0} value={work.placement.z * 100} onChange={(cm) => setPlacement({ z: cm / 100 })} />
          </div>
          <div className="row">
            <button onClick={() => unhangWork(work.id)}>Take out</button>
            <button className="danger" onClick={() => confirm(`Delete “${work.title}” from this booth?`) && deleteWork(work.id)}>
              Delete
            </button>
          </div>
        </>
      ) : wall ? (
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
      ) : work.kind === 'object' && work.mount === 'floor' ? (
        <div className="row">
          <button onClick={() => hangWork(work.id)}>Place in the booth</button>
        </div>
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

const FIXTURE_NAMES = { plinth: 'Plinth', podium: 'Podium', graphic: 'Wall graphic' }
const fixtureName = (f) => (f.type === 'graphic' ? (f.imageId ? f.title || 'Logo / graphic' : `“${(f.text || '').split('\n')[0]}”`) : FIXTURE_NAMES[f.type])

function FixturePanel() {
  const f = useStore((s) => s.fixtures.find((x) => x.id === s.selectedId))
  const booth = useStore((s) => s.booth)
  const update = useStore((s) => s.updateFixture)
  const remove = useStore((s) => s.deleteFixture)
  if (!f) return null
  const up = (patch) => update(f.id, patch)
  const setPlacement = (patch) => up({ placement: { ...f.placement, ...patch } })
  const colours = f.type === 'graphic' ? ['#161616', '#ffffff', '#0b1660', '#b42318', '#8a6a3f'] : ['#f6f5f1', '#e4e0d7', '#bdb9b0', '#161616', '#0b1660']
  return (
    <details className="panel selected" open>
      <summary>{f.type === 'graphic' ? 'Wall graphic' : FIXTURE_NAMES[f.type]}</summary>
      {f.type === 'graphic' ? (
        <>
          {!f.imageId && (
            <label className="field">
              <span>Text (Enter for a new line)</span>
              <textarea rows={2} value={f.text} onChange={(e) => up({ text: e.target.value })} />
            </label>
          )}
          <div className="grid2">
            <NumField label="Width" suffix="cm" digits={0} min={2} max={2000} value={f.widthCm} onChange={(widthCm) => up({ widthCm })} />
            <NumField label="Height (follows width)" suffix="cm" digits={1} value={f.heightCm} onChange={() => {}} />
          </div>
          {!f.imageId && <Swatches label="Colour" value={f.color} options={colours} onChange={(color) => up({ color })} />}
          <div className="field">
            <span>Wall</span>
            <select value={f.placement.wall} onChange={(e) => setPlacement({ wall: e.target.value })}>
              {getWalls(booth).map((w) => (
                <option key={w.id} value={w.id}>{WALL_LABELS[w.id]}</option>
              ))}
            </select>
          </div>
          <div className="grid2">
            <NumField label="Left edge from wall end" suffix="cm" digits={0} value={(f.placement.u - f.widthCm / 200) * 100} onChange={(cm) => setPlacement({ u: cm / 100 + f.widthCm / 200 })} />
            <NumField label="Centre height" suffix="cm" digits={0} value={f.placement.v * 100} onChange={(cm) => setPlacement({ v: cm / 100 })} />
          </div>
          <div className="row">
            <button onClick={() => setPlacement({ u: getWall(booth, f.placement.wall).length / 2 })}>Centre on wall</button>
          </div>
        </>
      ) : (
        <>
          <div className="grid3">
            <NumField label="Width" suffix="cm" digits={0} min={5} max={1000} value={f.widthCm} onChange={(widthCm) => up({ widthCm })} />
            <NumField label="Depth" suffix="cm" digits={0} min={5} max={1000} value={f.depthCm} onChange={(depthCm) => up({ depthCm })} />
            <NumField label="Height" suffix="cm" digits={0} min={1} max={300} value={f.heightCm} onChange={(heightCm) => up({ heightCm })} />
          </div>
          <Swatches label="Colour" value={f.color} options={colours} onChange={(color) => up({ color })} />
          <div className="grid3">
            <NumField label="Turn" suffix="°" digits={0} value={f.rotation || 0} onChange={(rotation) => up({ rotation: ((rotation % 360) + 360) % 360 })} />
            <NumField label="Across" suffix="cm" digits={0} value={f.placement.x * 100} onChange={(cm) => setPlacement({ x: cm / 100 })} />
            <NumField label="Depth pos." suffix="cm" digits={0} value={f.placement.z * 100} onChange={(cm) => setPlacement({ z: cm / 100 })} />
          </div>
          <p className="note">Drag it across the floor to move it. Across and depth are measured from the middle of the booth.</p>
        </>
      )}
      <div className="row">
        <button className="danger" onClick={() => remove(f.id)}>Delete</button>
      </div>
    </details>
  )
}

function FixturesPanel() {
  const fixtures = useStore((s) => s.fixtures)
  const selectedId = useStore((s) => s.selectedId)
  const select = useStore((s) => s.select)
  return (
    <details className="panel" open>
      <summary>
        Plinths &amp; graphics <small>{fixtures.length}</small>
      </summary>
      {fixtures.length === 0 ? (
        <p className="note">Option-click (⌥) the floor to add a plinth or podium, or a wall to add text, a logo or a graphic.</p>
      ) : (
        <ul className="works">
          {fixtures.map((f) => (
            <li key={f.id} className={f.id === selectedId ? 'on' : ''} onClick={() => select(f.id)}>
              <div className="thumb3d">{f.type === 'graphic' ? 'Aa' : '▭'}</div>
              <div>
                <b>{fixtureName(f)}</b>
                <small>
                  {f.type === 'graphic' ? `${Math.round(f.widthCm)} cm wide · ${WALL_LABELS[f.placement?.wall] || ''}` : `${f.widthCm} × ${f.depthCm} × ${f.heightCm} cm`}
                </small>
              </div>
              <span />
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

function ExportPanel() {
  const [sizeId, setSizeId] = useState('16:9')
  const [format, setFormat] = useState('png')
  const [busy, setBusy] = useState(false)
  const image = async () => {
    setBusy(true)
    try {
      await saveImage({ sizeId, format })
    } catch (err) {
      alert('Could not save the image: ' + err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="panel" open>
      <summary>Export</summary>
      <div className="grid2">
        <label className="field">
          <span>Image size</span>
          <select value={sizeId} onChange={(e) => setSizeId(e.target.value)}>
            {IMAGE_SIZES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Format</span>
          <select value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="png">PNG</option>
            <option value="jpg">JPG</option>
          </select>
        </label>
      </div>
      <button className="wide" onClick={image} disabled={busy}>{busy ? 'Rendering…' : 'Save image of this view'}</button>
      <p className="note">Saves exactly what the camera sees now, at the size above.</p>
      <div className="files flat">
        <button onClick={() => window.open(floorPlanUrl(), '_blank')}>View floor plan</button>
        <button onClick={saveFloorPlan}>Download PDF</button>
      </div>
      <p className="note">A3 vector floor plan with wall dimensions, plinths and podiums, and a numbered list of the works.</p>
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
        <FixturePanel />
        <WorksPanel />
        <FixturesPanel />
        <BoothPanel />
        <ExportPanel />
      </div>
      <FilePanel />
    </aside>
  )
}
