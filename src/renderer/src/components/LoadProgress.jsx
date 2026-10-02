// "Reading abarth500.kn5 - 12.4 / 44.6 MB" with a progress bar, shown over
// the 3D view while a car loads. Stages: 'reading' -> 'building' -> 'skin'.

export default function LoadProgress({ stage, fileName, loadedBytes, totalBytes }) {
  const percent = totalBytes ? Math.round((loadedBytes / totalBytes) * 100) : 0
  const mb = (b) => (b / 1024 / 1024).toFixed(1)

  const text =
    stage === 'reading'
      ? `Reading ${fileName}… ${mb(loadedBytes)} / ${mb(totalBytes)} MB`
      : stage === 'skin'
        ? 'Putting on the skin…'
        : `Preparing 3D view of ${fileName}…`

  return (
    <div className="w-80 rounded-lg border border-zinc-700 bg-zinc-900/90 p-4 shadow-xl" role="status" data-testid="load-progress">
      <p className="text-sm text-zinc-200">{text}</p>
      <div className="mt-3 h-1.5 overflow-hidden rounded bg-zinc-700">
        <div
          className={`h-full bg-rose-500 transition-[width] ${stage === 'reading' ? '' : 'animate-pulse'}`}
          style={{ width: stage === 'reading' ? `${percent}%` : '100%' }}
        />
      </div>
      {stage === 'reading' && totalBytes > 50 * 1024 * 1024 && (
        <p className="mt-2 text-xs text-zinc-500">
          Big model. The first load from a hard drive can be slow; next time it's faster.
        </p>
      )}
    </div>
  )
}
