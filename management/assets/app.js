(() => {
  'use strict'

  const THEME_KEY = 'electiv_docs_theme'
  const root = document.documentElement
  const body = document.body

  const $ = (selector, scope = document) => scope.querySelector(selector)
  const $$ = (selector, scope = document) =>
    Array.from(scope.querySelectorAll(selector))

  // ---------------------------------------------------------------------------
  // Theme
  // ---------------------------------------------------------------------------

  const themeMeta = $('meta[name="theme-color"]')
  const themeButton = $('[data-theme-toggle]')

  function currentTheme() {
    return root.dataset.theme === 'dark' ? 'dark' : 'light'
  }

  function applyTheme(theme, persist = true) {
    root.dataset.theme = theme
    root.style.colorScheme = theme

    if (persist) {
      try {
        localStorage.setItem(THEME_KEY, theme)
      } catch {
        // Storage can be unavailable in private mode; the theme still applies.
      }
    }

    if (themeMeta) {
      themeMeta.setAttribute('content', theme === 'dark' ? '#080f18' : '#0b4c8c')
    }

    if (themeButton) {
      const isDark = theme === 'dark'
      themeButton.setAttribute('aria-pressed', String(isDark))
      themeButton.setAttribute(
        'aria-label',
        isDark ? 'Включить светлую тему' : 'Включить тёмную тему',
      )
      themeButton.setAttribute(
        'title',
        isDark ? 'Включить светлую тему' : 'Включить тёмную тему',
      )
    }
  }

  applyTheme(currentTheme(), false)

  themeButton?.addEventListener('click', () => {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark')
  })

  // ---------------------------------------------------------------------------
  // Mobile sidebar
  // ---------------------------------------------------------------------------

  const sidebar = $('#sidebar')
  const sidebarToggle = $('[data-sidebar-toggle]')
  const sidebarBackdrop = $('[data-sidebar-close]')

  function setSidebar(open) {
    body.classList.toggle('sidebar-open', open)
    sidebarToggle?.setAttribute('aria-expanded', String(open))
    sidebarToggle?.setAttribute(
      'aria-label',
      open ? 'Закрыть меню' : 'Открыть меню',
    )

    if (open) {
      sidebar?.querySelector('a, button')?.focus({ preventScroll: true })
    }
  }

  sidebarToggle?.addEventListener('click', () => {
    setSidebar(!body.classList.contains('sidebar-open'))
  })

  sidebarBackdrop?.addEventListener('click', () => setSidebar(false))

  $$('#sidebar a').forEach((link) => {
    link.addEventListener('click', () => setSidebar(false))
  })

  // ---------------------------------------------------------------------------
  // Toast
  // ---------------------------------------------------------------------------

  const toast = $('#toast')
  let toastTimer = 0

  function showToast(message) {
    if (!toast) {
      return
    }

    toast.textContent = message
    toast.classList.add('is-visible')
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => {
      toast.classList.remove('is-visible')
    }, 2200)
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()

      let copied = false
      try {
        copied = document.execCommand('copy')
      } catch {
        copied = false
      }

      textarea.remove()
      return copied
    }
  }

  // ---------------------------------------------------------------------------
  // Heading links and code copy buttons
  // ---------------------------------------------------------------------------

  document.addEventListener('click', (event) => {
    const headingLink = event.target.closest('.heading-link')

    if (headingLink) {
      const url = new URL(headingLink.href, window.location.href)
      void copyText(url.toString()).then((copied) => {
        showToast(copied ? 'Ссылка на раздел скопирована' : url.toString())
      })
      return
    }

    const copyButton = event.target.closest('.copy-code')

    if (copyButton) {
      const block = copyButton.closest('.code-block')
      const code = block?.querySelector('pre')

      if (!code) {
        return
      }

      const original = copyButton.textContent
      void copyText(code.innerText).then((copied) => {
        copyButton.textContent = copied ? 'Скопировано' : 'Не удалось'
        window.setTimeout(() => {
          copyButton.textContent = original
        }, 1600)
      })
    }
  })

  // ---------------------------------------------------------------------------
  // Search
  // ---------------------------------------------------------------------------

  const searchModal = $('#search-modal')
  const searchOpenButtons = $$('[data-search-open]')
  const searchCloseButtons = $$('[data-search-close]')
  const searchInput = $('#search-input')
  const searchResults = $('#search-results')
  const searchStatus = $('#search-status')

  const searchState = {
    index: null,
    loading: false,
    error: '',
    results: [],
    activeIndex: -1,
  }

  function normalize(value) {
    return value
      .toLocaleLowerCase('ru')
      .replace(/ё/g, 'е')
      .replace(/\s+/g, ' ')
      .trim()
  }

  function escapeHtml(value) {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  function highlightText(value, tokens) {
    const variants = [...new Set(tokens.flatMap(tokenVariants))]
      .filter(Boolean)
      .sort((left, right) => right.length - left.length)

    if (variants.length === 0) {
      return escapeHtml(value)
    }

    const pattern = new RegExp(
      `(${variants.map((variant) => escapeRegExp(escapeHtml(variant))).join('|')})`,
      'gi',
    )

    return escapeHtml(value).replace(pattern, '<mark>$1</mark>')
  }

  function tokenStem(token) {
    if (token.length < 4) {
      return ''
    }

    return token.slice(0, Math.max(3, token.length - 1))
  }

  function tokenVariants(token) {
    return [...new Set([token, tokenStem(token)].filter(Boolean))]
  }

  function textMatches(text, token) {
    return tokenVariants(token).some((variant) => text.includes(variant))
  }

  function takeSnippet(text, tokens) {
    const normalized = normalize(text)
    let position = -1

    for (const token of tokens) {
      for (const variant of tokenVariants(token)) {
        const index = normalized.indexOf(variant)
        if (index !== -1 && (position === -1 || index < position)) {
          position = index
        }
      }
    }

    if (position === -1) {
      position = 0
    }

    const radius = 120
    const start = Math.max(0, position - radius)
    const end = Math.min(text.length, position + radius + 100)
    let snippet = text.slice(start, end).replace(/\s+/g, ' ').trim()

    if (start > 0) {
      snippet = `…${snippet}`
    }

    if (end < text.length) {
      snippet = `${snippet}…`
    }

    return snippet
  }

  function scoreEntry(entry, query, tokens) {
    const heading = normalize(entry.heading || '')
    const page = normalize(entry.page || '')
    const text = normalize(entry.text || '')

    let score = 0
    let matchedTokens = 0

    if (heading === query) {
      score += 240
    } else if (heading.includes(query)) {
      score += 120
    }

    if (page.includes(query)) {
      score += 45
    }

    if (text.includes(query)) {
      score += 55
    }

    for (const token of tokens) {
      let matched = false

      if (textMatches(heading, token)) {
        score += 42
        matched = true
      }

      if (textMatches(page, token)) {
        score += 18
        matched = true
      }

      if (textMatches(text, token)) {
        score += 8
        matched = true

        const variant = tokenVariants(token).find((item) => text.includes(item))
        if (variant) {
          const occurrences = text.split(variant).length - 1
          score += Math.min(12, occurrences * 2)
        }
      }

      if (matched) {
        matchedTokens += 1
      }
    }

    if (tokens.length > 1 && matchedTokens === tokens.length) {
      score += 35
    }

    return score
  }

  function search(query) {
    const normalizedQuery = normalize(query)
    const tokens = normalizedQuery.split(' ').filter(Boolean)

    if (!normalizedQuery || !searchState.index) {
      return []
    }

    return searchState.index
      .map((entry) => ({
        entry,
        score: scoreEntry(entry, normalizedQuery, tokens),
      }))
      .filter(({ score }) => score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, 24)
      .map(({ entry }) => entry)
  }

  function clearResults() {
    searchState.results = []
    searchState.activeIndex = -1
    if (searchResults) {
      searchResults.replaceChildren()
    }
    if (searchStatus) {
      searchStatus.textContent = ''
    }
  }

  function setActiveResult(index) {
    const items = $$('.search-item', searchResults)

    if (items.length === 0) {
      searchState.activeIndex = -1
      return
    }

    searchState.activeIndex = Math.max(0, Math.min(index, items.length - 1))

    items.forEach((item, itemIndex) => {
      const active = itemIndex === searchState.activeIndex
      item.classList.toggle('is-active', active)
      item.setAttribute('aria-selected', String(active))

      if (active) {
        item.scrollIntoView({ block: 'nearest' })
      }
    })
  }

  function renderResults() {
    if (!searchResults) {
      return
    }

    searchResults.replaceChildren()
    const query = searchInput?.value.trim() ?? ''

    if (!query) {
      const hint = document.createElement('p')
      hint.className = 'search-empty'
      hint.innerHTML =
        '<strong>Начните вводить запрос</strong>Поиск идёт по всем главам и разделам документации.'
      searchResults.appendChild(hint)

      if (searchStatus) {
        searchStatus.textContent = ''
      }

      searchState.activeIndex = -1
      return
    }

    if (searchState.error) {
      const error = document.createElement('div')
      error.className = 'search-empty'
      error.innerHTML = `<strong>Поиск недоступен</strong>${escapeHtml(searchState.error)}`
      searchResults.appendChild(error)
      return
    }

    const tokens = normalize(query).split(' ').filter(Boolean)
    searchState.results = search(query)
    searchState.activeIndex = -1

    if (searchState.results.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'search-empty'
      empty.innerHTML = `<strong>Ничего не найдено</strong>Попробуйте другое слово, название эндпоинта или таблицы.`
      searchResults.appendChild(empty)

      if (searchStatus) {
        searchStatus.textContent = 'Найдено 0 разделов'
      }
      return
    }

    searchState.results.forEach((entry) => {
      const link = document.createElement('a')
      link.className = 'search-item'
      link.href = entry.url
      link.setAttribute('role', 'option')
      link.setAttribute('aria-selected', 'false')

      const page = document.createElement('span')
      page.className = 'search-item-page'
      page.textContent = entry.page

      const title = document.createElement('span')
      title.className = 'search-item-title'
      title.textContent = entry.heading || entry.page

      const snippet = document.createElement('span')
      snippet.className = 'search-item-snippet'
      snippet.innerHTML = highlightText(
        takeSnippet(entry.text || entry.heading || '', tokens),
        tokens,
      )

      link.append(page, title, snippet)
      link.addEventListener('click', closeSearch)
      searchResults.appendChild(link)
    })

    if (searchStatus) {
      searchStatus.textContent = `Найдено ${searchState.results.length} разделов`
    }

    setActiveResult(0)
  }

  async function loadSearchIndex() {
    if (searchState.index || searchState.loading) {
      return
    }

    if (Array.isArray(window.__ELECTIV_SEARCH_INDEX__)) {
      searchState.index = window.__ELECTIV_SEARCH_INDEX__
      searchState.error = ''
      renderResults()
      return
    }

    searchState.loading = true

    try {
      const indexUrl = new URL('search-index.json', window.location.href)
      const response = await fetch(indexUrl)

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const data = await response.json()

      if (!Array.isArray(data)) {
        throw new Error('Неверный формат индекса')
      }

      searchState.index = data
      searchState.error = ''
      searchState.loading = false
      renderResults()
    } catch (error) {
      searchState.loading = false
      searchState.error =
        'Не удалось загрузить индекс поиска. Откройте сайт через локальный сервер (например, python -m http.server) или на GitHub Pages.'
      renderResults()
    }
  }

  function openSearch() {
    if (!searchModal) {
      return
    }

    searchModal.hidden = false
    body.classList.add('is-locked')
    searchInput?.focus()
    searchInput?.select()
    void loadSearchIndex()
    renderResults()
  }

  function closeSearch() {
    if (!searchModal || searchModal.hidden) {
      return
    }

    searchModal.hidden = true
    body.classList.remove('is-locked')

    if (searchInput) {
      searchInput.value = ''
    }

    clearResults()
    $('[data-search-open]')?.focus({ preventScroll: true })
  }

  searchOpenButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
      event.preventDefault()
      openSearch()
    })
  })

  searchCloseButtons.forEach((button) => {
    button.addEventListener('click', closeSearch)
  })

  searchInput?.addEventListener('input', renderResults)

  searchInput?.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveResult(searchState.activeIndex + 1)
      return
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveResult(searchState.activeIndex - 1)
      return
    }

    if (event.key === 'Enter') {
      event.preventDefault()
      const item = $$('.search-item', searchResults)[searchState.activeIndex]

      if (item) {
        const href = item.getAttribute('href')
        closeSearch()
        if (href) {
          window.location.href = href
        }
      }
    }
  })

  document.addEventListener('keydown', (event) => {
    const isShortcut =
      (event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k'
    const target = event.target
    const isTyping =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)

    if (isShortcut) {
      event.preventDefault()
      openSearch()
      return
    }

    if (
      event.key === '/' &&
      !isTyping &&
      searchModal?.hidden &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      event.preventDefault()
      openSearch()
      return
    }

    if (event.key === 'Escape') {
      if (searchModal && !searchModal.hidden) {
        closeSearch()
        return
      }

      if (body.classList.contains('sidebar-open')) {
        setSidebar(false)
      }
    }
  })

  // ---------------------------------------------------------------------------
  // Scroll spy for the on-page table of contents and sidebar sections
  // ---------------------------------------------------------------------------

  const headings = $$('.prose h2[id], .prose h3[id]')
  const tocLinks = $$('.toc-list a[href^="#"]')
  const sidebarSectionLinks = $$('.nav-sections a[href*="#"]')

  function setActiveHeading(id) {
    tocLinks.forEach((link) => {
      link.classList.toggle('active', link.getAttribute('href') === `#${id}`)
    })

    sidebarSectionLinks.forEach((link) => {
      const href = link.getAttribute('href') ?? ''
      const hashIndex = href.indexOf('#')
      const hash = hashIndex === -1 ? '' : href.slice(hashIndex)
      link.classList.toggle('active', hash === `#${id}`)
    })
  }

  let scrollTicking = false

  function updateActiveHeading() {
    if (headings.length === 0) {
      return
    }

    const offset = 96
    let current = headings[0]

    for (const heading of headings) {
      if (heading.getBoundingClientRect().top <= offset) {
        current = heading
      } else {
        break
      }
    }

    setActiveHeading(current.id)
    scrollTicking = false
  }

  window.addEventListener(
    'scroll',
    () => {
      if (scrollTicking) {
        return
      }

      scrollTicking = true
      window.requestAnimationFrame(updateActiveHeading)
    },
    { passive: true },
  )

  window.addEventListener('hashchange', () => {
    if (window.location.hash) {
      setActiveHeading(window.location.hash.slice(1))
    }
  })

  if (headings.length > 0) {
    updateActiveHeading()
  }

  // ---------------------------------------------------------------------------
  // Mark the current page in the sidebar.
  // ---------------------------------------------------------------------------

  const pageId = root.dataset.page
  if (pageId) {
    $$(`[data-nav-page="${pageId}"]`).forEach((link) => {
      link.setAttribute('aria-current', 'page')
    })
  }

  // Close the mobile sidebar if the viewport grows.
  const media = window.matchMedia('(min-width: 1025px)')
  const handleViewportChange = (event) => {
    if (event.matches) {
      setSidebar(false)
    }
  }

  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', handleViewportChange)
  }
})()
