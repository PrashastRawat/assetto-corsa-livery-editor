// A coloured message box used for errors, warnings and info everywhere in the UI.

import { X } from 'lucide-react'

const STYLES = {
  error: 'border-red-500/40 bg-[#2a1213] text-red-200',
  warning: 'border-amber-500/40 bg-[#2a2010] text-amber-100',
  info: 'border-sky-500/40 bg-[#0f2029] text-sky-100'
}

export default function Notice({ kind = 'info', title, children, onClose }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-sm ${STYLES[kind]}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {title && <p className="font-medium">{title}</p>}
          <div className={title ? 'mt-1 opacity-90' : ''}>{children}</div>
        </div>
        {onClose && (
          <button onClick={onClose} className="opacity-70 hover:opacity-100" aria-label="Dismiss">
            <X size={16} />
          </button>
        )}
      </div>
    </div>
  )
}
