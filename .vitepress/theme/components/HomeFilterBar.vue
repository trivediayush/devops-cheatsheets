<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'
import { CATEGORY_CATALOG } from '../utils/catalog.mjs'

const { frontmatter, theme } = useData()

const DIRECTORY_TABS = [
  {
    id: 'all',
    label: 'All Domains',
    accent: 'coral',
    titles: null,
  },
  {
    id: 'core-cloud',
    label: 'Core & Cloud',
    accent: 'coral',
    titles: [
      'Fundamentals',
      'Programming',
      'Version Control & GitOps',
      'CI/CD Automation',
      'Infrastructure as Code',
      'Cloud',
      'Web Servers & Hosting',
      'Databases',
    ],
  },
  {
    id: 'k8s-platform',
    label: 'Kubernetes & Platform',
    accent: 'violet',
    titles: [
      'Containers & Images',
      'Kubernetes',
      'Platform Engineering',
      'Networking & Service Mesh',
    ],
  },
  {
    id: 'ops-sre-sec',
    label: 'Observability, SRE & Security',
    accent: 'emerald',
    titles: [
      'Monitoring Tools',
      'Observability',
      'SRE & Reliability',
      'Security',
      'DevSecOps',
      'Edge Scenarios',
    ],
  },
  {
    id: 'ai-career',
    label: 'AI Infra & Career',
    accent: 'magenta',
    titles: [
      'AI, GenAI & FinOps',
      'Interview Prep',
      'ALM',
    ],
  },
]

const TITLE_TO_GROUP = {}
for (const tab of DIRECTORY_TABS) {
  if (!tab.titles) continue
  for (const t of tab.titles) TITLE_TO_GROUP[t] = tab.id
}

// Map homepage feature titles to config CATEGORY_META labels for exact dynamic sheet counts.
const FEATURE_TO_COUNT_LABEL = {
  'Cloud': 'Cloud Services',
  'Security': 'Security & Compliance',
  'ALM': 'Application Lifecycle Mgmt',
}

const activeTab = ref('all')
const query = ref('')
const searchInputRef = ref(null)

const features = computed(() =>
  Array.isArray(frontmatter.value?.features) ? frontmatter.value.features : []
)

const categoryCounts = computed(() => theme.value?.categoryCounts || {})
const totalSheets = computed(() => theme.value?.totalSheets || 162)

function getSheetCount(title) {
  const counts = categoryCounts.value
  const label = FEATURE_TO_COUNT_LABEL[title] || title
  return counts[label] || counts[title] || 0
}

function getTabSheetCount(tabId) {
  if (tabId === 'all') return features.value.reduce((acc, f) => acc + getSheetCount(f.title), 0) || totalSheets.value
  const tab = DIRECTORY_TABS.find((t) => t.id === tabId)
  if (!tab?.titles) return 0
  return tab.titles.reduce((acc, title) => acc + getSheetCount(title), 0)
}

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  const terms = q ? q.split(/\s+/).filter(Boolean) : []
  return features.value.map((item, index) => {
    const groupId = TITLE_TO_GROUP[item.title] || 'core-cloud'
    const tabMatches = activeTab.value === 'all' || groupId === activeTab.value
    if (!tabMatches) return { index, visible: false, groupId, sheetCount: getSheetCount(item.title) }

    if (!terms.length) return { index, visible: true, groupId, sheetCount: getSheetCount(item.title) }

    const meta = CATEGORY_CATALOG.find((entry) => entry.title === item.title)
    const haystack = `${item.title || ''} ${item.details || ''} ${meta?.keywords || ''}`.toLowerCase()
    const visible = terms.every((term) => haystack.includes(term))
    return { index, visible, groupId, sheetCount: getSheetCount(item.title) }
  })
})

const visibleCount = computed(() => filtered.value.filter((f) => f.visible).length)
const totalCount = computed(() => features.value.length)

function syncFeatureGrid() {
  if (typeof document === 'undefined') return
  const cards = Array.from(document.querySelectorAll('.VPHome .VPFeatures .items > .item'))
  if (!cards.length) return

  filtered.value.forEach(({ index, visible, groupId, sheetCount }) => {
    const el = cards[index]
    if (!el) return
    el.dataset.track = groupId
    el.classList.toggle('is-filtered-out', !visible)
    if (visible) el.removeAttribute('aria-hidden')
    else el.setAttribute('aria-hidden', 'true')

    const box = el.querySelector('.VPFeature .box')
    if (box && sheetCount > 0) {
      el.dataset.sheetCount = String(sheetCount)
      box.setAttribute('data-count-label', `${sheetCount} ${sheetCount === 1 ? 'sheet' : 'sheets'}`)
    }
  })
}

function resetFilters() {
  activeTab.value = 'all'
  query.value = ''
}

function onGlobalKeydown(e) {
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const tag = document.activeElement?.tagName
    const isEditable =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      document.activeElement?.isContentEditable
    if (!isEditable && searchInputRef.value) {
      e.preventDefault()
      searchInputRef.value.focus()
    }
  } else if (e.key === 'Escape' && document.activeElement === searchInputRef.value) {
    if (query.value) query.value = ''
    else searchInputRef.value.blur()
  }
}

watch([activeTab, query, features, categoryCounts], () => {
  nextTick(syncFeatureGrid)
})

onMounted(() => {
  nextTick(syncFeatureGrid)
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onGlobalKeydown)
  if (typeof document === 'undefined') return
  const cards = document.querySelectorAll('.VPHome .VPFeatures .items > .item.is-filtered-out')
  cards.forEach((el) => {
    el.classList.remove('is-filtered-out')
    el.removeAttribute('aria-hidden')
  })
})
</script>

<template>
  <section v-if="totalCount" class="home-explorer" aria-label="Filter cheatsheet categories">
    <div class="home-explorer__inner">
      <div class="home-explorer__head">
        <div>
          <h2 class="home-explorer__title">Explore by domain</h2>
          <p class="home-explorer__meta" role="status" aria-live="polite">
            <span class="tabular-nums">{{ visibleCount }}</span>
            <span> of </span>
            <span class="tabular-nums">{{ totalCount }}</span>
            <span> tracks</span>
            <span aria-hidden="true"> · </span>
            <span class="tabular-nums">{{ totalSheets }} cheatsheets</span>
          </p>
        </div>

        <div class="home-explorer__search">
          <label for="home-topic-filter" class="sr-only">Filter categories by tool or keyword</label>
          <svg class="home-explorer__search-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm8 1.5-3.35-3.35"
              stroke="currentColor"
              stroke-width="1.65"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <input
            id="home-topic-filter"
            ref="searchInputRef"
            v-model="query"
            type="search"
            class="home-explorer__input"
            placeholder="Filter tracks (systemd, Kafka, Cilium, vLLM…)"
            autocomplete="off"
            spellcheck="false"
          >
          <kbd v-if="!query" class="home-explorer__shortcut" aria-hidden="true">/</kbd>
          <button
            v-else
            type="button"
            class="home-explorer__clear"
            aria-label="Clear filter query"
            @click="query = ''"
          >
            Clear
          </button>
        </div>
      </div>

      <div class="home-explorer__tracks" role="tablist" aria-label="Grouped category directories">
        <button
          v-for="tab in DIRECTORY_TABS"
          :key="tab.id"
          type="button"
          role="tab"
          class="home-explorer__tab"
          :class="[`is-${tab.accent}`, { 'is-active': activeTab === tab.id }]"
          :aria-selected="activeTab === tab.id"
          @click="activeTab = tab.id"
        >
          <span>{{ tab.label }}</span>
          <span class="home-explorer__tab-count tabular-nums">{{ getTabSheetCount(tab.id) }}</span>
        </button>
      </div>

      <div v-if="visibleCount === 0" class="home-explorer__empty" role="status">
        <p>No categories match “{{ query.trim() }}” in this group.</p>
        <button type="button" class="home-explorer__reset" @click="resetFilters">
          Reset filters
        </button>
      </div>
    </div>
  </section>
</template>
