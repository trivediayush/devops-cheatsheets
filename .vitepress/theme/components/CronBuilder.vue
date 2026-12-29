<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { CRON_PRESETS, evaluateCron } from '../utils/cron.mjs'

const minute = ref('*/5')
const hour = ref('*')
const dom = ref('*')
const month = ref('*')
const dow = ref('*')
const copied = ref(false)
let copyTimer

const expression = computed(() =>
  [minute.value, hour.value, dom.value, month.value, dow.value]
    .map((v) => String(v || '').trim() || '*')
    .join(' ')
)

const result = computed(() => evaluateCron(expression.value, { count: 5 }))

function applyPreset(expr) {
  const parts = expr.split(/\s+/)
  if (parts.length !== 5) return
  ;[minute.value, hour.value, dom.value, month.value, dow.value] = parts
}

async function copyExpression() {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return
  try {
    await navigator.clipboard.writeText(expression.value)
    copied.value = true
    if (copyTimer) window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => { copied.value = false }, 1500)
  } catch {
    // Clipboard access may be denied in restricted contexts.
  }
}

onBeforeUnmount(() => {
  if (copyTimer && typeof window !== 'undefined') window.clearTimeout(copyTimer)
})
</script>

<template>
  <div class="tool-calc" role="region" aria-label="Interactive Cron Expression Builder">
    <div class="tool-calc__head">
      <div>
        <span class="tool-calc__eyebrow">Interactive Tool</span>
        <h3 class="tool-calc__title">Cron Expression Builder</h3>
      </div>
      <button type="button" class="tool-calc__copy" @click="copyExpression">
        {{ copied ? 'Copied!' : `Copy "${expression}"` }}
      </button>
    </div>

    <div class="tool-calc__presets" role="group" aria-label="Common cron presets">
      <button
        v-for="preset in CRON_PRESETS"
        :key="preset.expr"
        type="button"
        class="tool-calc__preset"
        :class="{ 'is-active': expression === preset.expr }"
        :aria-pressed="expression === preset.expr"
        @click="applyPreset(preset.expr)"
      >
        {{ preset.label }}
      </button>
    </div>

    <div class="tool-calc__grid cols-5">
      <div class="tool-calc__field">
        <label for="cron-min">Minute (0–59)</label>
        <input id="cron-min" v-model="minute" type="text" autocomplete="off" spellcheck="false">
      </div>
      <div class="tool-calc__field">
        <label for="cron-hour">Hour (0–23)</label>
        <input id="cron-hour" v-model="hour" type="text" autocomplete="off" spellcheck="false">
      </div>
      <div class="tool-calc__field">
        <label for="cron-dom">Day (1–31)</label>
        <input id="cron-dom" v-model="dom" type="text" autocomplete="off" spellcheck="false">
      </div>
      <div class="tool-calc__field">
        <label for="cron-mon">Month (1–12)</label>
        <input id="cron-mon" v-model="month" type="text" autocomplete="off" spellcheck="false">
      </div>
      <div class="tool-calc__field">
        <label for="cron-dow">Weekday (0–7)</label>
        <input id="cron-dow" v-model="dow" type="text" autocomplete="off" spellcheck="false">
      </div>
    </div>

    <p v-if="result.error" class="tool-calc__err" role="alert">{{ result.error }}</p>
    <template v-else>
      <div class="tool-calc__summary is-emerald">{{ result.description }}</div>
      <p class="tool-calc__hint">Next 5 scheduled executions (UTC):</p>
      <ul class="tool-calc__runs">
        <li v-for="(run, idx) in result.nextRuns" :key="run.iso" class="tool-calc__run tabular-nums">
          <span>{{ idx + 1 }}. {{ run.label }}</span>
          <span>{{ run.weekday }}</span>
        </li>
      </ul>
    </template>
  </div>
</template>
