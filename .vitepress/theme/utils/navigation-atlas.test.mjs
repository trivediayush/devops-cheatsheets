import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeSidebarGroups,
  filterAtlasGroups,
  findCategorySiblings,
  recordRecentVisit,
  getTrackForFolder,
} from './navigation-atlas.mjs'

const rawSidebar = [
  {
    text: '<img class="cat-ico" src="/icons/bash.svg" alt=""> Programming',
    items: [
      { text: 'Bash', link: '/Programming/Bash' },
      { text: 'Python', link: '/Programming/Python' },
      { text: 'Go', link: '/Programming/Go' },
      { text: 'YAML (YML)', link: '/Programming/YAML' },
    ],
  },
  {
    text: '<img class="cat-ico" src="/icons/kubernetes.svg" alt=""> Kubernetes',
    items: [
      { text: 'Kubernetes', link: '/Kubernetes/Kubernetes' },
      { text: 'Helm', link: '/Kubernetes/Helm' },
    ],
  },
  {
    text: '<img class="cat-ico" src="/icons/sre.svg" alt=""> SRE & Reliability',
    items: [
      { text: 'SLIs, SLOs & Error Budgets', link: '/SRE/SLIs-SLOs-and-Error-Budgets' },
    ],
  },
]

test('normalizes VitePress sidebar HTML labels into structured atlas groups', () => {
  const groups = normalizeSidebarGroups(rawSidebar)
  assert.equal(groups.length, 3)
  assert.equal(groups[0].label, 'Programming')
  assert.equal(groups[0].icon, '/icons/bash.svg')
  assert.equal(groups[0].folder, 'Programming')
  assert.equal(groups[0].track, 'core')
  assert.equal(groups[0].accent, 'coral')
  assert.equal(groups[1].track, 'cloud-k8s')
  assert.equal(groups[1].accent, 'azure')
  assert.equal(groups[2].track, 'ops-sec')
  assert.equal(groups[2].accent, 'emerald')
})

test('filters atlas groups by track and multi-term search query', () => {
  const groups = normalizeSidebarGroups(rawSidebar)

  const yamlMatches = filterAtlasGroups(groups, { track: 'all', query: 'yml' })
  assert.equal(yamlMatches.length, 1)
  assert.equal(yamlMatches[0].label, 'Programming')
  assert.deepEqual(
    yamlMatches[0].items.map((i) => i.text),
    ['YAML (YML)']
  )

  const k8sTrack = filterAtlasGroups(groups, { track: 'cloud-k8s', query: '' })
  assert.equal(k8sTrack.length, 1)
  assert.equal(k8sTrack[0].label, 'Kubernetes')

  const empty = filterAtlasGroups(groups, { track: 'ops-sec', query: 'yaml' })
  assert.equal(empty.length, 0)
})

test('finds active category siblings for contextual breadcrumb switcher', () => {
  const groups = normalizeSidebarGroups(rawSidebar)
  const info = findCategorySiblings(groups, '/Programming/YAML.html')
  assert.ok(info)
  assert.equal(info.group.label, 'Programming')
  assert.equal(info.activeIndex, 3)
  assert.equal(info.activeItem.text, 'YAML (YML)')
  assert.equal(info.siblings.length, 4)
})

test('records recent visits with deduplication and max length cap', () => {
  let recent = []
  recent = recordRecentVisit(recent, { text: 'Bash', link: '/Programming/Bash', category: 'Programming', accent: 'coral' }, 3)
  recent = recordRecentVisit(recent, { text: 'YAML (YML)', link: '/Programming/YAML', category: 'Programming', accent: 'coral' }, 3)
  recent = recordRecentVisit(recent, { text: 'Helm', link: '/Kubernetes/Helm', category: 'Kubernetes', accent: 'azure' }, 3)
  recent = recordRecentVisit(recent, { text: 'Bash', link: '/Programming/Bash.html', category: 'Programming', accent: 'coral' }, 3)

  assert.deepEqual(
    recent.map((r) => r.text),
    ['Bash', 'Helm', 'YAML (YML)']
  )

  recent = recordRecentVisit(recent, { text: 'Go', link: '/Programming/Go', category: 'Programming', accent: 'coral' }, 3)
  assert.equal(recent.length, 3)
  assert.equal(recent[0].text, 'Go')
})

test('maps unknown folders safely to core track', () => {
  assert.equal(getTrackForFolder('Databases'), 'cloud-k8s')
  assert.equal(getTrackForFolder('AI-ML'), 'ai-career')
  assert.equal(getTrackForFolder('Unknown-Folder'), 'core')
})
