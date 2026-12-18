<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useData, useRouter, withBase } from 'vitepress'
import {
  DOODLE_BRANCHES,
  DOODLE_STATIONS,
  completeDelivery,
  createDoodleState,
  cycleBranch,
  dispatchCommit,
  getBranchMeta,
  inspectStation,
  triggerRevert,
} from '../utils/doodle.mjs'

const STORAGE_KEY = 'devops-atlas:doodle-shipped'
const { isDark } = useData()
const router = useRouter()

const stageRef = ref(null)
const mainPathRef = ref(null)
const featPathRef = ref(null)
const hotfixPathRef = ref(null)

const state = ref(createDoodleState(0))
const packets = ref([])
const burstActive = ref(false)
const bouncingStation = ref('')
const isVisible = ref(true)
const pointerOffset = ref({ x: 0, y: 0 })

let nextPacketId = 1
let rafId = 0
let lastFrameTime = 0
let bounceTimer = 0
let burstTimer = 0
let observer = null

const activeBranchMeta = computed(() => getBranchMeta(state.value.branch))
const activeBranchColor = computed(() =>
  isDark.value ? activeBranchMeta.value.darkColor : activeBranchMeta.value.color
)

const stationPositions = [
  { id: 'git', x: 76, y: 126, color: '#f43f5e', darkColor: '#fb7185' },
  { id: 'build', x: 196, y: 92, color: '#f97316', darkColor: '#fb923c' },
  { id: 'k8s', x: 320, y: 146, color: '#0ea5e9', darkColor: '#38bdf8' },
  { id: 'ship', x: 438, y: 102, color: '#10b981', darkColor: '#34d399' },
]

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

function getPathElement(branchId) {
  if (branchId === 'feat/git') return featPathRef.value
  if (branchId === 'hotfix') return hotfixPathRef.value
  return mainPathRef.value
}

function saveShippedCount(count) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, String(count))
  } catch {
    // Storage may be unavailable in private contexts.
  }
}

function pulseStation(stationId) {
  bouncingStation.value = stationId
  if (bounceTimer && typeof window !== 'undefined') window.clearTimeout(bounceTimer)
  if (typeof window !== 'undefined') {
    bounceTimer = window.setTimeout(() => {
      if (bouncingStation.value === stationId) bouncingStation.value = ''
    }, 360)
  }
}

function triggerBurst() {
  burstActive.value = true
  if (burstTimer && typeof window !== 'undefined') window.clearTimeout(burstTimer)
  if (typeof window !== 'undefined') {
    burstTimer = window.setTimeout(() => {
      burstActive.value = false
    }, 520)
  }
}

function ensureAnimationLoop() {
  if (rafId || typeof window === 'undefined' || !isVisible.value) return
  lastFrameTime = window.performance.now()
  rafId = window.requestAnimationFrame(stepPackets)
}

function stepPackets(now) {
  rafId = 0
  if (!isVisible.value) return
  const dt = Math.min(48, Math.max(8, now - lastFrameTime))
  lastFrameTime = now

  const remaining = []
  let deliveredCount = 0
  let crossedStation = ''

  for (const pkt of packets.value) {
    const duration = pkt.reverse ? 920 : 1280
    const nextProgress = pkt.progress + dt / duration
    if (nextProgress >= 1) {
      if (!pkt.reverse) deliveredCount += 1
      else crossedStation = 'git'
      continue
    }

    const t = pkt.reverse ? 1 - nextProgress : nextProgress
    const pathEl = getPathElement(pkt.branch)
    let x = 76
    let y = 126
    if (pathEl && typeof pathEl.getTotalLength === 'function') {
      const len = pathEl.getTotalLength()
      const pt = pathEl.getPointAtLength(Math.max(0, Math.min(len, len * t)))
      x = pt.x
      y = pt.y
    }

    if (!pkt.reverse) {
      if (pkt.stage < 1 && nextProgress > 0.3) {
        pkt.stage = 1
        crossedStation = 'build'
      } else if (pkt.stage < 2 && nextProgress > 0.64) {
        pkt.stage = 2
        crossedStation = 'k8s'
      }
    }

    remaining.push({
      ...pkt,
      progress: nextProgress,
      x,
      y,
    })
  }

  packets.value = remaining

  if (crossedStation) {
    pulseStation(crossedStation)
  }

  if (deliveredCount > 0) {
    for (let i = 0; i < deliveredCount; i += 1) {
      state.value = completeDelivery(state.value)
    }
    saveShippedCount(state.value.shippedCount)
    pulseStation('ship')
    triggerBurst()
  }

  if (packets.value.length > 0 && isVisible.value) {
    rafId = window.requestAnimationFrame(stepPackets)
  }
}

function handleCommit() {
  state.value = dispatchCommit(state.value)
  pulseStation('git')

  if (prefersReducedMotion()) {
    state.value = completeDelivery(state.value)
    saveShippedCount(state.value.shippedCount)
    pulseStation('ship')
    return
  }

  const branchColor = activeBranchColor.value
  const active = packets.value.slice(-3)
  packets.value = [
    ...active,
    {
      id: nextPacketId++,
      branch: state.value.branch,
      color: branchColor,
      progress: 0,
      reverse: false,
      stage: 0,
      x: 76,
      y: 126,
    },
  ]
  ensureAnimationLoop()
}

function handleRevert() {
  state.value = triggerRevert(state.value)
  pulseStation('k8s')

  if (prefersReducedMotion()) {
    pulseStation('git')
    return
  }

  const active = packets.value.slice(-3)
  packets.value = [
    ...active,
    {
      id: nextPacketId++,
      branch: state.value.branch,
      color: isDark.value ? '#fb7185' : '#e11d48',
      progress: 0,
      reverse: true,
      stage: 0,
      x: 320,
      y: 146,
    },
  ]
  ensureAnimationLoop()
}

function handleBranchSelect(branchId) {
  state.value = cycleBranch(state.value, branchId)
  pulseStation('git')
}

function handleStationClick(stationId) {
  state.value = inspectStation(state.value, stationId)
  pulseStation(stationId)
  if (stationId === 'git') {
    handleCommit()
  }
}

function openGitGuide() {
  router.go(withBase('/Version-Control/Git'))
}

function onPointerMove(e) {
  if (prefersReducedMotion() || !stageRef.value) return
  const rect = stageRef.value.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 6
  const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 6
  pointerOffset.value = { x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) }
}

function onPointerLeave() {
  pointerOffset.value = { x: 0, y: 0 }
}

function onVisibilityChange() {
  if (typeof document === 'undefined') return
  isVisible.value = document.visibilityState !== 'hidden'
  if (isVisible.value && packets.value.length > 0) {
    ensureAnimationLoop()
  } else if (!isVisible.value && rafId) {
    window.cancelAnimationFrame(rafId)
    rafId = 0
  }
}

onMounted(() => {
  if (typeof window === 'undefined') return
  try {
    const saved = Number(window.localStorage.getItem(STORAGE_KEY) || 0)
    if (Number.isFinite(saved) && saved > 0) {
      state.value = createDoodleState(saved)
    }
  } catch {
    // Ignore storage read errors.
  }

  if (typeof IntersectionObserver !== 'undefined' && stageRef.value) {
    observer = new IntersectionObserver(
      (entries) => {
        isVisible.value = entries[0]?.isIntersecting ?? true
        if (isVisible.value && packets.value.length > 0) {
          ensureAnimationLoop()
        } else if (!isVisible.value && rafId) {
          window.cancelAnimationFrame(rafId)
          rafId = 0
        }
      },
      { threshold: 0.1 }
    )
    observer.observe(stageRef.value)
  }

  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  if (observer) observer.disconnect()
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
  if (typeof window !== 'undefined') {
    if (rafId) window.cancelAnimationFrame(rafId)
    if (bounceTimer) window.clearTimeout(bounceTimer)
    if (burstTimer) window.clearTimeout(burstTimer)
  }
})
</script>

<template>
  <div
    ref="stageRef"
    class="hero-doodle"
    :class="{ 'is-reverting': state.mode === 'reverting' }"
    data-testid="hero-doodle"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <div class="hero-doodle__head">
      <div class="hero-doodle__branches" role="group" aria-label="Switch active Git branch">
        <button
          v-for="b in DOODLE_BRANCHES"
          :key="b.id"
          type="button"
          class="hero-doodle__branch-btn"
          :class="{ 'is-active': state.branch === b.id }"
          :aria-pressed="state.branch === b.id"
          @click="handleBranchSelect(b.id)"
        >
          {{ b.label }}
        </button>
      </div>
      <div class="hero-doodle__counter tabular-nums">
        <span>{{ state.lastHash }}</span>
        <span aria-hidden="true">·</span>
        <span>{{ state.shippedCount }} shipped</span>
      </div>
    </div>

    <div class="hero-doodle__canvas">
      <svg
        class="hero-doodle__svg"
        viewBox="0 0 512 232"
        fill="none"
        role="img"
        aria-label="Interactive DevOps pipeline doodle from Git commit to Kubernetes rollout"
      >
        <defs>
          <pattern id="doodle-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" stroke="currentColor" stroke-opacity="0.065" stroke-width="0.9" />
          </pattern>
          <linearGradient id="doodle-spectrum" x1="60" y1="116" x2="452" y2="116" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#f43f5e" />
            <stop offset="35%" stop-color="#f97316" />
            <stop offset="68%" stop-color="#0ea5e9" />
            <stop offset="100%" stop-color="#10b981" />
          </linearGradient>
        </defs>

        <rect width="512" height="232" rx="14" fill="url(#doodle-grid)" class="hero-doodle__grid-fill" />

        <!-- Subtle floating architectural shapes with pointer parallax -->
        <g :style="{ transform: `translate3d(${pointerOffset.x}px, ${pointerOffset.y}px, 0)` }" class="hero-doodle__parallax">
          <circle cx="136" cy="44" r="14" stroke="#f43f5e" stroke-opacity="0.18" stroke-width="1.5" stroke-dasharray="3 3" />
          <rect x="262" y="34" width="20" height="20" rx="5" stroke="#0ea5e9" stroke-opacity="0.2" stroke-width="1.5" transform="rotate(14 272 44)" />
          <path d="M402 184l10-16 10 16h-20Z" stroke="#10b981" stroke-opacity="0.22" stroke-width="1.5" stroke-linejoin="round" />
        </g>

        <!-- Branch Rails -->
        <path
          ref="mainPathRef"
          d="M 76 126 C 122 126, 148 92, 196 92 C 244 92, 272 146, 320 146 C 368 146, 394 102, 438 102"
          class="hero-doodle__rail"
          :class="{ 'is-active': state.branch === 'main' }"
          stroke="url(#doodle-spectrum)"
        />
        <path
          ref="featPathRef"
          d="M 76 126 C 108 176, 162 174, 196 92 C 236 168, 286 184, 320 146 C 362 96, 404 148, 438 102"
          class="hero-doodle__rail hero-doodle__rail--alt"
          :class="{ 'is-active': state.branch === 'feat/git' }"
          :stroke="isDark ? '#fb7185' : '#e11d48'"
        />
        <path
          ref="hotfixPathRef"
          d="M 76 126 C 118 52, 162 52, 196 92 C 242 60, 286 84, 320 146 C 366 132, 398 70, 438 102"
          class="hero-doodle__rail hero-doodle__rail--alt"
          :class="{ 'is-active': state.branch === 'hotfix' }"
          :stroke="isDark ? '#fb923c' : '#ea580c'"
        />

        <!-- Station 1: Git Branch & Commit Node -->
        <g
          class="hero-doodle__station"
          :class="{ 'is-bouncing': bouncingStation === 'git', 'is-selected': state.activeStation === 'git' }"
          transform="translate(76, 126)"
          role="button"
          tabindex="0"
          aria-label="Git commit node: create commit"
          @click="handleStationClick('git')"
          @keydown.enter.prevent="handleStationClick('git')"
          @keydown.space.prevent="handleStationClick('git')"
        >
          <circle r="28" class="hero-doodle__halo" stroke="#f43f5e" />
          <circle r="22" class="hero-doodle__node" stroke="#f43f5e" />
          <!-- Git fork icon -->
          <circle cx="-5" cy="-6" r="3" fill="#f43f5e" />
          <circle cx="-5" cy="7" r="3" fill="#f43f5e" />
          <circle cx="6" cy="1" r="3" fill="#f97316" />
          <path d="M-5 -3v7M-5 -3c0 3 4 4 8 4" stroke="#f43f5e" stroke-width="2" stroke-linecap="round" />
          <text y="40" text-anchor="middle" class="hero-doodle__label">git</text>
        </g>

        <!-- Station 2: Build / Container Gear -->
        <g
          class="hero-doodle__station"
          :class="{ 'is-bouncing': bouncingStation === 'build', 'is-selected': state.activeStation === 'build' }"
          transform="translate(196, 92)"
          role="button"
          tabindex="0"
          aria-label="Build container stage"
          @click="handleStationClick('build')"
          @keydown.enter.prevent="handleStationClick('build')"
          @keydown.space.prevent="handleStationClick('build')"
        >
          <circle r="28" class="hero-doodle__halo" stroke="#f97316" />
          <circle r="22" class="hero-doodle__node" stroke="#f97316" />
          <rect x="-8" y="-7" width="16" height="14" rx="3" stroke="#f97316" stroke-width="2" />
          <path d="M-4 -2h8M-4 2h5" stroke="#f97316" stroke-width="1.8" stroke-linecap="round" />
          <text y="40" text-anchor="middle" class="hero-doodle__label">build</text>
        </g>

        <!-- Station 3: Kubernetes 3-Pod Cluster -->
        <g
          class="hero-doodle__station"
          :class="{ 'is-bouncing': bouncingStation === 'k8s', 'is-selected': state.activeStation === 'k8s' }"
          transform="translate(320, 146)"
          role="button"
          tabindex="0"
          aria-label="Kubernetes pod cluster stage"
          @click="handleStationClick('k8s')"
          @keydown.enter.prevent="handleStationClick('k8s')"
          @keydown.space.prevent="handleStationClick('k8s')"
        >
          <circle r="28" class="hero-doodle__halo" stroke="#0ea5e9" />
          <circle r="22" class="hero-doodle__node" stroke="#0ea5e9" />
          <rect x="-9" y="-6" width="7" height="7" rx="2" fill="#0ea5e9" />
          <rect x="2" y="-6" width="7" height="7" rx="2" fill="#38bdf8" />
          <rect x="-3.5" y="3" width="7" height="7" rx="2" fill="#10b981" />
          <text y="40" text-anchor="middle" class="hero-doodle__label">k8s</text>
        </g>

        <!-- Station 4: Production Ship Beacon + Confetti Burst -->
        <g
          class="hero-doodle__station"
          :class="{ 'is-bouncing': bouncingStation === 'ship', 'is-selected': state.activeStation === 'ship' }"
          transform="translate(438, 102)"
          role="button"
          tabindex="0"
          aria-label="Production release stage"
          @click="handleStationClick('ship')"
          @keydown.enter.prevent="handleStationClick('ship')"
          @keydown.space.prevent="handleStationClick('ship')"
        >
          <circle r="28" class="hero-doodle__halo" stroke="#10b981" />
          <circle r="22" class="hero-doodle__node" stroke="#10b981" />
          <path d="M-5 1l3.5 3.5L6-4" stroke="#10b981" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
          <g v-if="burstActive" class="hero-doodle__burst">
            <line x1="0" y1="-32" x2="0" y2="-40" stroke="#10b981" stroke-width="2.2" stroke-linecap="round" />
            <line x1="24" y1="-22" x2="30" y2="-28" stroke="#0ea5e9" stroke-width="2.2" stroke-linecap="round" />
            <line x1="32" y1="0" x2="40" y2="0" stroke="#f97316" stroke-width="2.2" stroke-linecap="round" />
            <line x1="24" y1="22" x2="30" y2="28" stroke="#f43f5e" stroke-width="2.2" stroke-linecap="round" />
            <line x1="-24" y1="-22" x2="-30" y2="-28" stroke="#f43f5e" stroke-width="2.2" stroke-linecap="round" />
            <line x1="-32" y1="0" x2="-40" y2="0" stroke="#0ea5e9" stroke-width="2.2" stroke-linecap="round" />
          </g>
          <text y="40" text-anchor="middle" class="hero-doodle__label">ship</text>
        </g>

        <!-- Active Flying Commit / Rollback Capsules -->
        <g v-for="pkt in packets" :key="pkt.id" :transform="`translate(${pkt.x}, ${pkt.y})`">
          <circle r="11" :fill="pkt.color" fill-opacity="0.24" />
          <circle r="6" :fill="pkt.color" stroke="#ffffff" stroke-width="1.6" />
        </g>
      </svg>
    </div>

    <div class="hero-doodle__foot">
      <p class="hero-doodle__note" role="status" aria-live="polite">
        {{ state.note }}
      </p>
      <div class="hero-doodle__actions">
        <button
          type="button"
          class="hero-doodle__btn hero-doodle__btn--primary"
          @click="handleCommit"
        >
          Commit &amp; Ship
        </button>
        <button
          type="button"
          class="hero-doodle__btn"
          @click="handleRevert"
        >
          Revert
        </button>
        <button
          type="button"
          class="hero-doodle__btn hero-doodle__btn--link"
          @click="openGitGuide"
        >
          Git guide →
        </button>
      </div>
    </div>
  </div>
</template>
