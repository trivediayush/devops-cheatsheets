<script setup>
import { computed } from 'vue'
import { useData } from 'vitepress'

const { page } = useData()

const VISUAL_LABS = {
  Fundamentals: {
    eyebrow: 'Visual Interactive Companion',
    title: 'Practice Linux, networking & kernel mechanics visually',
    desc: 'Step through interactive architecture diagrams and hands-on failure scenarios in Built to Orchestrate.',
    href: 'https://built-to-orchestrate.vercel.app/',
    cta: 'Open Visual Course ↗',
  },
  Networking: {
    eyebrow: 'Visual Interactive Companion',
    title: 'Trace packet flow, DNS cascades & service mesh routing',
    desc: 'Explore interactive packet-path simulators and Envoy/Cilium traffic lessons in Built to Orchestrate.',
    href: 'https://built-to-orchestrate.vercel.app/',
    cta: 'Open Visual Course ↗',
  },
  Containerization: {
    eyebrow: 'Visual Interactive Companion',
    title: 'See namespaces, cgroups & image layers come alive',
    desc: 'Inspect container internals visually and build production Dockerfiles step by step.',
    href: 'https://built-to-orchestrate.vercel.app/',
    cta: 'Open Visual Course ↗',
  },
  Kubernetes: {
    eyebrow: 'Visual Interactive Companion',
    title: 'Master Kubernetes scheduling, probes & rolling updates',
    desc: 'Walk through interactive control-plane, kube-scheduler, and graceful-shutdown simulations.',
    href: 'https://built-to-orchestrate.vercel.app/',
    cta: 'Open Visual Course ↗',
  },
  SRE: {
    eyebrow: 'Visual Interactive Companion',
    title: 'Simulate SLO burn rates, retries & incident response',
    desc: 'Test backpressure, circuit breakers, and error-budget pacing inside the visual lab.',
    href: 'https://built-to-orchestrate.vercel.app/',
    cta: 'Open Visual Course ↗',
  },
  Security: {
    eyebrow: 'Visual Interactive Companion',
    title: 'Explore Zero-Trust, mTLS & workload identity visually',
    desc: 'See how SPIFFE/SPIRE, OIDC, and supply-chain verification protect production clusters.',
    href: 'https://built-to-orchestrate.vercel.app/',
    cta: 'Open Visual Course ↗',
  },
}

const lab = computed(() => {
  const folder = (page.value.relativePath || '').split('/')[0] || ''
  return VISUAL_LABS[folder] || null
})
</script>

<template>
  <aside v-if="lab" class="visual-lab-banner" aria-label="Related visual interactive lesson">
    <div>
      <p class="visual-lab-banner__eyebrow">{{ lab.eyebrow }}</p>
      <h3 class="visual-lab-banner__title">{{ lab.title }}</h3>
      <p class="visual-lab-banner__desc">{{ lab.desc }}</p>
    </div>
    <a :href="lab.href" target="_blank" rel="noopener noreferrer" class="visual-lab-banner__cta">
      {{ lab.cta }}
    </a>
  </aside>
</template>
