// Names for the steps in the History list ("Body colour", "Moved sticker",
// "Added 3 stickers"). They're worked out by comparing two versions of the
// edit, so no part of the app has to label its changes: whatever changed
// between the two is what the step did.

const PART_NAMES = { rims: 'Rims', calipers: 'Calipers', carbon: 'Carbon', windows: 'Windows', lights: 'Lights' }

const stickers = (n) => (n === 1 ? 'a sticker' : `${n} stickers`)

/** What happened to one sticker that's in both versions (`count`: how many changed). */
function stickerChange(old, now, count) {
  const what = count > 1 ? `${count} stickers` : 'sticker'
  if (old.imageId !== now.imageId && now.trim) return 'Cut sticker'
  if (old.imageId !== now.imageId) return count > 1 ? `New colours for ${count} stickers` : 'Sticker picture'
  if (old.hidden !== now.hidden) return `${now.hidden ? 'Hid' : 'Showed'} ${what}`
  if (old.locked !== now.locked) return `${now.locked ? 'Locked' : 'Unlocked'} ${what}`
  if (old.name !== now.name) return 'Renamed sticker'
  if (old.x !== now.x || old.y !== now.y || old.z !== now.z) return `Moved ${what}`
  if (old.width !== now.width) return `Resized ${what}`
  if (old.rotation !== now.rotation) return `Turned ${what}`
  if (old.aspect !== now.aspect) return `Stretched ${what}`
  if (old.tint !== now.tint) return 'Sticker colour'
  if (old.opacity !== now.opacity) return 'Sticker opacity'
  return 'Sticker settings'
}

/**
 * A short name for the step from `before` to `after` (two versions of the
 * edit). At most two things are named; "Start" for the very first version.
 */
export function describeChange(before, after) {
  if (!before) return 'Start'
  const said = []

  if (before.paint !== after.paint) {
    if (!after.paint.enabled) said.push('Original paint')
    else if (before.paint.enabled && before.paint.color === after.paint.color) said.push('Paint settings')
    else said.push('Body colour')
  }
  if (before.finish !== after.finish) said.push(`Finish: ${after.finish}`)

  // Stickers before parts: for a design that also paints the rims, the
  // stickers it added are what you'd remember it by.
  const beforeIds = new Set(before.decals.map((d) => d.id))
  const afterIds = new Set(after.decals.map((d) => d.id))
  const added = after.decals.filter((d) => !beforeIds.has(d.id)).length
  const removed = before.decals.filter((d) => !afterIds.has(d.id)).length
  if (added) said.push(`Added ${stickers(added)}`)
  if (removed) said.push(`Removed ${stickers(removed)}`)
  const old = new Map(before.decals.map((d) => [d.id, d]))
  const changed = after.decals.filter((d) => old.has(d.id) && old.get(d.id) !== d)
  if (changed.length) said.push(stickerChange(old.get(changed[0].id), changed[0], changed.length))
  else if (!added && !removed && before.decals.some((d, i) => after.decals[i]?.id !== d.id)) said.push('Layer order')

  if (String(before.bodyIds) !== String(after.bodyIds)) said.push('Paint materials')
  for (const [id, part] of Object.entries(after.parts ?? {})) {
    const old = before.parts?.[id]
    if (!old || old === part) continue
    const name = PART_NAMES[id] ?? id
    if (String(old.materialIds) !== String(part.materialIds)) said.push(`${name} materials`)
    else if (old.enabled && !part.enabled) said.push(`Original ${name.toLowerCase()}`)
    else if (old.darkness !== part.darkness) said.push(`${name} darkness`)
    else if (old.finish !== part.finish) said.push(`${name} finish`)
    else said.push(`${name} colour`)
  }

  if (said.length === 0) return 'Change'
  const label = said.slice(0, 2).join(', ')
  return label[0].toUpperCase() + label.slice(1)
}
