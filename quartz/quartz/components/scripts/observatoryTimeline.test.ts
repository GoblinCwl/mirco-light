import {test} from 'node:test'
import assert from 'node:assert/strict'
import {minute, observationTimeline} from './observatoryTimeline'
test('host chart keeps a thirty-minute window aligned to server minutes',()=>{
  const now = 100 * minute
  assert.deepEqual(observationTimeline(now + 49999), {start: now - 30 * minute, end: now, range: 30 * minute})
  assert.equal(observationTimeline(now + minute).start, now - 29 * minute)
})
