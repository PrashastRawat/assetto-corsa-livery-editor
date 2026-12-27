// The livery being edited: everything you can change, plus undo/redo.
//
// The "edit" is one plain object, never changed in place:
//   {
//     paint:   { enabled, color: "#rrggbb", keepTexture },
//     finish:  'original' | 'gloss' | 'satin' | 'matte',
//     bodyIds: [material ids that count as paint],
//     parts:   { rims, calipers, carbon }: each
//              { enabled, color, keepTexture, finish, materialIds } (paintParts.js)
//     decals:  [stickers, see decalMath.js for the fields]
//   }
// The body and the parts are "layers": a material is in at most one of them.
// Because it's plain data it can be saved as JSON (editrace\project.json)
// and every version can be kept for undo.
//
// Undo history = a list of past edits. Changes made in quick succession to
// the same thing (dragging a sticker, sliding a slider, dragging the colour
// picker) are merged into ONE undo step, using a "merge key".

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { describeChange } from '../historyLabels.js'
import { withDesign } from '../stickers/designs.js'
import { shapeById, shapeImage } from '../stickers/shapes.js'
import { defaultPart, PART_IDS, toggleMaterial } from '../three/paintParts.js'
import { stickerAspect } from '../three/stickerTexture.js'

const MERGE_WINDOW_MS = 800
const HISTORY_LIMIT = 200

export const DEFAULT_PAINT = { enabled: false, color: '#c8102e', keepTexture: false }

/**
 * @param {number[]} bodyIds  the paint materials
 * @param {{[part: string]: number[]}} partIds  each part's materials (guessPartMaterialIds)
 */
export function emptyEdit(bodyIds = [], partIds = {}) {
  const parts = Object.fromEntries(PART_IDS.map((id) => [id, defaultPart(id, partIds[id] ?? [])]))
  return { paint: DEFAULT_PAINT, finish: 'original', bodyIds, parts, decals: [] }
}

function historyReducer(state, action) {
  switch (action.type) {
    case 'reset':
      return { past: [], present: action.edit, future: [], mergeKey: null, mergeTime: 0 }
    case 'change': {
      const next = action.update(state.present)
      if (next === state.present) return state
      const now = Date.now()
      const merge = action.mergeKey && action.mergeKey === state.mergeKey && now - state.mergeTime < MERGE_WINDOW_MS
      return {
        past: merge ? state.past : [...state.past, state.present].slice(-HISTORY_LIMIT),
        present: next,
        future: [],
        mergeKey: action.mergeKey ?? null,
        mergeTime: now
      }
    }
    case 'undo':
      if (state.past.length === 0) return state
      return {
        past: state.past.slice(0, -1),
        present: state.past.at(-1),
        future: [state.present, ...state.future],
        mergeKey: null,
        mergeTime: 0
      }
    case 'jump': {
      // Go straight to any version: the History list. Like several undos
      // (or redos) at once, so the other versions stay available.
      const timeline = [...state.past, state.present, ...state.future]
      const i = Math.max(0, Math.min(timeline.length - 1, action.index))
      if (i === state.past.length) return state
      return { past: timeline.slice(0, i), present: timeline[i], future: timeline.slice(i + 1), mergeKey: null, mergeTime: 0 }
    }
    case 'redo':
      if (state.future.length === 0) return state
      return {
        past: [...state.past, state.present],
        present: state.future[0],
        future: state.future.slice(1),
        mergeKey: null,
        mergeTime: 0
      }
    default:
      return state
  }
}

function newId() {
  return crypto.randomUUID().slice(0, 8)
}

/** A new sticker showing `image` ({ id, name, aspect, tint? }), with every setting at its default. */
function newDecal(image, placement) {
  return {
    id: newId(),
    imageId: image.id,
    name: image.name,
    rotation: 0,
    width: 0.4, // metres
    aspect: image.aspect,
    opacity: 1,
    mirror: false,
    mirrorFlip: false, // twin shows the picture flipped
    flip: false,
    panelOnly: false, // cut off at the edges of its panel (door, bonnet...)
    fit: 'wrap', // bends with the surface like vinyl; or 'project' (slide projector)
    tint: image.tint ?? '#ffffff', // recolour; white = the picture's own colours
    hidden: false, // layer switched off: not drawn, not saved into the textures
    locked: false, // can't be moved with the mouse
    ...placement // where it goes (x, y, z, nx, ny, nz) and anything set differently
  }
}

const EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg'
}
export const extensionFor = (mime) => EXTENSIONS[mime] ?? 'png'

export function useLiveryEditor() {
  const [history, dispatch] = useReducer(historyReducer, null, () => historyReducer(null, { type: 'reset', edit: emptyEdit() }))
  const edit = history.present
  // The History list: every version, oldest first, each named by what changed.
  const historySteps = useMemo(() => {
    const timeline = [...history.past, history.present, ...history.future]
    return timeline.map((version, index) => ({ index, label: describeChange(timeline[index - 1], version) }))
  }, [history])

  // Sticker pictures: id -> { id, name, mime, bytes, aspect, url, tint?, text?, shape? }.
  //   tint:  the starting colour of stickers made from it
  //   text:  how a text sticker was made, so it can be edited (textSticker.js)
  //   shape: which library shape in which colours (shapes.js)
  // Not part of undo: a picture stays available even if its sticker is undone.
  const [images, setImages] = useState(() => new Map())
  const [selectedDecalId, setSelectedDecalId] = useState(null)
  const [placingImageId, setPlacingImageId] = useState(null)
  // The paint brush: null (off) or { color, size (metres) }. See brushDab.
  const [brush, setBrush] = useState(null)
  const brushImage = useRef(null) // the round picture every dab uses (white, tinted)
  const [savedEdit, setSavedEdit] = useState(edit)
  const latest = useRef({ edit, images, brush })
  latest.current = { edit, images, brush }

  /** Drop pictures nothing uses (a design that was only tried on). Their GPU textures go with them. */
  const forgetImages = useCallback((ids) => {
    if (ids.length === 0) return
    setImages((current) => {
      const next = new Map(current)
      for (const id of ids) next.delete(id)
      return next
    })
  }, [])

  // Free the thumbnail URL of every picture that's gone (forgotten, or replaced by
  // reset), and all of them when the editor goes away.
  const urls = useRef(new Map()) // image id -> its blob: URL
  useEffect(() => {
    for (const [id, url] of urls.current) if (images.get(id)?.url !== url) URL.revokeObjectURL(url)
    urls.current = new Map([...images].map(([id, image]) => [id, image.url]))
  }, [images])
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  // "Try it on": a design shown on the car while the mouse is over its button,
  // not part of the edit (or undo) until it's clicked.
  // { key, update, count, imageIds } or null.
  const [preview, setPreviewState] = useState(null)
  const previewEdit = useMemo(() => (preview ? preview.update(edit) : null), [preview, edit])
  const shownPreview = useRef(null) // the same, without waiting for a render

  /**
   * Show another preview (or none). The pictures of the one taken off are
   * forgotten, unless `keep`: it was kept, so its stickers use them now.
   */
  const setPreview = useCallback(
    (next, keep = false) => {
      const old = shownPreview.current
      shownPreview.current = next
      setPreviewState(next)
      if (old && old !== next && !keep) forgetImages(old.imageIds)
    },
    [forgetImages]
  )

  const change = useCallback((update, mergeKey) => dispatch({ type: 'change', update, mergeKey }), [])

  /** Start over with `edit` (opening a car or skin). Clears undo history. */
  const reset = useCallback(
    (nextEdit, nextImages = []) => {
      const map = new Map()
      for (const image of nextImages) {
        const url = URL.createObjectURL(new Blob([image.bytes], { type: image.mime }))
        map.set(image.id, { ...image, url })
      }
      setImages(map)
      dispatch({ type: 'reset', edit: nextEdit })
      setSavedEdit(nextEdit)
      setSelectedDecalId(null)
      setPlacingImageId(null)
      setPreview(null)
    },
    [setPreview]
  )

  // --- paint, finish, paint materials ---------------------------------------

  const setPaint = useCallback((paint) => change((e) => ({ ...e, paint }), 'paint'), [change])
  const setFinish = useCallback((finish) => change((e) => ({ ...e, finish })), [change])

  /** Change a part (rims, calipers, carbon): colour, keepTexture, finish, enabled. */
  const setPart = useCallback(
    (id, changes, mergeKey) => change((e) => ({ ...e, parts: { ...e.parts, [id]: { ...e.parts[id], ...changes } } }), mergeKey),
    [change]
  )

  /** Tick or untick a material for a layer ('body' or a part id), see paintParts.js. */
  const toggleLayerMaterial = useCallback((layer, id) => change((e) => toggleMaterial(e, layer, id)), [change])
  const toggleBodyMaterial = useCallback((id) => toggleLayerMaterial('body', id), [toggleLayerMaterial])

  // --- stickers -------------------------------------------------------------

  /** Keep a new picture; returns its id. */
  const addImage = useCallback(async (picked) => {
    const aspect = await stickerAspect(picked) // also checks the picture can be read
    const id = newId()
    const url = URL.createObjectURL(new Blob([picked.bytes], { type: picked.mime }))
    setImages((current) => new Map(current).set(id, { id, ...picked, aspect, url }))
    return { id, aspect }
  }, [])

  /**
   * Start placing a sticker made from `picked` = { name, mime, bytes, tint?, text? }
   * (a file, a library shape, a flag, a text): the next click on the car places it.
   */
  const addStickerImage = useCallback(
    async (picked) => {
      const { id } = await addImage(picked)
      setPlacingImageId(id)
      setSelectedDecalId(null)
    },
    [addImage]
  )

  /** Ask main for a picture on the PC, then wait for the user to click on the car. */
  const addSticker = useCallback(async () => {
    const res = await window.editrace.pickImage()
    if (!res.ok) throw new Error(res.error.message)
    if (res.data) await addStickerImage(res.data) // null = cancelled
  }, [addStickerImage])

  /**
   * Give a sticker a new picture (after editing its text, or recolouring a
   * text or shape). mergeKey groups quick changes (dragging a colour) into
   * one undo step. A stretch the user gave the sticker is kept.
   */
  const replaceStickerImage = useCallback(
    async (decalId, picked, mergeKey) => {
      // The stretch = the sticker's proportions / its old picture's proportions.
      // (Measured again: pictures of an opened skin don't know theirs.)
      const decal = latest.current.edit.decals.find((d) => d.id === decalId)
      const oldImage = decal && latest.current.images.get(decal.imageId)
      const oldAspect = oldImage ? await stickerAspect(oldImage).catch(() => null) : null
      const stretch = oldAspect ? decal.aspect / oldAspect : 1
      const { id, aspect } = await addImage(picked)
      change(
        (e) => ({
          ...e,
          decals: e.decals.map((d) => (d.id === decalId ? { ...d, imageId: id, aspect: aspect * stretch, name: picked.name } : d))
        }),
        mergeKey
      )
    },
    [addImage, change]
  )

  /** Put a cut picture (stickers/cut.js) on a sticker, with the part that's left (`trim`), as one undo step. */
  const cutSticker = useCallback(
    async (decalId, picked, changes) => {
      const { id } = await addImage(picked)
      change((e) => ({ ...e, decals: e.decals.map((d) => (d.id === decalId ? { ...d, ...changes, imageId: id } : d)) }))
    },
    [addImage, change]
  )

  const cancelPlacing = useCallback(() => setPlacingImageId(null), [])

  /** Brush on (with its settings) or off. Placing a sticker and the brush don't mix. */
  const setBrushOn = useCallback(
    async (settings) => {
      if (settings && !brushImage.current) brushImage.current = await addImage(shapeImage(shapeById('circle'), { color: '#ffffff' }))
      setBrush(settings)
      if (settings) {
        setPlacingImageId(null)
        setSelectedDecalId(null)
      }
    },
    [addImage]
  )

  /**
   * Dabs of the brush (several per screen frame) where the mouse went: each a small round sticker in the
   * brush colour, projected straight on. All dabs of one stroke share
   * `brush: strokeId` and one undo step.
   * shortcut: every dab is a sticker, so very long painting slows redrawing; upgrade to painting into a texture if that bites.
   */
  const brushDab = useCallback(
    (hits, strokeId) => {
      const image = brushImage.current
      const settings = latest.current.brush
      if (!image || !settings) return
      const dabs = hits.map(({ point, normal }) =>
        newDecal(
          { id: image.id, name: 'Brush', aspect: 1 },
          { x: point.x, y: point.y, z: point.z, nx: normal.x, ny: normal.y, nz: normal.z, width: settings.size, tint: settings.color, fit: 'project', brush: strokeId }
        )
      )
      change((e) => ({ ...e, decals: [...e.decals, ...dabs] }), `brush:${strokeId}`)
    },
    [change]
  )

  /** Remove everything painted with the brush (one undo step). */
  const clearBrush = useCallback(() => change((e) => ({ ...e, decals: e.decals.filter((d) => !d.brush) })), [change])

  /**
   * Add a whole ready-made design (stickers/designs.js) as ONE undo step:
   * every picture is stored, every sticker created. `extra(edit)` may also
   * change other things in the same step (the paint, for "Surprise me").
   * `tag` marks the stickers as that design's; an earlier copy is replaced.
   * @param {{ picked: object, x, y, z, nx, ny, nz, rotation?, width?, aspect?, ... }[]} items
   */
  const buildDesign = useCallback(
    async (items, extra = (e) => e, tag = null) => {
      const decals = []
      const imageIds = []
      try {
        for (const { picked, ...placement } of items) {
          const { id, aspect } = await addImage(picked)
          imageIds.push(id)
          decals.push(newDecal({ id, name: picked.name, aspect, tint: picked.tint }, { ...placement, ...(tag ? { design: tag } : {}) }))
        }
      } catch (err) {
        forgetImages(imageIds) // half a design: its pictures aren't needed
        throw err
      }
      return { update: (e) => ({ ...extra(e), decals: withDesign(e.decals, tag, decals) }), count: decals.length, imageIds }
    },
    [addImage, forgetImages]
  )
  const addDesign = useCallback(
    async (items, extra, tag) => {
      const { update, count } = await buildDesign(items, extra, tag)
      setPreview(null)
      change(update)
      setSelectedDecalId(null)
      return count
    },
    [buildDesign, change, setPreview]
  )

  /** Show a design on the car without adding it ("try it on"). `key` names what's shown. */
  const previewDesign = useCallback(
    async (key, items, extra, tag) => {
      const { update, count, imageIds } = await buildDesign(items, extra, tag)
      setPreview({ key, update, count, imageIds })
    },
    [buildDesign, setPreview]
  )

  /** Keep what's being tried on: it becomes part of the edit, as one undo step. Returns its sticker count. */
  const commitPreview = useCallback(() => {
    const shown = shownPreview.current
    if (!shown) return 0
    change(shown.update)
    setPreview(null, true) // its pictures are the new stickers' now
    setSelectedDecalId(null)
    return shown.count
  }, [change, setPreview])

  const clearPreview = useCallback(() => setPreview(null), [setPreview])

  /**
   * Give several stickers new pictures at once (e.g. "New colours"), as ONE
   * undo step together with `extra(edit)`. Their size and stretch stay.
   * @param {{ decalId: string, picked: object }[]} list
   */
  const recolourStickers = useCallback(
    async (list, extra = (e) => e) => {
      const swaps = new Map()
      for (const { decalId, picked } of list) swaps.set(decalId, { ...(await addImage(picked)), name: picked.name })
      change((e) => {
        const next = extra(e)
        return { ...next, decals: next.decals.map((d) => (swaps.has(d.id) ? { ...d, imageId: swaps.get(d.id).id, name: swaps.get(d.id).name } : d)) }
      })
    },
    [addImage, change]
  )

  /** Change every sticker of one design (e.g. hide them all): see DesignsPanel's "On your car". */
  const updateDesign = useCallback(
    (tag, changes) => change((e) => ({ ...e, decals: e.decals.map((d) => (d.design === tag ? { ...d, ...changes } : d)) })),
    [change]
  )

  /** Remove every sticker of one design, as one undo step. */
  const removeDesign = useCallback(
    (tag) => {
      change((e) => ({ ...e, decals: e.decals.filter((d) => d.design !== tag) }))
      setSelectedDecalId(null)
    },
    [change]
  )

  /** The user clicked on the car while placing: create the sticker there. */
  const placeSticker = useCallback(
    ({ point, normal, rotation = 0 }) => {
      const image = latest.current.images.get(placingImageId)
      if (!image) return
      // upright as seen on screen when placed (see StickerTool)
      const decal = newDecal(image, { x: point.x, y: point.y, z: point.z, nx: normal.x, ny: normal.y, nz: normal.z, rotation })
      change((e) => ({ ...e, decals: [...e.decals, decal] }))
      setPlacingImageId(null)
      setSelectedDecalId(decal.id)
    },
    [placingImageId, change]
  )

  /**
   * Change one sticker. `changes` is an object or a function of the sticker.
   * mergeKey groups rapid changes (e.g. a drag) into one undo step.
   */
  const updateSticker = useCallback(
    (id, changes, mergeKey) =>
      change(
        (e) => ({
          ...e,
          decals: e.decals.map((d) => (d.id === id ? { ...d, ...(typeof changes === 'function' ? changes(d) : changes) } : d))
        }),
        mergeKey
      ),
    [change]
  )

  const removeSticker = useCallback(
    (id) => {
      change((e) => ({ ...e, decals: e.decals.filter((d) => d.id !== id) }))
      setSelectedDecalId((current) => (current === id ? null : current))
    },
    [change]
  )

  const duplicateSticker = useCallback(
    (id) => {
      const source = latest.current.edit.decals.find((d) => d.id === id)
      if (!source) return
      // Nudged a little upwards so the copy doesn't hide exactly behind the original.
      const copy = { ...source, id: newId(), y: source.y + source.width * source.aspect * 0.6 }
      change((e) => ({ ...e, decals: [...e.decals, copy] }))
      setSelectedDecalId(copy.id)
    },
    [change]
  )

  /** Layers: later stickers are drawn on top. direction +1 = up, -1 = down. */
  const moveStickerLayer = useCallback(
    (id, direction) =>
      change((e) => {
        const i = e.decals.findIndex((d) => d.id === id)
        const j = i + direction
        if (i < 0 || j < 0 || j >= e.decals.length) return e
        const decals = [...e.decals]
        ;[decals[i], decals[j]] = [decals[j], decals[i]]
        return { ...e, decals }
      }),
    [change]
  )

  return {
    edit,
    images,
    selectedDecalId,
    placingImageId,
    dirty: edit !== savedEdit,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    undo: useCallback(() => dispatch({ type: 'undo' }), []),
    redo: useCallback(() => dispatch({ type: 'redo' }), []),
    historySteps,
    historyIndex: history.past.length, // which step is showing
    jumpTo: useCallback((index) => dispatch({ type: 'jump', index }), []),
    reset,
    markSaved: useCallback(() => setSavedEdit(latest.current.edit), []),
    setPaint,
    setFinish,
    setPart,
    toggleLayerMaterial,
    toggleBodyMaterial,
    addSticker,
    addStickerImage,
    replaceStickerImage,
    cutSticker,
    addDesign,
    previewEdit, // the edit with the design being tried on, or null
    previewKey: preview?.key ?? null,
    previewDesign,
    commitPreview,
    clearPreview,
    recolourStickers,
    updateDesign,
    removeDesign,
    cancelPlacing,
    brush,
    setBrush: setBrushOn,
    brushDab,
    clearBrush,
    placeSticker,
    selectSticker: setSelectedDecalId,
    updateSticker,
    removeSticker,
    duplicateSticker,
    moveStickerLayer
  }
}
