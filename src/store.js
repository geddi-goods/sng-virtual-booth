import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'
import { getWall, getWalls, clampPlacement, round } from './geometry.js'

// Frieze London Focus defaults: 25–30 m², 3.5 m white perimeter walls,
// light grey carpet, open to the aisle.
export const DEFAULT_BOOTH = {
  name: 'Frieze London 2027 · Focus',
  width: 5.5,
  depth: 5,
  height: 3.5,
  walls: { back: true, left: true, right: true, front: false },
  wallColor: '#ffffff',
  floorColor: '#b9b9b6',
  centreLine: 1.5,
}

const idbStorage = {
  getItem: (k) => idbGet(k).then((v) => v ?? null),
  setItem: (k, v) => idbSet(k, v),
  removeItem: (k) => idbDel(k),
}

// Centre of the largest free stretch of wall that fits `work`, preferring the back wall.
function freeSpot(walls, works, work) {
  const w = work.widthCm / 100
  let best = null
  for (const wall of walls) {
    const taken = works
      .filter((o) => o.id !== work.id && o.placement?.wall === wall.id)
      .map((o) => [o.placement.u - o.widthCm / 200, o.placement.u + o.widthCm / 200])
      .sort((a, b) => a[0] - b[0])
    let cursor = 0
    const gaps = []
    for (const [l, r] of taken) {
      gaps.push([cursor, l])
      cursor = Math.max(cursor, r)
    }
    gaps.push([cursor, wall.length])
    for (const [l, r] of gaps) {
      const size = r - l
      if (size >= w + 0.2 && (!best || size > best.size + 0.01)) best = { wall, size, u: (l + r) / 2 }
    }
  }
  return best
}

// Keep a floor-standing object (and its plinth) inside the booth.
function clampFloor(booth, work, p) {
  const half = Math.max(work.widthCm, work.depthCm, work.plinth?.on ? Math.max(work.plinth.widthCm, work.plinth.depthCm) : 0) / 200
  const mx = Math.max(booth.width / 2 - half, 0)
  const mz = Math.max(booth.depth / 2 - half, 0)
  return { floor: true, x: round(Math.min(mx, Math.max(-mx, p.x))), z: round(Math.min(mz, Math.max(-mz, p.z))) }
}

// Keep a plinth inside the booth, or a wall graphic on its wall.
function clampFixture(booth, f) {
  if (f.placement?.floor) {
    const half = Math.max(f.widthCm, f.depthCm) / 200
    const mx = Math.max(booth.width / 2 - half, 0)
    const mz = Math.max(booth.depth / 2 - half, 0)
    return { ...f, placement: { floor: true, x: round(Math.min(mx, Math.max(-mx, f.placement.x))), z: round(Math.min(mz, Math.max(-mz, f.placement.z))) } }
  }
  if (f.placement?.wall) {
    const wall = getWall(booth, f.placement.wall)
    if (!wall) return { ...f, placement: null }
    return { ...f, placement: { wall: wall.id, ...clampPlacement(wall, booth, f, f.placement.u, f.placement.v) } }
  }
  return f
}

const uid = () => Math.random().toString(36).slice(2, 10)

export const useStore = create(
  persist(
    (set, get) => ({
      booth: DEFAULT_BOOTH,
      works: [],
      images: {}, // imageId -> data URL (kept in IndexedDB under img:<id>, not in the layout)
      selectedId: null,
      view: 'overview', // overview | eye | plan
      showFigure: false,
      showGrid: false,
      fixtures: [], // plinths, podiums and wall graphics that aren't artworks
      menu: null, // the click-to-add menu: { x, y, kind: 'floor' | 'wall', at }
      showFair: true,
      mode: new URLSearchParams(location.search).has('view') ? 'view' : 'edit', // edit | view
      lockHeight: true,
      dragging: false,

      setBooth: (patch) =>
        set((s) => {
          const booth = { ...s.booth, ...patch, walls: { ...s.booth.walls, ...(patch.walls || {}) } }
          // keep hung works on their wall and inside it; unhang works whose wall was removed
          const works = s.works.map((w) => {
            if (!w.placement) return w
            if (w.placement.floor) return { ...w, placement: clampFloor(booth, w, w.placement) }
            const wall = getWall(booth, w.placement.wall)
            if (!wall) return { ...w, placement: null }
            return { ...w, placement: { wall: wall.id, ...clampPlacement(wall, booth, w, w.placement.u, w.placement.v) } }
          })
          return { booth, works, fixtures: s.fixtures.map((f) => clampFixture(booth, f)).filter((f) => f.placement) }
        }),

      addWork: async (dataUrl, aspect, title) => {
        const id = uid()
        const imageId = uid()
        await idbSet('img:' + imageId, dataUrl)
        const widthCm = 60
        const work = {
          id,
          imageId,
          title: title || 'Untitled',
          artist: '',
          year: '',
          widthCm,
          heightCm: Math.round((widthCm / aspect) * 10) / 10,
          depthCm: 3,
          aspect,
          placement: null,
        }
        set((s) => ({ works: [...s.works, work], images: { ...s.images, [imageId]: dataUrl } }))
        return id
      },

      // A 3D object (glTF/GLB). Its size comes from the model once loaded; sizeCm is its longest side.
      addObject: async (dataUrl, title) => {
        const id = uid()
        const imageId = uid()
        await idbSet('img:' + imageId, dataUrl)
        const work = {
          id,
          imageId,
          kind: 'object',
          title: title || 'Untitled',
          artist: '',
          year: '',
          sizeCm: 30,
          widthCm: 30,
          heightCm: 30,
          depthCm: 30,
          rotation: [0, 0, 0], // degrees, to stand the model the right way up
          mount: 'wall', // wall (on a bracket) | floor
          bracketCm: 12,
          plinth: { on: true, widthCm: 40, depthCm: 40, heightCm: 90 },
          placement: null,
        }
        set((s) => ({ works: [...s.works, work], images: { ...s.images, [imageId]: dataUrl } }))
        return id
      },

      updateWork: (id, patch) =>
        set((s) => ({
          works: s.works.map((w) => {
            if (w.id !== id) return w
            const next = { ...w, ...patch }
            if (next.placement?.floor) next.placement = clampFloor(s.booth, next, next.placement)
            else if (next.placement) {
              const wall = getWall(s.booth, next.placement.wall)
              if (wall) next.placement = { wall: wall.id, ...clampPlacement(wall, s.booth, next, next.placement.u, next.placement.v) }
            }
            return next
          }),
        })),

      hangWork: (id, wallId, u, v) => {
        const s = get()
        const work = s.works.find((w) => w.id === id)
        if (work?.kind === 'object' && work.mount === 'floor') {
          set({
            works: s.works.map((w) => (w.id === id ? { ...w, placement: clampFloor(s.booth, w, { floor: true, x: u ?? 0, z: v ?? 0 }) } : w)),
            selectedId: id,
          })
          return
        }
        const walls = getWalls(s.booth)
        let wall = walls.find((w) => w.id === wallId)
        if (u == null) {
          // no drop point: find the roomiest free stretch (on the chosen wall, or any wall)
          const spot = freeSpot(wall ? [wall] : walls, s.works, work)
          if (spot) {
            wall = spot.wall
            u = spot.u
          }
        }
        wall = wall || walls[0]
        if (!work || !wall) return
        const pos = clampPlacement(wall, s.booth, work, u ?? wall.length / 2, v ?? s.booth.centreLine)
        set({
          works: s.works.map((w) => (w.id === id ? { ...w, placement: { wall: wall.id, u: round(pos.u), v: round(pos.v) } } : w)),
          selectedId: id,
        })
      },

      unhangWork: (id) =>
        set((s) => ({ works: s.works.map((w) => (w.id === id ? { ...w, placement: null } : w)) })),

      deleteWork: (id) => {
        const work = get().works.find((w) => w.id === id)
        if (work) idbDel('img:' + work.imageId)
        set((s) => {
          const images = { ...s.images }
          if (work) delete images[work.imageId]
          return {
            works: s.works.filter((w) => w.id !== id),
            images,
            selectedId: s.selectedId === id ? null : s.selectedId,
          }
        })
      },

      addFixture: (f) => {
        const id = uid()
        set((s) => ({ fixtures: [...s.fixtures, clampFixture(s.booth, { ...f, id })], selectedId: id, menu: null }))
        return id
      },
      updateFixture: (id, patch) =>
        set((s) => ({ fixtures: s.fixtures.map((f) => (f.id === id ? clampFixture(s.booth, { ...f, ...patch }) : f)) })),
      deleteFixture: (id) =>
        set((s) => ({ fixtures: s.fixtures.filter((f) => f.id !== id), selectedId: s.selectedId === id ? null : s.selectedId })),
      addGraphicImage: async (dataUrl) => {
        const imageId = uid()
        await idbSet('img:' + imageId, dataUrl)
        set((s) => ({ images: { ...s.images, [imageId]: dataUrl } }))
        return imageId
      },

      select: (id) => set({ selectedId: id }),
      setView: (view) => set({ view }),
      set: (patch) => set(patch),

      // Whole-layout file (works + images) for saving and sharing.
      exportPreset: () => {
        const s = get()
        const images = {}
        for (const w of s.works) images[w.imageId] = s.images[w.imageId]
        for (const f of s.fixtures) if (f.imageId) images[f.imageId] = s.images[f.imageId]
        return { app: 'sng-virtual-booth', version: 1, booth: s.booth, works: s.works, fixtures: s.fixtures, images }
      },

      importPreset: async (preset) => {
        if (!preset || preset.app !== 'sng-virtual-booth') throw new Error('Not a booth preset file')
        for (const [k, v] of Object.entries(preset.images || {})) if (v) await idbSet('img:' + k, v)
        set({
          booth: { ...DEFAULT_BOOTH, ...preset.booth },
          works: preset.works || [],
          fixtures: preset.fixtures || [],
          images: preset.images || {},
          selectedId: null,
        })
      },

      reset: () => set({ booth: DEFAULT_BOOTH, works: [], fixtures: [], images: {}, selectedId: null }),
    }),
    {
      name: 'booth-layout',
      version: 2,
      // v2: visitors and the floor grid start hidden; plinths and graphics added
      migrate: (state) => ({ ...state, showFigure: false, showGrid: false, fixtures: state.fixtures || [] }),
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ booth: s.booth, works: s.works, fixtures: s.fixtures, showFigure: s.showFigure, showGrid: s.showGrid, showFair: s.showFair, lockHeight: s.lockHeight }),
      onRehydrateStorage: () => async (state) => {
        if (!state) return
        const images = {}
        for (const w of state.works) images[w.imageId] = await idbGet('img:' + w.imageId)
        for (const f of state.fixtures || []) if (f.imageId) images[f.imageId] = await idbGet('img:' + f.imageId)
        useStore.setState({ images })
      },
    },
  ),
)
