<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute } from 'vitepress'

const { theme } = useData()
const route = useRoute()
const filterText = ref('')
const allExpanded = ref(false)
const matchCount = ref(null)
const domainCount = computed(() =>
  Array.isArray(theme.value?.sidebar) ? theme.value.sidebar.length : 21
)

function applySidebarFilter() {
  if (typeof document === 'undefined') return
  const sidebar = document.querySelector('.VPSidebar')
  if (!sidebar) return

  const q = filterText.value.trim().toLowerCase()
  const groups = Array.from(sidebar.querySelectorAll('.group'))

  if (!q) {
    matchCount.value = null
    groups.forEach((group) => {
      group.classList.remove('is-sidebar-hidden', 'is-sidebar-expanded-by-filter')
      const items = group.querySelectorAll('.VPSidebarItem.level-1')
      items.forEach((item) => item.classList.remove('is-sidebar-hidden'))
    })
    return
  }

  let visibleLinks = 0
  groups.forEach((group) => {
    const heading = group.querySelector('.level-0 > .item .text')?.textContent?.toLowerCase() || ''
    const groupHeadingMatches = heading.includes(q)
    const items = Array.from(group.querySelectorAll('.VPSidebarItem.level-1'))
    let groupVisibleCount = 0

    items.forEach((item) => {
      const label = item.textContent?.toLowerCase() || ''
      const matches = groupHeadingMatches || label.includes(q)
      item.classList.toggle('is-sidebar-hidden', !matches)
      if (matches) {
        groupVisibleCount += 1
        visibleLinks += 1
      }
    })

    group.classList.toggle('is-sidebar-hidden', groupVisibleCount === 0)
    group.classList.toggle('is-sidebar-expanded-by-filter', groupVisibleCount > 0)
  })

  matchCount.value = visibleLinks
}

function toggleAllGroups() {
  if (typeof document === 'undefined') return
  const sidebar = document.querySelector('.VPSidebar')
  if (!sidebar) return

  const nextExpand = !allExpanded.value
  allExpanded.value = nextExpand

  const groupNodes = Array.from(sidebar.querySelectorAll('.VPSidebarItem.level-0.collapsible'))
  groupNodes.forEach((node) => {
    const isCollapsed = node.classList.contains('collapsed')
    const trigger = node.querySelector(':scope > .item[role="button"], :scope > .item .caret')
    if (nextExpand && isCollapsed && trigger) {
      trigger.click()
    } else if (!nextExpand && !isCollapsed && !node.classList.contains('has-active') && trigger) {
      trigger.click()
    }
  })
}

watch(filterText, () => {
  nextTick(applySidebarFilter)
})

watch(
  () => route.path,
  () => {
    if (filterText.value) {
      filterText.value = ''
    }
    allExpanded.value = false
    nextTick(applySidebarFilter)
  }
)

onMounted(() => {
  nextTick(applySidebarFilter)
})

onBeforeUnmount(() => {
  filterText.value = ''
  applySidebarFilter()
})
</script>

<template>
  <div class="sidebar-quick" role="region" aria-label="Quick sidebar navigation">
    <div class="sidebar-quick__input-wrap">
      <svg class="sidebar-quick__ico" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm8 1.5-3.35-3.35"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <label for="sidebar-quick-filter" class="sr-only">Filter sidebar cheatsheets</label>
      <input
        id="sidebar-quick-filter"
        v-model="filterText"
        type="search"
        class="sidebar-quick__input"
        placeholder="Filter sidebar…"
        autocomplete="off"
        spellcheck="false"
      >
      <button
        v-if="filterText"
        type="button"
        class="sidebar-quick__clear"
        aria-label="Clear sidebar filter"
        @click="filterText = ''"
      >
        ×
      </button>
    </div>

    <div class="sidebar-quick__row">
      <span v-if="matchCount !== null" class="sidebar-quick__status tabular-nums" role="status">
        {{ matchCount }} {{ matchCount === 1 ? 'match' : 'matches' }}
      </span>
      <span v-else class="sidebar-quick__status tabular-nums">{{ domainCount }} domains</span>
      <button
        type="button"
        class="sidebar-quick__toggle"
        @click="toggleAllGroups"
      >
        {{ allExpanded ? 'Collapse all' : 'Expand all' }}
      </button>
    </div>
  </div>
</template>
