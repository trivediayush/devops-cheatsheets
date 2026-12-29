<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { SLO_TARGETS, SLO_WINDOWS, calculateSloBudget } from '../utils/slo.mjs'

const targetPercent = ref(99.9)
const windowDays = ref(30)
const serviceName = ref('checkout-api')
const snippetMode = ref('prometheus')
const copied = ref(false)
let copyTimer

const result = computed(() =>
  calculateSloBudget({
    targetPercent: targetPercent.value,
    windowDays: windowDays.value,
    serviceName: serviceName.value,
  })
)

const activeSnippet = computed(() =>
  snippetMode.value === 'sloth' ? result.value.slothYaml : result.value.prometheusYaml
)

async function copySnippet() {
  if (!activeSnippet.value || typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(activeSnippet.value)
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
  <div class="tool-calc" role="region" aria-label="Interactive SLO Burn-Rate Calculator">
    <div class="tool-calc__head">
      <div>
        <span class="tool-calc__eyebrow">Interactive Tool</span>
        <h3 class="tool-calc__title">SLO Error Budget &amp; Burn-Rate Calculator</h3>
      </div>
    </div>

    <div class="tool-calc__presets" role="group" aria-label="Common SLO targets">
      <button
        v-for="preset in SLO_TARGETS"
        :key="preset.value"
        type="button"
        class="tool-calc__preset"
        :class="{ 'is-active': Number(targetPercent) === preset.value }"
        :aria-pressed="Number(targetPercent) === preset.value"
        @click="targetPercent = preset.value"
      >
        {{ preset.label }}
      </button>
      <button
        v-for="win in SLO_WINDOWS"
        :key="win.days"
        type="button"
        class="tool-calc__preset"
        :class="{ 'is-active': Number(windowDays) === win.days }"
        :aria-pressed="Number(windowDays) === win.days"
        @click="windowDays = win.days"
      >
        {{ win.label }}
      </button>
    </div>

    <div class="tool-calc__grid cols-2">
      <div class="tool-calc__field">
        <label for="slo-target">SLO Target (%)</label>
        <input id="slo-target" v-model.number="targetPercent" type="number" step="0.01" min="0.1" max="99.9999">
      </div>
      <div class="tool-calc__field">
        <label for="slo-service">Service Label</label>
        <input id="slo-service" v-model="serviceName" type="text" autocomplete="off" spellcheck="false">
      </div>
    </div>

    <p v-if="result.error" class="tool-calc__err" role="alert">{{ result.error }}</p>
    <template v-else>
      <div class="tool-calc__grid cols-4">
        <div class="tool-calc__stat">
          <p class="tool-calc__stat-label">Allowed Downtime</p>
          <p class="tool-calc__stat-val tabular-nums">{{ result.allowedDowntimeFormatted }}</p>
        </div>
        <div class="tool-calc__stat">
          <p class="tool-calc__stat-label">Error Budget (%)</p>
          <p class="tool-calc__stat-val tabular-nums">{{ result.errorBudgetPct }}%</p>
        </div>
        <div class="tool-calc__stat">
          <p class="tool-calc__stat-label">Minutes / Hours</p>
          <p class="tool-calc__stat-val tabular-nums">{{ result.allowedDowntimeMinutes }}m</p>
        </div>
        <div class="tool-calc__stat">
          <p class="tool-calc__stat-label">Allowed Fails / 1M</p>
          <p class="tool-calc__stat-val tabular-nums">{{ result.failedRequestsPerMillion.toLocaleString() }}</p>
        </div>
      </div>

      <table class="tool-calc__table">
        <thead>
          <tr>
            <th>Severity</th>
            <th>Burn Rate</th>
            <th>Long / Short</th>
            <th>Budget Spent</th>
            <th>Error Ratio Threshold</th>
          </tr>
        </thead>
        <tbody class="tabular-nums">
          <tr v-for="row in result.burnRates" :key="row.burnRate">
            <td><strong>{{ row.severity }}</strong></td>
            <td>{{ row.burnRate }}x</td>
            <td>{{ row.longWindow }} / {{ row.shortWindow }}</td>
            <td>{{ row.budgetConsumedPct }}%</td>
            <td>{{ row.errorRatioPct }}%</td>
          </tr>
        </tbody>
      </table>

      <div class="tool-calc__yaml-wrap">
        <div class="tool-calc__yaml-bar">
          <div class="tool-calc__tabs" role="tablist" aria-label="Snippet format">
            <button
              type="button"
              role="tab"
              :aria-selected="snippetMode === 'prometheus'"
              :class="{ 'is-active': snippetMode === 'prometheus' }"
              @click="snippetMode = 'prometheus'"
            >
              Prometheus
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="snippetMode === 'sloth'"
              :class="{ 'is-active': snippetMode === 'sloth' }"
              @click="snippetMode = 'sloth'"
            >
              Sloth
            </button>
          </div>
          <button type="button" @click="copySnippet">{{ copied ? 'Copied!' : 'Copy YAML' }}</button>
        </div>
        <pre><code>{{ activeSnippet }}</code></pre>
      </div>
    </template>
  </div>
</template>
