<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute } from 'vitepress'
import {
  findCategorySiblings,
  normalizeSidebarGroups,
  recordRecentVisit,
} from '../utils/navigation-atlas.mjs'

const AtlasModal = defineAsyncComponent(() => import('./AtlasModal.vue'))

const STORAGE_KEY = 'devops-atlas:recent-visits'

const { theme } = useData()
const route = useRoute()

const isOpen = ref(false)
const hasInteracted = ref(false)
const recentVisits = ref([])

const allGroups = computed(() => normalizeSidebarGroups(theme.value?.sidebar))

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

function preloadAtlas() {
  hasInteracted.value = true
}

function openAtlas() {
  hasInteracted.value = true
  isOpen.value = true
}

function closeAtlas() {
  isOpen.value = false
}

function toggleAtlas() {
  if (isOpen.value) closeAtlas()
  else openAtlas()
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
    @pointerenter="preloadAtlas"
    @focus="preloadAtlas"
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

  <AtlasModal
    v-if="hasInteracted || isOpen"
    :is-open="isOpen"
    :recent-visits="recentVisits"
    @close="closeAtlas"
  />
</template>
