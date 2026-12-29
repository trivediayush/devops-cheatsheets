<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vitepress'
import { formatMatchCount, matchesFilterQuery } from '../utils/in-page-filter.mjs'

const route = useRoute()
const query = ref('')
const matchCount = ref(0)
const hasSections = ref(false)
const inputRef = ref(null)
const mountTarget = ref(null)

let createdSlot = null
let sectionGroups = []
let refreshTimer = null

const countLabel = computed(() => formatMatchCount(matchCount.value))

function collectSections() {
  if (typeof document === 'undefined') return []
  const container = document.querySelector('.vp-doc > div') || document.querySelector('.vp-doc')
  if (!container) return []

  const groups = []
  let current = null

  Array.from(container.children).forEach((el) => {
    if (el.classList?.contains('in-page-filter-slot')) return
    const tag = el.tagName
    if (tag === 'H2') {
      current = { heading: el, elements: [el] }
      groups.push(current)
    } else if (current) {
      current.elements.push(el)
    }
  })

  return groups
}

function clearFilterClasses() {
  sectionGroups.forEach((group) => {
    group.heading.classList.remove('is-filter-match', 'is-filter-dimmed')
    group.elements.forEach((el) => {
      el.classList.remove('is-filter-match', 'is-filter-dimmed')
      el.querySelectorAll?.('h3, div[class*="language-"]').forEach((child) => {
        child.classList.remove('is-filter-match', 'is-filter-dimmed')
      })
    })
  })
}

function applyFilter() {
  if (typeof document === 'undefined') return
  const q = query.value.trim()
  if (!sectionGroups.length) sectionGroups = collectSections()
  clearFilterClasses()

  if (!q) {
    matchCount.value = 0
    return
  }

  let totalMatches = 0

  sectionGroups.forEach((group) => {
    const headingMatches = matchesFilterQuery(group.heading.textContent, q)
    const sectionText = group.elements.map((el) => el.textContent || '').join(' ')
    const sectionMatches = matchesFilterQuery(sectionText, q)

    if (!sectionMatches) {
      group.elements.forEach((el) => el.classList.add('is-filter-dimmed'))
      return
    }

    if (headingMatches) {
      group.heading.classList.add('is-filter-match')
      totalMatches += 1
    }

    let innerMatched = false
    group.elements.forEach((el) => {
      if (el.tagName === 'H3' && matchesFilterQuery(el.textContent, q)) {
        el.classList.add('is-filter-match')
        totalMatches += 1
        innerMatched = true
      }
      if (el.tagName === 'DIV' && /language-/.test(el.className || '')) {
        if (matchesFilterQuery(el.textContent, q)) {
          el.classList.add('is-filter-match')
          totalMatches += 1
          innerMatched = true
        }
      }
      el.querySelectorAll?.('h3, div[class*="language-"]').forEach((child) => {
        if (matchesFilterQuery(child.textContent, q)) {
          child.classList.add('is-filter-match')
          totalMatches += 1
          innerMatched = true
        }
      })
    })

    if (!headingMatches && !innerMatched) {
      totalMatches += 1
      group.heading.classList.add('is-filter-match')
    }
  })

  matchCount.value = totalMatches
}

function clearFilter() {
  query.value = ''
  clearFilterClasses()
  matchCount.value = 0
  inputRef.value?.focus()
}

function teardownSlot() {
  mountTarget.value = null
  clearFilterClasses()
  if (createdSlot && createdSlot.parentNode) {
    createdSlot.parentNode.removeChild(createdSlot)
  }
  createdSlot = null
  sectionGroups = []
  hasSections.value = false
}

function setupSlot() {
  if (typeof document === 'undefined') return
  const container = document.querySelector('.vp-doc > div') || document.querySelector('.vp-doc')
  if (!container) return

  const firstH2 = container.querySelector(':scope > h2')
  if (!firstH2) {
    hasSections.value = false
    return
  }

  // Remove any stale slot left behind from an earlier route
  document.querySelectorAll('.in-page-filter-slot').forEach((node) => node.remove())

  const slot = document.createElement('div')
  slot.className = 'in-page-filter-slot'
  firstH2.parentNode.insertBefore(slot, firstH2)
  createdSlot = slot
  mountTarget.value = slot
  sectionGroups = collectSections()
  hasSections.value = sectionGroups.length > 0
  if (query.value.trim()) applyFilter()
}

function onGlobalKeydown(e) {
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const tag = document.activeElement?.tagName
    const isEditable =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      document.activeElement?.isContentEditable
    if (!isEditable && inputRef.value) {
      e.preventDefault()
      inputRef.value.focus()
      inputRef.value.select()
    }
  } else if (e.key === 'Escape' && document.activeElement === inputRef.value) {
    if (query.value) {
      query.value = ''
      clearFilterClasses()
      matchCount.value = 0
    }
    inputRef.value.blur()
  }
}

watch(query, applyFilter)

watch(
  () => route.path,
  () => {
    query.value = ''
    matchCount.value = 0
    teardownSlot()
    if (refreshTimer) window.clearTimeout(refreshTimer)
    nextTick(() => {
      refreshTimer = window.setTimeout(setupSlot, 60)
    })
  }
)

onMounted(() => {
  nextTick(setupSlot)
  window.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  if (refreshTimer && typeof window !== 'undefined') window.clearTimeout(refreshTimer)
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onGlobalKeydown)
  teardownSlot()
})
</script>

<template>
  <Teleport v-if="mountTarget && hasSections" :to="mountTarget">
    <div class="in-page-filter" role="search" aria-label="Filter commands or sections on this page">
      <svg class="in-page-filter__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm8 1.5-3.35-3.35"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <label for="in-page-command-filter" class="sr-only">Filter commands or sections on this page</label>
      <input
        id="in-page-command-filter"
        ref="inputRef"
        v-model="query"
        type="search"
        class="in-page-filter__input"
        placeholder="Filter commands or sections on this page..."
        autocomplete="off"
        spellcheck="false"
      >
      <span v-if="query.trim()" class="in-page-filter__count tabular-nums" role="status">
        {{ countLabel }}
      </span>
      <button
        v-if="query.trim()"
        type="button"
        class="in-page-filter__clear"
        @click="clearFilter"
      >
        Clear
      </button>
      <kbd v-else class="in-page-filter__kbd" aria-hidden="true">/</kbd>
    </div>
  </Teleport>
</template>
