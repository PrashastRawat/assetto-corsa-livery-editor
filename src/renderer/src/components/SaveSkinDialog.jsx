// The "Save as new skin" window: asks for a name, then App does the saving.

import { useState } from 'react'
import Notice from './Notice.jsx'

export default function SaveSkinDialog({ car, baseSkin, saving, error, onClose, onSave }) {
  const [name, setName] = useState(baseSkin?.editable ? `${baseSkin.name} copy` : `${baseSkin?.name ?? 'My'} custom`)
  const canSave = name.trim() !== '' && !saving

  return (
    // The dark see-through layer behind the dialog. Clicking it does nothing on
    // purpose: an accidental click shouldn't throw away what you typed.
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/60 p-6" role="dialog" aria-modal="true" aria-labelledby="save-skin-title">
      <form
        className="w-[28rem] max-w-full rounded-lg border border-zinc-700 bg-zinc-900 p-5 shadow-2xl"
        data-testid="save-skin-dialog"
        onSubmit={(e) => {
          e.preventDefault() // a <form> would reload the page otherwise
          if (canSave) onSave(name.trim())
        }}
      >
        <h2 id="save-skin-title" className="text-lg font-semibold">Save as new skin</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Creates a new skin for <strong className="text-zinc-200">{car.name}</strong>
          {baseSkin ? <> based on “{baseSkin.name}”</> : null}. Existing skins are never changed. You can open it
          again later and keep editing.
        </p>

        <label className="mt-4 block text-sm text-zinc-300">
          Skin name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 outline-none focus:border-rose-500"
            data-testid="skin-name"
          />
        </label>

        {error && (
          <div className="mt-4">
            <Notice kind="error" title="Couldn’t save the skin">{error}</Notice>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="rounded border border-zinc-700 px-3 py-1.5 text-sm hover:bg-zinc-800 disabled:opacity-40">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="rounded bg-rose-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-40"
            data-testid="save-skin-confirm"
          >
            {saving ? 'Saving…' : 'Save skin'}
          </button>
        </div>
      </form>
    </div>
  )
}
