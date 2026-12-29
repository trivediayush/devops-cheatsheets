<script setup>
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute } from 'vitepress'
import { getCodeLangMeta } from '../utils/in-page-filter.mjs'

const route = useRoute()

function enhanceCodeBlocks() {
  if (typeof document === 'undefined') return
  const blocks = document.querySelectorAll('.vp-doc div[class*="language-"]')

  blocks.forEach((block) => {
    if (block.dataset.studioEnhanced === '1') return
    block.dataset.studioEnhanced = '1'

    const langMatch = (block.className || '').match(/language-([a-z0-9_+-]+)/i)
    const spanLang = block.querySelector(':scope > span.lang')
    const rawLang = spanLang?.textContent?.trim() || langMatch?.[1] || 'text'
    const meta = getCodeLangMeta(rawLang)

    block.dataset.langDot = meta.dot
    if (spanLang) {
      spanLang.dataset.langDot = meta.dot
      if (!spanLang.querySelector('.code-lang-dot')) {
        const dot = document.createElement('span')
        dot.className = `code-lang-dot is-${meta.dot}`
        dot.setAttribute('aria-hidden', 'true')
        spanLang.prepend(dot)
      }
    }

    const copyBtn = block.querySelector(':scope > button.copy')
    if (copyBtn && !block.querySelector(':scope > button.code-wrap-btn')) {
      const wrapBtn = document.createElement('button')
      wrapBtn.type = 'button'
      wrapBtn.className = 'code-wrap-btn'
      wrapBtn.textContent = 'Wrap'
      wrapBtn.setAttribute('aria-pressed', 'false')
      wrapBtn.setAttribute('aria-label', 'Toggle line wrapping for this code block')
      wrapBtn.addEventListener('click', () => {
        const wrapped = block.classList.toggle('is-wrapped')
        wrapBtn.setAttribute('aria-pressed', wrapped ? 'true' : 'false')
        wrapBtn.textContent = wrapped ? 'Wrapped' : 'Wrap'
      })
      block.insertBefore(wrapBtn, copyBtn)
    }
  })
}

let timer = null

function scheduleEnhance() {
  if (typeof window === 'undefined') return
  if (timer) window.clearTimeout(timer)
  nextTick(() => {
    enhanceCodeBlocks()
    timer = window.setTimeout(enhanceCodeBlocks, 120)
  })
}

watch(() => route.path, scheduleEnhance)

onMounted(scheduleEnhance)

onBeforeUnmount(() => {
  if (timer && typeof window !== 'undefined') window.clearTimeout(timer)
})
</script>

<template>
  <span class="sr-only" aria-hidden="true" />
</template>
