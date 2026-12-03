import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogAdditions, fillCatalogInstructions } from '../src/catalogAdditions.ts'

test('completes both empty fields for every expanded catalog case', () => {
  const cases = catalogAdditions.map((item, index) => ({ ...item, id: `test-${index}`, steps: '', expected: '  ' }))
  const completed = fillCatalogInstructions(cases)
  assert.equal(completed.length, 53)
  for (const [index, item] of completed.entries()) {
    assert.ok(item.steps.trim(), item.title)
    assert.ok(item.expected.trim(), item.title)
    assert.equal(item.id, cases[index].id)
    assert.equal(cases[index].steps, '')
  }
})

test('preserves existing text independently for each field', () => {
  const source = catalogAdditions[0]
  const [withSteps, withExpected, complete] = fillCatalogInstructions([
    { ...source, steps: 'Mis pasos', expected: '' },
    { ...source, steps: '', expected: 'Mi resultado' },
    { ...source, steps: 'Mis pasos', expected: 'Mi resultado' },
  ])
  assert.equal(withSteps.steps, 'Mis pasos')
  assert.equal(withSteps.expected, source.expected)
  assert.equal(withExpected.steps, source.steps)
  assert.equal(withExpected.expected, 'Mi resultado')
  assert.equal(complete.steps, 'Mis pasos')
  assert.equal(complete.expected, 'Mi resultado')
})

test('distinguishes equally named tests by area and group path', () => {
  const sources = catalogAdditions.filter((item) => item.title === 'Recepción de segunda vida')
  assert.equal(sources.length, 2)
  const completed = fillCatalogInstructions(sources.map((item) => ({ ...item, steps: '', expected: '' })))
  assert.deepEqual(completed, sources)
  assert.notEqual(completed[0].steps, completed[1].steps)
  const relocated = { ...sources[0], groupPath: ['Otro grupo'], steps: '', expected: '' }
  assert.strictEqual(fillCatalogInstructions([relocated])[0], relocated)
})

test('does not alter deleted or unrecognized cases or their order', () => {
  const deleted = { ...catalogAdditions[0], steps: '', expected: '', deleted: { at: '2026-11-30' } }
  const custom = { ...catalogAdditions[0], title: 'Prueba propia', steps: '', expected: '' }
  const result = fillCatalogInstructions([deleted, custom])
  assert.strictEqual(result[0], deleted)
  assert.strictEqual(result[1], custom)
})
