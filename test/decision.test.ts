import { describe, expect, test } from 'bun:test'
import { decide, judgeChecks, otherChecks, shouldCallAgent, supersededBy, type CheckRun, type ChecksVerdict } from '../src/decision.ts'

const check = (name: string, conclusion: string | null, status = 'completed', runId = '1'): CheckRun => ({
  name,
  status,
  conclusion,
  detailsUrl: `https://github.com/o/r/actions/runs/${runId}/job/9`,
})
const passed: ChecksVerdict = { state: 'passed', failed: [], total: 3 }

describe('judgeChecks', () => {
  test('excludes the auto-merge run itself', () =>
    expect(otherChecks([check('tests', 'success'), check('merge when green', null, 'in_progress', '77')], '77')).toHaveLength(1))
  test('pending while anything still runs', () =>
    expect(judgeChecks([check('tests', 'success'), check('build', null, 'in_progress')], 2).state).toBe('pending'))
  test('names the failing checks', () =>
    expect(judgeChecks([check('tests', 'success'), check('build', 'failure')], 1)).toMatchObject({ state: 'failed', failed: ['build'] }))
  test('skipped checks pass but do not count towards the minimum', () => {
    expect(judgeChecks([check('tests', 'success'), check('re-scan', 'skipped')], 2).state).toBe('too-few')
    expect(judgeChecks([check('tests', 'success'), check('build', 'success'), check('re-scan', 'skipped')], 2).state).toBe('passed')
  })
})

describe('decide', () => {
  const base = { policy: 'minor' as const, checks: passed, labels: [], minimumChecks: 2 }
  test('green minor update merges', () => expect(decide({ ...base, level: 'minor' })).toEqual({ action: 'merge' }))
  test('green major update is held for review', () => expect(decide({ ...base, level: 'major' })).toMatchObject({ action: 'hold', label: 'major-update' }))
  test('unreadable update is held like a major', () => expect(decide({ ...base, level: 'unknown' })).toMatchObject({ label: 'major-update' }))
  test('a reviewed major merges', () => expect(decide({ ...base, level: 'major', labels: ['agent-approved'] })).toEqual({ action: 'merge' }))
  test('policy all merges majors', () => expect(decide({ ...base, policy: 'all', level: 'major' })).toEqual({ action: 'merge' }))
  test('failing checks never merge, even when approved', () =>
    expect(decide({ ...base, level: 'patch', labels: ['agent-approved'], checks: { state: 'failed', failed: ['build'], total: 3 } })).toMatchObject({
      action: 'hold',
      label: 'update-failing',
    }))
  test('too few checks is not proof', () =>
    expect(decide({ ...base, level: 'patch', checks: { state: 'too-few', failed: [], total: 1 } })).toMatchObject({ label: 'needs-manual-merge' }))
  test('policy none never merges', () => expect(decide({ ...base, policy: 'none', level: 'patch' })).toMatchObject({ action: 'hold', label: null }))
})

describe('supersededBy', () => {
  const open = [
    { number: 2, headRefName: 'dependabot/monthly_dependencies-8e2a977866' },
    { number: 3, headRefName: 'dependabot/dependencies-9c86be53c1' },
    { number: 4, headRefName: 'dependabot/npm_and_yarn/lodash-4.17.21' },
    { number: 9, headRefName: 'dependabot/dependencies-aaaaaaaaaa' },
  ]
  test('older grouped update pull requests are superseded, security ones are left alone', () =>
    expect(supersededBy({ number: 5, headRefName: 'dependabot/dependencies-bbbbbbbbbb' }, open)).toEqual([2, 3]))
  test('a single-dependency security update supersedes nothing', () =>
    expect(supersededBy({ number: 5, headRefName: 'dependabot/npm_and_yarn/x-1.0.0' }, open)).toEqual([]))
})

describe('agent hand-over', () => {
  const failing = decide({ policy: 'minor', level: 'patch', labels: [], minimumChecks: 2, checks: { state: 'failed', failed: ['build'], total: 3 } })
  test('a failing or major update calls the agent once', () => {
    expect(shouldCallAgent(failing, [])).toBe(true)
    expect(shouldCallAgent(failing, ['agent-attempted'])).toBe(false)
  })
  test('a merge or a plain hold does not', () => {
    expect(shouldCallAgent({ action: 'merge' }, [])).toBe(false)
    expect(shouldCallAgent({ action: 'hold', label: 'needs-manual-merge', reason: '' }, [])).toBe(false)
  })
  test('needs-manual-merge blocks even a green, approved update', () =>
    expect(decide({ policy: 'all', level: 'patch', labels: ['needs-manual-merge', 'agent-approved'], minimumChecks: 2, checks: passed })).toMatchObject({
      action: 'hold',
      label: null,
    }))
})
