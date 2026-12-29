export const BOOKMARKS_KEY = 'devops-cheatsheets:bookmarks'
export const MAX_BOOKMARKS = 5

export function normalizeBookmarkPath(link = '') {
  return String(link || '').replace(/\.html$/, '').replace(/\/+$/, '') || '/'
}

export function isBookmarked(list = [], link = '') {
  const clean = normalizeBookmarkPath(link)
  return (Array.isArray(list) ? list : []).some((item) => normalizeBookmarkPath(item?.link) === clean)
}

export function toggleBookmark(list = [], entry = {}, maxItems = MAX_BOOKMARKS) {
  const current = Array.isArray(list) ? list : []
  const cleanLink = normalizeBookmarkPath(entry?.link)
  if (!cleanLink || cleanLink === '/') return { items: current, saved: false, limitReached: false }

  const existingIndex = current.findIndex((item) => normalizeBookmarkPath(item?.link) === cleanLink)
  if (existingIndex !== -1) {
    return {
      items: current.filter((_, idx) => idx !== existingIndex),
      saved: false,
      limitReached: false,
    }
  }

  const nextEntry = {
    link: cleanLink,
    title: String(entry?.title || cleanLink.split('/').pop() || 'Guide'),
    category: String(entry?.category || ''),
  }

  const trimmed = current.length >= maxItems ? current.slice(0, maxItems - 1) : current
  return {
    items: [nextEntry, ...trimmed],
    saved: true,
    limitReached: current.length >= maxItems,
  }
}

export function readBookmarks() {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.slice(0, MAX_BOOKMARKS) : []
  } catch {
    return []
  }
}

export function writeBookmarks(items) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify((items || []).slice(0, MAX_BOOKMARKS)))
    window.dispatchEvent(new CustomEvent('devops-bookmarks-updated', { detail: items || [] }))
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}
