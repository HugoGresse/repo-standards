import { appendFile } from 'node:fs/promises'
import { decide, judgeChecks, otherChecks, shouldCallAgent, supersededBy, type CheckRun, type ChecksVerdict, type Decision, type Policy } from './decision.ts'
import { GhError, gh, ghJson } from './gh.ts'
import { highestLevel, parseUpdates, type Update } from './updates.ts'

const SETTLE_MS = 45_000
const POLL_MS = 20_000
const WAIT_LIMIT_MS = 35 * 60_000

type PullRequest = { number: number; headRefName: string; headRefOid: string; body: string; labels: { name: string }[] }
type RawCheckRuns = { check_runs: { name: string; status: string; conclusion: string | null; details_url: string | null }[] }

const required = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is not set`)
  return value
}

const repository = required('GH_REPO')
const pullRequestNumber = required('PR')
const ownRunId = required('GITHUB_RUN_ID')
const policy = (process.env.POLICY ?? 'minor') as Policy
const minimumChecks = Number(process.env.MINIMUM_CHECKS ?? 2)

const readPullRequest = (): Promise<PullRequest> =>
  ghJson(['pr', 'view', pullRequestNumber, '--json', 'number,headRefName,headRefOid,body,labels'])

const readChecks = async (sha: string): Promise<CheckRun[]> => {
  const pages = await ghJson<RawCheckRuns[]>(['api', '--paginate', '--slurp', `repos/${repository}/commits/${sha}/check-runs?per_page=100`])
  return pages.flatMap((page) => page.check_runs).map((run) => ({ name: run.name, status: run.status, conclusion: run.conclusion, detailsUrl: run.details_url ?? '' }))
}

const closeSuperseded = async (current: PullRequest): Promise<number[]> => {
  const open = await ghJson<PullRequest[]>(['pr', 'list', '--state', 'open', '--author', 'app/dependabot', '--limit', '50', '--json', 'number,headRefName'])
  const stale = supersededBy(current, open)
  for (const number of stale) {
    await gh(['pr', 'close', String(number), '--delete-branch', '--comment', `Superseded by #${current.number}.`])
  }
  return stale
}

// Checks register a few seconds apart: wait for the list to stop growing before trusting it.
const waitForChecks = async (sha: string): Promise<ChecksVerdict> => {
  await Bun.sleep(SETTLE_MS)
  const deadline = Date.now() + WAIT_LIMIT_MS
  let previousTotal = -1
  for (;;) {
    const verdict = judgeChecks(otherChecks(await readChecks(sha), ownRunId), minimumChecks)
    const stable = verdict.total === previousTotal
    if (verdict.state !== 'pending' && stable) return verdict
    if (Date.now() > deadline) return { ...verdict, state: 'pending' }
    previousTotal = verdict.total
    await Bun.sleep(POLL_MS)
  }
}

const merge = async (pullRequest: PullRequest): Promise<Decision> => {
  try {
    await gh(['pr', 'merge', String(pullRequest.number), '--squash', '--match-head-commit', pullRequest.headRefOid])
    return { action: 'merge' }
  } catch (error) {
    if (!(error instanceof GhError)) throw error
    // The workflow token may not merge changes to workflow files: someone with that right has to.
    return { action: 'hold', label: 'needs-manual-merge', reason: `GitHub refused the merge: ${error.message}` }
  }
}

const report = async (updates: Update[], level: string, checks: ChecksVerdict, outcome: Decision, closed: number[]): Promise<void> => {
  const lines = [
    `## Dependency update #${pullRequestNumber}`,
    '',
    `- Outcome: **${outcome.action === 'merge' ? 'merged' : 'held'}**${outcome.action === 'hold' ? ` — ${outcome.reason}` : ''}`,
    `- Policy: \`${policy}\`, highest bump: \`${level}\`, checks: ${checks.state} (${checks.total})`,
    ...(closed.length > 0 ? [`- Closed superseded: ${closed.map((number) => `#${number}`).join(', ')}`] : []),
    '',
    '| Dependency | From | To | Level |',
    '|---|---|---|---|',
    ...updates.map((update) => `| ${update.name} | ${update.from} | ${update.to} | ${update.level} |`),
    '',
  ]
  console.log(lines.join('\n'))
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'))
}

const pullRequest = await readPullRequest()
const closed = await closeSuperseded(pullRequest)
const checks: ChecksVerdict = policy === 'none' ? { state: 'pending', failed: [], total: 0 } : await waitForChecks(pullRequest.headRefOid)
// Labels can change while the checks run (a review recorded as `agent-approved`): read them last.
const settled = await readPullRequest()
if (settled.headRefOid !== pullRequest.headRefOid) {
  console.log('New commits arrived while waiting: the run for those commits decides.')
  process.exit(0)
}
const updates = parseUpdates(settled.body)
const level = highestLevel(updates)
const labels = settled.labels.map((label) => label.name)
const decision = decide({ policy, level, checks, labels, minimumChecks })
const outcome = decision.action === 'merge' ? await merge(pullRequest) : decision

if (outcome.action === 'hold' && outcome.label) {
  await gh(['pr', 'edit', pullRequestNumber, '--add-label', outcome.label]).catch((error: unknown) => console.warn(String(error)))
}
if (process.env.AGENT !== 'disabled' && shouldCallAgent(outcome, labels)) {
  await gh(['workflow', 'run', 'dependencies-agent.yaml', '-f', `pull-request=${pullRequestNumber}`])
    .then(() => console.log('Update agent started.'))
    .catch((error: unknown) => console.warn(`Update agent not started: ${String(error)}`))
}
await report(updates, level, checks, outcome, closed)
