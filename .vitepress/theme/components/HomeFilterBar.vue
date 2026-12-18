<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'
import { TRACKS, countVisible, filterCategories } from '../utils/catalog.mjs'

const { frontmatter } = useData()

const activeTrack = ref('all')
const query = ref('')
const trackListRef = ref(null)
const searchInputRef = ref(null)
const tabRefs = ref([])

const indicatorStyle = ref({
  transform: 'translate3d(0, 0, 0)',
  width: '0px',
  opacity: 0,
})

let resizeObserver = null
let hasInitializedGrid = false
let gridRoot = null
let spotlightRaf = 0
let pendingPointer = null

const features = computed(() =>
  Array.isArray(frontmatter.value?.features) ? frontmatter.value.features : []
)

const filtered = computed(() =>
  filterCategories(features.value, {
    track: activeTrack.value,
    query: query.value,
  })
)

const activeTrackAccent = computed(() => {
  const found = TRACKS.find((t) => t.id === activeTrack.value)
  return found?.accent || 'spectrum'
})

const visibleCount = computed(() => countVisible(filtered.value))
const totalCount = computed(() => features.value.length)

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

function updateIndicator() {
  const container = trackListRef.value
  const activeIndex = TRACKS.findIndex((t) => t.id === activeTrack.value)
  const activeEl = tabRefs.value[activeIndex]
  if (!container || !activeEl) return

  const left = activeEl.offsetLeft
  const width = activeEl.offsetWidth

  indicatorStyle.value = {
    transform: `translate3d(${left}px, 0, 0)`,
    width: `${width}px`,
    opacity: 1,
  }
}

function flushSpotlight() {
  spotlightRaf = 0
  if (!pendingPointer) return
  const { card, clientX, clientY } = pendingPointer
  pendingPointer = null
  const rect = card.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const x = ((clientX - rect.left) / rect.width) * 100
  const y = ((clientY - rect.top) / rect.height) * 100
  card.style.setProperty('--mx', `${x.toFixed(1)}%`)
  card.style.setProperty('--my', `${y.toFixed(1)}%`)
}

function onGridPointerMove(e) {
  const card = e.target?.closest?.('.VPFeature')
  if (!card) return
  pendingPointer = { card, clientX: e.clientX, clientY: e.clientY }
  if (!spotlightRaf && typeof window !== 'undefined') {
    spotlightRaf = window.requestAnimationFrame(flushSpotlight)
  }
}

function bindCardSpotlights() {
  if (typeof document === 'undefined' || prefersReducedMotion()) return
  unbindCardSpotlights()
  gridRoot = document.querySelector('.VPHome .VPFeatures .items')
  if (gridRoot) {
    gridRoot.addEventListener('pointermove', onGridPointerMove, { passive: true })
  }
}

function unbindCardSpotlights() {
  if (gridRoot) {
    gridRoot.removeEventListener('pointermove', onGridPointerMove)
    gridRoot = null
  }
  if (spotlightRaf && typeof window !== 'undefined') {
    window.cancelAnimationFrame(spotlightRaf)
    spotlightRaf = 0
  }
  pendingPointer = null
}

function syncFeatureGrid(animate = false) {
  if (typeof document === 'undefined') return
  const cards = Array.from(document.querySelectorAll('.VPHome .VPFeatures .items > .item'))
  if (!cards.length) return

  const shouldAnimate = animate && hasInitializedGrid && !prefersReducedMotion()
  const prevRects = new Map()
  const wasVisible = new Set()

  if (shouldAnimate) {
    cards.forEach((el) => {
      if (!el.classList.contains('is-filtered-out')) {
        wasVisible.add(el)
        prevRects.set(el, el.getBoundingClientRect())
      }
    })
  }

  let visibleOrder = 0
  filtered.value.forEach(({ index, visible, track }) => {
    const el = cards[index]
    if (!el) return
    el.dataset.track = track || 'core'
    el.classList.toggle('is-filtered-out', !visible)
    if (visible) {
      el.removeAttribute('aria-hidden')
      el.style.setProperty('--card-order', String(Math.min(visibleOrder, 12)))
      visibleOrder += 1
    } else {
      el.setAttribute('aria-hidden', 'true')
    }
  })

  if (shouldAnimate) {
    const lastRects = new Map()
    cards.forEach((el) => {
      if (!el.classList.contains('is-filtered-out') && wasVisible.has(el)) {
        lastRects.set(el, el.getBoundingClientRect())
      }
    })

    cards.forEach((el) => {
      if (el.classList.contains('is-filtered-out')) return

      if (wasVisible.has(el)) {
        const first = prevRects.get(el)
        const last = lastRects.get(el)
        if (!first || !last) return
        const dx = first.left - last.left
        const dy = first.top - last.top
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          el.animate(
            [
              { transform: `translate3d(${dx}px, ${dy}px, 0)` },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            {
              duration: 360,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }
          )
        }
      } else {
        const order = Number(el.style.getPropertyValue('--card-order') || 0)
        el.animate(
          [
            { opacity: 0, transform: 'translate3d(0, 14px, 0) scale(0.96)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
          ],
          {
            duration: 340,
            delay: Math.min(order * 26, 200),
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards',
          }
        )
      }
    })
  }
  hasInitializedGrid = true
}

function selectTrack(trackId) {
  activeTrack.value = trackId
}

function resetFilters() {
  activeTrack.value = 'all'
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
    if (query.value) {
      query.value = ''
    } else {
      searchInputRef.value.blur()
    }
  }
}

watch([activeTrack, query, features], () => {
  nextTick(() => {
    updateIndicator()
    syncFeatureGrid(true)
  })
})

onMounted(() => {
  nextTick(() => {
    updateIndicator()
    syncFeatureGrid(false)
    bindCardSpotlights()
    if (typeof ResizeObserver !== 'undefined' && trackListRef.value) {
      resizeObserver = new ResizeObserver(() => updateIndicator())
      resizeObserver.observe(trackListRef.value)
    }
    window.addEventListener('resize', updateIndicator, { passive: true })
    window.addEventListener('keydown', onGlobalKeydown)
  })
})

onBeforeUnmount(() => {
  unbindCardSpotlights()
  if (resizeObserver) resizeObserver.disconnect()
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', updateIndicator)
    window.removeEventListener('keydown', onGlobalKeydown)
  }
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
            <span>150+ cheatsheets</span>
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
            placeholder="Filter tools (YAML, Backstage, llm-d, Cilium, k8s…)"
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

      <div
        ref="trackListRef"
        class="home-explorer__tracks"
        role="tablist"
        aria-label="Learning tracks"
      >
        <span
          class="home-explorer__thumb"
          :class="`is-${activeTrackAccent}`"
          :style="indicatorStyle"
          aria-hidden="true"
        />
        <button
          v-for="(track, idx) in TRACKS"
          :key="track.id"
          :ref="(el) => { if (el) tabRefs[idx] = el }"
          type="button"
          role="tab"
          class="home-explorer__tab"
          :class="[`is-${track.accent}`, { 'is-active': activeTrack === track.id }]"
          :aria-selected="activeTrack === track.id"
          @click="selectTrack(track.id)"
        >
          {{ track.label }}
        </button>
      </div>

      <div v-if="visibleCount === 0" class="home-explorer__empty" role="status">
        <p>No categories match “{{ query.trim() }}” in this track.</p>
        <button type="button" class="home-explorer__reset" @click="resetFilters">
          Reset filters
        </button>
      </div>
    </div>
  </section>
</template>
