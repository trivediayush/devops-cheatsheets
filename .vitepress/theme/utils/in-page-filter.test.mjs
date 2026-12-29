import test from 'node:test'
import assert from 'node:assert/strict'
import { formatMatchCount, getCodeLangMeta, matchesFilterQuery } from './in-page-filter.mjs'

test('maps language names to studio dot colors and uppercase labels', () => {
  assert.deepEqual(getCodeLangMeta('bash'), { label: 'BASH', dot: 'coral' })
  assert.deepEqual(getCodeLangMeta('sh'), { label: 'SH', dot: 'coral' })
  assert.deepEqual(getCodeLangMeta('dockerfile'), { label: 'DOCKERFILE', dot: 'coral' })
  assert.deepEqual(getCodeLangMeta('yaml'), { label: 'YAML', dot: 'violet' })
  assert.deepEqual(getCodeLangMeta('json'), { label: 'JSON', dot: 'violet' })
  assert.deepEqual(getCodeLangMeta('sql'), { label: 'SQL', dot: 'emerald' })
  assert.deepEqual(getCodeLangMeta('hcl'), { label: 'HCL', dot: 'emerald' })
  assert.deepEqual(getCodeLangMeta('text'), { label: 'TEXT', dot: 'muted' })
  assert.deepEqual(getCodeLangMeta(''), { label: 'TEXT', dot: 'muted' })
})

test('matches multi-word queries case-insensitively', () => {
  assert.equal(matchesFilterQuery('kubectl rollout restart deployment/api', ''), true)
  assert.equal(matchesFilterQuery('kubectl rollout restart deployment/api', 'kubectl restart'), true)
  assert.equal(matchesFilterQuery('kubectl rollout restart deployment/api', 'docker build'), false)
})

test('formats singular and plural match count badges', () => {
  assert.equal(formatMatchCount(0), '0 matches')
  assert.equal(formatMatchCount(1), '1 match')
  assert.equal(formatMatchCount(4), '4 matches')
})
