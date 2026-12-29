export const K8S_QOS_PRESETS = [
  {
    label: 'Guaranteed API',
    name: 'payments-api',
    cpuRequest: '500m',
    cpuLimit: '500m',
    memRequest: '512Mi',
    memLimit: '512Mi',
  },
  {
    label: 'Burstable (No CPU Limit)',
    name: 'checkout-web',
    cpuRequest: '250m',
    cpuLimit: '',
    memRequest: '512Mi',
    memLimit: '512Mi',
  },
  {
    label: 'Burstable Worker',
    name: 'image-worker',
    cpuRequest: '200m',
    cpuLimit: '1000m',
    memRequest: '256Mi',
    memLimit: '1Gi',
  },
  {
    label: 'BestEffort (Risky)',
    name: 'legacy-cron',
    cpuRequest: '',
    cpuLimit: '',
    memRequest: '',
    memLimit: '',
  },
]

export function parseCpuMillicores(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return { empty: true, value: null }
  const mMatch = text.match(/^(\d+(?:\.\d+)?)m$/i)
  if (mMatch) {
    const val = Number.parseFloat(mMatch[1])
    if (val <= 0) return { error: 'CPU value must be greater than 0.' }
    return { empty: false, value: Math.round(val), formatted: `${Math.round(val)}m` }
  }
  const coreMatch = text.match(/^(\d+(?:\.\d+)?)$/)
  if (coreMatch) {
    const val = Number.parseFloat(coreMatch[1]) * 1000
    if (val <= 0) return { error: 'CPU value must be greater than 0.' }
    return { empty: false, value: Math.round(val), formatted: text }
  }
  return { error: `Invalid CPU quantity "${text}" (use e.g. 250m, 500m, 1, 2.5).` }
}

const MEM_MULTIPLIERS_MIB = {
  '': 1 / (1024 * 1024),
  B: 1 / (1024 * 1024),
  KI: 1 / 1024,
  MI: 1,
  GI: 1024,
  TI: 1024 * 1024,
  K: 1000 / (1024 * 1024),
  M: (1000 * 1000) / (1024 * 1024),
  G: (1000 * 1000 * 1000) / (1024 * 1024),
  T: (1000 * 1000 * 1000 * 1000) / (1024 * 1024),
}

export function parseMemoryMiB(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return { empty: true, value: null }
  const match = text.match(/^(\d+(?:\.\d+)?)(Ki|Mi|Gi|Ti|K|M|G|T|B)?$/i)
  if (!match) {
    return { error: `Invalid memory quantity "${text}" (use e.g. 256Mi, 1Gi, 512M).` }
  }
  const num = Number.parseFloat(match[1])
  if (num <= 0) return { error: 'Memory value must be greater than 0.' }
  const unitKey = (match[2] || '').toUpperCase()
  const mult = MEM_MULTIPLIERS_MIB[unitKey]
  if (mult === undefined) {
    return { error: `Unsupported memory unit "${match[2]}".` }
  }
  return { empty: false, value: num * mult, formatted: text }
}

function buildResourcesYaml({ name = 'app', cpuRequest, cpuLimit, memRequest, memLimit }) {
  const containerName = String(name || 'app').trim() || 'app'
  const hasReq = Boolean(cpuRequest || memRequest)
  const hasLim = Boolean(cpuLimit || memLimit)
  const lines = [
    `containers:`,
    `  - name: ${containerName}`,
    `    image: ghcr.io/org/${containerName}:v1.0.0`,
  ]
  if (!hasReq && !hasLim) {
    lines.push('    resources: {} # BestEffort — set requests/limits for production')
    return lines.join('\n')
  }
  lines.push('    resources:')
  if (hasReq) {
    lines.push('      requests:')
    if (cpuRequest) lines.push(`        cpu: "${cpuRequest}"`)
    if (memRequest) lines.push(`        memory: "${memRequest}"`)
  }
  if (hasLim) {
    lines.push('      limits:')
    if (cpuLimit) lines.push(`        cpu: "${cpuLimit}"`)
    if (memLimit) lines.push(`        memory: "${memLimit}"`)
  }
  return lines.join('\n')
}

export function evaluateK8sQos({
  name = 'app',
  cpuRequest = '',
  cpuLimit = '',
  memRequest = '',
  memLimit = '',
} = {}) {
  const cpuReq = parseCpuMillicores(cpuRequest)
  const cpuLim = parseCpuMillicores(cpuLimit)
  const memReq = parseMemoryMiB(memRequest)
  const memLim = parseMemoryMiB(memLimit)

  const firstError = cpuReq.error || cpuLim.error || memReq.error || memLim.error
  if (firstError) return { error: firstError }

  if (!cpuReq.empty && !cpuLim.empty && cpuLim.value < cpuReq.value) {
    return { error: `CPU limit (${cpuLim.formatted}) cannot be less than CPU request (${cpuReq.formatted}).` }
  }
  if (!memReq.empty && !memLim.empty && memLim.value < memReq.value) {
    return { error: `Memory limit (${memLim.formatted}) cannot be less than memory request (${memReq.formatted}).` }
  }

  const allEmpty = cpuReq.empty && cpuLim.empty && memReq.empty && memLim.empty
  const allPresent = !cpuReq.empty && !cpuLim.empty && !memReq.empty && !memLim.empty
  const cpuEqual = allPresent && cpuReq.value === cpuLim.value
  const memEqual = allPresent && Math.abs(memReq.value - memLim.value) < 0.001

  let qosClass = 'Burstable'
  let evictionPriority = 'Medium — evicted after BestEffort if exceeding memory request'
  let accent = 'violet'

  if (allEmpty) {
    qosClass = 'BestEffort'
    evictionPriority = 'Highest risk — evicted first under node MemoryPressure'
    accent = 'crimson'
  } else if (cpuEqual && memEqual) {
    qosClass = 'Guaranteed'
    evictionPriority = 'Lowest risk — evicted last, only if system daemons lack memory'
    accent = 'emerald'
  }

  // OOM risk assessment
  let oomRisk = { level: 'Low', detail: 'Memory request equals limit; predictable node accounting and eviction protection.' }
  if (allEmpty) {
    oomRisk = {
      level: 'Critical',
      detail: 'No memory request or limit set. Pod is first in line for kubelet eviction and can consume host RAM until kernel OOM kill.',
    }
  } else if (memLim.empty) {
    oomRisk = {
      level: 'High',
      detail: 'No memory limit set. A memory leak can exhaust the node and trigger cascading OOM kills on neighboring pods.',
    }
  } else if (memReq.empty) {
    oomRisk = {
      level: 'High',
      detail: 'Kubernetes auto-sets memory request = limit when only limit is specified. Verify scheduling headroom.',
    }
  } else if (memLim.value > memReq.value) {
    const ratio = (memLim.value / memReq.value).toFixed(1)
    oomRisk = {
      level: 'Medium',
      detail: `Memory limit is ${ratio}x request (${Math.round(memReq.value)} MiB vs ${Math.round(memLim.value)} MiB). Overcommit increases eviction likelihood under node pressure.`,
    }
  }

  // CFS CPU throttling risk assessment
  let cpuRisk = { level: 'Low', detail: 'No CPU limit set — container bursts freely on spare cores with zero CFS quota throttling.' }
  if (cpuLim.empty && cpuReq.empty) {
    cpuRisk = {
      level: 'Medium',
      detail: 'No CPU request set. Scheduler cannot guarantee minimum CPU shares during noisy-neighbor contention.',
    }
  } else if (!cpuLim.empty) {
    const effectiveReq = cpuReq.empty ? cpuLim.value : cpuReq.value
    const ratio = (cpuLim.value / effectiveReq).toFixed(1)
    if (cpuLim.value < 250) {
      cpuRisk = {
        level: 'High',
        detail: `Very low CPU limit (${cpuLim.formatted}). Even brief TLS/GC bursts exhaust the 100ms CFS period, causing p99 latency spikes.`,
      }
    } else if (cpuLim.value === effectiveReq) {
      cpuRisk = {
        level: 'Medium',
        detail: `Hard CPU limit equals request (${cpuLim.formatted}). Achieves Guaranteed QoS, but watch container_cpu_cfs_throttled_periods_total for latency spikes.`,
      }
    } else {
      cpuRisk = {
        level: 'Medium',
        detail: `CPU limit is ${ratio}x request. Bursts above ${cpuLim.formatted} trigger Linux CFS throttling inside each 100ms quota window.`,
      }
    }
  }

  return {
    qosClass,
    accent,
    evictionPriority,
    oomRisk,
    cpuRisk,
    yaml: buildResourcesYaml({
      name,
      cpuRequest: cpuReq.formatted || '',
      cpuLimit: cpuLim.formatted || '',
      memRequest: memReq.formatted || '',
      memLimit: memLim.formatted || '',
    }),
  }
}
