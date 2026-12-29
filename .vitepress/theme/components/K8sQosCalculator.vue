<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { K8S_QOS_PRESETS, evaluateK8sQos } from '../utils/k8s-qos.mjs'

const name = ref('payments-api')
const cpuRequest = ref('500m')
const cpuLimit = ref('500m')
const memRequest = ref('512Mi')
const memLimit = ref('512Mi')
const copied = ref(false)
let copyTimer

const result = computed(() =>
  evaluateK8sQos({
    name: name.value,
    cpuRequest: cpuRequest.value,
    cpuLimit: cpuLimit.value,
    memRequest: memRequest.value,
    memLimit: memLimit.value,
  })
)

function applyPreset(preset) {
  name.value = preset.name
  cpuRequest.value = preset.cpuRequest
  cpuLimit.value = preset.cpuLimit
  memRequest.value = preset.memRequest
  memLimit.value = preset.memLimit
}

function isActivePreset(preset) {
  return (
    cpuRequest.value === preset.cpuRequest &&
    cpuLimit.value === preset.cpuLimit &&
    memRequest.value === preset.memRequest &&
    memLimit.value === preset.memLimit
  )
}

async function copyYaml() {
  if (!result.value.yaml || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(result.value.yaml)
    copied.value = true
    if (copyTimer) window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => { copied.value = false }, 1500)
  } catch {
    // Ignore restricted clipboard contexts.
  }
}

onBeforeUnmount(() => {
  if (copyTimer && typeof window !== 'undefined') window.clearTimeout(copyTimer)
})
</script>

<template>
  <div class="tool-calc" role="region" aria-label="Interactive Kubernetes QoS & Requests Checker">
    <div class="tool-calc__head">
      <div>
        <span class="tool-calc__eyebrow">Interactive Tool</span>
        <h3 class="tool-calc__title">Kubernetes QoS &amp; Requests Checker</h3>
      </div>
    </div>

    <div class="tool-calc__presets" role="group" aria-label="Pod resource presets">
      <button
        v-for="preset in K8S_QOS_PRESETS"
        :key="preset.label"
        type="button"
        class="tool-calc__preset"
        :class="{ 'is-active': isActivePreset(preset) }"
        :aria-pressed="isActivePreset(preset)"
        @click="applyPreset(preset)"
      >
        {{ preset.label }}
      </button>
    </div>

    <div class="tool-calc__grid cols-4">
      <div class="tool-calc__field">
        <label for="qos-cpu-req">CPU Request</label>
        <input id="qos-cpu-req" v-model="cpuRequest" type="text" placeholder="e.g. 250m" autocomplete="off" spellcheck="false">
      </div>
      <div class="tool-calc__field">
        <label for="qos-cpu-lim">CPU Limit (optional)</label>
        <input id="qos-cpu-lim" v-model="cpuLimit" type="text" placeholder="e.g. 500m" autocomplete="off" spellcheck="false">
      </div>
      <div class="tool-calc__field">
        <label for="qos-mem-req">Memory Request</label>
        <input id="qos-mem-req" v-model="memRequest" type="text" placeholder="e.g. 512Mi" autocomplete="off" spellcheck="false">
      </div>
      <div class="tool-calc__field">
        <label for="qos-mem-lim">Memory Limit</label>
        <input id="qos-mem-lim" v-model="memLimit" type="text" placeholder="e.g. 512Mi" autocomplete="off" spellcheck="false">
      </div>
    </div>

    <p v-if="result.error" class="tool-calc__err" role="alert">{{ result.error }}</p>
    <template v-else>
      <div class="tool-calc__summary" :class="`is-${result.accent}`">
        QoS Class: <strong>{{ result.qosClass }}</strong> — {{ result.evictionPriority }}
      </div>

      <div class="tool-calc__grid cols-2">
        <div class="tool-calc__stat">
          <p class="tool-calc__stat-label">OOM &amp; Eviction Risk: {{ result.oomRisk.level }}</p>
          <p style="margin:6px 0 0;font-size:0.83rem;line-height:1.5;color:var(--vp-c-text-2);">{{ result.oomRisk.detail }}</p>
        </div>
        <div class="tool-calc__stat">
          <p class="tool-calc__stat-label">CFS CPU Throttling Risk: {{ result.cpuRisk.level }}</p>
          <p style="margin:6px 0 0;font-size:0.83rem;line-height:1.5;color:var(--vp-c-text-2);">{{ result.cpuRisk.detail }}</p>
        </div>
      </div>

      <div class="tool-calc__yaml-wrap">
        <div class="tool-calc__yaml-bar">
          <span>YAML — Pod resources</span>
          <button type="button" @click="copyYaml">{{ copied ? 'Copied!' : 'Copy YAML' }}</button>
        </div>
        <pre><code>{{ result.yaml }}</code></pre>
      </div>
    </template>
  </div>
</template>
