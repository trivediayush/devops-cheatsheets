const FOLDER_TO_TRACK = {
  Fundamentals: 'core',
  Programming: 'core',
  'Version-Control': 'core',
  'CI-CD': 'core',
  Hosting: 'core',
  Containerization: 'cloud-k8s',
  Kubernetes: 'cloud-k8s',
  'Platform-Engineering': 'cloud-k8s',
  'Infrastructure-Management': 'cloud-k8s',
  Cloud: 'cloud-k8s',
  Networking: 'cloud-k8s',
  Databases: 'cloud-k8s',
  Monitoring: 'ops-sec',
  Observability: 'ops-sec',
  SRE: 'ops-sec',
  Security: 'ops-sec',
  DevSecOps: 'ops-sec',
  'Edge-Scenarios': 'ops-sec',
  'AI-ML': 'ai-career',
  ALM: 'ai-career',
  'Interview-Prep': 'ai-career',
}

export const TRACK_ACCENTS = {
  all: 'spectrum',
  core: 'coral',
  'cloud-k8s': 'azure',
  'ops-sec': 'emerald',
  'ai-career': 'amber',
}

export function stripHtmlTags(input) {
  return String(input || '').replace(/<[^>]*>/g, '').trim()
}

export function extractIconSrc(htmlLabel) {
  const match = String(htmlLabel || '').match(/src="([^"]+)"/)
  return match ? match[1] : ''
}

export function folderFromLink(link) {
  const clean = String(link || '').replace(/^\/+/, '')
  return clean.split('/')[0] || ''
}

export function getTrackForFolder(folder) {
  return FOLDER_TO_TRACK[folder] || 'core'
}

export function getAccentForTrack(track) {
  return TRACK_ACCENTS[track] || 'spectrum'
}

export function normalizeSidebarGroups(sidebarGroups = []) {
  if (!Array.isArray(sidebarGroups)) return []
  return sidebarGroups.map((group) => {
    const items = Array.isArray(group?.items)
      ? group.items.map((item) => ({
          text: stripHtmlTags(item?.text),
          link: String(item?.link || ''),
        }))
      : []
    const folder = items[0] ? folderFromLink(items[0].link) : ''
    const track = getTrackForFolder(folder)
    return {
      label: stripHtmlTags(group?.text),
      icon: extractIconSrc(group?.text),
      folder,
      track,
      accent: getAccentForTrack(track),
      items,
    }
  })
}

export function filterAtlasGroups(groups = [], { track = 'all', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase()
  const terms = q ? q.split(/\s+/).filter(Boolean) : []

  return groups
    .filter((group) => track === 'all' || group.track === track)
    .map((group) => {
      if (!terms.length) return group
      const groupHaystack = `${group.label} ${group.folder}`.toLowerCase()
      const groupMatchesAll = terms.every((term) => groupHaystack.includes(term))
      if (groupMatchesAll) return group

      const matchedItems = group.items.filter((item) => {
        const itemHaystack = `${groupHaystack} ${item.text} ${item.link}`.toLowerCase()
        return terms.every((term) => itemHaystack.includes(term))
      })
      if (!matchedItems.length) return null
      return { ...group, items: matchedItems }
    })
    .filter(Boolean)
}

export function findCategorySiblings(groups = [], currentPath = '') {
  const cleanPath = String(currentPath || '')
    .replace(/\.html$/, '')
    .replace(/\/+$/, '')

  for (const group of groups) {
    const activeIndex = group.items.findIndex((item) => {
      const normalizedItem = item.link.replace(/\.html$/, '').replace(/\/+$/, '')
      return normalizedItem === cleanPath
    })
    if (activeIndex !== -1) {
      return {
        group,
        activeIndex,
        activeItem: group.items[activeIndex],
        siblings: group.items,
      }
    }
  }
  return null
}

export function recordRecentVisit(list = [], entry, maxItems = 6) {
  if (!entry || !entry.link || !entry.text) return Array.isArray(list) ? [...list] : []
  const cleanLink = String(entry.link).replace(/\.html$/, '')
  const filtered = (Array.isArray(list) ? list : []).filter(
    (item) => String(item?.link || '').replace(/\.html$/, '') !== cleanLink
  )
  return [
    {
      text: String(entry.text),
      link: cleanLink,
      category: String(entry.category || ''),
      accent: String(entry.accent || 'azure'),
    },
    ...filtered,
  ].slice(0, maxItems)
}
