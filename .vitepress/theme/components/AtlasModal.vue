<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useData, useRoute, useRouter, withBase } from 'vitepress'
import { TRACKS } from '../utils/catalog.mjs'
import { filterAtlasGroups, normalizeSidebarGroups } from '../utils/navigation-atlas.mjs'

const props = defineProps({
  isOpen: { type: Boolean, required: true },
  recentVisits: { type: Array, default: () => [] },
})

const emit = defineEmits(['close'])

const { theme } = useData()
const route = useRoute()
const router = useRouter()

const activeTrack = ref('all')
const query = ref('')
const searchInputRef = ref(null)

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

function navigateTo(link) {
  emit('close')
  router.go(withBase(link))
}

function jumpFirstMatch() {
  const firstItem = filteredGroups.value[0]?.items?.[0]
  if (firstItem) navigateTo(firstItem.link)
}

function resetAtlas() {
  activeTrack.value = 'all'
  query.value = ''
  nextTick(() => searchInputRef.value?.focus())
}

watch(
  () => props.isOpen,
  (open) => {
    if (open) {
      nextTick(() => searchInputRef.value?.focus())
    }
  }
)

onMounted(() => {
  if (props.isOpen) {
    nextTick(() => searchInputRef.value?.focus())
  }
})
</script>

<template>
  <Teleport to="body">
    <Transition name="atlas-fade">
      <div
        v-if="isOpen"
        class="atlas-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="DevOps Directory"
        @click.self="emit('close')"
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
                placeholder="Jump to any tool or cheatsheet (Git, YAML, Kubernetes, Helm, Cilium…)"
                autocomplete="off"
                spellcheck="false"
                @keydown.enter.prevent="jumpFirstMatch"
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
              @click="emit('close')"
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
                      decoding="async"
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
