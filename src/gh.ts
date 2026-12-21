export class GhError extends Error {}

export const gh = async (args: string[], input?: unknown): Promise<string> => {
  const child = Bun.spawn(['gh', ...args], {
    stdin: input === undefined ? 'ignore' : new Blob([JSON.stringify(input)]),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (exitCode !== 0) throw new GhError(`gh ${args.slice(0, 4).join(' ')} failed: ${stderr.trim() || stdout.trim()}`)
  return stdout
}

export const ghJson = async <T>(args: string[], input?: unknown): Promise<T> => JSON.parse(await gh(args, input)) as T

export const api = <T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT', path: string, body?: unknown): Promise<T> =>
  ghJson<T>(['api', '-X', method, path, ...(body === undefined ? [] : ['--input', '-'])], body)
