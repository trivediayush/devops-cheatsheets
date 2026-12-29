<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useData, useRoute } from 'vitepress'
import { isBookmarked, readBookmarks, toggleBookmark, writeBookmarks } from '../utils/bookmarks.mjs'

const { page } = useData()
const route = useRoute()

const bookmarks = ref([])

const saved = computed(() => isBookmarked(bookmarks.value, route.path))

function sync() {
  bookmarks.value = readBookmarks()
}

function handleToggle() {
  const folder = (page.value.relativePath || '').split('/')[0] || ''
  const result = toggleBookmark(bookmarks.value, {
    link: route.path,
    title: page.value.title || 'Guide',
    category: folder,
  })
  bookmarks.value = result.items
  writeBookmarks(result.items)
}

onMounted(() => {
  sync()
  window.addEventListener('devops-bookmarks-updated', sync)
  window.addEventListener('storage', sync)
})

onBeforeUnmount(() => {
  if (typeof window === 'undefined') return
  window.removeEventListener('devops-bookmarks-updated', sync)
  window.removeEventListener('storage', sync)
})
</script>

<template>
  <button
    type="button"
    class="page-bookmark"
    :class="{ 'is-saved': saved }"
    :aria-pressed="saved"
    :title="saved ? 'Remove from Saved' : 'Save cheatsheet'"
    :aria-label="saved ? 'Remove bookmark for this cheatsheet' : 'Pin this cheatsheet to Saved (max 5)'"
    @click="handleToggle"
  >
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M5 3.5A1.5 1.5 0 0 1 6.5 2h7A1.5 1.5 0 0 1 15 3.5v14l-5-3-5 3v-14Z"
        stroke="currentColor"
        stroke-width="1.65"
        stroke-linejoin="round"
        :fill="saved ? 'currentColor' : 'none'"
      />
    </svg>
  </button>
</template>
