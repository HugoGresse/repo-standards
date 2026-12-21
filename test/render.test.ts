import { describe, expect, test } from 'bun:test'
import { detectEcosystems, pullsRegistryImage, relevantPaths } from '../src/detect.ts'
import { renderCallerWorkflow, renderDependabot } from '../src/render.ts'

const SCHEDULE = { interval: 'weekly', day: 'monday', time: '05:00', timezone: 'Europe/Paris' }

describe('detectEcosystems', () => {
  test('bun wins over npm in the same directory, compose needs a registry image', () =>
    expect(
      detectEcosystems(['bun.lock', 'package-lock.json', 'Dockerfile', 'docker-compose.yaml', '.github/workflows/quality.yaml', 'src/a.ts'], []),
    ).toEqual([
      { ecosystem: 'bun', directories: ['/'] },
      { ecosystem: 'docker', directories: ['/'] },
      { ecosystem: 'github-actions', directories: ['/'] },
    ]))
  test('several compose directories are listed, excluded prefixes and node_modules are not', () => {
    const paths = relevantPaths(['wordpress/a/docker-compose.yaml', 'wordpress/b/docker-compose.yaml', 'legacy/x.docker-compose.yml', 'node_modules/p/Dockerfile'], ['legacy/'])
    expect(detectEcosystems(paths, paths)).toEqual([{ ecosystem: 'docker-compose', directories: ['/wordpress/a', '/wordpress/b'] }])
  })
  test('a compose file that only builds locally has nothing to bump', () => {
    expect(pullsRegistryImage({ services: { app: { build: { context: '.' }, image: 'app:latest' } } })).toBe(false)
    expect(pullsRegistryImage({ services: { app: { build: '.' }, proxy: { image: 'tecnativa/docker-socket-proxy:v0.4.2' } } })).toBe(true)
  })
})

describe('renderDependabot', () => {
  const rendered = renderDependabot(
    [
      { ecosystem: 'npm', directories: ['/'] },
      { ecosystem: 'docker-compose', directories: ['/a', '/b'] },
    ],
    SCHEDULE,
    { npm: [{ dependency: 'typescript', versions: ['>=7'], why: 'astro check' }], 'docker-compose': [{ dependency: 'postgres', updateTypes: ['major'], why: 'migration' }] },
  )
  test('is valid YAML with one weekly group shared by every ecosystem', () => {
    const parsed = Bun.YAML.parse(rendered) as Record<string, any>
    expect(parsed['multi-ecosystem-groups'].dependencies.schedule).toEqual(SCHEDULE)
    expect(parsed.updates.map((update: any) => update['multi-ecosystem-group'])).toEqual(['dependencies', 'dependencies'])
    expect(parsed.updates[1].directories).toEqual(['/a', '/b'])
    expect(parsed.updates[0].ignore).toEqual([{ 'dependency-name': 'typescript', versions: ['>=7'] }])
    expect(parsed.updates[1].ignore).toEqual([{ 'dependency-name': 'postgres', 'update-types': ['version-update:semver-major'] }])
  })
})

describe('renderCallerWorkflow', () => {
  test('passes the policy to the shared workflow and only runs for Dependabot', () => {
    const parsed = Bun.YAML.parse(renderCallerWorkflow('minor', 2)) as Record<string, any>
    expect(parsed.jobs.automerge.with).toEqual({ policy: 'minor', 'minimum-checks': 2 })
    expect(parsed.jobs.automerge.if).toContain("'dependabot[bot]'")
    expect(parsed.permissions).toEqual({})
  })
})
