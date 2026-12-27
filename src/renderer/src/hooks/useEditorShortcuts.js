// Keyboard shortcuts for the editor:
//   Ctrl+Z          undo            Ctrl+Y / Ctrl+Shift+Z   redo
//   Ctrl+S          save            Ctrl+D                  duplicate sticker
//   Delete          delete sticker  Esc                     cancel placing / deselect
//
// While typing in a text box, only Ctrl+S works (so Backspace deletes text,
// not your sticker).

import { useEffect, useRef } from 'react'

const isTyping = (target) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.tagName === 'TEXTAREA' ||
    (target.tagName === 'INPUT' && !['range', 'checkbox', 'color', 'radio', 'button'].includes(target.type)))

export function useEditorShortcuts(editor, { enabled, onSave }) {
  // Listener is added once; it reads the newest values from here.
  const latest = useRef({})
  latest.current = { editor, enabled, onSave }

  useEffect(() => {
    function onKeyDown(event) {
      const { editor, enabled, onSave } = latest.current
      if (!enabled) return
      const ctrl = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()

      if (ctrl && key === 's') {
        event.preventDefault()
        onSave()
        return
      }
      if (isTyping(event.target)) return

      const selected = editor.selectedDecalId
      if (ctrl && key === 'z' && !event.shiftKey) editor.undo()
      else if (ctrl && (key === 'y' || (key === 'z' && event.shiftKey))) editor.redo()
      else if (ctrl && key === 'd' && selected) editor.duplicateSticker(selected)
      else if ((key === 'delete' || key === 'backspace') && selected) editor.removeSticker(selected)
      else if (key === 'escape') {
        if (document.querySelector(':popover-open')) return // it closes that panel (PlacePicker.jsx)
        if (editor.placingImageId) editor.cancelPlacing()
        else editor.selectSticker(null)
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
