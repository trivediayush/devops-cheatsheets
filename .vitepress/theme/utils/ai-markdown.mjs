export const DEFAULT_SITE_URL = 'https://devops.atrivedi.online'

export function buildCanonicalPageUrl(routePath = '', siteUrl = DEFAULT_SITE_URL) {
  const cleanBase = String(siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '')
  const cleanPath = String(routePath || '/').replace(/\.html$/, '')
  const normalized = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`
  return `${cleanBase}${normalized === '/' ? '/' : normalized.replace(/\/+$/, '')}`
}

export function buildAskAiLinks({ title = 'DevOps Cheatsheet', pageUrl = DEFAULT_SITE_URL } = {}) {
  const encodedUrl = encodeURIComponent(pageUrl)
  const encodedTitle = encodeURIComponent(title)
  return [
    {
      id: 'chatgpt',
      label: 'Open in ChatGPT',
      href: `https://chatgpt.com/?q=Use+this+cheatsheet+as+context:+${encodedUrl}`,
      external: true,
    },
    {
      id: 'claude',
      label: 'Open in Claude',
      href: `https://claude.ai/new?q=Use+this+cheatsheet+as+context:+${encodedUrl}`,
      external: true,
    },
    {
      id: 'perplexity',
      label: 'Open in Perplexity',
      href: `https://www.perplexity.ai/search?q=Explain+${encodedTitle}+using+${encodedUrl}`,
      external: true,
    },
    {
      id: 'llms',
      label: 'View llms.txt',
      href: '/llms.txt',
      external: false,
    },
  ]
}

export function formatPageForAi({ title = '', category = '', url = '', sections = [] } = {}) {
  const lines = []
  lines.push(`# ${title || 'DevOps Cheatsheet'}`)
  lines.push('')
  if (category) lines.push(`Category: ${category}`)
  if (url) lines.push(`Source: ${url}`)
  lines.push('')

  for (const section of sections) {
    if (section.type === 'heading') {
      const prefix = section.level === 3 ? '###' : '##'
      lines.push(`${prefix} ${section.text}`)
      lines.push('')
    } else if (section.type === 'paragraph' && section.text) {
      lines.push(section.text)
      lines.push('')
    } else if (section.type === 'code') {
      const lang = section.lang || ''
      lines.push(`\`\`\`${lang}`)
      lines.push(section.code || '')
      lines.push('```')
      lines.push('')
    } else if (section.type === 'list' && Array.isArray(section.items) && section.items.length) {
      for (const item of section.items) {
        lines.push(`- ${item}`)
      }
      lines.push('')
    }
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

export function extractDocMarkdown(docEl, { title = '', category = '', url = '' } = {}) {
  if (!docEl || typeof docEl.querySelectorAll !== 'function') {
    return formatPageForAi({ title, category, url, sections: [] })
  }

  const root = docEl.querySelector(':scope > div') || docEl
  const sections = []

  for (const node of Array.from(root.children)) {
    const tag = node.tagName
    if (tag === 'H2' || tag === 'H3') {
      const text = (node.textContent || '').replace(/\u200b/g, '').replace(/#$/, '').trim()
      if (text) sections.push({ type: 'heading', level: tag === 'H3' ? 3 : 2, text })
    } else if (tag === 'P') {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim()
      if (text) sections.push({ type: 'paragraph', text })
    } else if (tag === 'DIV' && /language-/.test(node.className || '')) {
      const langClass = (node.className || '').match(/language-([a-z0-9_+-]+)/i)
      const lang = langClass ? langClass[1].toLowerCase() : ''
      const codeEl = node.querySelector('pre code')
      const code = (codeEl?.textContent || '').replace(/\n$/, '')
      if (code) sections.push({ type: 'code', lang, code })
    } else if (tag === 'UL' || tag === 'OL') {
      const items = Array.from(node.querySelectorAll(':scope > li'))
        .map((li) => (li.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
      if (items.length) sections.push({ type: 'list', items })
    }
  }

  return formatPageForAi({ title, category, url, sections })
}
