// Top-level UI component. It owns the app's main state and decides what to
// show. Child components receive data and callbacks as "props".
//
// Layout once a folder is chosen:
//   ┌──────────────── TopBar ────────────────┐
//   │ CarList │   3D view (CarViewer)  │ Paint │
//   │         │                        │ Model │
//   └─────────┴────────────────────────┴───────┘

import { useCallback, useEffect, useMemo, useState } from 'react'
import CarList from './components/CarList.jsx'
import CarLoadError from './components/CarLoadError.jsx'
import LoadProgress from './components/LoadProgress.jsx'
import ModelInfo from './components/ModelInfo.jsx'
import Notice from './components/Notice.jsx'
import PaintPanel from './components/PaintPanel.jsx'
import TopBar from './components/TopBar.jsx'
import WelcomeScreen from './components/WelcomeScreen.jsx'
import CarViewer from './components/viewer/CarViewer.jsx'
import { useCarModel } from './hooks/useCarModel.js'
import { describeMaterials, guessBodyMaterialIds } from './three/bodyPaint.js'

export default function App() {
  // undefined = still asking main; null = never chosen; string = the folder
  const [acFolder, setAcFolder] = useState(undefined)
  const [cars, setCars] = useState([])
  const [hiddenWithoutModel, setHiddenWithoutModel] = useState(0)
  const [carsStatus, setCarsStatus] = useState('idle') // 'idle' | 'loading' | 'ready' | 'error'
  const [selectedCarId, setSelectedCarId] = useState(null)
  const [selectedKn5, setSelectedKn5] = useState(null)
  const [error, setError] = useState(null) // { title, message } for folder/list problems

  // Body paint: the chosen colour, and which materials count as "paint".
  const [paint, setPaint] = useState({ enabled: false, color: '#c8102e', keepTexture: false })
  const [bodyMaterialIds, setBodyMaterialIds] = useState(() => new Set())

  const car = useCarModel(selectedCarId, selectedKn5)

  // On startup: ask main which folder was saved last time.
  useEffect(() => {
    window.editrace.getSettings().then((res) => setAcFolder(res.ok ? res.data.acFolder : null))
  }, [])

  // Whenever the folder changes: (re)load the car list.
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
        setCarsStatus('ready')
      } else {
        setCars([])
        setCarsStatus('error')
        setError({ title: 'Could not read the car list', message: res.error.message })
      }
    })
    return () => {
      cancelled = true
    }
  }, [acFolder])

  // A newly loaded model: list its materials and guess which ones are paint.
  const loaded = car.loaded ?? null
  const materials = useMemo(() => (loaded ? describeMaterials(loaded.model) : []), [loaded])
  useEffect(() => {
    setBodyMaterialIds(guessBodyMaterialIds(materials))
  }, [materials])

  const chooseFolder = useCallback(async () => {
    const res = await window.editrace.pickAcFolder()
    if (!res.ok) {
      setError({ title: 'That folder won’t work', message: res.error.message })
    } else if (res.data) {
      setError(null)
      setAcFolder(res.data.acFolder)
    } // res.data === null means the user cancelled: do nothing
  }, [])

  const selectCar = useCallback(
    (id) => {
      setSelectedCarId(id)
      setSelectedKn5(cars.find((c) => c.id === id)?.defaultKn5 ?? null)
    },
    [cars]
  )

  const toggleBodyMaterial = useCallback((id) => {
    setBodyMaterialIds((current) => {
      const next = new Set(current) // never change state in place: make a copy
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const errorNotice = error && (
    <Notice kind="error" title={error.title} onClose={() => setError(null)}>
      {error.message}
    </Notice>
  )

  if (acFolder === undefined) return null // first split-second while settings load

  if (acFolder === null) {
    return <WelcomeScreen onChooseFolder={chooseFolder}>{errorNotice}</WelcomeScreen>
  }

  const selectedCar = cars.find((c) => c.id === selectedCarId) || null

  return (
    <div className="flex h-full flex-col">
      <TopBar acFolder={acFolder} onChooseFolder={chooseFolder} />
      <div className="flex min-h-0 flex-1">
        <CarList
          cars={cars}
          status={carsStatus}
          hiddenWithoutModel={hiddenWithoutModel}
          selectedCarId={selectedCarId}
          onSelect={selectCar}
        />

        <main className="relative min-w-0 flex-1">
          {selectedCar ? (
            <>
              <CarViewer
                model={loaded?.model ?? null}
                paint={paint}
                bodyMaterialIds={bodyMaterialIds}
                onBuilt={car.markBuilt}
                onBuildError={car.markBuildFailed}
              />

              {/* Car name + model file picker, floating over the 3D view. */}
              <div className="pointer-events-none absolute inset-x-4 top-3 flex items-start gap-3">
                <div className="pointer-events-auto rounded-md bg-zinc-950/70 px-3 py-2 backdrop-blur">
                  <h2 className="text-base font-semibold leading-tight" data-testid="car-title">
                    {selectedCar.name}
                  </h2>
                  <select
                    value={selectedKn5 ?? ''}
                    onChange={(e) => setSelectedKn5(e.target.value)}
                    className="mt-1 max-w-64 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs text-zinc-300"
                    title="Which .kn5 file of this car to show"
                    data-testid="kn5-select"
                  >
                    {selectedCar.kn5Files.map((f) => (
                      <option key={f.file} value={f.file}>
                        {f.file} ({(f.sizeBytes / 1024 / 1024).toFixed(1)} MB)
                        {f.file === selectedCar.defaultKn5 ? ' – main model' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(car.stage === 'reading' || car.stage === 'building' || car.stage === 'error') && (
                <div className="absolute inset-0 flex items-center justify-center p-6">
                  {car.stage === 'error' ? (
                    <CarLoadError error={car.error} />
                  ) : (
                    <LoadProgress
                      stage={car.stage}
                      fileName={selectedKn5}
                      loadedBytes={car.loadedBytes}
                      totalBytes={car.totalBytes}
                    />
                  )}
                </div>
              )}

              {car.stage === 'ready' && (
                <p className="pointer-events-none absolute bottom-3 left-4 text-xs text-zinc-500">
                  Drag to orbit · right-drag to pan · scroll to zoom
                </p>
              )}
            </>
          ) : (
            <div className="flex h-full items-center justify-center text-zinc-500">
              Pick a car on the left.
            </div>
          )}

          {errorNotice && <div className="absolute inset-x-4 top-4 z-10">{errorNotice}</div>}
        </main>

        {loaded && (car.stage === 'ready' || car.stage === 'building') && (
          <aside className="w-80 shrink-0 overflow-y-auto border-l border-zinc-800 bg-zinc-950/60">
            <PaintPanel
              materials={materials}
              bodyMaterialIds={bodyMaterialIds}
              onToggleBodyMaterial={toggleBodyMaterial}
              paint={paint}
              onPaintChange={setPaint}
            />
            <ModelInfo loaded={loaded} built={car.built} />
          </aside>
        )}
      </div>
    </div>
  )
}
