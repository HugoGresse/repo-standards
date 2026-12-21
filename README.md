# repo-standards

One place that defines how dependency updates work across my repositories, and the tooling that
applies it. Public because public repositories call its workflow; it holds no secret.

## The standard

| Area | Rule |
|---|---|
| Dependabot | One grouped pull request per repository, every Monday 05:00 Europe/Paris, all ecosystems together |
| Stale updates | A new update pull request closes the older grouped ones |
| Auto-merge | Green patch, minor and digest updates are squash-merged without anyone looking |
| Major bumps | Held with the `major-update` label until reviewed (`agent-approved` label) |
| Failing updates | Held with the `update-failing` label |
| Repository | Squash merges only, branch deleted on merge |

"Green" means every other check on the pull request finished without failure, and at least
`minimum-checks` of them really ran. A repository with no smoke test gets `automerge: 'none'`:
a merge deploys to production through Coolify, so a green build must prove the app starts.

A `0.x` minor bump counts as major, and an update whose versions cannot be read is held like a major.

## Layout

| Path | What |
|---|---|
| `standards.config.ts` | The list of repositories, their merge policy and their Dependabot ignore rules |
| `src/sync.ts` | Renders `.github/dependabot.yaml` and `.github/workflows/dependencies.yaml` for each repository, applies repository settings and labels |
| `.github/workflows/dependency-automerge.yaml` | Reusable workflow every repository calls on pull requests |
| `src/automerge.ts` | What that workflow runs: close superseded updates, wait for checks, classify, merge or label |
| `src/updates.ts`, `src/decision.ts`, `src/detect.ts`, `src/render.ts` | Pure logic, unit tested |

Ecosystems are detected from the repository tree (lockfiles, Dockerfiles, compose files that pull
a registry image, workflows), so a new Dockerfile is picked up by the next sync.

## Usage

```bash
bun install
bun test && bun run typecheck
bun run sync                     # dry run: what would change, per repository
bun run sync --show --repo=name  # print the rendered files
bun run sync --apply             # commit to each default branch and apply settings
bun run sync --apply --pr        # same through a pull request
bun run sync --apply --repo=name --branch=x   # add the files to an existing pull request branch
```

`sync` uses the `gh` CLI's login. Add a repository by adding a line to `standards.config.ts`.

## Limits

- The workflow token cannot merge a pull request that changes workflow files. Those get the
  `needs-manual-merge` label.
- Dependabot has no shared configuration: the generated file must be committed to each repository,
  which is what `sync` does.
