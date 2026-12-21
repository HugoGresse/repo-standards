import { isBreaking, type UpdateLevel } from './updates.ts'

export type Policy = 'minor' | 'all' | 'none'
export type CheckRun = { name: string; status: string; conclusion: string | null; detailsUrl: string }
export type ChecksVerdict = { state: 'pending' | 'passed' | 'failed' | 'too-few'; failed: string[]; total: number }
export type Decision =
  | { action: 'merge' }
  | { action: 'hold'; label: 'update-failing' | 'major-update' | 'needs-manual-merge' | null; reason: string }

export const AGENT_APPROVED_LABEL = 'agent-approved'
export const AGENT_ATTEMPTED_LABEL = 'agent-attempted'
export const MANUAL_LABEL = 'needs-manual-merge'
const PASSING_CONCLUSIONS = new Set(['success', 'skipped', 'neutral'])

export const otherChecks = (checkRuns: CheckRun[], ownRunId: string): CheckRun[] =>
  checkRuns.filter((check) => !check.detailsUrl.includes(`/actions/runs/${ownRunId}/`))

export const judgeChecks = (checkRuns: CheckRun[], minimumChecks: number): ChecksVerdict => {
  const total = checkRuns.length
  if (checkRuns.some((check) => check.status !== 'completed')) return { state: 'pending', failed: [], total }
  const failed = checkRuns.filter((check) => !PASSING_CONCLUSIONS.has(check.conclusion ?? '')).map((check) => check.name)
  if (failed.length > 0) return { state: 'failed', failed, total }
  const ran = checkRuns.filter((check) => check.conclusion === 'success').length
  return ran < minimumChecks ? { state: 'too-few', failed: [], total } : { state: 'passed', failed: [], total }
}

type DecisionInput = { policy: Policy; level: UpdateLevel; checks: ChecksVerdict; labels: string[]; minimumChecks: number }

export const decide = ({ policy, level, checks, labels, minimumChecks }: DecisionInput): Decision => {
  if (policy === 'none') return { action: 'hold', label: null, reason: 'Auto-merge is off for this repository.' }
  if (labels.includes(MANUAL_LABEL)) return { action: 'hold', label: null, reason: `Marked ${MANUAL_LABEL}: a person decides.` }
  if (checks.state === 'failed') {
    return { action: 'hold', label: 'update-failing', reason: `Failing checks: ${checks.failed.join(', ')}.` }
  }
  if (checks.state === 'pending') return { action: 'hold', label: null, reason: 'Checks did not finish in time.' }
  if (checks.state === 'too-few') {
    return {
      action: 'hold',
      label: 'needs-manual-merge',
      reason: `Only ${checks.total} check(s) ran, ${minimumChecks} successful ones are required before an unattended merge.`,
    }
  }
  if (isBreaking(level) && policy !== 'all' && !labels.includes(AGENT_APPROVED_LABEL)) {
    return {
      action: 'hold',
      label: 'major-update',
      reason: 'Contains a major (or unreadable) version bump: needs a review of the breaking changes.',
    }
  }
  return { action: 'merge' }
}

// One automatic attempt per pull request: a second one is a person's call, from the dashboard.
export const shouldCallAgent = (decision: Decision, labels: string[]): boolean =>
  decision.action === 'hold' &&
  (decision.label === 'update-failing' || decision.label === 'major-update') &&
  !labels.includes(AGENT_ATTEMPTED_LABEL)

const GROUP_BRANCH = /^dependabot\/[a-z0-9_]+-[0-9a-f]{10}$/

export type OpenPullRequest = { number: number; headRefName: string }

export const supersededBy = (current: OpenPullRequest, open: OpenPullRequest[]): number[] =>
  GROUP_BRANCH.test(current.headRefName)
    ? open.filter((other) => other.number < current.number && GROUP_BRANCH.test(other.headRefName)).map((other) => other.number)
    : []
