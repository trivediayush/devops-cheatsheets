const LANG_DOT_GROUPS = {
  coral: new Set(['bash', 'sh', 'shell', 'zsh', 'console', 'cron', 'powershell', 'fish', 'dockerfile', 'docker']),
  violet: new Set(['yaml', 'yml', 'json', 'jsonc', 'json5', 'toml', 'xml', 'ini', 'env', 'dotenv', 'properties']),
  emerald: new Set(['sql', 'hcl', 'tf', 'terraform', 'tfvars', 'promql', 'graphql', 'rego', 'nginx', 'py', 'python', 'go', 'ts', 'js']),
}

/**
 * Returns normalized language label and dot accent key for a code block class.
 */
export function getCodeLangMeta(rawLang) {
  const normalized = String(rawLang || '').trim().toLowerCase()
  if (!normalized || normalized === 'text' || normalized === 'txt' || normalized === 'plaintext') {
    return { label: normalized ? normalized.toUpperCase() : 'TEXT', dot: 'muted' }
  }
  if (LANG_DOT_GROUPS.coral.has(normalized)) {
    return { label: normalized.toUpperCase(), dot: 'coral' }
  }
  if (LANG_DOT_GROUPS.violet.has(normalized)) {
    return { label: normalized.toUpperCase(), dot: 'violet' }
  }
  if (LANG_DOT_GROUPS.emerald.has(normalized)) {
    return { label: normalized.toUpperCase(), dot: 'emerald' }
  }
  return { label: normalized.toUpperCase(), dot: 'muted' }
}

/**
 * Checks whether a section or element text matches all whitespace-separated query tokens.
 */
export function matchesFilterQuery(text, query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return true
  const haystack = String(text || '').toLowerCase()
  const tokens = q.split(/\s+/).filter(Boolean)
  return tokens.every((token) => haystack.includes(token))
}

/**
 * Formats the match counter label displayed inside the in-page filter bar.
 */
export function formatMatchCount(count) {
  const n = Math.max(0, Number(count) || 0)
  return `${n} ${n === 1 ? 'match' : 'matches'}`
}
