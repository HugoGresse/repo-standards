import { describe, expect, test } from 'bun:test'
import { classifyUpdate, highestLevel, parseUpdates } from '../src/updates.ts'

const BODY = `Bumps the dependencies group with 2 updates: oven/bun and distroless/base-nossl-debian13.

Updates \`oven/bun\` from 1.4.2-slim to 1.4.5-slim

Updates \`distroless/base-nossl-debian13\` from \`8c563c1\` to \`4006ac9\`

Bumps the dependencies group with 3 updates in the / directory: [pino](https://github.com/pinojs/pino).

Updates \`pino\` from 10.3.1 to 10.4.0
<details><summary>Release notes</summary>Updates \`fake\` from 1.0.0 to 9.0.0 inside prose is not at line start</details>
Updates \`preact\` from 10.29.8 to 11.2.0
`

describe('classifyUpdate', () => {
  test('patch, minor and major', () => {
    expect(classifyUpdate('1.4.2-slim', '1.4.5-slim')).toBe('patch')
    expect(classifyUpdate('10.3.1', '10.4.0')).toBe('minor')
    expect(classifyUpdate('10.29.8', '11.2.0')).toBe('major')
    expect(classifyUpdate('v7.0.1', 'v8.0.0')).toBe('major')
  })
  test('a 0.x minor bump counts as major', () => expect(classifyUpdate('v0.4.2', 'v0.5.0')).toBe('major'))
  test('image digests are the lowest level', () => expect(classifyUpdate('8c563c1', '4006ac9')).toBe('digest'))
  test('a date-like numeric tag is not mistaken for a digest', () => expect(classifyUpdate('20260101', '20270101')).toBe('major'))
  test('unreadable versions are unknown', () => expect(classifyUpdate('latest', 'stable')).toBe('unknown'))
})

describe('parseUpdates', () => {
  const updates = parseUpdates(BODY)
  test('reads every ecosystem section of a grouped pull request', () =>
    expect(updates.map((update) => [update.name, update.level])).toEqual([
      ['oven/bun', 'patch'],
      ['distroless/base-nossl-debian13', 'digest'],
      ['pino', 'minor'],
      ['preact', 'major'],
    ]))
  test('the highest level wins', () => expect(highestLevel(updates)).toBe('major'))
  test('an empty or unreadable body is treated as the riskiest', () => expect(highestLevel(parseUpdates('nothing here'))).toBe('unknown'))
})
