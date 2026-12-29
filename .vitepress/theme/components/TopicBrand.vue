<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, useRoute, useRouter, withBase } from 'vitepress'
import {
  findCategorySiblings,
  getAccentForTrack,
  getTrackForFolder,
  normalizeSidebarGroups,
} from '../utils/navigation-atlas.mjs'
import {
  buildAskAiLinks,
  buildCanonicalPageUrl,
  extractDocMarkdown,
} from '../utils/ai-markdown.mjs'
import PageBookmark from './PageBookmark.vue'

const { page, theme } = useData()
const route = useRoute()
const router = useRouter()

const menuOpen = ref(false)
const aiMenuOpen = ref(false)
const copiedForAi = ref(false)
const dropdownRef = ref(null)
const aiDropdownRef = ref(null)
const readingMinutes = ref(0)
const sectionCount = ref(0)
let copyAiTimer = null

const brands = {
  'AI-ML/AI-Fundamentals.md': { name: 'AI & Machine Learning', icon: 'ai' },
  'AI-ML/AIOps-and-MLOps.md': { name: 'AIOps & MLOps', icon: 'ai' },
  'AI-ML/FinOps.md': { name: 'FinOps', icon: 'finops' },
  'AI-ML/GenAI-and-Agents.md': { name: 'Generative AI', icon: 'genai' },
  'AI-ML/GPU-and-LLM-Infrastructure.md': { name: 'GPU & LLM Infrastructure', icon: 'gpu' },
  'AI-ML/Using-LLMs-for-DevOps.md': { name: 'LLMs for DevOps', icon: 'llm' },
  'ALM/Jira.md': { name: 'Jira', icon: 'jira' },
  'ALM/Tuleap.md': { name: 'Tuleap', icon: 'agile' },
  'CI-CD/CircleCI.md': { name: 'CircleCI', icon: 'circleci' },
  'CI-CD/Dagger-and-Modern-CI.md': { name: 'Dagger & Modern CI', icon: 'dagger' },
  'CI-CD/Deployment-Strategies.md': { name: 'CI/CD Deployment', icon: 'devops' },
  'CI-CD/GitHub-Actions.md': { name: 'GitHub Actions', icon: 'github-actions' },
  'CI-CD/GitLab-CI.md': { name: 'GitLab CI', icon: 'gitlab' },
  'CI-CD/Harness.md': { name: 'Harness', icon: 'harness' },
  'CI-CD/Jenkins.md': { name: 'Jenkins', icon: 'jenkins' },
  'CI-CD/JFrog.md': { name: 'JFrog Artifactory', icon: 'jfrog' },
  'CI-CD/Reusable-Pipelines-README.md': { name: 'Reusable Pipelines', icon: 'github-actions' },
  'Cloud/AWS.md': { name: 'Amazon Web Services', icon: 'aws' },
  'Cloud/Azure.md': { name: 'Microsoft Azure', icon: 'azure' },
  'Cloud/GCP.md': { name: 'Google Cloud', icon: 'gcp' },
  'Cloud/Kubernetes-on-AWS.md': { name: 'Amazon EKS', icon: 'kubernetes' },
  'Cloud/Terraform-on-AWS.md': { name: 'Terraform on AWS', icon: 'terraform' },
  'Cloud/VPC-Subnets-and-IPv4.md': { name: 'AWS VPC & Subnetting', icon: 'aws' },
  'Containerization/CRI-O.md': { name: 'CRI-O', icon: 'crio' },
  'Containerization/Container-Internals.md': { name: 'Docker & Containers', icon: 'docker' },
  'Containerization/Distroless-and-Base-Images.md': { name: 'Docker Images', icon: 'docker' },
  'Containerization/Docker-Architecture.md': { name: 'Docker', icon: 'docker' },
  'Containerization/Docker-Daily-Ops.md': { name: 'Docker', icon: 'docker' },
  'Containerization/Docker.md': { name: 'Docker', icon: 'docker' },
  'Containerization/Harbor.md': { name: 'Harbor Registry', icon: 'harbor' },
  'Containerization/Podman.md': { name: 'Podman', icon: 'podman' },
  'Databases/PostgreSQL.md': { name: 'PostgreSQL', icon: 'postgresql' },
  'Databases/Redis.md': { name: 'Redis & Valkey', icon: 'redis' },
  'Databases/MySQL-and-MariaDB.md': { name: 'MySQL & MariaDB', icon: 'mysql' },
  'Databases/MongoDB.md': { name: 'MongoDB', icon: 'mongodb' },
  'Databases/Supabase.md': { name: 'Supabase', icon: 'supabase' },
  'Databases/Firebase.md': { name: 'Firebase', icon: 'firebase' },
  'Databases/DynamoDB-and-Cloud-Databases.md': { name: 'DynamoDB & Cloud DBs', icon: 'dynamodb' },
  'Databases/Kafka-RabbitMQ-and-NATS.md': { name: 'Kafka, RabbitMQ & NATS', icon: 'database' },
  'DevSecOps/DAST.md': { name: 'OWASP DAST', icon: 'owasp' },
  'DevSecOps/DevSecOps.md': { name: 'DevSecOps', icon: 'devsecops' },
  'DevSecOps/IaC-Security.md': { name: 'Infrastructure Security', icon: 'kyverno' },
  'DevSecOps/OWASP-ZAP.md': { name: 'OWASP ZAP', icon: 'owasp' },
  'DevSecOps/SAST.md': { name: 'SAST', icon: 'sonarqube' },
  'DevSecOps/SCA.md': { name: 'Software Composition Analysis', icon: 'snyk' },
  'DevSecOps/Secrets-Scanning.md': { name: 'Secrets Scanning', icon: 'vault' },
  'DevSecOps/Sigstore.md': { name: 'Sigstore', icon: 'sigstore' },
  'DevSecOps/SLSA.md': { name: 'SLSA', icon: 'slsa' },
  'DevSecOps/Syft-and-Grype.md': { name: 'Anchore Syft & Grype', icon: 'syft' },
  'Edge-Scenarios/Air-Gapped-Deployments.md': { name: 'Air-Gapped Systems', icon: 'airgap' },
  'Edge-Scenarios/Cloud-and-Security-Edge-Cases.md': { name: 'Cloud & Security Edge Cases', icon: 'edge-scenarios' },
  'Edge-Scenarios/Kubernetes-Edge-Cases.md': { name: 'Kubernetes Edge Cases', icon: 'kubernetes' },
  'Edge-Scenarios/Production-Outage-Scenarios.md': { name: 'Production Outage Playbook', icon: 'edge-scenarios' },
  'Edge-Scenarios/Real-World-Scenarios.md': { name: 'Real-World Scenarios', icon: 'edge-scenarios' },
  'Fundamentals/Linux-Daily-Commands.md': { name: 'Linux', icon: 'linux' },
  'Fundamentals/Linux-Distributions.md': { name: 'Linux', icon: 'linux' },
  'Fundamentals/Linux-Internals.md': { name: 'Linux', icon: 'linux' },
  'Fundamentals/Modern-DevOps-Stack.md': { name: 'DevOps Stack', icon: 'platform' },
  'Fundamentals/Nano.md': { name: 'GNU Nano', icon: 'nano' },
  'Fundamentals/Networking-for-DevOps.md': { name: 'Networking', icon: 'cilium' },
  'Fundamentals/OpenSSL-TLS-and-PKI.md': { name: 'OpenSSL, TLS & PKI', icon: 'security' },
  'Fundamentals/Systemd-and-Journalctl.md': { name: 'systemd & journalctl', icon: 'linux' },
  'Fundamentals/Vim.md': { name: 'Vim', icon: 'vim' },
  'Hosting/Hosting-Platforms.md': { name: 'Web Hosting', icon: 'digitalocean' },
  'Hosting/Nginx.md': { name: 'NGINX', icon: 'nginx' },
  'Hosting/Web-Server-Errors.md': { name: 'HTTP & Web Servers', icon: 'nginx' },
  'Infrastructure-Management/Ansible.md': { name: 'Ansible', icon: 'ansible' },
  'Infrastructure-Management/Chef.md': { name: 'Chef', icon: 'chef' },
  'Infrastructure-Management/OpenTofu-and-Pulumi.md': { name: 'OpenTofu, Terragrunt & Pulumi', icon: 'opentofu' },
  'Infrastructure-Management/Packer.md': { name: 'Packer', icon: 'terraform' },
  'Infrastructure-Management/Puppet.md': { name: 'Puppet', icon: 'puppet' },
  'Infrastructure-Management/Terraform.md': { name: 'Terraform', icon: 'terraform' },
  'Interview-Prep/Fresher-0-to-1-Years.md': { name: 'DevOps Interview Prep', icon: 'interview' },
  'Interview-Prep/Junior-1-to-2-Years.md': { name: 'DevOps Interview Prep', icon: 'interview' },
  'Interview-Prep/Mid-3-to-4-Years.md': { name: 'DevOps Interview Prep', icon: 'interview' },
  'Interview-Prep/Platform-and-SRE-System-Design.md': { name: 'Platform & SRE System Design', icon: 'platform' },
  'Interview-Prep/Rapid-Fire-Revision.md': { name: 'DevOps Interview Prep', icon: 'interview' },
  'Interview-Prep/Senior-5-Plus-Years.md': { name: 'DevOps Interview Prep', icon: 'interview' },
  'Kubernetes/Gateway-API.md': { name: 'Kubernetes Gateway API', icon: 'kubernetes' },
  'Kubernetes/Helm.md': { name: 'Helm', icon: 'helm' },
  'Kubernetes/K3s.md': { name: 'K3s', icon: 'k3s' },
  'Kubernetes/Karpenter-and-Autoscaling.md': { name: 'Karpenter & KEDA', icon: 'karpenter' },
  'Kubernetes/Kubernetes-Daily-Commands.md': { name: 'Kubernetes', icon: 'kubernetes' },
  'Kubernetes/Kubernetes-Distributions.md': { name: 'Kubernetes', icon: 'kubernetes' },
  'Kubernetes/Kubernetes-Internals.md': { name: 'Kubernetes', icon: 'kubernetes' },
  'Kubernetes/Kubernetes-Policy-and-Security.md': { name: 'Kyverno, OPA & Falco', icon: 'kyverno' },
  'Kubernetes/Kubernetes-Production-Ops.md': { name: 'Kubernetes', icon: 'kubernetes' },
  'Kubernetes/Kubernetes.md': { name: 'Kubernetes', icon: 'kubernetes' },
  'Kubernetes/Kustomize.md': { name: 'Kustomize', icon: 'kustomize' },
  'Kubernetes/OpenShift.md': { name: 'Red Hat OpenShift', icon: 'openshift' },
  'Monitoring/CloudWatch.md': { name: 'Amazon CloudWatch', icon: 'cloudwatch' },
  'Monitoring/Datadog.md': { name: 'Datadog', icon: 'datadog' },
  'Monitoring/ELK-Stack.md': { name: 'Elastic Stack', icon: 'elastic' },
  'Monitoring/Elastic-Beats.md': { name: 'Elastic Beats', icon: 'beats' },
  'Monitoring/Elasticsearch.md': { name: 'Elasticsearch', icon: 'elastic' },
  'Monitoring/Grafana.md': { name: 'Grafana', icon: 'grafana' },
  'Monitoring/Kibana.md': { name: 'Kibana', icon: 'kibana' },
  'Monitoring/Logstash.md': { name: 'Logstash', icon: 'logstash' },
  'Monitoring/Nagios.md': { name: 'Nagios', icon: 'incident' },
  'Monitoring/PagerDuty.md': { name: 'PagerDuty', icon: 'pagerduty' },
  'Monitoring/Prometheus.md': { name: 'Prometheus', icon: 'prometheus' },
  'Networking/Cilium-and-eBPF.md': { name: 'Cilium, Hubble & eBPF', icon: 'cilium' },
  'Networking/Consul.md': { name: 'HashiCorp Consul', icon: 'consul' },
  'Networking/Envoy.md': { name: 'Envoy Proxy', icon: 'envoy' },
  'Networking/Istio.md': { name: 'Istio', icon: 'istio' },
  'Networking/Linkerd.md': { name: 'Linkerd', icon: 'linkerd' },
  'Observability/Grafana-LGTM-Stack.md': { name: 'Grafana LGTM+P Stack', icon: 'loki' },
  'Observability/Observability-Concepts.md': { name: 'Observability', icon: 'opentelemetry' },
  'Observability/OpenTelemetry.md': { name: 'OpenTelemetry', icon: 'opentelemetry' },
  'Platform-Engineering/ArgoCD-and-Flux.md': { name: 'Argo CD & Flux v2', icon: 'argo' },
  'Platform-Engineering/Backstage.md': { name: 'Backstage Portal', icon: 'backstage' },
  'Platform-Engineering/Crossplane.md': { name: 'Crossplane', icon: 'crossplane' },
  'Platform-Engineering/External-Secrets-and-Cert-Manager.md': { name: 'ESO & cert-manager', icon: 'cert-manager' },
  'Platform-Engineering/Platform-Engineering-and-IDP.md': { name: 'Internal Developer Platforms', icon: 'platform' },
  'Programming/Bash.md': { name: 'GNU Bash', icon: 'bash' },
  'Programming/Boto3.md': { name: 'Boto3 (AWS SDK)', icon: 'aws' },
  'Programming/DevOps-Python-Libraries.md': { name: 'DevOps Python Libraries', icon: 'python' },
  'Programming/FastAPI.md': { name: 'FastAPI', icon: 'python' },
  'Programming/Go.md': { name: 'Go', icon: 'go' },
  'Programming/Python.md': { name: 'Python', icon: 'python' },
  'Programming/YAML.md': { name: 'YAML (YML)', icon: 'yaml' },
  'Security/AquaSec.md': { name: 'Aqua Security', icon: 'aquasec' },
  'Security/HashiCorp-Vault.md': { name: 'HashiCorp Vault', icon: 'vault' },
  'Security/IAM-and-Identity.md': { name: 'Identity & Access Management', icon: 'security' },
  'Security/Snyk.md': { name: 'Snyk', icon: 'snyk' },
  'Security/SonarQube.md': { name: 'SonarQube', icon: 'sonarqube' },
  'Security/Trivy.md': { name: 'Trivy', icon: 'trivy' },
  'Security/Zero-Trust-and-Workload-Identity.md': { name: 'Zero-Trust & SPIFFE', icon: 'spiffe' },
  'SRE/Capacity-Planning-and-Load-Testing.md': { name: 'Capacity Planning & k6', icon: 'k6' },
  'SRE/Chaos-Engineering-and-Resilience.md': { name: 'Chaos Engineering', icon: 'chaos' },
  'SRE/Disaster-Recovery-and-Backup.md': { name: 'Disaster Recovery', icon: 'velero' },
  'SRE/Incident-Management-and-Postmortems.md': { name: 'Incident Management', icon: 'pagerduty' },
  'SRE/SLIs-SLOs-and-Error-Budgets.md': { name: 'SLIs, SLOs & Error Budgets', icon: 'sre' },
  'Version-Control/Git.md': { name: 'Git', icon: 'git' },
  'Version-Control/Bitbucket.md': { name: 'Bitbucket', icon: 'bitbucket' },
  'Version-Control/Gerrit.md': { name: 'Gerrit', icon: 'gerrit' },
  'Version-Control/GitHub.md': { name: 'GitHub', icon: 'github' },
  'Version-Control/GitLab.md': { name: 'GitLab', icon: 'gitlab' },
  'Version-Control/GitOps.md': { name: 'GitOps', icon: 'argo' },
  'AI-ML/Gateway-API-Inference-Extension-and-llm-d.md': { name: 'Gateway API Inference & llm-d', icon: 'gpu' },
  'AI-ML/SGLang-and-Disaggregated-Inference.md': { name: 'SGLang & Disaggregated Inference', icon: 'gpu' },
  'AI-ML/Kueue-DRA-and-GPU-Gang-Scheduling.md': { name: 'Kueue, DRA & GPU Scheduling', icon: 'gpu' },
  'AI-ML/KubeRay-and-SkyPilot.md': { name: 'KubeRay & SkyPilot', icon: 'ai' },
  'AI-ML/MCP-A2A-and-Agent-Sandboxing.md': { name: 'MCP Gateways, A2A & Sandboxing', icon: 'genai' },
  'AI-ML/LLM-Observability-OTel-GenAI-and-Evals.md': { name: 'LLM Observability & Evals', icon: 'opentelemetry' },
  'AI-ML/AI-FinOps-OpenCost-and-FOCUS.md': { name: 'AI FinOps, OpenCost & FOCUS', icon: 'finops' },
  'SRE/AIOps-HolmesGPT-K8sGPT-and-Keep.md': { name: 'Autonomous AIOps', icon: 'sre' },
  'SRE/OpenSLO-Sloth-and-Multi-Window-Burn-Rates.md': { name: 'OpenSLO & Sloth', icon: 'sre' },
  'Observability/eBPF-Profiling-Beyla-and-Tetragon.md': { name: 'eBPF Profiling, Beyla & Tetragon', icon: 'cilium' },
  'Observability/ClickHouse-VictoriaMetrics-and-HyperDX.md': { name: 'ClickHouse & VictoriaMetrics', icon: 'opentelemetry' },
  'Platform-Engineering/kro-and-Kratix.md': { name: 'kro & Kratix Platform APIs', icon: 'platform' },
  'Platform-Engineering/vCluster-and-Ephemeral-Environments.md': { name: 'vCluster & Ephemeral K8s', icon: 'platform' },
  'Kubernetes/Talos-Linux-and-Immutable-K8s.md': { name: 'Talos Linux', icon: 'kubernetes' },
  'Kubernetes/CloudNativePG-Postgres-on-K8s.md': { name: 'CloudNativePG', icon: 'kubernetes' },
  'Containerization/SpinKube-wasmCloud-and-WASI.md': { name: 'SpinKube & wasmCloud', icon: 'docker' },
  'CI-CD/Nix-Flakes-Devbox-and-Hermetic-CI.md': { name: 'Nix Flakes & Devbox', icon: 'dagger' },
  'Security/SPIFFE-SPIRE-and-OpenBao.md': { name: 'SPIFFE/SPIRE & OpenBao', icon: 'spiffe' },
  'Cloud/AWS-EKS-Auto-Mode-and-Cloud-Control-Planes.md': { name: 'EKS Auto Mode & Cloud K8s', icon: 'aws' },
  'Infrastructure-Management/Terramate-Spacelift-and-IaC-Orchestration.md': { name: 'Terramate & Spacelift', icon: 'opentofu' },
  'DevSecOps/Supply-Chain-VEX-GUAC-and-AI-SBOMs.md': { name: 'OpenVEX, GUAC & AI-BOMs', icon: 'sigstore' },
  'Networking/Envoy-AI-Gateway-and-kgateway.md': { name: 'Envoy AI Gateway & kgateway', icon: 'envoy' },
}

const categoryDefaults = {
  'AI-ML': { name: 'AI & Machine Learning', icon: 'ai' },
  ALM: { name: 'Application Lifecycle Management', icon: 'agile' },
  'CI-CD': { name: 'CI/CD Automation', icon: 'github-actions' },
  Cloud: { name: 'Cloud Computing', icon: 'aws' },
  Containerization: { name: 'Containers', icon: 'docker' },
  Databases: { name: 'Databases', icon: 'database' },
  DevSecOps: { name: 'DevSecOps', icon: 'devsecops' },
  'Edge-Scenarios': { name: 'Edge Scenarios', icon: 'edge-scenarios' },
  Fundamentals: { name: 'Linux & Systems', icon: 'linux' },
  Hosting: { name: 'Web Hosting', icon: 'nginx' },
  'Infrastructure-Management': { name: 'Infrastructure as Code', icon: 'terraform' },
  'Interview-Prep': { name: 'DevOps Interview Prep', icon: 'interview' },
  Kubernetes: { name: 'Kubernetes', icon: 'kubernetes' },
  Monitoring: { name: 'Monitoring', icon: 'prometheus' },
  Networking: { name: 'Networking & Service Mesh', icon: 'istio' },
  Observability: { name: 'Observability', icon: 'opentelemetry' },
  'Platform-Engineering': { name: 'Platform Engineering', icon: 'platform' },
  Programming: { name: 'Programming', icon: 'bash' },
  Security: { name: 'Security', icon: 'security' },
  SRE: { name: 'SRE & Reliability', icon: 'sre' },
  'Version-Control': { name: 'Version Control', icon: 'git' },
}

const rasters = new Set(['ai', 'genai', 'llm', 'devops', 'devsecops'])

const folder = computed(() => (page.value.relativePath || '').split('/')[0] || '')

const accent = computed(() => getAccentForTrack(getTrackForFolder(folder.value)))

const brand = computed(() => {
  const relativePath = page.value.relativePath || ''
  return brands[relativePath] || categoryDefaults[folder.value] || null
})

const categoryLabel = computed(() => categoryDefaults[folder.value]?.name || '')

const logoUrl = computed(() =>
  brand.value?.icon
    ? withBase(`/icons/${brand.value.icon}.${rasters.has(brand.value.icon) ? 'png' : 'svg'}`)
    : ''
)

const normalizedGroups = computed(() => normalizeSidebarGroups(theme.value?.sidebar))

const siblingInfo = computed(() => findCategorySiblings(normalizedGroups.value, route.path))

const canonicalPageUrl = computed(() => buildCanonicalPageUrl(route.path))

const askAiLinks = computed(() =>
  buildAskAiLinks({
    title: page.value.title || brand.value?.name || 'DevOps Cheatsheet',
    pageUrl: canonicalPageUrl.value,
  })
)

function measureDoc() {
  if (typeof document === 'undefined') return
  const docEl = document.querySelector('.vp-doc')
  if (!docEl) return
  const words = (docEl.textContent || '').trim().split(/\s+/).filter(Boolean).length
  readingMinutes.value = Math.max(1, Math.round(words / 220))
  sectionCount.value = docEl.querySelectorAll('h2').length
}

async function copyForAi() {
  if (typeof document === 'undefined' || typeof navigator === 'undefined' || !navigator.clipboard) return
  const docEl = document.querySelector('.vp-doc')
  const markdown = extractDocMarkdown(docEl, {
    title: page.value.title || brand.value?.name || 'DevOps Cheatsheet',
    category: categoryLabel.value || folder.value,
    url: canonicalPageUrl.value,
  })
  try {
    await navigator.clipboard.writeText(markdown)
    copiedForAi.value = true
    if (copyAiTimer) window.clearTimeout(copyAiTimer)
    copyAiTimer = window.setTimeout(() => {
      copiedForAi.value = false
    }, 2000)
  } catch {
    // Ignore clipboard restrictions inside sandboxed iframes.
  }
}

function goHome() {
  menuOpen.value = false
  router.go(withBase('/'))
}

function selectSibling(link) {
  menuOpen.value = false
  router.go(withBase(link))
}

function onDocumentClick(e) {
  if (menuOpen.value && dropdownRef.value && !dropdownRef.value.contains(e.target)) {
    menuOpen.value = false
  }
  if (aiMenuOpen.value && aiDropdownRef.value && !aiDropdownRef.value.contains(e.target)) {
    aiMenuOpen.value = false
  }
}

function onKeydown(e) {
  if (e.key === 'Escape') {
    menuOpen.value = false
    aiMenuOpen.value = false
  }
}

watch(
  () => route.path,
  () => {
    menuOpen.value = false
    aiMenuOpen.value = false
    copiedForAi.value = false
    nextTick(measureDoc)
  }
)

onMounted(() => {
  nextTick(measureDoc)
  document.addEventListener('click', onDocumentClick)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  if (copyAiTimer && typeof window !== 'undefined') window.clearTimeout(copyAiTimer)
  if (typeof document !== 'undefined') {
    document.removeEventListener('click', onDocumentClick)
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onKeydown)
  }
})
</script>

<template>
  <header v-if="brand" class="doc-header-card" :data-accent="accent">
    <div class="doc-header-card__top">
      <nav class="topic-brand" :aria-label="`${brand.name} breadcrumb`">
        <img
          v-if="logoUrl"
          :key="logoUrl"
          class="topic-brand__logo"
          :src="logoUrl"
          alt=""
          width="24"
          height="24"
          decoding="async"
        >

        <div class="topic-brand__meta">
          <a :href="withBase('/')" class="topic-brand__crumb" @click.prevent="goHome">
            Home
          </a>
          <span class="topic-brand__sep" aria-hidden="true">/</span>

          <div v-if="siblingInfo && siblingInfo.siblings.length > 1" ref="dropdownRef" class="topic-switcher">
            <button
              type="button"
              class="topic-switcher__btn"
              :aria-expanded="menuOpen"
              aria-haspopup="menu"
              @click.stop="menuOpen = !menuOpen"
            >
              <span>{{ siblingInfo.group.label }}</span>
              <svg
                class="topic-switcher__chev"
                :class="{ 'is-open': menuOpen }"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 6l4 4 4-4"
                  stroke="currentColor"
                  stroke-width="1.6"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>

            <Transition name="switcher-pop">
              <div v-if="menuOpen" class="topic-switcher__menu" role="menu">
                <button
                  v-for="(item, idx) in siblingInfo.siblings"
                  :key="item.link"
                  type="button"
                  role="menuitem"
                  class="topic-switcher__item"
                  :class="{ 'is-active': idx === siblingInfo.activeIndex }"
                  @click="selectSibling(item.link)"
                >
                  <span class="topic-switcher__idx tabular-nums">{{ String(idx + 1).padStart(2, '0') }}</span>
                  <span class="topic-switcher__text">{{ item.text }}</span>
                </button>
              </div>
            </Transition>
          </div>

          <span v-else-if="categoryLabel" class="topic-brand__cat">{{ categoryLabel }}</span>

          <template v-if="categoryLabel !== brand.name">
            <span class="topic-brand__sep" aria-hidden="true">/</span>
            <span class="topic-brand__name">{{ brand.name }}</span>
          </template>
        </div>
      </nav>

      <div v-if="readingMinutes > 0" class="topic-brand__stats">
        <span class="tabular-nums">{{ readingMinutes }} min read</span>
        <template v-if="sectionCount > 0">
          <span aria-hidden="true">·</span>
          <span class="tabular-nums">{{ sectionCount }} sections</span>
        </template>
      </div>
    </div>

    <div class="doc-header-card__actions" role="toolbar" aria-label="Cheatsheet AI and bookmark actions">
      <button
        type="button"
        class="ai-action-btn"
        :class="{ 'is-copied': copiedForAi }"
        @click="copyForAi"
      >
        <svg v-if="!copiedForAi" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="7" y="7" width="9" height="9" rx="1.8" stroke="currentColor" stroke-width="1.6" />
          <path d="M13 7V5.8A1.8 1.8 0 0 0 11.2 4H5.8A1.8 1.8 0 0 0 4 5.8v5.4A1.8 1.8 0 0 0 5.8 13H7" stroke="currentColor" stroke-width="1.6" />
        </svg>
        <svg v-else viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="m4.5 10.5 3.5 3.5 7.5-8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <span>{{ copiedForAi ? 'Copied for AI ✓' : 'Copy for AI' }}</span>
      </button>

      <div ref="aiDropdownRef" class="ai-dropdown">
        <button
          type="button"
          class="ai-action-btn ai-dropdown__trigger"
          :aria-expanded="aiMenuOpen"
          aria-haspopup="menu"
          @click.stop="aiMenuOpen = !aiMenuOpen"
        >
          <span>Ask AI</span>
          <svg
            class="ai-dropdown__chev"
            :class="{ 'is-open': aiMenuOpen }"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>

        <div v-if="aiMenuOpen" class="ai-dropdown__menu" role="menu">
          <a
            v-for="item in askAiLinks"
            :key="item.id"
            :href="item.href"
            :target="item.external ? '_blank' : undefined"
            :rel="item.external ? 'noopener noreferrer' : undefined"
            role="menuitem"
            class="ai-dropdown__item"
            @click="aiMenuOpen = false"
          >
            <span>{{ item.label }}</span>
            <span v-if="item.external" class="ai-dropdown__ext" aria-hidden="true">↗</span>
          </a>
        </div>
      </div>

      <PageBookmark />
    </div>
  </header>
</template>
