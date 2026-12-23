import type { Policy } from './src/decision.ts'
import type { IgnoreRules, Schedule } from './src/render.ts'

export type RepoStandard = {
  name: string
  // minor: green patch/minor updates merge unattended. none: a person (or the dashboard) merges.
  automerge: Policy
  minimumChecks?: number
  excludePaths?: string[]
  ignore?: IgnoreRules
}

export const OWNER = 'HugoGresse'

export const SCHEDULE: Schedule = { interval: 'weekly', day: 'monday', time: '05:00', timezone: 'Europe/Paris' }

export const LABELS = [
  { name: 'major-update', color: 'b60205', description: 'Update with a major bump: breaking changes to review' },
  { name: 'update-failing', color: 'd93f0b', description: 'Dependency update whose checks fail' },
  { name: 'needs-manual-merge', color: 'fbca04', description: 'Update that automation is not allowed to merge' },
  { name: 'agent-approved', color: '0e8a16', description: 'Breaking changes reviewed by the update agent' },
  { name: 'agent-attempted', color: 'c5def5', description: 'The update agent already worked on this pull request' },
]

const ASTRO_CHECK = { dependency: 'typescript', versions: ['>=7'], why: '`astro check` rejects TypeScript 7; @astrojs/check peers on ^5 || ^6.' }
const DATABASE_MAJOR = (dependency: string) => ({
  dependency,
  updateTypes: ['major' as const],
  why: 'A major bump of a database image needs a data migration, never a blind merge.',
})

const ODD_NODE = { dependency: 'node', versions: ['25.x'], why: 'Odd Node releases are short-lived and not supported by several dependencies.' }

export const REPOS: RepoStandard[] = [
  { name: 'repo-standards', automerge: 'minor' },
  { name: 'coolify-dashboard', automerge: 'minor' },
  { name: 'cors-anywhere', automerge: 'minor' },
  { name: 'kindle-dash', automerge: 'minor' },
  { name: 'aoe2-db', automerge: 'minor' },
  { name: 'tarot-score', automerge: 'minor' },
  {
    name: 'OpenTemplate',
    automerge: 'minor',
    ignore: {
      npm: [
        { dependency: 'typescript', versions: ['>=6.1'], why: 'typescript-eslint 8 peers on TypeScript <6.1.' },
        { dependency: 'satori', versions: ['>=0.13'], why: 'Satori changed its layout engine and CSS defaults: stored templates render differently. Needs a planned migration.' },
      ],
      docker: [ODD_NODE],
    },
  },
  { name: 'anniv-clemence', automerge: 'minor' },
  { name: 'gresse.io', automerge: 'minor', ignore: { npm: [ASTRO_CHECK] } },
  { name: 'hugo.gresse.io', automerge: 'minor', ignore: { npm: [ASTRO_CHECK] } },
  // Unpinned `latest` dependency and no image scan: a green pull request proves too little for an unattended deploy.
  {
    name: 'alphaclaw-openclaw-coolify',
    automerge: 'none',
    // AlphaClaw itself refuses to install on them: it requires >=24.16 <25 or >=26.1.
    ignore: { docker: [ODD_NODE] },
  },
  {
    // CI only validates the compose file: nothing proves the stack still boots or migrates.
    name: 'coolify-plausible',
    automerge: 'none',
    ignore: { 'docker-compose': [DATABASE_MAJOR('postgres'), DATABASE_MAJOR('clickhouse/clickhouse-server')] },
  },
  {
    name: 'coolify-private',
    automerge: 'none',
    excludePaths: ['legacy-coolify3/'],
    ignore: {
      // The clement.gresse.io site (Astro, Bun) lives in wordpress/clement.gresse.io.
      npm: [ASTRO_CHECK],
      'docker-compose': [
        { dependency: 'webdevops/php-nginx', updateTypes: ['major', 'minor'], why: 'A PHP version change breaks WordPress plugins: only digest refreshes.' },
      ],
    },
  },
]
