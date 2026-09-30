// Small helpers for the explanation pages. Plain JavaScript, no libraries.
//
// 1. Search box: typing filters the file list (files.html) and the sidebar.
// 2. Highlights the sidebar link of the section you're reading.

document.addEventListener('DOMContentLoaded', () => {
  setupSearch()
  highlightCurrentSection()
})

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
