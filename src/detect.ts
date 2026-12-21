export type Ecosystem = 'bun' | 'npm' | 'docker' | 'docker-compose' | 'github-actions'
export type EcosystemEntry = { ecosystem: Ecosystem; directories: string[] }

const BUN_LOCK = /(^|\/)bun\.lockb?$/
const NPM_LOCK = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/
const DOCKERFILE = /(^|\/)(Dockerfile|Containerfile)[^/]*$/
const COMPOSE_FILE = /(^|\/)(docker-)?compose[^/]*\.ya?ml$/
const WORKFLOW = /^\.github\/workflows\/[^/]+\.ya?ml$/
const VENDORED = /(^|\/)node_modules\//

const directoryOf = (path: string): string => (path.includes('/') ? `/${path.slice(0, path.lastIndexOf('/'))}` : '/')

const directoriesOf = (paths: string[]): string[] => [...new Set(paths.map(directoryOf))].sort()

export const relevantPaths = (paths: string[], excludePrefixes: string[]): string[] =>
  paths.filter((path) => !VENDORED.test(path) && !excludePrefixes.some((prefix) => path.startsWith(prefix)))

export const composeFiles = (paths: string[]): string[] => paths.filter((path) => COMPOSE_FILE.test(path))

type ComposeDocument = { services?: Record<string, { image?: unknown; build?: unknown } | null> }

// A service with `image:` and no `build:` pulls from a registry: only those can be bumped.
export const pullsRegistryImage = (compose: unknown): boolean =>
  Object.values((compose as ComposeDocument | null)?.services ?? {}).some(
    (service) => typeof service?.image === 'string' && service.build === undefined,
  )

export const detectEcosystems = (paths: string[], composeFilesWithRegistryImages: string[]): EcosystemEntry[] => {
  const bunDirectories = directoriesOf(paths.filter((path) => BUN_LOCK.test(path)))
  const npmDirectories = directoriesOf(paths.filter((path) => NPM_LOCK.test(path))).filter((directory) => !bunDirectories.includes(directory))
  const candidates: EcosystemEntry[] = [
    { ecosystem: 'bun', directories: bunDirectories },
    { ecosystem: 'npm', directories: npmDirectories },
    { ecosystem: 'docker', directories: directoriesOf(paths.filter((path) => DOCKERFILE.test(path))) },
    { ecosystem: 'docker-compose', directories: directoriesOf(composeFilesWithRegistryImages) },
    { ecosystem: 'github-actions', directories: paths.some((path) => WORKFLOW.test(path)) ? ['/'] : [] },
  ]
  return candidates.filter((entry) => entry.directories.length > 0)
}
