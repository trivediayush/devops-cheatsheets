<script setup>
import { nextTick, onMounted, provide } from 'vue'
import { useData } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import AtlasNavigator from './components/AtlasNavigator.vue'
import BackToTop from './components/BackToTop.vue'
import MillisecondPreloader from './components/MillisecondPreloader.vue'
import ReadingProgress from './components/ReadingProgress.vue'
import SidebarQuickFilter from './components/SidebarQuickFilter.vue'
import TopicBrand from './components/TopicBrand.vue'

const Layout = DefaultTheme.Layout
const { isDark } = useData()

const enableTransitions = () =>
  typeof document !== 'undefined' &&
  'startViewTransition' in document &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches

onMounted(() => {
  if (typeof window === 'undefined') return
  const assets = ['/hero-light.svg', '/hero-dark.svg', '/favicon.svg', '/favicon-dark.svg']
  assets.forEach((src) => {
    const img = new window.Image()
    img.decoding = 'sync'
    img.src = src
    img.decode?.().catch(() => {})
  })
})

provide('toggle-appearance', async (event) => {
  if (!enableTransitions()) {
    isDark.value = !isDark.value
    return
  }

  const x = event?.clientX ?? window.innerWidth - 48
  const y = event?.clientY ?? 32
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  )

  const root = document.documentElement
  root.classList.add('is-theme-transitioning')

  const transition = document.startViewTransition(async () => {
    isDark.value = !isDark.value
    await nextTick()
  })

  try {
    await transition.ready
    root.animate(
      {
        clipPath: [
          `circle(0px at ${x}px ${y}px)`,
          `circle(${endRadius}px at ${x}px ${y}px)`,
        ],
      },
      {
        duration: 440,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'both',
        pseudoElement: '::view-transition-new(root)',
      }
    )
    await transition.finished
  } finally {
    root.classList.remove('is-theme-transitioning')
  }
})
</script>

<template>
  <Layout>
    <template #layout-top>
      <MillisecondPreloader />
      <ReadingProgress />
    </template>
    <template #nav-bar-content-after>
      <AtlasNavigator />
    </template>
    <template #sidebar-nav-before>
      <SidebarQuickFilter />
    </template>
    <template #home-features-before>
      <HomeFilterBar />
    </template>
    <template #doc-before>
      <TopicBrand />
    </template>
    <template #layout-bottom>
      <BackToTop />
    </template>
  </Layout>
</template>
