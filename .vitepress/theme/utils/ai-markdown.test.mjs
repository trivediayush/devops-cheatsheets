import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAskAiLinks, buildCanonicalPageUrl, formatPageForAi } from './ai-markdown.mjs'

test('builds clean canonical URL without .html or trailing slash', () => {
  assert.equal(
    buildCanonicalPageUrl('/Kubernetes/Kubernetes-Production-Ops.html'),
    'https://devops.atrivedi.online/Kubernetes/Kubernetes-Production-Ops'
  )
  assert.equal(buildCanonicalPageUrl('/'), 'https://devops.atrivedi.online/')
})

test('generates ChatGPT, Claude, Perplexity, and llms.txt Ask AI links', () => {
  const links = buildAskAiLinks({
    title: 'Kubernetes Production Ops',
    pageUrl: 'https://devops.atrivedi.online/Kubernetes/Kubernetes-Production-Ops',
  })
  assert.equal(links.length, 4)
  assert.match(links[0].href, /^https:\/\/chatgpt\.com\/\?q=/)
  assert.match(links[1].href, /^https:\/\/claude\.ai\/new\?q=/)
  assert.match(links[2].href, /^https:\/\/www\.perplexity\.ai\/search\?q=/)
  assert.equal(links[3].href, '/llms.txt')
})

test('formats clean structured Markdown with headings and fenced code blocks', () => {
  const md = formatPageForAi({
    title: 'Kubernetes QoS',
    category: 'Kubernetes',
    url: 'https://devops.atrivedi.online/Kubernetes/Kubernetes-Production-Ops',
    sections: [
      { type: 'heading', level: 2, text: 'Check QoS Class' },
      { type: 'paragraph', text: 'Inspect pod eviction priority.' },
      { type: 'code', lang: 'bash', code: "kubectl get pod web -o jsonpath='{.status.qosClass}'" },
      { type: 'list', items: ['Guaranteed', 'Burstable', 'BestEffort'] },
    ],
  })
  assert.match(md, /^# Kubernetes QoS/)
  assert.match(md, /Category: Kubernetes/)
  assert.match(md, /## Check QoS Class/)
  assert.match(md, /```bash\nkubectl get pod web/)
  assert.match(md, /- Guaranteed/)
})
