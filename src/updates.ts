export type UpdateLevel = 'digest' | 'patch' | 'minor' | 'major' | 'unknown'
export type Update = { name: string; from: string; to: string; level: UpdateLevel }

const LEVEL_RANK: Record<UpdateLevel, number> = { digest: 0, patch: 1, minor: 2, major: 3, unknown: 3 }
const UPDATE_LINE = /^Updates `([^`]+)` from `?([^\s`]+)`? to `?([^\s`]+)`?\s*$/gm
const DIGEST = /^[0-9a-f]{7,64}$/

const numericParts = (version: string): number[] | null => {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(version)
  if (!match) return null
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)]
}

// A 0.x minor bump may break by semver's own rules, so it counts as major.
export const classifyUpdate = (from: string, to: string): UpdateLevel => {
  if (DIGEST.test(from) && DIGEST.test(to) && /[a-f]/.test(from + to)) return 'digest'
  const before = numericParts(from)
  const after = numericParts(to)
  if (!before || !after) return 'unknown'
  const [majorBefore = 0, minorBefore = 0] = before
  const [majorAfter = 0, minorAfter = 0] = after
  if (majorAfter !== majorBefore) return 'major'
  if (minorAfter !== minorBefore) return majorAfter === 0 ? 'major' : 'minor'
  return 'patch'
}

export const parseUpdates = (pullRequestBody: string): Update[] => {
  const latest = new Map<string, Update>()
  for (const [, name = '', from = '', to = ''] of pullRequestBody.matchAll(UPDATE_LINE)) {
    latest.set(name, { name, from, to, level: classifyUpdate(from, to) })
  }
  return [...latest.values()]
}

// An update pull request whose body lists nothing we can read is treated as the riskiest kind.
export const highestLevel = (updates: Update[]): UpdateLevel =>
  updates.reduce<UpdateLevel>((highest, update) => (LEVEL_RANK[update.level] > LEVEL_RANK[highest] ? update.level : highest), updates.length === 0 ? 'unknown' : 'digest')

export const isBreaking = (level: UpdateLevel): boolean => LEVEL_RANK[level] >= LEVEL_RANK.major
