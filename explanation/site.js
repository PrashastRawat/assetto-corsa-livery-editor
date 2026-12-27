// Small helpers for the explanation pages. Plain JavaScript, no libraries.
//
// 1. The sidebar of files.html: one link per file card.
// 2. Search box: typing filters the file list (files.html) and the sidebar.
// 3. Highlights the sidebar link of the section you're reading.
// 4. Learning path (learn.html): "Copy prompt" buttons and "Done" ticks.

document.addEventListener('DOMContentLoaded', () => {
  buildFileList() // first: the next two use its links
  setupSearch()
  highlightCurrentSection()
  setupLearning()
})

/** The file list in the sidebar comes from the cards on the page, so it can't get out of date. */
function buildFileList() {
  const nav = document.querySelector('[data-file-list]')
  if (!nav) return
  for (const folder of document.querySelectorAll('[data-folder]')) {
    const heading = document.createElement('h4')
    heading.textContent = folder.querySelector('.folder-title').textContent.replace('src/renderer/src/', '…/')
    nav.append(heading)
    for (const card of folder.querySelectorAll('.file')) {
      const link = document.createElement('a')
      link.className = 'file-link'
      link.href = `#${card.id}`
      link.textContent = card.dataset.path.replace(/.*\/(?=.)/, '') // the name without its folders
      nav.append(link)
    }
  }
}

function setupLearning() {
  const steps = [...document.querySelectorAll('.step[data-step]')]
  if (!steps.length) return

  // --- Copy prompt -----------------------------------------------------------
  for (const button of document.querySelectorAll('button.copy[data-copy]')) {
    button.addEventListener('click', async () => {
      const text = document.getElementById(button.dataset.copy).textContent
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        // Older way, for browsers that don't allow the clipboard API here.
        const area = document.createElement('textarea')
        area.value = text
        document.body.append(area)
        area.select()
        document.execCommand('copy')
        area.remove()
      }
      button.textContent = 'Copied ✓'
      button.classList.add('copied')
      setTimeout(() => {
        button.textContent = 'Copy prompt'
        button.classList.remove('copied')
      }, 2000)
    })
  }

  // --- Done ticks, remembered in this browser ---------------------------------
  // localStorage can be missing or blocked (private windows, some file:// setups),
  // so every read and write is wrapped: the page still works, it just forgets.
  const KEY = 'editrace-learn-done'
  let done
  try {
    done = new Set(JSON.parse(localStorage.getItem(KEY) || '[]'))
  } catch {
    done = new Set()
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify([...done]))
    } catch {
      // not saved; fine
    }
  }

  function showProgress() {
    const count = steps.filter((s) => done.has(s.dataset.step)).length
    const text = document.querySelector('[data-progress-text]')
    const bar = document.querySelector('[data-progress-bar]')
    if (text) text.textContent = `${count} of ${steps.length} steps done`
    if (bar) bar.style.width = `${(count / steps.length) * 100}%`
    for (const stage of document.querySelectorAll('.stage')) {
      const inStage = [...stage.querySelectorAll('.step[data-step]')]
      const label = stage.querySelector('[data-stage-count]')
      if (label) label.textContent = `${inStage.filter((s) => done.has(s.dataset.step)).length} / ${inStage.length}`
    }
  }

  for (const step of steps) {
    const box = step.querySelector('[data-done]')
    box.checked = done.has(step.dataset.step)
    step.classList.toggle('is-done', box.checked)
    box.addEventListener('change', () => {
      if (box.checked) done.add(step.dataset.step)
      else done.delete(step.dataset.step)
      step.classList.toggle('is-done', box.checked)
      save()
      showProgress()
    })
  }
  showProgress()
}

function setupSearch() {
  const input = document.querySelector('[data-search]')
  if (!input) return

  const entries = [...document.querySelectorAll('.file')]
  const links = [...document.querySelectorAll('.sidebar .file-link')]
  const folders = [...document.querySelectorAll('[data-folder]')]

  input.addEventListener('input', () => {
    const query = input.value.trim().toLowerCase()

    for (const entry of entries) {
      const matches = !query || entry.textContent.toLowerCase().includes(query)
      entry.classList.toggle('hidden-by-search', !matches)
    }
    for (const link of links) {
      const target = document.getElementById(link.getAttribute('href').slice(1))
      link.classList.toggle('hidden-by-search', Boolean(target?.classList.contains('hidden-by-search')))
    }
    // Hide a folder section when none of its files match.
    for (const folder of folders) {
      const anyVisible = folder.querySelector('.file:not(.hidden-by-search)')
      folder.classList.toggle('hidden-by-search', !anyVisible)
    }
    // Same for the sidebar group headings (<h4>) whose links are all hidden.
    for (const heading of document.querySelectorAll('.sidebar nav h4')) {
      let anyVisible = false
      let el = heading.nextElementSibling
      while (el && el.tagName !== 'H4') {
        if (el.classList.contains('file-link') && !el.classList.contains('hidden-by-search')) anyVisible = true
        el = el.nextElementSibling
      }
      const hasFileLinks = heading.nextElementSibling?.classList.contains('file-link')
      heading.classList.toggle('hidden-by-search', Boolean(hasFileLinks) && !anyVisible)
    }
  })

  // Pressing "/" jumps to the search box, like on many documentation sites.
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input) {
      e.preventDefault()
      input.focus()
    }
  })
}

function highlightCurrentSection() {
  const links = [...document.querySelectorAll('.sidebar nav a[href^="#"]')]
  if (!links.length || !('IntersectionObserver' in window)) return

  const byId = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]))
  const observer = new IntersectionObserver(
    (observed) => {
      for (const item of observed) {
        if (!item.isIntersecting) continue
        links.forEach((a) => a.classList.remove('current'))
        byId.get(item.target.id)?.classList.add('current')
      }
    },
    { rootMargin: '0px 0px -75% 0px' }
  )
  byId.forEach((_link, id) => {
    const section = document.getElementById(id)
    if (section) observer.observe(section)
  })
}
