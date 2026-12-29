<script setup>
import { withBase } from 'vitepress'

const TOOLS = [
  {
    name: 'IPv4 Subnet Calculator',
    desc: 'CIDR math, usable hosts & AWS reserved IPs',
    href: '/Cloud/VPC-Subnets-and-IPv4',
  },
  {
    name: 'Cron Expression Builder',
    desc: '5-field editor, plain English & next 5 UTC runs',
    href: '/Fundamentals/Cron',
  },
  {
    name: 'K8s QoS & Requests Checker',
    desc: 'QoS class, OOM eviction, CFS throttling & YAML',
    href: '/Kubernetes/Kubernetes-Production-Ops',
  },
  {
    name: 'SLO Burn-Rate Calculator',
    desc: 'Error budget downtime, Prometheus & Sloth alerts',
    href: '/SRE/SLIs-SLOs-and-Error-Budgets',
  },
]

const DIAGRAMS = [
  {
    name: 'CoreDNS Conntrack Cascade',
    desc: 'ndots:5 DNS amplification & table exhaustion',
    href: '/Edge-Scenarios/Production-Outage-Scenarios',
  },
  {
    name: 'Graceful Shutdown Race',
    desc: 'Rolling update 502s vs preStop drain hook',
    href: '/Edge-Scenarios/Kubernetes-Edge-Cases',
  },
  {
    name: 'Retry Storm Cascade',
    desc: 'Amplification loop vs circuit breaker & budget',
    href: '/Edge-Scenarios/Production-Outage-Scenarios',
  },
  {
    name: 'Edge Triage Tree',
    desc: 'First-10-minutes production outage flowchart',
    href: '/Edge-Scenarios/Production-Outage-Scenarios',
  },
]
</script>

<template>
  <section class="featured-strip" aria-label="Interactive calculators and war-room outage diagrams">
    <div class="featured-strip__grid">
      <div class="featured-panel is-tools">
        <p class="featured-panel__eyebrow">Browser-Only · Zero Backend</p>
        <h2 class="featured-panel__title">4 Interactive Calculators</h2>
        <div class="featured-panel__list">
          <a
            v-for="tool in TOOLS"
            :key="tool.name"
            :href="withBase(tool.href)"
            class="featured-link"
          >
            <span class="featured-link__name">{{ tool.name }}</span>
            <span class="featured-link__desc">{{ tool.desc }}</span>
          </a>
        </div>
      </div>

      <div class="featured-panel is-diagrams">
        <p class="featured-panel__eyebrow">Custom SVG Architecture Maps</p>
        <h2 class="featured-panel__title">4 War-Room Outage Diagrams</h2>
        <div class="featured-panel__list">
          <a
            v-for="diagram in DIAGRAMS"
            :key="diagram.name"
            :href="withBase(diagram.href)"
            class="featured-link"
          >
            <span class="featured-link__name">{{ diagram.name }}</span>
            <span class="featured-link__desc">{{ diagram.desc }}</span>
          </a>
        </div>
      </div>
    </div>
  </section>
</template>
