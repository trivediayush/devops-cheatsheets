<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const phase = ref('active') // 'active' | 'exiting' | 'done'
const elapsedMs = ref(12)

let rafId = 0
let minTimer = 0
let maxTimer = 0
let exitTimer = 0
let startTime = 0

function finishPreloader() {
  if (phase.value !== 'active') return
  if (typeof window !== 'undefined') {
    if (rafId) {
      window.cancelAnimationFrame(rafId)
      rafId = 0
    }
    if (minTimer) window.clearTimeout(minTimer)
    if (maxTimer) window.clearTimeout(maxTimer)
  }
  const now = typeof window !== 'undefined' ? window.performance?.now?.() ?? Date.now() : 0
  const delta = Math.round(now - startTime)
  elapsedMs.value = Math.max(18, Math.min(360, delta > 0 ? delta : 240))
  phase.value = 'exiting'
  if (typeof window !== 'undefined') {
    exitTimer = window.setTimeout(() => {
      phase.value = 'done'
    }, 220)
  } else {
    phase.value = 'done'
  }
}

function tick() {
  if (phase.value !== 'active' || typeof window === 'undefined') return
  const now = window.performance?.now?.() ?? Date.now()
  const delta = Math.max(12, Math.round(now - startTime))
  elapsedMs.value = Math.min(360, delta)
  if (delta >= 340) {
    finishPreloader()
    return
  }
  rafId = window.requestAnimationFrame(tick)
}

onMounted(() => {
  if (typeof window === 'undefined') {
    phase.value = 'done'
    return
  }
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reduced) {
    phase.value = 'done'
    return
  }

  startTime = window.performance?.now?.() ?? Date.now()
  elapsedMs.value = 12
  rafId = window.requestAnimationFrame(tick)
  maxTimer = window.setTimeout(finishPreloader, 340)

  const fontsReady = document.fonts?.ready ?? Promise.resolve()
  const minDelay = new Promise((resolve) => {
    minTimer = window.setTimeout(resolve, 240)
  })

  Promise.all([fontsReady, minDelay]).then(() => {
    finishPreloader()
  })
})

onBeforeUnmount(() => {
  if (typeof window === 'undefined') return
  if (rafId) window.cancelAnimationFrame(rafId)
  if (minTimer) window.clearTimeout(minTimer)
  if (maxTimer) window.clearTimeout(maxTimer)
  if (exitTimer) window.clearTimeout(exitTimer)
})
</script>

<template>
  <div
    v-if="phase !== 'done'"
    class="ms-preloader"
    :class="{ 'is-exiting': phase === 'exiting' }"
    aria-hidden="true"
  >
    <div class="ms-preloader__card">
      <div class="ms-preloader__top">
        <svg class="ms-preloader__mark" viewBox="0 0 32 32" fill="none">
          <rect x="2" y="2" width="28" height="28" rx="8" stroke="currentColor" stroke-opacity="0.16" stroke-width="1.5" />
          <circle cx="10" cy="10" r="2.6" fill="#f43f5e" />
          <circle cx="10" cy="22" r="2.6" fill="#0ea5e9" />
          <circle cx="22" cy="16" r="2.6" fill="#10b981" />
          <path d="M10 12.6v6.8M10 12.6c0 2.5 5 3.4 9.4 3.4" stroke="url(#ms-grad)" stroke-width="2" stroke-linecap="round" />
          <defs>
            <linearGradient id="ms-grad" x1="8" y1="10" x2="24" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#f43f5e" />
              <stop offset="50%" stop-color="#0ea5e9" />
              <stop offset="100%" stop-color="#10b981" />
            </linearGradient>
          </defs>
        </svg>
        <span class="ms-preloader__title">DevOps Cheatsheets</span>
        <span class="ms-preloader__ms tabular-nums">{{ String(elapsedMs).padStart(3, '0') }} ms</span>
      </div>
      <div class="ms-preloader__track">
        <div class="ms-preloader__beam" />
      </div>
    </div>
  </div>
</template>
