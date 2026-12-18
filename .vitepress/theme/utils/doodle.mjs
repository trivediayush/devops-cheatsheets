export const DOODLE_BRANCHES = [
  { id: 'main', label: 'main', color: '#2563eb', darkColor: '#38bdf8', track: 'core' },
  { id: 'feat/git', label: 'feat/git', color: '#e11d48', darkColor: '#fb7185', track: 'coral' },
  { id: 'hotfix', label: 'hotfix/v2', color: '#ea580c', darkColor: '#fb923c', track: 'amber' },
]

export const DOODLE_STATIONS = [
  { id: 'git', label: 'git commit', caption: 'Atomic commit signed with Ed25519', accent: 'coral' },
  { id: 'build', label: 'build', caption: 'Hermetic OCI layer cached in 12ms', accent: 'amber' },
  { id: 'k8s', label: 'k8s', caption: 'Rolling pods healthy (3/3 ready)', accent: 'azure' },
  { id: 'ship', label: 'ship', caption: 'Zero-downtime rollout live', accent: 'emerald' },
]

const COMMIT_MESSAGES = [
  'feat(git): fast rebase --onto',
  'fix(k8s): readinessProbe grace',
  'perf(ci): cache oci layers',
  'chore(ops): rotate short-lived oidc',
  'refactor(helm): slim values diff',
]

export function generateCommitHash(seed = 1) {
  const n = Math.abs(Math.floor(Number(seed) || 1))
  const mixed = ((n * 2654435761) >>> 0).toString(16).padStart(7, '0')
  return mixed.slice(0, 7)
}

export function getBranchMeta(branchId) {
  return DOODLE_BRANCHES.find((b) => b.id === branchId) || DOODLE_BRANCHES[0]
}

export function getStationMeta(stationId) {
  return DOODLE_STATIONS.find((s) => s.id === stationId) || DOODLE_STATIONS[0]
}

export function createDoodleState(initialShipped = 0) {
  const shipped = Math.max(0, Math.floor(Number(initialShipped) || 0))
  return {
    branch: 'main',
    commitSeq: 1,
    lastHash: generateCommitHash(1),
    lastMessage: COMMIT_MESSAGES[0],
    shippedCount: shipped,
    revertedCount: 0,
    activeStation: 'git',
    mode: 'steady', // 'steady' | 'shipping' | 'reverting'
    note: 'Click Commit or any node to animate the pipeline',
  }
}

export function cycleBranch(state, nextBranchId) {
  const currentIdx = DOODLE_BRANCHES.findIndex((b) => b.id === state.branch)
  const target = nextBranchId
    ? getBranchMeta(nextBranchId)
    : DOODLE_BRANCHES[(currentIdx + 1) % DOODLE_BRANCHES.length]
  return {
    ...state,
    branch: target.id,
    activeStation: 'git',
    note: `Switched HEAD → ${target.label}`,
  }
}

export function dispatchCommit(state) {
  const nextSeq = state.commitSeq + 1
  const nextHash = generateCommitHash(nextSeq * 17 + state.shippedCount)
  const message = COMMIT_MESSAGES[nextSeq % COMMIT_MESSAGES.length]
  return {
    ...state,
    commitSeq: nextSeq,
    lastHash: nextHash,
    lastMessage: message,
    activeStation: 'git',
    mode: 'shipping',
    note: `${nextHash} · ${message}`,
  }
}

export function completeDelivery(state) {
  return {
    ...state,
    shippedCount: state.shippedCount + 1,
    activeStation: 'ship',
    mode: 'steady',
    note: `Shipped ${state.lastHash} to production`,
  }
}

export function triggerRevert(state) {
  const nextSeq = state.commitSeq + 1
  const revertHash = generateCommitHash(nextSeq * 31 + 7)
  return {
    ...state,
    commitSeq: nextSeq,
    lastHash: revertHash,
    lastMessage: `revert: restore ${state.lastHash}`,
    revertedCount: state.revertedCount + 1,
    activeStation: 'git',
    mode: 'reverting',
    note: `git revert ${state.lastHash} → clean rollback`,
  }
}

export function inspectStation(state, stationId) {
  const station = getStationMeta(stationId)
  return {
    ...state,
    activeStation: station.id,
    note: `${station.label}: ${station.caption}`,
  }
}
