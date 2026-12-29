import { defineAsyncComponent } from 'vue'
import DefaultTheme from 'vitepress/theme'
import { inject as injectVercelAnalytics } from '@vercel/analytics'
import Layout from './Layout.vue'
import {
  armRouteRecovery,
  clearSuccessfulRecovery,
  completeRouteLoading,
  startRouteLoading,
} from './navigation.js'

import '@fontsource-variable/outfit'
import '@fontsource-variable/figtree'
import '@fontsource-variable/jetbrains-mono'
import './custom.css'

const SubnetCalculator = defineAsyncComponent(() => import('./components/SubnetCalculator.vue'))
const CronBuilder = defineAsyncComponent(() => import('./components/CronBuilder.vue'))
const K8sQosCalculator = defineAsyncComponent(() => import('./components/K8sQosCalculator.vue'))
const SloBudgetCalculator = defineAsyncComponent(() => import('./components/SloBudgetCalculator.vue'))

const prefetchedRoutes = new Set()

function prefetchAdjacentDocLinks() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const conn = navigator.connection
  if (conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g') return

  const idle = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 240))
  idle(() => {
    const links = document.querySelectorAll('.VPDocFooter .pager-link[href]')
    links.forEach((anchor) => {
      const href = anchor.getAttribute('href')
      if (!href || href.startsWith('http') || prefetchedRoutes.has(href)) return
      prefetchedRoutes.add(href)
      const link = document.createElement('link')
      link.rel = 'prefetch'
      link.href = href
      document.head.appendChild(link)
    })
  })
}

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app, router }) {
    app.component('SubnetCalculator', SubnetCalculator)
    app.component('CronBuilder', CronBuilder)
    app.component('K8sQosCalculator', K8sQosCalculator)
    app.component('SloBudgetCalculator', SloBudgetCalculator)

    if (typeof window !== 'undefined') {
      injectVercelAnalytics({ framework: 'vitepress' })
    }

    if (typeof window !== 'undefined' && router) {
      const prevBefore = router.onBeforeRouteChange
      const prevAfter = router.onAfterRouteChanged

      router.onBeforeRouteChange = async (to) => {
        const navId = startRouteLoading(to)
        armRouteRecovery(router, to, navId)
        document.documentElement.classList.add('is-route-transitioning')
        if (typeof prevBefore === 'function') {
          return prevBefore(to)
        }
      }

      router.onAfterRouteChanged = async (to) => {
        clearSuccessfulRecovery()
        completeRouteLoading(to)
        window.requestAnimationFrame(() => {
          document.documentElement.classList.remove('is-route-transitioning')
          document.documentElement.classList.remove('route-entered')
          void document.documentElement.offsetWidth
          document.documentElement.classList.add('route-entered')
          prefetchAdjacentDocLinks()
        })
        if (typeof prevAfter === 'function') {
          return prevAfter(to)
        }
      }
    }
  },
}
