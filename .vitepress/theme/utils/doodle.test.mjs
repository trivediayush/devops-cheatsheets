import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DOODLE_BRANCHES,
  DOODLE_STATIONS,
  completeDelivery,
  createDoodleState,
  cycleBranch,
  dispatchCommit,
  generateCommitHash,
  inspectStation,
  triggerRevert,
} from './doodle.mjs'

test('generates deterministic 7-character hex commit hashes', () => {
  const a = generateCommitHash(1)
  const b = generateCommitHash(1)
  const c = generateCommitHash(2)
  assert.equal(a.length, 7)
  assert.match(a, /^[0-9a-f]{7}$/)
  assert.equal(a, b)
  assert.notEqual(a, c)
})

test('cycles branches and switches to explicit branch cleanly', () => {
  let state = createDoodleState(4)
  assert.equal(state.branch, 'main')
  assert.equal(state.shippedCount, 4)

  state = cycleBranch(state)
  assert.equal(state.branch, DOODLE_BRANCHES[1].id)

  state = cycleBranch(state, 'hotfix')
  assert.equal(state.branch, 'hotfix')
  assert.match(state.note, /hotfix\/v2/)
})

test('dispatches commit, delivers to prod, and handles git revert rollback', () => {
  let state = createDoodleState(0)
  const firstHash = state.lastHash

  state = dispatchCommit(state)
  assert.equal(state.mode, 'shipping')
  assert.notEqual(state.lastHash, firstHash)

  state = completeDelivery(state)
  assert.equal(state.shippedCount, 1)
  assert.equal(state.mode, 'steady')
  assert.equal(state.activeStation, 'ship')

  state = triggerRevert(state)
  assert.equal(state.mode, 'reverting')
  assert.equal(state.revertedCount, 1)
  assert.match(state.note, /git revert/)
})

test('inspecting a station updates activeStation and helpful caption', () => {
  const state = createDoodleState()
  const next = inspectStation(state, DOODLE_STATIONS[2].id)
  assert.equal(next.activeStation, 'k8s')
  assert.match(next.note, /pods healthy/)
})
