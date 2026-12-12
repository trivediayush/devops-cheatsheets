<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const visible = ref(false)
const progress = ref(0)
let rafId = 0

const RADIUS = 20
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

const strokeOffset = computed(() => CIRCUMFERENCE * (1 - progress.value))

function checkScroll() {
  rafId = 0
  if (typeof window === 'undefined') return
  const y = window.scrollY
  visible.value = y > 380
  const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
  progress.value = Math.min(1, Math.max(0, y / scrollable))
}

function onScroll() {
  if (rafId || typeof window === 'undefined') return
  rafId = window.requestAnimationFrame(checkScroll)
}

function scrollToTop() {
  if (typeof window === 'undefined') return
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

onMounted(() => {
  checkScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
})

onBeforeUnmount(() => {
  if (typeof window === 'undefined') return
  window.removeEventListener('scroll', onScroll)
  if (rafId) window.cancelAnimationFrame(rafId)
})
</script>

<template>
  <button
    type="button"
    class="back-to-top"
    :class="{ 'is-visible': visible }"
    :tabindex="visible ? 0 : -1"
    aria-label="Back to top"
    @click="scrollToTop"
  >
    <svg class="back-to-top__ring" viewBox="0 0 46 46" aria-hidden="true">
      <circle class="back-to-top__track" cx="23" cy="23" :r="RADIUS" />
      <circle
        class="back-to-top__arc"
        cx="23"
        cy="23"
        :r="RADIUS"
        :stroke-dasharray="CIRCUMFERENCE"
        :stroke-dashoffset="strokeOffset"
      />
    </svg>
    <svg class="back-to-top__arrow" viewBox="0 0 20 20" fill="none" width="17" height="17" aria-hidden="true">
      <path
        d="M10 15.5V4.5m0 0-4.5 4.5M10 4.5l4.5 4.5"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </button>
</template>
