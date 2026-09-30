// First screen, shown until an Assetto Corsa folder has been chosen.

export default function WelcomeScreen({ onChooseFolder, children }) {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="max-w-lg text-center">
        <h1 className="text-4xl font-semibold tracking-tight">EDITRace</h1>
        <p className="mt-2 text-zinc-400">A free, open-source livery editor for Assetto Corsa.</p>

        <p className="mt-8 text-sm text-zinc-300">
          To start, show EDITRace where Assetto Corsa is installed. On Steam this is usually
          <code className="mx-1 rounded bg-zinc-800 px-1.5 py-0.5 text-xs">
            steamapps\common\assettocorsa
          </code>
          .
        </p>

        <button
          onClick={onChooseFolder}
          className="mt-6 rounded-md bg-rose-600 px-5 py-2.5 font-medium text-white hover:bg-rose-500"
        >
          Choose Assetto Corsa folder…
        </button>

        {children && <div className="mt-6 text-left">{children}</div>}
      </div>
    </div>
  )
}
