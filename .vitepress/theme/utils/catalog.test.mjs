import test from 'node:test'
import assert from 'node:assert/strict'
import { CATEGORY_CATALOG, filterCategories, countVisible } from './catalog.mjs'

const sampleFeatures = CATEGORY_CATALOG.map((item) => ({
  title: item.title,
  details: item.keywords,
}))

test('returns all categories when track is all and query is empty', () => {
  const results = filterCategories(sampleFeatures, { track: 'all', query: '' })
  assert.equal(countVisible(results), CATEGORY_CATALOG.length)
})

test('filters by learning track accurately', () => {
  const results = filterCategories(sampleFeatures, { track: 'cloud-k8s', query: '' })
  const titles = results.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
  assert.deepEqual(titles, [
    'Containers & Images',
    'Kubernetes',
    'Platform Engineering',
    'Infrastructure as Code',
    'Cloud',
    'Networking & Service Mesh',
    'Databases',
  ])
})

test('matches aliases like k8s, sbom, and 2026 platform/SRE terms case-insensitively', () => {
  const k8sResults = filterCategories(sampleFeatures, { track: 'all', query: 'K8S' })
  assert.equal(countVisible(k8sResults), 1)
  assert.equal(sampleFeatures[k8sResults.find((r) => r.visible).index].title, 'Kubernetes')

  const sbomResults = filterCategories(sampleFeatures, { track: 'ops-sec', query: 'sbom' })
  assert.equal(countVisible(sbomResults), 1)
  assert.equal(sampleFeatures[sbomResults.find((r) => r.visible).index].title, 'DevSecOps')

  const idpResults = filterCategories(sampleFeatures, { track: 'all', query: 'backstage' })
  assert.equal(countVisible(idpResults), 1)
  assert.equal(sampleFeatures[idpResults.find((r) => r.visible).index].title, 'Platform Engineering')

  const sreResults = filterCategories(sampleFeatures, { track: 'ops-sec', query: 'velero' })
  assert.equal(countVisible(sreResults), 1)
  assert.equal(sampleFeatures[sreResults.find((r) => r.visible).index].title, 'SRE & Reliability')

  const ebpfResults = filterCategories(sampleFeatures, { track: 'all', query: 'cilium' })
  assert.equal(countVisible(ebpfResults), 1)
  assert.equal(sampleFeatures[ebpfResults.find((r) => r.visible).index].title, 'Networking & Service Mesh')

  const gpuResults = filterCategories(sampleFeatures, { track: 'all', query: 'vllm' })
  assert.equal(countVisible(gpuResults), 1)
  assert.equal(sampleFeatures[gpuResults.find((r) => r.visible).index].title, 'AI, GenAI & FinOps')
})

test('returns zero matches for unknown terms', () => {
  const results = filterCategories(sampleFeatures, { track: 'all', query: 'nonexistent-tool-xyz' })
  assert.equal(countVisible(results), 0)
})

test('matches newly added 2026-2027 industry tools across AI, AIOps, Platform, SRE, Cloud and DevSecOps', () => {
  const checks = [
    ['llm-d', 'AI, GenAI & FinOps'],
    ['skypilot', 'AI, GenAI & FinOps'],
    ['holmesgpt', 'SRE & Reliability'],
    ['clickhouse', 'Observability'],
    ['kratix', 'Platform Engineering'],
    ['talos', 'Kubernetes'],
    ['spinkube', 'Containers & Images'],
    ['openbao', 'Security'],
    ['openvex', 'DevSecOps'],
    ['kgateway', 'Networking & Service Mesh'],
    ['terramate', 'Infrastructure as Code'],
  ]

  for (const [query, expectedTitle] of checks) {
    const results = filterCategories(sampleFeatures, { track: 'all', query })
    const matched = results.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
    assert.ok(matched.includes(expectedTitle), `Expected "${query}" to match "${expectedTitle}", got ${JSON.stringify(matched)}`)
  }
})

test('matches yaml and yml queries to the Programming category', () => {
  for (const query of ['yaml', 'yml', 'YML', 'yq']) {
    const results = filterCategories(sampleFeatures, { track: 'core', query })
    const matched = results.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
    assert.deepEqual(matched, ['Programming'])
  }
})

test('matches git and Git command queries to Version Control & GitOps', () => {
  const gitResults = filterCategories(sampleFeatures, { track: 'core', query: 'git' })
  const gitMatched = gitResults.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
  assert.ok(gitMatched.includes('Version Control & GitOps'))

  for (const query of ['rebase', 'worktree', 'bisect', 'reflog']) {
    const results = filterCategories(sampleFeatures, { track: 'core', query })
    const matched = results.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
    assert.deepEqual(matched, ['Version Control & GitOps'])
  }
})

test('matches hidden and rare power-user commands across all 21 tracks', () => {
  const rareChecks = [
    ['nsenter', 'Fundamentals'],
    ['govulncheck', 'Programming'],
    ['range-diff', 'Version Control & GitOps'],
    ['zizmor', 'CI/CD Automation'],
    ['crictl', 'Containers & Images'],
    ['etcdctl', 'Kubernetes'],
    ['cmctl', 'Platform Engineering'],
    ['replace-provider', 'Infrastructure as Code'],
    ['ipcalc', 'Cloud'],
    ['config_dump', 'Networking & Service Mesh'],
    ['goaccess', 'Web Servers & Hosting'],
    ['pg_waldump', 'Databases'],
    ['promtool', 'Monitoring Tools'],
    ['mimirtool', 'Observability'],
    ['stress-ng', 'SRE & Reliability'],
    ['ssh-keygen', 'Security'],
    ['vexctl', 'DevSecOps'],
    ['imdsv2', 'Edge Scenarios'],
    ['dcgmi', 'AI, GenAI & FinOps'],
    ['forgeupgrade', 'ALM'],
    ['one-liners', 'Interview Prep'],
  ]

  for (const [query, expectedTitle] of rareChecks) {
    const results = filterCategories(sampleFeatures, { track: 'all', query })
    const matched = results.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
    assert.ok(matched.includes(expectedTitle), `Expected "${query}" to match "${expectedTitle}", got ${JSON.stringify(matched)}`)
  }
})
test('matches hidden and rare power-user commands across all 21 tracks', () => {
  const rareChecks = [
    ['nsenter', 'Fundamentals'],
    ['govulncheck', 'Programming'],
    ['range-diff', 'Version Control & GitOps'],
    ['zizmor', 'CI/CD Automation'],
    ['crictl', 'Containers & Images'],
    ['etcdctl', 'Kubernetes'],
    ['cmctl', 'Platform Engineering'],
    ['replace-provider', 'Infrastructure as Code'],
    ['ipcalc', 'Cloud'],
    ['config_dump', 'Networking & Service Mesh'],
    ['goaccess', 'Web Servers & Hosting'],
    ['pg_waldump', 'Databases'],
    ['promtool', 'Monitoring Tools'],
    ['mimirtool', 'Observability'],
    ['stress-ng', 'SRE & Reliability'],
    ['ssh-keygen', 'Security'],
    ['vexctl', 'DevSecOps'],
    ['imdsv2', 'Edge Scenarios'],
    ['dcgmi', 'AI, GenAI & FinOps'],
    ['forgeupgrade', 'ALM'],
    ['one-liners', 'Interview Prep'],
  ]

  for (const [query, expectedTitle] of rareChecks) {
    const results = filterCategories(sampleFeatures, { track: 'all', query })
    const matched = results.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
    assert.ok(matched.includes(expectedTitle), `Expected "${query}" to match "${expectedTitle}", got ${JSON.stringify(matched)}`)
  }
})

test('matches fastapi, boto3, psutil, and DevOps Python libraries to Programming', () => {
  for (const query of ['fastapi', 'uvicorn', 'pydantic', 'boto3', 'botocore', 'psutil', 'paramiko', 'httpx', 'tenacity', 'ruamel', 'structlog', 'dnspython']) {
    const results = filterCategories(sampleFeatures, { track: 'core', query })
    const matched = results.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
    assert.ok(matched.includes('Programming'), `Expected "${query}" to match "Programming", got ${JSON.stringify(matched)}`)
  }
})

test('matches kafka, rabbitmq, nats, systemd, journalctl, openssl, mtls, and packer', () => {
  const checks = [
    ['kafka', 'Databases'],
    ['rabbitmq', 'Databases'],
    ['nats', 'Databases'],
    ['jetstream', 'Databases'],
    ['systemd', 'Fundamentals'],
    ['journalctl', 'Fundamentals'],
    ['x509', 'Fundamentals'],
    ['s_client', 'Fundamentals'],
    ['packer', 'Infrastructure as Code'],
    ['amazon-ebs', 'Infrastructure as Code'],
  ]
  for (const [query, expectedTitle] of checks) {
    const results = filterCategories(sampleFeatures, { track: 'all', query })
    const matched = results.filter((r) => r.visible).map((r) => sampleFeatures[r.index].title)
    assert.ok(matched.includes(expectedTitle), `Expected "${query}" to match "${expectedTitle}", got ${JSON.stringify(matched)}`)
  }
})


