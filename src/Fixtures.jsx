import { useEffect, useMemo, useState } from 'react'
import { Edges } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from './store.js'
import { getWall, wallPoint } from './geometry.js'
import { useWorkPointer } from './interaction.js'

const INK = '#161616'

export const FIXTURE_PRESETS = {
  plinth: { type: 'plinth', label: 'Plinth', widthCm: 40, depthCm: 40, heightCm: 100, color: '#f6f5f1', rotation: 0 },
  podium: { type: 'podium', label: 'Podium', widthCm: 120, depthCm: 80, heightCm: 15, color: '#f6f5f1', rotation: 0 },
  logo: { type: 'graphic', label: 'Gallery logo', text: 'SASKIA NEUMAN GALLERY', color: '#161616', widthCm: 120, heightCm: 10, depthCm: 0.2 },
  text: { type: 'graphic', label: 'Wall text', text: 'Artist name', color: '#161616', widthCm: 60, heightCm: 10, depthCm: 0.2 },
}

function Block({ f, selected, editing }) {
  const pointer = useWorkPointer(f, 'fixtures')
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: f.color, roughness: 0.85 }), [f.color])
  const w = f.widthCm / 100
  const d = f.depthCm / 100
  const h = f.heightCm / 100
  return (
    <mesh
      position={[f.placement.x, h / 2, f.placement.z]}
      rotation-y={THREE.MathUtils.degToRad(f.rotation || 0)}
      material={mat}
      castShadow
      receiveShadow
      {...pointer}
    >
      <boxGeometry args={[w, h, d]} />
      {selected && editing && <Edges color={INK} lineWidth={1.5} scale={1.01} />}
    </mesh>
  )
}

// Text set in Protokoll, drawn to a transparent texture like cut vinyl lettering.
function useTextTexture(text, color) {
  return useMemo(() => {
    const font = '700 160px Protokoll, Helvetica, sans-serif'
    const c = document.createElement('canvas')
    const g = c.getContext('2d')
    const spacing = '3.2px' // 0.02em, as in the gallery's wordmark
    g.font = font
    g.letterSpacing = spacing
    const lines = (text || ' ').split('\n')
    const width = Math.max(...lines.map((l) => g.measureText(l).width), 10)
    const lineH = 190
    c.width = Math.ceil(width + 20)
    c.height = lineH * lines.length + 20
    g.font = font
    g.letterSpacing = spacing
    g.fillStyle = color
    g.textBaseline = 'top'
    lines.forEach((l, i) => g.fillText(l, 10, 10 + i * lineH + 12))
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return { texture: t, aspect: c.width / c.height }
  }, [text, color])
}

function useImageAspectTexture(dataUrl) {
  const [state, setState] = useState(null)
  useEffect(() => {
    if (!dataUrl) return setState(null)
    let alive = true
    new THREE.TextureLoader().load(dataUrl, (t) => {
      if (!alive) return
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 8
      setState({ texture: t, aspect: t.image.width / t.image.height })
    })
    return () => (alive = false)
  }, [dataUrl])
  return state
}

function Graphic({ f, selected, editing, booth }) {
  const pointer = useWorkPointer(f, 'fixtures')
  const dataUrl = useStore((s) => (f.imageId ? s.images[f.imageId] : null))
  const updateFixture = useStore((s) => s.updateFixture)
  const textTex = useTextTexture(f.imageId ? '' : f.text, f.color)
  const imgTex = useImageAspectTexture(dataUrl)
  const src = f.imageId ? imgTex : textTex
  const aspect = src?.aspect

  // height follows the artwork's proportions
  useEffect(() => {
    if (!aspect) return
    const h = Math.round((f.widthCm / aspect) * 10) / 10
    if (Math.abs(h - f.heightCm) > 0.05) updateFixture(f.id, { heightCm: h })
  }, [aspect, f.widthCm, f.heightCm, f.id, updateFixture])

  const wall = getWall(booth, f.placement.wall)
  if (!wall || !src) return null
  const { position, rotationY } = wallPoint(wall, f.placement.u, f.placement.v, 0.003)
  return (
    <mesh position={position} rotation-y={rotationY} {...pointer}>
      <planeGeometry args={[f.widthCm / 100, f.heightCm / 100]} />
      <meshStandardMaterial map={src.texture} transparent roughness={0.6} polygonOffset polygonOffsetFactor={-2} />
      {selected && editing && <Edges color={INK} lineWidth={1.5} scale={1.03} />}
    </mesh>
  )
}

export default function Fixtures() {
  const fixtures = useStore((s) => s.fixtures)
  const selectedId = useStore((s) => s.selectedId)
  const editing = useStore((s) => s.mode === 'edit')
  const booth = useStore((s) => s.booth)
  return fixtures
    .filter((f) => f.placement)
    .map((f) =>
      f.type === 'graphic' ? (
        <Graphic key={f.id} f={f} selected={selectedId === f.id} editing={editing} booth={booth} />
      ) : (
        <Block key={f.id} f={f} selected={selectedId === f.id} editing={editing} />
      ),
    )
}
