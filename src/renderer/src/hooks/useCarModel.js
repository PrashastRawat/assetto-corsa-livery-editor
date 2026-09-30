// A custom React hook: "give me the car model for this car + file".
//
// A hook is a function whose name starts with "use" and that can use other
// hooks (useState, useEffect...). This one hides all the loading steps from
// App.jsx and just returns the current stage:
//
//   'idle'      nothing selected
//   'reading'   main process is reading the file   (+ loadedBytes / totalBytes)
//   'building'  file parsed; the 3D view is creating GPU objects (+ loaded)
//   'ready'     car is on screen                   (+ loaded, built)
//   'error'     something failed                   (+ error { code, message, details })

import { useCallback, useEffect, useState } from 'react'

export function useCarModel(carId, kn5File) {
  const [state, setState] = useState({ stage: 'idle' })

  useEffect(() => {
    if (!carId || !kn5File) {
      setState({ stage: 'idle' })
      return
    }
    // If the user picks another car before this one finishes, `cancelled`
    // makes us ignore the late answer instead of showing the wrong car.
    let cancelled = false
    setState({ stage: 'reading', loadedBytes: 0, totalBytes: 0 })

    const stopListening = window.editrace.onLoadProgress((p) => {
      if (cancelled || p.carId !== carId || p.kn5File !== kn5File) return
      setState((s) =>
        s.stage === 'reading' ? { ...s, loadedBytes: p.loadedBytes, totalBytes: p.totalBytes } : s
      )
    })

    window.editrace.loadCarModel(carId, kn5File).then((res) => {
      if (cancelled) return
      if (res.ok) setState({ stage: 'building', loaded: res.data })
      else if (res.error.code !== 'CANCELLED') setState({ stage: 'error', error: res.error })
    })

    return () => {
      cancelled = true
      stopListening()
    }
  }, [carId, kn5File])

  // Called by the 3D view when it finished (or failed) creating the car.
  const markBuilt = useCallback((built) => {
    setState((s) => (s.stage === 'building' ? { ...s, stage: 'ready', built } : s))
  }, [])

  const markBuildFailed = useCallback((err) => {
    console.error(err)
    setState({ stage: 'error', error: { code: 'BUILD_FAILED', message: err.message, details: '' } })
  }, [])

  return { ...state, markBuilt, markBuildFailed }
}
