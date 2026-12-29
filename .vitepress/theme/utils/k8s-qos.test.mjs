import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateK8sQos, parseCpuMillicores, parseMemoryMiB, K8S_QOS_PRESETS } from './k8s-qos.mjs'

test('parses CPU and memory Kubernetes quantities accurately', () => {
  assert.equal(parseCpuMillicores('500m').value, 500)
  assert.equal(parseCpuMillicores('1.5').value, 1500)
  assert.equal(parseMemoryMiB('1Gi').value, 1024)
  assert.equal(parseMemoryMiB('512Mi').value, 512)
  assert.ok(parseMemoryMiB('1G').value < parseMemoryMiB('1Gi').value)
})

test('classifies Guaranteed when CPU and Memory requests equal limits', () => {
  const res = evaluateK8sQos({
    name: 'payments-api',
    cpuRequest: '500m',
    cpuLimit: '500m',
    memRequest: '1Gi',
    memLimit: '1024Mi',
  })
  assert.equal(res.qosClass, 'Guaranteed')
  assert.equal(res.oomRisk.level, 'Low')
  assert.match(res.yaml, /cpu: "500m"/)
})

test('classifies BestEffort when all fields are empty', () => {
  const res = evaluateK8sQos({})
  assert.equal(res.qosClass, 'BestEffort')
  assert.equal(res.oomRisk.level, 'Critical')
  assert.match(res.yaml, /resources: \{\}/)
})

test('classifies Burstable and flags CFS throttling / no-limit nuances', () => {
  const noCpuLimit = evaluateK8sQos({
    cpuRequest: '250m',
    cpuLimit: '',
    memRequest: '512Mi',
    memLimit: '512Mi',
  })
  assert.equal(noCpuLimit.qosClass, 'Burstable')
  assert.equal(noCpuLimit.cpuRisk.level, 'Low')

  const lowCpuLimit = evaluateK8sQos({
    cpuRequest: '100m',
    cpuLimit: '200m',
    memRequest: '256Mi',
    memLimit: '512Mi',
  })
  assert.equal(lowCpuLimit.qosClass, 'Burstable')
  assert.equal(lowCpuLimit.cpuRisk.level, 'High')
  assert.equal(lowCpuLimit.oomRisk.level, 'Medium')
})

test('rejects invalid quantities and limits smaller than requests', () => {
  assert.match(evaluateK8sQos({ cpuRequest: '1', cpuLimit: '500m' }).error, /CPU limit/)
  assert.match(evaluateK8sQos({ memRequest: '1Gi', memLimit: '512Mi' }).error, /Memory limit/)
  assert.ok(evaluateK8sQos({ cpuRequest: 'abc' }).error)
})

test('validates all built-in QoS presets', () => {
  for (const preset of K8S_QOS_PRESETS) {
    const res = evaluateK8sQos(preset)
    assert.equal(res.error, undefined)
    assert.ok(['Guaranteed', 'Burstable', 'BestEffort'].includes(res.qosClass))
  }
})
