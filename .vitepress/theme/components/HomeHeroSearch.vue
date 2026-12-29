<script setup>
import { ref } from 'vue'

const query = ref('')

const QUICK_CHIPS = [
  'kubectl',
  'systemd',
  'Cilium eBPF',
  'OOMKilled',
  'Terraform',
  'vLLM',
]

function openVitePressSearch(seedText = '') {
  if (typeof document === 'undefined') return
  const trigger =
    document.querySelector('.VPNavBarSearch .DocSearch-Button') ||
    document.querySelector('#local-search-button') ||
    document.querySelector('.VPNavBarSearch button')

  if (trigger) {
    trigger.click()
  } else {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))
  }

  const term = String(seedText || '').trim()
  if (!term) return

  const populate = (attempts = 0) => {
    const input =
      document.querySelector('#localsearch-input') ||
      document.querySelector('.VPLocalSearchBox input[type="search"], .VPLocalSearchBox .search-input')
    if (input) {
      input.value = term
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.focus()
      return
    }
    if (attempts < 10) {
      window.setTimeout(() => populate(attempts + 1), 35)
    }
  }
  window.setTimeout(() => populate(0), 40)
}

function submitSearch() {
  openVitePressSearch(query.value)
}

function pickChip(chip) {
  query.value = chip
  openVitePressSearch(chip)
}
</script>

<template>
  <div class="hero-search" role="search" aria-label="Search all DevOps cheatsheets">
    <form class="hero-search__bar" @submit.prevent="submitSearch">
      <svg class="hero-search__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm8 1.5-3.35-3.35"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      <label for="hero-inline-search" class="sr-only">Search commands, flags, errors, and tools</label>
      <input
        id="hero-inline-search"
        v-model="query"
        type="search"
        class="hero-search__input"
        placeholder="Search commands, flags, errors, or tools across 162 sheets…"
        autocomplete="off"
        spellcheck="false"
      >
      <button type="submit" class="hero-search__kbd" aria-label="Open full search dialog">
        Ctrl+K
      </button>
    </form>

    <div class="hero-search__chips" aria-label="Quick search suggestions">
      <span class="hero-search__chips-label">Try:</span>
      <button
        v-for="chip in QUICK_CHIPS"
        :key="chip"
        type="button"
        class="hero-search__chip"
        @click="pickChip(chip)"
      >
        {{ chip }}
      </button>
    </div>
  </div>
</template>
