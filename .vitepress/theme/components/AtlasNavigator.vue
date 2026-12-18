<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute, useRouter, withBase } from 'vitepress'
import { TRACKS } from '../utils/catalog.mjs'
import {
  filterAtlasGroups,
  findCategorySiblings,
  normalizeSidebarGroups,
  recordRecentVisit,
} from '../utils/navigation-atlas.mjs'

const STORAGE_KEY = 'devops-atlas:recent-visits'

const { theme } = useData()
const route = useRoute()
const router = useRouter()

const isOpen = ref(false)
const activeTrack = ref('all')
const query = ref('')
const searchInputRef = ref(null)
const recentVisits = ref([])

const allGroups = computed(() => normalizeSidebarGroups(theme.value?.sidebar))

const totalSheets = computed(() =>
  allGroups.value.reduce((acc, g) => acc + g.items.length, 0)
)

const trackCounts = computed(() => {
  const counts = { all: totalSheets.value }
  for (const g of allGroups.value) {
    counts[g.track] = (counts[g.track] || 0) + g.items.length
  }
  return counts
})

const filteredGroups = computed(() =>
  filterAtlasGroups(allGroups.value, {
    track: activeTrack.value,
    query: query.value,
  })
)

const matchedSheetsCount = computed(() =>
  filteredGroups.value.reduce((acc, g) => acc + g.items.length, 0)
)

const currentCleanPath = computed(() =>
  String(route.path || '').replace(/\.html$/, '').replace(/\/+$/, '')
)

function isCurrentLink(link) {
  return String(link || '').replace(/\.html$/, '').replace(/\/+$/, '') === currentCleanPath.value
}

function loadRecent() {
  if (typeof window === 'undefined') return
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) recentVisits.value = parsed.slice(0, 6)
  } catch {
    recentVisits.value = []
  }
}

function saveRecent(items) {
  recentVisits.value = items
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

function trackCurrentPage(path) {
  const match = findCategorySiblings(allGroups.value, path)
  if (!match) return
  const updated = recordRecentVisit(
    recentVisits.value,
    {
      text: match.activeItem.text,
      link: match.activeItem.link,
      category: match.group.label,
      accent: match.group.accent,
    },
    6
  )
  saveRecent(updated)
}

function openAtlas() {
  isOpen.value = true
  nextTick(() => {
    searchInputRef.value?.focus()
  })
}

function closeAtlas() {
  isOpen.value = false
}

function toggleAtlas() {
  if (isOpen.value) closeAtlas()
  else openAtlas()
}

function navigateTo(link) {
  closeAtlas()
  router.go(withBase(link))
}

function resetAtlas() {
  activeTrack.value = 'all'
  query.value = ''
  nextTick(() => searchInputRef.value?.focus())
}

function onGlobalKeydown(e) {
  if (e.key === 'Escape' && isOpen.value) {
    e.preventDefault()
    closeAtlas()
    return
  }
  if (
    (e.key === 'g' || e.key === 'G') &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !isOpen.value
  ) {
    const tag = document.activeElement?.tagName
    const isEditable =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      document.activeElement?.isContentEditable
    if (!isEditable) {
      e.preventDefault()
      openAtlas()
    }
  }
}

watch(
  () => route.path,
  (path) => {
    isOpen.value = false
    trackCurrentPage(path)
  }
)

watch(isOpen, (open) => {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('atlas-modal-open', open)
})

onMounted(() => {
  loadRecent()
  trackCurrentPage(route.path)
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onGlobalKeydown)
  }
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('atlas-modal-open')
  }
})
</script>

<template>
  <button
    type="button"
    class="atlas-trigger"
    aria-label="Open DevOps directory navigator"
    :aria-expanded="isOpen"
    @click="toggleAtlas"
  >
    <svg class="atlas-trigger__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="2.5" y="2.5" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6" />
      <rect x="11.5" y="2.5" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6" />
      <rect x="2.5" y="11.5" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6" />
      <rect x="11.5" y="11.5" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.6" />
    </svg>
    <span class="atlas-trigger__label">DevOps</span>
    <kbd class="atlas-trigger__key" aria-hidden="true">G</kbd>
  </button>

  <Teleport to="body">
    <Transition name="atlas-fade">
      <div
        v-if="isOpen"
        class="atlas-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="DevOps Directory"
        @click.self="closeAtlas"
      >
        <div class="atlas-panel">
          <div class="atlas-panel__bar">
            <div class="atlas-panel__search-wrap">
              <svg class="atlas-panel__search-ico" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm8 1.5-3.35-3.35"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              <label for="atlas-directory-search" class="sr-only">Filter all DevOps cheatsheets</label>
              <input
                id="atlas-directory-search"
                ref="searchInputRef"
                v-model="query"
                type="search"
                class="atlas-panel__input"
                placeholder="Jump to any tool or cheatsheet (YAML, Kubernetes, Helm, Cilium, SRE…)"
                autocomplete="off"
                spellcheck="false"
              >
              <button
                v-if="query"
                type="button"
                class="atlas-panel__clear"
                aria-label="Clear directory search"
                @click="query = ''"
              >
                Clear
              </button>
            </div>
            <button
              type="button"
              class="atlas-panel__close"
              aria-label="Close DevOps navigator"
              @click="closeAtlas"
            >
              <span>Esc</span>
            </button>
          </div>

          <div class="atlas-panel__body">
            <aside class="atlas-rail" aria-label="Filter by learning track">
              <p class="atlas-rail__heading">Learning Tracks</p>
              <nav class="atlas-rail__list">
                <button
                  v-for="track in TRACKS"
                  :key="track.id"
                  type="button"
                  class="atlas-rail__btn"
                  :class="[`is-${track.accent}`, { 'is-active': activeTrack === track.id }]"
                  @click="activeTrack = track.id"
                >
                  <span class="atlas-rail__bar" aria-hidden="true" />
                  <span class="atlas-rail__label">{{ track.label }}</span>
                  <span class="atlas-rail__count tabular-nums">{{ trackCounts[track.id] || 0 }}</span>
                </button>
              </nav>

              <div v-if="recentVisits.length" class="atlas-recent">
                <p class="atlas-rail__heading">Recently Viewed</p>
                <div class="atlas-recent__list">
                  <button
                    v-for="item in recentVisits"
                    :key="item.link"
                    type="button"
                    class="atlas-recent__item"
                    :class="[`is-${item.accent}`, { 'is-current': isCurrentLink(item.link) }]"
                    @click="navigateTo(item.link)"
                  >
                    <span class="atlas-recent__title">{{ item.text }}</span>
                    <span class="atlas-recent__cat">{{ item.category }}</span>
                  </button>
                </div>
              </div>
            </aside>

            <div class="atlas-content">
              <div class="atlas-content__meta">
                <span class="tabular-nums">{{ filteredGroups.length }} {{ filteredGroups.length === 1 ? 'domain' : 'domains' }}</span>
                <span aria-hidden="true">·</span>
                <span class="tabular-nums">{{ matchedSheetsCount }} {{ matchedSheetsCount === 1 ? 'cheatsheet' : 'cheatsheets' }}</span>
              </div>

              <div v-if="filteredGroups.length" class="atlas-grid">
                <section
                  v-for="group in filteredGroups"
                  :key="group.folder || group.label"
                  class="atlas-group"
                  :data-accent="group.accent"
                >
                  <header class="atlas-group__head">
                    <img
                      v-if="group.icon"
                      :src="withBase(group.icon)"
                      alt=""
                      width="20"
                      height="20"
                      class="atlas-group__icon"
                      loading="lazy"
                    >
                    <h3 class="atlas-group__title">{{ group.label }}</h3>
                    <span class="atlas-group__count tabular-nums">{{ group.items.length }}</span>
                  </header>
                  <ul class="atlas-group__links">
                    <li v-for="item in group.items" :key="item.link">
                      <a
                        :href="withBase(item.link)"
                        class="atlas-link"
                        :class="{ 'is-current': isCurrentLink(item.link) }"
                        @click.prevent="navigateTo(item.link)"
                      >
                        <span class="atlas-link__text">{{ item.text }}</span>
                        <span class="atlas-link__arrow" aria-hidden="true">→</span>
                      </a>
                    </li>
                  </ul>
                </section>
              </div>

              <div v-else class="atlas-empty" role="status">
                <p>No cheatsheets match “{{ query.trim() }}” in this track.</p>
                <button type="button" class="atlas-empty__reset" @click="resetAtlas">
                  Show all {{ totalSheets }} cheatsheets
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
