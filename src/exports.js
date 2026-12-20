// Exports: a still image of the current view, and a vector floor plan as PDF.
import { jsPDF } from 'jspdf'
import { useStore } from './store.js'
import { sceneBridge } from './interaction.js'
import { getWalls, getWall, WALL_THICKNESS, WALL_LABELS } from './geometry.js'

export const IMAGE_SIZES = [
  { id: '16:9', label: '16:9 · 1920 × 1080', width: 1920, height: 1080 },
  { id: '16:9-4k', label: '16:9 · 3840 × 2160', width: 3840, height: 2160 },
  { id: '4:3', label: '4:3 · 1600 × 1200', width: 1600, height: 1200 },
  { id: '1:1', label: '1:1 · 1500 × 1500', width: 1500, height: 1500 },
  { id: '4:5', label: '4:5 · 1350 × 1688', width: 1350, height: 1688 },
]

const VIEW_NAMES = { overview: 'overview', eye: 'eye-level', plan: 'plan' }

function fileBase() {
  const s = useStore.getState()
  return (s.booth.name || 'booth').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'booth'
}

function download(blob, name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

// Render the current camera view at the chosen size and download it.
export async function saveImage({ sizeId = '16:9', format = 'png' } = {}) {
  const size = IMAGE_SIZES.find((s) => s.id === sizeId) || IMAGE_SIZES[0]
  if (!sceneBridge.capture) throw new Error('The 3D view is not ready yet')
  const s = useStore.getState()
  const keep = { selectedId: s.selectedId, menu: s.menu }
  s.set({ selectedId: null, menu: null }) // no selection outlines in the picture
  try {
    const type = format === 'jpg' ? 'image/jpeg' : 'image/png'
    const blob = await sceneBridge.capture({ width: size.width, height: size.height, type, quality: 0.93 })
    if (!blob) throw new Error('The browser could not create the image')
    download(blob, `${fileBase()}-${VIEW_NAMES[s.view] || 'view'}.${format}`)
  } finally {
    useStore.getState().set(keep)
  }
}

// ---------------------------------------------------------------- floor plan

const cm = (m) => Math.round(m * 100)
const metres = (m) => `${m.toFixed(2)} m`
const dims = (w, d, h) => [w, d, h].filter((v) => v != null).map((v) => Math.round(v * 10) / 10).join(' × ') + ' cm'
const SCALES = [10, 20, 25, 50, 100, 200]

function workLabel(w) {
  const bits = [w.artist, w.title].filter(Boolean)
  return bits.join(', ') + (w.year ? `, ${w.year}` : '')
}

// Location of a work in words, for the legend.
function where(booth, p) {
  if (!p) return ''
  if (p.floor) {
    const fromLeft = p.x + booth.width / 2
    const fromBack = p.z + booth.depth / 2
    return `Floor · centre ${metres(fromLeft)} from left, ${metres(fromBack)} from back`
  }
  const wall = WALL_LABELS[p.wall] || p.wall
  return `${wall} · centre ${metres(p.u)} from left end, ${cm(p.v)} cm high`
}

export function floorPlanPdf() {
  const s = useStore.getState()
  const booth = s.booth
  const W = booth.width
  const D = booth.depth
  const T = WALL_THICKNESS
  const walls = getWalls(booth)
  const works = s.works.filter((w) => w.placement)
  const fixtures = s.fixtures.filter((f) => f.placement)

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' })
  const PW = 420
  const PH = 297
  const M = 14
  const legendX = 292 // right-hand column

  // pick the largest standard scale where the booth plus dimensions fits
  const areaW = legendX - M - 16
  const areaH = PH - 2 * M - 34
  const scale = SCALES.find((sc) => ((W + 1.6) * 1000) / sc <= areaW && ((D + 1.6) * 1000) / sc <= areaH) || 500
  const k = 1000 / scale // mm on paper per metre
  const ox = M + 8 + (areaW - W * k) / 2
  const oy = M + 30 + (areaH - D * k) / 2
  const P = (x, z) => [ox + (x + W / 2) * k, oy + (z + D / 2) * k]

  const ink = () => doc.setDrawColor(22, 22, 22).setTextColor(22, 22, 22)
  ink()
  doc.setLineDashPattern([], 0)

  // ---- header
  doc.setFont('helvetica', 'bold').setFontSize(15).text('SASKIA NEUMAN GALLERY', M, M + 6)
  doc.setFont('helvetica', 'normal').setFontSize(10)
  doc.text(booth.name || 'Booth', M, M + 12)
  doc.setFontSize(8).setTextColor(110)
  doc.text(
    `Floor plan · scale 1:${scale} at A3 · interior ${metres(W)} × ${metres(D)} = ${(W * D).toFixed(1)} m² · wall height ${metres(booth.height)} · ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    M,
    M + 17,
  )
  ink()
  doc.setLineWidth(0.3).line(M, M + 20, PW - M, M + 20)

  // ---- floor
  const poly = (pts, style) => {
    const [x0, y0] = pts[0]
    doc.lines(pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]), x0, y0, [1, 1], style, true)
  }
  doc.setFillColor(244, 243, 240).setLineWidth(0.15)
  poly([P(-W / 2, -D / 2), P(W / 2, -D / 2), P(W / 2, D / 2), P(-W / 2, D / 2)], 'F')

  // open sides (no wall) are dashed
  const sides = {
    back: [P(-W / 2, -D / 2), P(W / 2, -D / 2)],
    front: [P(-W / 2, D / 2), P(W / 2, D / 2)],
    left: [P(-W / 2, -D / 2), P(-W / 2, D / 2)],
    right: [P(W / 2, -D / 2), P(W / 2, D / 2)],
  }
  doc.setLineWidth(0.2).setLineDashPattern([1.5, 1.2], 0)
  for (const [id, [a, b]] of Object.entries(sides)) if (!booth.walls[id]) doc.line(a[0], a[1], b[0], b[1])
  doc.setLineDashPattern([], 0)
  if (!booth.walls.front) {
    doc.setFontSize(8).setTextColor(110)
    doc.text('AISLE · OPEN SIDE', ox + (W * k) / 2, oy + D * k + 5, { align: 'center' })
    ink()
  }

  // ---- walls (grey, thickness outside the floor)
  const wallPt = (wall, u, off) => {
    const x = wall.start[0] + wall.dir[0] * u + wall.normal[0] * off
    const z = wall.start[1] + wall.dir[1] * u + wall.normal[1] * off
    return P(x, z)
  }
  doc.setFillColor(205, 203, 198).setLineWidth(0.35)
  for (const wall of walls) {
    poly([wallPt(wall, -T, 0), wallPt(wall, wall.length + T, 0), wallPt(wall, wall.length + T, -T), wallPt(wall, -T, -T)], 'FD')
  }

  // ---- dimension lines
  const dimLine = (a, b, offN, text) => {
    // a, b in paper mm; offset perpendicular by offN mm
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    const nx = -dy / len
    const ny = dx / len
    const A = [a[0] + nx * offN, a[1] + ny * offN]
    const B = [b[0] + nx * offN, b[1] + ny * offN]
    doc.setLineWidth(0.12)
    doc.line(a[0] + nx * 1, a[1] + ny * 1, A[0] + nx * 1.5, A[1] + ny * 1.5)
    doc.line(b[0] + nx * 1, b[1] + ny * 1, B[0] + nx * 1.5, B[1] + ny * 1.5)
    doc.setLineWidth(0.2).line(A[0], A[1], B[0], B[1])
    const tick = (p) => doc.setLineWidth(0.35).line(p[0] - 1.1 * (dx / len - nx) / 1.4, p[1] - 1.1 * (dy / len - ny) / 1.4, p[0] + 1.1 * (dx / len - nx) / 1.4, p[1] + 1.1 * (dy / len - ny) / 1.4)
    tick(A)
    tick(B)
    const angle = (-Math.atan2(dy, dx) * 180) / Math.PI
    const mx = (A[0] + B[0]) / 2 - nx * 1.2
    const my = (A[1] + B[1]) / 2 - ny * 1.2
    doc.setFontSize(8)
    const half = doc.getTextWidth(text) / 2
    doc.text(text, mx - (dx / len) * half, my - (dy / len) * half, { angle })
  }
  const outer = T * k
  dimLine(P(-W / 2, -D / 2), P(W / 2, -D / 2), -(outer + 7), `${metres(W)} interior`)
  dimLine(P(-W / 2, D / 2), P(-W / 2, -D / 2), -(outer + 7), `${metres(D)} interior`)
  // wall lengths as built (with thickness), on the outside of each side wall
  if (booth.walls.right) dimLine(P(W / 2, -D / 2 - T), P(W / 2, D / 2), -(outer + 7), `${metres(D + T)} wall`)
  if (booth.walls.back) dimLine(P(-W / 2 - (booth.walls.left ? T : 0), -D / 2), P(W / 2 + (booth.walls.right ? T : 0), -D / 2), -(outer + 15), `${metres(W + (booth.walls.left ? T : 0) + (booth.walls.right ? T : 0))} wall, ${cm(T)} cm thick`)

  // ---- small helpers
  const tag = (x, y, label, filled = true) => {
    doc.setLineWidth(0.2).setFillColor(22, 22, 22)
    doc.circle(x, y, 2.3, filled ? 'F' : 'S')
    doc.setFont('helvetica', 'bold').setFontSize(6.5)
    if (filled) doc.setTextColor(255)
    doc.text(String(label), x, y + 0.85, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    ink()
  }
  const rotRect = (cx, cz, w, d, deg) => {
    const r = (deg * Math.PI) / 180
    const c = Math.cos(r)
    const sn = Math.sin(r)
    return [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ].map(([x, z]) => P(cx + x * c + z * sn, cz - x * sn + z * c))
  }
  const short = (t, n = 34) => (t.length > n ? t.slice(0, n - 1) + '…' : t)

  // ---- plinths, podiums, wall graphics
  const fixtureRows = []
  let letter = 0
  for (const f of fixtures) {
    const id = String.fromCharCode(65 + (letter++ % 26))
    if (f.type === 'graphic') {
      const wall = getWall(booth, f.placement.wall)
      if (!wall) continue
      const a = wallPt(wall, f.placement.u - f.widthCm / 200, 0.06)
      const b = wallPt(wall, f.placement.u + f.widthCm / 200, 0.06)
      doc.setLineWidth(0.5).setLineDashPattern([1, 0.8], 0).line(a[0], a[1], b[0], b[1]).setLineDashPattern([], 0)
      const m = wallPt(wall, f.placement.u, 0.06 + 4.5 / k)
      tag(m[0], m[1], id, false)
      const what = f.imageId ? 'Logo / graphic' : `Text “${short(f.text || '', 40)}”`
      fixtureRows.push([id, what, `${Math.round(f.widthCm)} × ${Math.round(f.heightCm)} cm`, where(booth, f.placement)])
    } else {
      const pts = rotRect(f.placement.x, f.placement.z, f.widthCm / 100, f.depthCm / 100, f.rotation || 0)
      doc.setFillColor(255, 255, 255).setLineWidth(0.3)
      poly(pts, 'FD')
      const [cx, cy] = P(f.placement.x, f.placement.z)
      const name = f.label || (f.type === 'podium' ? 'Podium' : 'Plinth')
      const big = Math.min(f.widthCm, f.depthCm) / 100 * k > 9
      doc.setFontSize(6.5)
      if (big) {
        doc.text(`${id} · ${name}`, cx, cy - 0.6, { align: 'center' })
        doc.setTextColor(90).text(dims(f.widthCm, f.depthCm, f.heightCm), cx, cy + 2.4, { align: 'center' })
        ink()
      } else {
        tag(cx, cy, id, false)
        doc.setFontSize(6).text(`${name} ${dims(f.widthCm, f.depthCm, f.heightCm)}`, cx + (f.widthCm / 200) * k + 1.5, cy + 0.8)
      }
      fixtureRows.push([id, name, `${dims(f.widthCm, f.depthCm, f.heightCm)} (w × d × h)`, where(booth, f.placement)])
    }
  }

  // ---- works
  const workRows = []
  works.forEach((w, i) => {
    const n = i + 1
    const p = w.placement
    const label = short(workLabel(w) || w.title || 'Untitled', 30)
    if (p.floor) {
      const base = w.plinth?.on ? w.plinth : null
      const turn = w.rotation?.[1] || 0
      if (base) {
        doc.setFillColor(255, 255, 255).setLineWidth(0.3)
        poly(rotRect(p.x, p.z, base.widthCm / 100, base.depthCm / 100, 0), 'FD')
      }
      doc.setFillColor(150, 150, 150).setLineWidth(0.15)
      poly(rotRect(p.x, p.z, w.widthCm / 100, w.depthCm / 100, turn), 'FD')
      const [cx, cy] = P(p.x, p.z)
      const r = ((base ? Math.max(base.widthCm, w.widthCm) : w.widthCm) / 200) * k
      tag(cx + r + 3.5, cy, n)
      doc.setFontSize(6.5).text(label, cx + r + 7, cy + 0.9)
      workRows.push([n, w, base ? `plinth ${dims(base.widthCm, base.depthCm, base.heightCm)}` : 'on the floor'])
      return
    }
    const wall = getWall(booth, p.wall)
    if (!wall) return
    const out = w.kind === 'object' ? (w.bracketCm || 0) / 100 + w.depthCm / 100 : Math.max(w.depthCm / 100, 0.02)
    const pts = [
      wallPt(wall, p.u - w.widthCm / 200, 0),
      wallPt(wall, p.u + w.widthCm / 200, 0),
      wallPt(wall, p.u + w.widthCm / 200, out),
      wallPt(wall, p.u - w.widthCm / 200, out),
    ]
    if (w.kind === 'object') {
      doc.setFillColor(150, 150, 150).setLineWidth(0.15)
      poly(pts, 'FD')
    } else {
      doc.setFillColor(22, 22, 22)
      poly(pts, 'F')
    }
    // tag and label inside the booth, written along the wall
    const tagAt = wallPt(wall, p.u, out + 5 / k)
    tag(tagAt[0], tagAt[1], n)
    const angle = (-Math.atan2(wall.dir[1], wall.dir[0]) * 180) / Math.PI
    const lab = wallPt(wall, p.u, out + 12 / k)
    // jsPDF centres rotated text along the page x axis, so centre it along the wall by hand
    doc.setFontSize(6.5)
    const half = doc.getTextWidth(label) / 2
    const ux = wall.dir[0]
    const uy = wall.dir[1]
    doc.text(label, lab[0] - ux * half, lab[1] - uy * half, { angle })
    workRows.push([n, w, w.kind === 'object' ? `on a ${Math.round(w.bracketCm || 0)} cm bracket` : ''])
  })

  // ---- scale bar
  const sbY = PH - M - 4
  const sbX = M + 8
  doc.setLineWidth(0.25)
  for (let m = 0; m < 2; m++) {
    doc.setFillColor(m % 2 ? 255 : 22, m % 2 ? 255 : 22, m % 2 ? 255 : 22)
    doc.rect(sbX + m * k, sbY - 1.4, k, 1.4, 'FD')
  }
  doc.setFontSize(7)
  ;['0', '1', '2 m'].forEach((t, i) => doc.text(t, sbX + i * k, sbY + 3.5, { align: 'center' }))

  // ---- legend column
  let y = M + 30
  const colW = PW - M - legendX
  doc.setLineWidth(0.3).line(legendX - 6, M + 24, legendX - 6, PH - M)
  const heading = (t) => {
    doc.setFont('helvetica', 'bold').setFontSize(8).text(t.toUpperCase(), legendX, y)
    doc.setFont('helvetica', 'normal')
    y += 2
    doc.setLineWidth(0.15).line(legendX, y, PW - M, y)
    y += 4.5
  }
  const wrap = (t, size, x, w) => {
    doc.setFontSize(size)
    const lines = doc.splitTextToSize(t, w)
    doc.text(lines, x, y)
    y += lines.length * size * 0.42
  }

  heading(`Works (${workRows.length})`)
  if (!workRows.length) wrap('No works installed yet.', 8, legendX, colW)
  for (const [n, w, extra] of workRows) {
    if (y > PH - M - 18) {
      wrap('… more works not shown', 7, legendX, colW)
      break
    }
    tag(legendX + 2.3, y - 1, n)
    if (w.artist) {
      doc.setFont('helvetica', 'bold')
      wrap(w.artist, 8, legendX + 7, colW - 7)
    }
    doc.setFont('helvetica', 'italic')
    wrap((w.title || 'Untitled') + (w.year ? `, ${w.year}` : ''), 8, legendX + 7, colW - 7)
    doc.setFont('helvetica', 'normal').setTextColor(90)
    const size = w.kind === 'object' ? `${dims(w.widthCm, w.heightCm, w.depthCm)} (w × h × d)` : `${dims(w.widthCm, w.heightCm)} (w × h)`
    wrap([size, extra].filter(Boolean).join(' · '), 7, legendX + 7, colW - 7)
    wrap(where(booth, w.placement), 7, legendX + 7, colW - 7)
    ink()
    y += 2.5
  }

  if (fixtureRows.length && y < PH - M - 30) {
    y += 3
    heading('Plinths, podiums & wall graphics')
    for (const [id, name, size, loc] of fixtureRows) {
      if (y > PH - M - 12) break
      tag(legendX + 2.3, y - 1, id, false)
      doc.setFont('helvetica', 'bold')
      wrap(name, 8, legendX + 7, colW - 7)
      doc.setFont('helvetica', 'normal').setTextColor(90)
      wrap(size, 7, legendX + 7, colW - 7)
      wrap(loc, 7, legendX + 7, colW - 7)
      ink()
      y += 2.5
    }
  }

  doc.setFontSize(6.5).setTextColor(120)
  doc.text('Walls are named as seen from inside the booth; distances are to the centre of each piece. Check all measurements on site.', legendX, PH - M, { maxWidth: colW })

  doc.setProperties({ title: `${booth.name || 'Booth'} · floor plan`, creator: 'Saskia Neuman Gallery · Virtual Booth' })
  return doc
}

export function saveFloorPlan() {
  floorPlanPdf().save(`${fileBase()}-floor-plan.pdf`)
}

export function floorPlanUrl() {
  return floorPlanPdf().output('bloburl')
}
