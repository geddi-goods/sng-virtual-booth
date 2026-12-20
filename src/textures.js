import * as THREE from 'three'

// Seeded random numbers, so the surrounding fair looks the same on every visit.
export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvasTexture(size, draw, { repeat = 1, srgb = true } = {}) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  return t
}

const cache = {}
const once = (key, make) => cache[key] || (cache[key] = make())

// Fine-loop exhibition carpet: speckled grey.
export const carpetTexture = () =>
  once('carpet', () =>
    canvasTexture(512, (g, s) => {
      g.fillStyle = '#808080'
      g.fillRect(0, 0, s, s)
      const r = rng(7)
      for (let i = 0; i < 60000; i++) {
        const v = 100 + r() * 60
        g.fillStyle = `rgb(${v},${v},${v})`
        g.fillRect(r() * s, r() * s, 1.3, 1.3)
      }
    }, { srgb: false }),
  )

// Polished concrete hall floor: soft blotches and a few hairline cracks.
export const concreteTexture = () =>
  once('concrete', () =>
    canvasTexture(1024, (g, s) => {
      g.fillStyle = '#9a9893'
      g.fillRect(0, 0, s, s)
      const r = rng(3)
      for (let i = 0; i < 260; i++) {
        const x = r() * s
        const y = r() * s
        const rad = 30 + r() * 160
        const v = r() > 0.5 ? 255 : 0
        const grd = g.createRadialGradient(x, y, 0, x, y, rad)
        grd.addColorStop(0, `rgba(${v},${v},${v},${0.035 + r() * 0.04})`)
        grd.addColorStop(1, 'rgba(0,0,0,0)')
        g.fillStyle = grd
        g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
      }
      for (let i = 0; i < 30000; i++) {
        const v = r() > 0.5 ? 255 : 0
        g.fillStyle = `rgba(${v},${v},${v},0.05)`
        g.fillRect(r() * s, r() * s, 1, 1)
      }
      g.strokeStyle = 'rgba(40,40,40,0.18)'
      g.lineWidth = 1
      for (let i = 0; i < 6; i++) {
        let x = r() * s
        let y = r() * s
        g.beginPath()
        g.moveTo(x, y)
        for (let k = 0; k < 12; k++) g.lineTo((x += (r() - 0.5) * 60), (y += (r() - 0.5) * 60))
        g.stroke()
      }
    }),
  )

// Barely-there plaster grain for painted walls (used as a bump map).
export const plasterTexture = () =>
  once('plaster', () =>
    canvasTexture(256, (g, s) => {
      const r = rng(11)
      g.fillStyle = '#808080'
      g.fillRect(0, 0, s, s)
      for (let i = 0; i < 20000; i++) {
        const v = 110 + r() * 40
        g.fillStyle = `rgb(${v},${v},${v})`
        g.fillRect(r() * s, r() * s, 2, 2)
      }
    }, { srgb: false }),
  )

const PALETTES = [
  ['#e9e4d8', '#c7b79a', '#3d3a35', '#a2563a'],
  ['#1f2a44', '#c9b28a', '#e8e3d6', '#7d8a7a'],
  ['#d6d1c4', '#8f2d22', '#2b2b2b', '#e0b84c'],
  ['#efeae0', '#8aa1b1', '#2e3c48', '#d8c7a8'],
  ['#5b4636', '#d9cdb8', '#9b6b43', '#1d1d1b'],
  ['#e4e0d7', '#4a6b52', '#b9a78a', '#222'],
  ['#f1efe8', '#151515', '#bdb6a6', '#c94f2c'],
  ['#2a2a2a', '#d0c4b0', '#6d7f8c', '#efe9dd'],
]

// Placeholder paintings for the neighbouring booths: loose abstract compositions.
export const artTextures = () =>
  once('art', () =>
    PALETTES.map((pal, i) =>
      canvasTexture(256, (g, s) => {
        const r = rng(100 + i)
        g.fillStyle = pal[0]
        g.fillRect(0, 0, s, s)
        const kind = i % 3
        for (let k = 0; k < 7 + r() * 10; k++) {
          g.fillStyle = pal[1 + Math.floor(r() * 3)]
          g.globalAlpha = 0.5 + r() * 0.5
          if (kind === 0) g.fillRect(r() * s, r() * s, r() * s * 0.6, r() * s * 0.6)
          else if (kind === 1) {
            g.beginPath()
            g.arc(r() * s, r() * s, 10 + r() * s * 0.3, 0, Math.PI * 2)
            g.fill()
          } else {
            g.lineWidth = 4 + r() * 24
            g.strokeStyle = g.fillStyle
            g.beginPath()
            g.moveTo(r() * s, r() * s)
            g.bezierCurveTo(r() * s, r() * s, r() * s, r() * s, r() * s, r() * s)
            g.stroke()
          }
        }
        g.globalAlpha = 1
      }),
    ),
  )

// Text rendered to a texture, e.g. booth signage.
export function textTexture(text, { font = '700 64px Protokoll, Helvetica, sans-serif', color = '#161616', bg = '#fafafa', width = 1024, height = 128 } = {}) {
  const c = document.createElement('canvas')
  c.width = width
  c.height = height
  const g = c.getContext('2d')
  g.fillStyle = bg
  g.fillRect(0, 0, width, height)
  g.fillStyle = color
  g.font = font
  g.textBaseline = 'middle'
  g.fillText(text, height * 0.4, height / 2 + 2)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
