<script setup>
import { defineAsyncComponent } from 'vue'
import DefaultTheme from 'vitepress/theme'
import BackToTop from './components/BackToTop.vue'
import ReadingProgress from './components/ReadingProgress.vue'

const HomeHeroSearch = defineAsyncComponent(() => import('./components/HomeHeroSearch.vue'))
const FeaturedToolsStrip = defineAsyncComponent(() => import('./components/FeaturedToolsStrip.vue'))
const HomeFilterBar = defineAsyncComponent(() => import('./components/HomeFilterBar.vue'))
const SidebarQuickFilter = defineAsyncComponent(() => import('./components/SidebarQuickFilter.vue'))
const TopicBrand = defineAsyncComponent(() => import('./components/TopicBrand.vue'))
const InPageFilter = defineAsyncComponent(() => import('./components/InPageFilter.vue'))
const CodeBlockEnhancer = defineAsyncComponent(() => import('./components/CodeBlockEnhancer.vue'))
const RelatedVisualLab = defineAsyncComponent(() => import('./components/RelatedVisualLab.vue'))
const AsideEcosystemCard = defineAsyncComponent(() => import('./components/AsideEcosystemCard.vue'))

const Layout = DefaultTheme.Layout
</script>

<template>
  <Layout>
    <template #layout-top>
      <ReadingProgress />
    </template>
    <template #home-hero-after>
      <HomeHeroSearch />
      <FeaturedToolsStrip />
    </template>
    <template #sidebar-nav-before>
      <SidebarQuickFilter />
    </template>
    <template #home-features-before>
      <HomeFilterBar />
    </template>
    <template #doc-before>
      <TopicBrand />
      <InPageFilter />
      <CodeBlockEnhancer />
    </template>
    <template #aside-outline-after>
      <AsideEcosystemCard />
    </template>
    <template #doc-after>
      <RelatedVisualLab />
    </template>
    <template #layout-bottom>
      <BackToTop />
    </template>
  </Layout>
</template>
