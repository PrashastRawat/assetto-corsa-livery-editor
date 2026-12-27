// Top-level UI component. It owns the app's main state and decides what to
// show. Child components receive data and callbacks as "props".
//
// Layout once a folder is chosen:
//   ┌───────────────────────────── TopBar ──────────────────────────┐
//   │ CarList │  3D view (CarViewer)   [toolbar] │ Skins / Paint /   │
//   │         │  [car name]              [place] │ Designs / Stickers│
//   └─────────┴──────────────────────────────────┴───────────────────┘
// The car list closes when a car opens ("Cars" in the top bar shows it again).
//
// The livery being edited lives in the useLiveryEditor hook; skins in
// useSkins; the car model in useCarModel; saving in useSkinSaving.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CarList from './components/CarList.jsx'
import CarLoadError from './components/CarLoadError.jsx'
import { ColorContext } from './components/ColorField.jsx'
import CutBar from './components/CutBar.jsx'
import EditorSidebar, { SIDEBAR } from './components/EditorSidebar.jsx'
import EditorToolbar from './components/EditorToolbar.jsx'
import LoadProgress from './components/LoadProgress.jsx'
import Notice from './components/Notice.jsx'
import PlacePicker from './components/PlacePicker.jsx'
import SaveSkinDialog from './components/SaveSkinDialog.jsx'
import ShowBar from './components/ShowBar.jsx'
import StartScreen from './components/StartScreen.jsx'
import TopBar from './components/TopBar.jsx'
import Tour, { TOUR_SEEN } from './components/Tour.jsx'
import WelcomeScreen from './components/WelcomeScreen.jsx'
import CarViewer from './components/viewer/CarViewer.jsx'
import { useCarModel } from './hooks/useCarModel.js'
import { useCarPicks } from './hooks/useCarPicks.js'
import { useEditorShortcuts } from './hooks/useEditorShortcuts.js'
import { emptyEdit, useLiveryEditor } from './hooks/useLiveryEditor.js'
import { useSkinSaving } from './hooks/useSkinSaving.js'
import { useSkins } from './hooks/useSkins.js'
import { liveryColors } from './liveryColors.js'
import { makeLiveryCard } from './liveryCard.js'
import { editFromProject } from './skinProject.js'
import { cutPicture, trimAfterCut } from './stickers/cut.js'
import { cleanShapeSpec } from './stickers/shapes.js'
import { cleanSponsorSpec } from './stickers/sponsors.js'
import { cleanTextSpec } from './stickers/textSticker.js'
import { describeMaterials, guessBodyMaterialIds } from './three/bodyPaint.js'
import { guessPartMaterialIds } from './three/paintParts.js'

export default function App() {
  // undefined = still asking main; null = never chosen; string = the folder
  const [acFolder, setAcFolder] = useState(undefined)
  const [cars, setCars] = useState([])
  const [hiddenWithoutModel, setHiddenWithoutModel] = useState(0)
  const [unreachable, setUnreachable] = useState(0) // car folders linking to a drive that isn't connected
  const [carsStatus, setCarsStatus] = useState('idle') // 'idle' | 'loading' | 'ready' | 'error'
  const [carsReload, setCarsReload] = useState(0) // +1 = read the car list again ("Try again", folder picked)
  const [selectedCarId, setSelectedCarId] = useState(null)
  const [selectedKn5, setSelectedKn5] = useState(null)
  const [error, setError] = useState(null) // { title, message } for folder/list problems
  const [message, setMessage] = useState(null) // { kind, title, text } over the 3D view
  const [saveAsOpen, setSaveAsOpen] = useState(false)
  const [saveAsError, setSaveAsError] = useState(null)
  const [skinProblems, setSkinProblems] = useState([])
  const [applied, setApplied] = useState({ loaded: null, skinId: null }) // what the 3D view shows

  const car = useCarModel(selectedCarId, selectedKn5)
  const skin = useSkins(selectedCarId)
  const editor = useLiveryEditor()
  const picks = useCarPicks() // favourite and recently opened cars
  const { addRecent } = picks
  const liveryRef = useRef(null) // filled by the 3D view: { exportSkin }
  const viewRef = useRef(null) // filled by the 3D view: { setAngle, capture } (photos)
  const [show, setShow] = useState(false) // show mode: only the car, on the whole screen
  const [cutting, setCutting] = useState(null) // { id } of the sticker being cut on the car (a new object = start the line again)
  const [cutLine, setCutLine] = useState(null) // the closed line, points on its picture
  const [cutBusy, setCutBusy] = useState(false)
  const [photoSaving, setPhotoSaving] = useState(false)
  const [background, setBackground] = useState('studio') // where the car stands (three/places.js)
  const [showOriginal, setShowOriginal] = useState(false) // "Before": held button or B key
  const [listOpen, setListOpen] = useState(false) // the car list, while a car is open
  const [spin, setSpin] = useState(false) // showroom turntable
  const [touring, setTouring] = useState(false) // the guided tour is showing

  const loaded = car.loaded ?? null
  const selectedCar = cars.find((c) => c.id === selectedCarId) || null
  const materials = useMemo(() => (loaded ? describeMaterials(loaded.model) : []), [loaded])
  const saving = useSkinSaving({ car: selectedCar, loaded, skin, editor, liveryRef, viewRef })

  // --- folder and car list --------------------------------------------------

  // On startup: ask main which folder was saved last time.
  useEffect(() => {
    window.editrace.getSettings().then((res) => setAcFolder(res.ok ? res.data.acFolder : null))
  }, [])

  // Whenever the folder changes, or is picked again, or "Try again": (re)load the car list.
  // (Picking the SAME folder again must reload too: its drive may have just been plugged back in.)
  useEffect(() => {
    if (!acFolder) return
    let cancelled = false // ignore a slow answer if the folder changed meanwhile
    setCarsStatus('loading')
    setSelectedCarId(null)
    setSelectedKn5(null)
    window.editrace.listCars().then((res) => {
      if (cancelled) return
      if (res.ok) {
        setCars(res.data.cars)
        setHiddenWithoutModel(res.data.hiddenWithoutModel)
        setUnreachable(res.data.unreachable ?? 0)
        setCarsStatus('ready')
        setError((current) => (current?.retry ? null : current)) // the list problem is solved
      } else {
        setCars([])
        setCarsStatus('error')
        setError({ title: 'Could not read the car list', message: res.error.message, retry: true })
      }
    })
    return () => {
      cancelled = true
    }
  }, [acFolder, carsReload])

  // --- the livery being edited ----------------------------------------------

  // Opening a car or a skin starts a fresh edit. For a skin made by EDITRace,
  // its saved layers come back (colour, finish, stickers). Reloading the SAME
  // skin (right after saving it) keeps the current edit and its undo history.
  const editorFor = useRef(null)
  useEffect(() => {
    if (!loaded || skin.pending) return
    const skinId = skin.skinData?.skinId ?? null
    const key = `${loaded.carId}|${loaded.kn5File}|${skinId}`
    if (editorFor.current === key) return
    editorFor.current = key
    const guess = [...guessBodyMaterialIds(materials)].sort((a, b) => a - b)
    const partGuess = guessPartMaterialIds(materials, guess) // rims, calipers, carbon
    const project = skin.skinData?.project
    if (project) {
      editor.reset(
        editFromProject(project.data, loaded.model.materials, guess, partGuess),
        project.images.map(({ text, shape, sponsor, ...image }) => ({
          ...image,
          aspect: 1,
          // How a text or shape sticker was made, checked (the file could contain anything).
          ...(text ? { text: cleanTextSpec(text) } : {}),
          ...(cleanShapeSpec(shape) ? { shape: cleanShapeSpec(shape) } : {}),
          ...(cleanSponsorSpec(sponsor) ? { sponsor: cleanSponsorSpec(sponsor) } : {})
        }))
      )
    } else {
      editor.reset(emptyEdit(guess, partGuess))
    }
    setMessage(null)
  }, [loaded, skin.pending, skin.skinData, materials, editor.reset])

  // --- colours: "Your car" palette and "Pick from car" (ColorField.jsx) -------

  // While picking, the next click on the car answers this request (StickerTool).
  const [pickRequest, setPickRequest] = useState(null) // { resolve } or null
  const [recentColors, setRecentColors] = useState([]) // picked from the car, newest first
  // kind 'material': resolve with the clicked part's material id instead of its colour.
  const pickFromCar = useCallback(
    (kind = 'color') =>
      new Promise((resolve) => {
        setPickRequest((current) => {
          current?.resolve(null) // a new pick replaces an unfinished one
          return { resolve, kind }
        })
      }),
    []
  )
  const finishPick = useCallback(
    (color, materialId = null) => {
      if (pickRequest?.kind === 'material') {
        pickRequest.resolve(color ? materialId : null)
        setPickRequest(null)
        return
      }
      pickRequest?.resolve(color)
      setPickRequest(null)
      if (color) setRecentColors((list) => [color, ...list.filter((c) => c !== color)].slice(0, 8))
    },
    [pickRequest]
  )
  // Esc cancels picking (in the capture phase, before any other Esc handling).
  useEffect(() => {
    if (!pickRequest) return
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      finishPick(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pickRequest, finishPick])
  const colorContext = useMemo(
    () => ({
      palette: liveryColors({ edit: editor.edit, images: editor.images, recent: recentColors }),
      pickFromCar,
      picking: Boolean(pickRequest)
    }),
    [editor.edit, editor.images, recentColors, pickFromCar, pickRequest]
  )

  // --- cutting a sticker on the car (CutBar.jsx, viewer/StickerTool.jsx) -------

  const startCut = useCallback((id) => {
    setCutLine(null)
    setCutting(id ? { id } : null)
  }, [])
  // The sticker went away or another one was selected: stop cutting.
  useEffect(() => {
    if (cutting && editor.selectedDecalId !== cutting.id) startCut(null)
  }, [cutting, editor.selectedDecalId, startCut])

  const applyCut = async (keepInside) => {
    const decal = editor.edit.decals.find((d) => d.id === cutting.id)
    const image = editor.images.get(decal?.imageId)
    if (!image) return startCut(null)
    const trim = trimAfterCut(cutLine, keepInside, decal.trim)
    if (!trim) {
      startCut(cutting.id)
      setMessage({ kind: 'warning', title: 'Nothing to cut there', text: 'Draw the line over the sticker itself.' })
      return
    }
    setCutBusy(true)
    try {
      await editor.cutSticker(decal.id, await cutPicture(image, cutLine, keepInside), { trim })
      setMessage(null)
    } catch (err) {
      setMessage({ kind: 'error', title: 'Couldn’t cut the sticker', text: err.message })
    } finally {
      setCutBusy(false)
      startCut(null)
    }
  }

  // --- show mode --------------------------------------------------------------

  const { selectSticker, cancelPlacing, setBrush } = editor
  const openShow = useCallback(() => {
    selectSticker(null)
    cancelPlacing()
    setBrush(null)
    setMessage(null)
    setShow(true)
    setSpin(true)
    // (If full screen is refused, the car still fills the window.)
    document.documentElement.requestFullscreen().catch(() => {})
  }, [selectSticker, cancelPlacing, setBrush])
  const closeShow = useCallback(() => {
    setShow(false)
    setSpin(false)
    if (document.fullscreenElement) document.exitFullscreen()
  }, [])

  // Esc: leave show mode, or stop cutting. In full screen Esc never reaches the page; leaving it does.
  useEffect(() => {
    if (!show && !cutting) return undefined
    const stop = () => (show ? closeShow() : startCut(null))
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      stop()
    }
    const onFullscreen = () => show && !document.fullscreenElement && closeShow()
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [show, cutting, closeShow, startCut])

  // Hold B to see the car before your changes (not while typing in a text box).
  useEffect(() => {
    const typing = (event) => event.target.closest?.('input[type=text], input[type=search], input:not([type]), textarea')
    const down = (event) => {
      if (event.key.toLowerCase() === 'b' && !event.repeat && !event.ctrlKey && !typing(event)) setShowOriginal(true)
    }
    const up = (event) => {
      if (event.key.toLowerCase() === 'b') setShowOriginal(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', up)
    }
  }, [])

  // Main asks this before the window closes (see src/main/index.js).
  const dirty = editor.dirty
  useEffect(() => {
    window.editraceHasUnsavedChanges = () => dirty
  }, [dirty])

  /** Before throwing away edits: ask. Returns true if it's OK to continue. */
  const confirmDiscard = useCallback(
    () => !dirty || window.confirm('Your livery has unsaved changes. Discard them?'),
    [dirty]
  )

  // --- actions --------------------------------------------------------------

  const chooseFolder = useCallback(async () => {
    if (!confirmDiscard()) return
    const res = await window.editrace.pickAcFolder()
    if (!res.ok) {
      setError({ title: 'That folder won’t work', message: res.error.message })
    } else if (res.data) {
      setError(null)
      setAcFolder(res.data.acFolder)
      setCarsReload((n) => n + 1)
    } // res.data === null means the user cancelled: do nothing
  }, [confirmDiscard])

  const selectCar = useCallback(
    (id) => {
      if (id === selectedCarId || !confirmDiscard()) return
      setSelectedCarId(id)
      setSelectedKn5(cars.find((c) => c.id === id)?.defaultKn5 ?? null)
      setMessage(null)
      addRecent(id)
      setListOpen(false) // the car gets the room; "Cars" in the top bar brings the list back
    },
    [cars, selectedCarId, confirmDiscard, addRecent]
  )

  const selectKn5 = (file) => confirmDiscard() && setSelectedKn5(file)
  const selectSkin = (id) => id !== skin.selectedSkinId && confirmDiscard() && skin.selectSkin(id)

  const currentSkin = skin.skins.find((s) => s.id === skin.selectedSkinId) ?? null
  // "Save" can rewrite the skin only if EDITRace made it AND its layers are open.
  const canUpdate = Boolean(currentSkin?.editable && skin.skinData?.project && skin.skinData.skinId === currentSkin.id)

  const afterSave = useCallback(
    ({ skinId, path, warnings }, mode) => {
      editor.markSaved()
      // The reload below must not reset the editor: the edit IS the saved skin.
      editorFor.current = `${loaded.carId}|${loaded.kn5File}|${skinId}`
      skin.reload(skinId)
      setMessage({
        kind: warnings.length ? 'warning' : 'info',
        title: mode === 'update' ? 'Skin saved' : 'New skin saved',
        text: `Saved to ${path}. ${warnings.join(' ')} In Assetto Corsa, pick it in this car’s skin list.`
      })
    },
    [editor, loaded, skin]
  )

  const saveUpdate = useCallback(async () => {
    try {
      afterSave(await saving.save({ mode: 'update', name: currentSkin.name }), 'update')
    } catch (err) {
      setMessage({ kind: 'error', title: 'Couldn’t save', text: err.message })
    }
  }, [saving, currentSkin, afterSave])

  const saveNew = useCallback(
    async (name) => {
      setSaveAsError(null)
      try {
        afterSave(await saving.save({ mode: 'new', name }), 'new')
        setSaveAsOpen(false)
      } catch (err) {
        setSaveAsError(err.message)
      }
    },
    [saving, afterSave]
  )

  /** "Save photo (4K)": a 3840 x 2160 picture of the current view. */
  const savePhoto = useCallback(async () => {
    if (!viewRef.current) return
    setPhotoSaving(true)
    try {
      const bytes = await viewRef.current.capture({ width: 3840, height: 2160, type: 'image/png' })
      const stamp = new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '-')
      const res = await window.editrace.savePhoto(`${selectedCar?.name ?? 'Car'} ${stamp}.png`, bytes)
      if (!res.ok) throw new Error(res.error.message)
      if (res.data) setMessage({ kind: 'info', title: 'Photo saved', text: `Saved to ${res.data}.` })
    } catch (err) {
      setMessage({ kind: 'error', title: 'Couldn’t save the photo', text: err.message })
    } finally {
      setPhotoSaving(false)
    }
  }, [selectedCar])

  /** "Livery card": a photo of the car with its name and colours, to share. */
  const saveLiveryCard = useCallback(async () => {
    if (!viewRef.current) return
    setPhotoSaving(true)
    try {
      const photo = await viewRef.current.capture({ width: 1600, height: 900, type: 'image/png' })
      const skinName = skin.skins.find((s) => s.id === skin.selectedSkinId)?.name
      const bytes = await makeLiveryCard({
        photo,
        title: editor.dirty || !skinName ? 'My livery' : skinName,
        subtitle: selectedCar?.name ?? '',
        colors: liveryColors({ edit: editor.edit, images: editor.images })
      })
      const res = await window.editrace.savePhoto(`${selectedCar?.name ?? 'Car'} livery card.png`, bytes)
      if (!res.ok) throw new Error(res.error.message)
      if (res.data) setMessage({ kind: 'info', title: 'Livery card saved', text: `Saved to ${res.data}.` })
    } catch (err) {
      setMessage({ kind: 'error', title: 'Couldn’t make the livery card', text: err.message })
    } finally {
      setPhotoSaving(false)
    }
  }, [selectedCar, skin.skins, skin.selectedSkinId, editor.dirty, editor.edit, editor.images])

  const openSaveAs = () => {
    setSaveAsError(null)
    setSaveAsOpen(true)
  }

  const carShown = Boolean(loaded) && applied.loaded === loaded
  // The guided tour starts by itself the first time a car is on screen.
  useEffect(() => {
    if (!carShown) return
    let seen = true
    try {
      seen = localStorage.getItem(TOUR_SEEN) === '1'
    } catch {
      // no storage: don't keep showing the tour
    }
    if (!seen) setTouring(true)
  }, [carShown])
  useEditorShortcuts(editor, {
    enabled: carShown && !saveAsOpen && !saving.saving && !show && !cutBusy,
    onSave: () => (canUpdate ? editor.dirty && saveUpdate() : openSaveAs())
  })

  // --- rendering ------------------------------------------------------------

  const errorNotice = error && (
    <Notice kind="error" title={error.title} onClose={() => setError(null)}>
      {error.message}
      {error.retry && (
        <button
          onClick={() => setCarsReload((n) => n + 1)}
          className="mt-2 block rounded border border-red-400/50 px-2 py-0.5 text-xs hover:bg-red-500/20"
          data-testid="retry-cars"
        >
          Try again
        </button>
      )}
    </Notice>
  )

  if (acFolder === undefined) return null // first split-second while settings load

  if (acFolder === null) {
    return <WelcomeScreen onChooseFolder={chooseFolder}>{errorNotice}</WelcomeScreen>
  }

  // Waiting for the first skin of this car: keep the progress box up.
  const puttingOnSkin = car.stage === 'ready' && !carShown
  // Switching to another skin while the car is on screen.
  const skinLoading = carShown && skin.pending
  const placing = editor.placingImageId ? editor.images.get(editor.placingImageId) : null
  const cutImage = cutting && editor.images.get(editor.edit.decals.find((d) => d.id === cutting.id)?.imageId)
  const loadingSkinId = skin.pending ? skin.selectedSkinId : null

  return (
    <ColorContext.Provider value={colorContext}>
    <div className="flex h-full flex-col">
      {!show && <TopBar acFolder={acFolder} onChooseFolder={chooseFolder} onHelp={carShown ? () => setTouring(true) : null} listOpen={listOpen} onToggleList={selectedCar ? () => setListOpen((open) => !open) : null} />}
      <div className="flex min-h-0 flex-1">
        {(!selectedCar || listOpen) && !show && (
          <CarList
            cars={cars}
            status={carsStatus}
            hiddenWithoutModel={hiddenWithoutModel}
            unreachable={unreachable}
            selectedCarId={selectedCarId}
            onSelect={selectCar}
            favourites={picks.favourites}
            onToggleFavourite={picks.toggleFavourite}
          />
        )}

        {/* @container: the toolbar shows its buttons' names only when this area is wide enough. */}
        <main className="@container relative min-w-0 flex-1">
          {selectedCar ? (
            <>
              <CarViewer
                model={loaded?.model ?? null}
                skinData={skin.skinData}
                skinPending={skin.pending}
                editor={editor}
                liveryRef={liveryRef}
                viewRef={viewRef}
                colorPick={pickRequest ? finishPick : null}
                cutting={cutting}
                onCutLine={setCutLine}
                showOriginal={showOriginal}
                spin={spin}
                background={background}
                onBuilt={car.markBuilt}
                onBuildError={car.markBuildFailed}
                onSkinApplied={({ skinId, problems }) => {
                  setApplied({ loaded: car.loaded, skinId })
                  setSkinProblems(problems)
                }}
              />

              {/* The toolbar, over the 3D view. */}
              <div className="pointer-events-none absolute inset-x-4 top-4 z-10 flex flex-wrap items-start justify-end gap-3">
                {carShown && !show && (
                  <EditorToolbar
                    editor={editor}
                    canUpdate={canUpdate}
                    saving={saving.saving}
                    onSave={saveUpdate}
                    onSaveAs={openSaveAs}
                    onShow={openShow}
                    onCompare={setShowOriginal}
                  />
                )}
              </div>

              {(car.stage === 'reading' || car.stage === 'building' || car.stage === 'error' || puttingOnSkin) && (
                <div className="absolute inset-0 flex items-center justify-center p-6">
                  {car.stage === 'error' ? (
                    <CarLoadError error={car.error} />
                  ) : (
                    <LoadProgress
                      stage={puttingOnSkin ? 'skin' : car.stage}
                      fileName={selectedKn5}
                      loadedBytes={car.loadedBytes}
                      totalBytes={car.totalBytes}
                    />
                  )}
                </div>
              )}

              {showOriginal && (
                <div className="pointer-events-none absolute inset-x-0 top-20 z-40 flex justify-center">
                  <span className="rounded-full bg-zinc-100 px-4 py-1.5 text-sm font-medium text-zinc-900 shadow-lg" data-testid="before-banner">
                    Before: the car without your changes
                  </span>
                </div>
              )}

              {pickRequest && (
                <div className="pointer-events-none absolute inset-x-0 top-20 z-40 flex justify-center">
                  <span className="rounded-full bg-accent px-4 py-1.5 text-sm font-medium text-ink shadow-lg" data-testid="picking-banner">
                    {pickRequest.kind === 'material' ? 'Click a part of the car' : 'Click the car to pick a colour'} · Esc to cancel
                  </span>
                </div>
              )}

              {placing && !pickRequest && (
                <div className="pointer-events-none absolute inset-x-0 top-20 z-40 flex justify-center">
                  <span className="pointer-events-auto flex items-center gap-3 rounded-full bg-accent py-1.5 pl-4 pr-1.5 text-sm font-medium text-ink shadow-lg" data-testid="placing-hint">
                    Click the car where “{placing.name}” should go
                    <button onClick={editor.cancelPlacing} className="rounded-full bg-ink px-3 py-1 text-accent hover:bg-zinc-800">Cancel</button>
                  </span>
                </div>
              )}

              {cutting && (
                <div className="pointer-events-none absolute inset-x-4 top-20 z-40 flex justify-center">
                  <CutBar ready={Boolean(cutLine)} busy={cutBusy} plainAfter={Boolean(cutImage?.text || cutImage?.shape || cutImage?.sponsor)} onCut={applyCut} onAgain={() => startCut(cutting.id)} onCancel={() => startCut(null)} />
                </div>
              )}

              {skinLoading && (
                <div className="pointer-events-none absolute inset-x-0 top-20 flex justify-center">
                  <span className="animate-pulse rounded-full bg-zinc-950/90 px-4 py-1.5 text-sm text-zinc-200" data-testid="skin-loading-banner">
                    Loading skin…
                  </span>
                </div>
              )}

              {/* Bottom: the car's name (left), the place around it (right). */}
              {show ? (
                <ShowBar
                  carName={selectedCar.name}
                  skinName={editor.dirty ? 'My livery' : currentSkin?.name}
                  background={background}
                  onBackground={setBackground}
                  spin={spin}
                  onSpin={() => setSpin((on) => !on)}
                  onAngle={(name) => {
                    setSpin(false)
                    viewRef.current?.setAngle(name)
                  }}
                  onPhoto={savePhoto}
                  onCard={saveLiveryCard}
                  saving={photoSaving}
                  onClose={closeShow}
                />
              ) : (
                <div className="pointer-events-none absolute inset-x-5 bottom-4 flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-wide text-3xl leading-tight text-zinc-100" data-testid="car-title">
                      {selectedCar.name}
                    </h2>
                    {carShown && <p className="mt-0.5 text-sm text-zinc-300">Drag to turn the car, scroll to zoom</p>}
                  </div>
                  {carShown && <PlacePicker background={background} onBackground={setBackground} />}
                </div>
              )}
            </>
          ) : (
            <StartScreen cars={cars} recent={picks.recent} favourites={picks.favourites} onSelect={selectCar} />
          )}

          {errorNotice && <div className="absolute inset-x-4 top-4 z-10">{errorNotice}</div>}

          {message && (
            <div className="absolute inset-x-4 bottom-24 z-10 mx-auto max-w-2xl" data-testid="message">
              <Notice kind={message.kind} title={message.title} onClose={() => setMessage(null)}>
                {message.text}
              </Notice>
            </div>
          )}
        </main>

        {selectedCar && !carShown && <aside className={SIDEBAR} />}
        {carShown && (
          <EditorSidebar
            hidden={show}
            skin={skin}
            loadingSkinId={loadingSkinId}
            skinProblems={skinProblems}
            onSelectSkin={selectSkin}
            editor={editor}
            materials={materials}
            onCut={startCut}
            car={selectedCar}
            kn5File={selectedKn5}
            onKn5={selectKn5}
            onFocusPart={(part) => viewRef.current?.flyTo(part)}
            loaded={loaded}
            built={car.built}
            view={viewRef}
            onError={(text) => setMessage({ kind: 'error', title: 'Couldn’t add the sticker', text })}
          />
        )}
      </div>

      {saveAsOpen && selectedCar && (
        <SaveSkinDialog
          car={selectedCar}
          baseSkin={currentSkin}
          saving={saving.saving}
          error={saveAsError}
          onClose={() => setSaveAsOpen(false)}
          onSave={saveNew}
        />
      )}
      {touring && !show && <Tour onClose={() => setTouring(false)} />}
    </div>
    </ColorContext.Provider>
  )
}
