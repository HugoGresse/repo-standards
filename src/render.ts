import type { Policy } from './decision.ts'
import type { Ecosystem, EcosystemEntry } from './detect.ts'

export type IgnoreRule = { dependency: string; why: string; versions?: string[]; updateTypes?: ('major' | 'minor' | 'patch')[] }
export type Schedule = { interval: string; day: string; time: string; timezone: string }
export type IgnoreRules = Partial<Record<Ecosystem, IgnoreRule[]>>

export const GROUP = 'dependencies'
const HEADER = '# Managed by HugoGresse/repo-standards: change standards.config.ts there, then run its sync. Edits here are overwritten.'

const list = (indent: string, values: string[]): string => values.map((value) => `${indent}- ${value}`).join('\n')

const renderIgnore = (rules: IgnoreRule[]): string =>
  [
    '    ignore:',
    ...rules.flatMap((rule) => [
      `      # ${rule.why}`,
      `      - dependency-name: ${JSON.stringify(rule.dependency)}`,
      ...(rule.versions ? ['        versions:', list('          ', rule.versions.map((version) => JSON.stringify(version)))] : []),
      ...(rule.updateTypes ? ['        update-types:', list('          ', rule.updateTypes.map((type) => `version-update:semver-${type}`))] : []),
    ]),
  ].join('\n')

const renderEntry = (entry: EcosystemEntry, ignore: IgnoreRule[]): string =>
  [
    `  - package-ecosystem: ${entry.ecosystem}`,
    entry.directories.length === 1 ? `    directory: ${entry.directories[0]}` : `    directories:\n${list('      ', entry.directories)}`,
    '    patterns:',
    '      - "*"',
    `    multi-ecosystem-group: ${GROUP}`,
    ...(ignore.length > 0 ? [renderIgnore(ignore)] : []),
  ].join('\n')

// `npm` rules are about the package, not the tool that installs it: they follow a repository
// that moves its lockfile to Bun instead of silently lapsing.
export const ignoreRulesFor = (ecosystem: Ecosystem, ignore: IgnoreRules): IgnoreRule[] => [
  ...(ignore[ecosystem] ?? []),
  ...(ecosystem === 'bun' ? (ignore.npm ?? []) : []),
]

export const renderDependabot = (entries: EcosystemEntry[], schedule: Schedule, ignore: IgnoreRules): string =>
  [
    HEADER,
    'version: 2',
    '',
    'multi-ecosystem-groups:',
    `  ${GROUP}:`,
    '    schedule:',
    `      interval: ${schedule.interval}`,
    `      day: ${schedule.day}`,
    `      time: "${schedule.time}"`,
    `      timezone: ${schedule.timezone}`,
    '',
    'updates:',
    entries.map((entry) => renderEntry(entry, ignoreRulesFor(entry.ecosystem, ignore))).join('\n\n'),
    '',
  ].join('\n')

export const renderCallerWorkflow = (policy: Policy, minimumChecks: number): string =>
  [
    HEADER,
    'name: dependencies',
    '',
    'on:',
    '  pull_request:',
    '',
    'permissions: {}',
    '',
    'jobs:',
    '  automerge:',
    '    name: auto-merge the update',
    "    if: github.event.pull_request.user.login == 'dependabot[bot]'",
    '    permissions:',
    '      contents: write',
    '      pull-requests: write',
    '      checks: read',
    '      actions: write',
    '    # A branch reference on purpose: the merge policy is maintained in one place for every repository.',
    '    uses: HugoGresse/repo-standards/.github/workflows/dependency-automerge.yaml@main',
    '    with:',
    `      policy: ${policy}`,
    `      minimum-checks: ${minimumChecks}`,
    '',
  ].join('\n')

export const renderAgentWorkflow = (policy: Policy, minimumChecks: number): string =>
  [
    HEADER,
    'name: dependencies-agent',
    '',
    'on:',
    '  workflow_dispatch:',
    '    inputs:',
    '      pull-request:',
    '        description: Number of the Dependabot pull request to repair or review',
    '        required: true',
    '        type: number',
    '',
    'permissions: {}',
    '',
    'jobs:',
    '  fix:',
    '    name: update agent',
    '    permissions:',
    '      contents: read',
    '      pull-requests: write',
    '      actions: read',
    '      checks: read',
    '    # A branch reference on purpose: the agent and its guardrails are maintained in one place.',
    '    uses: HugoGresse/repo-standards/.github/workflows/dependency-agent.yaml@main',
    '    with:',
    // A dispatch input reaches a called workflow as text, whatever its declared type.
    '      pull-request: ${{ fromJSON(inputs.pull-request) }}',
    `      policy: ${policy}`,
    `      minimum-checks: ${minimumChecks}`,
    '    secrets:',
    '      OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}',
    '      UPDATE_BOT_TOKEN: ${{ secrets.UPDATE_BOT_TOKEN }}',
    '',
  ].join('\n')
