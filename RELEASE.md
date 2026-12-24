# Release

How a version of VSCode Buttons gets out: commits written as [Conventional Commits](https://www.conventionalcommits.org)
decide the version number and write the changelog, one merge of a pull request is the decision "release now", and
GitHub Actions builds the extension and attaches the `.vsix` to the release. Nobody types a version number, a tag
or a changelog by hand.

```
commits on main ──> release-please keeps PR "chore(main): release x.y.z" up to date
                                         │
                                  you merge the PR
                                         │
                     tag vx.y.z + GitHub release with the notes
                                         │
                 job "build": vscode-buttons-x.y.z.vsix attached to the release
                                         │
              the same file published to Open VSX and to VS Code Marketplace
                     (each only when its token is set as a secret)
```

Where a release ends up:

| place | link | needs |
| --- | --- | --- |
| GitHub release | https://github.com/stopsopa/vscode_buttons/releases/latest | nothing |
| Open VSX | https://open-vsx.org/extension/stopsopa/vscode-buttons | secret `OVSX_PAT` |
| VS Code Marketplace | https://marketplace.visualstudio.com/items?itemName=stopsopa.vscode-buttons | secret `VSCE_PAT` |

Doing the same by hand, and what the registries expect from `package.json`: [PUBLISH.md](PUBLISH.md).

## Tools

| tool | where | role |
| --- | --- | --- |
| Conventional Commits | every commit message | the only input: type of the commit = size of the version bump, subject = line of the changelog |
| [release-please](https://github.com/googleapis/release-please) (`googleapis/release-please-action@v5`) | `.github/workflows/release.yml`, job `release-please` | reads the commits, keeps the release pull request, after its merge creates the tag and the GitHub release |
| `release-please-config.json` | root | what is released: one package, release type `node` |
| `.release-please-manifest.json` | root | the last released version (`{ ".": "0.0.1" }`), release-please counts from it |
| GitHub Actions, runner `ubuntu-latest` | `.github/workflows/release.yml`, job `build` | type check, tests, bundle (`esbuild.ts`), `vsce package` |
| `gh release upload` | job `build` | attaches the `.vsix` to the release |
| [`ovsx`](https://github.com/eclipse/openvsx/tree/master/cli) (devDependency) | job `build`, step "publish to Open VSX" | `ovsx publish --packagePath <the .vsix> --skip-duplicate`, token from secret `OVSX_PAT` |
| [`vsce`](https://github.com/microsoft/vscode-vsce) (devDependency) | job `build`, steps "package" and "publish to VS Code Marketplace" | `vsce publish --packagePath <the .vsix> --skip-duplicate`, token from secret `VSCE_PAT` |
| `.github/workflows/ci.yml` | pushes to branches other than `main` | types + tests + bundle + package, releases nothing. Has no `pull_request` trigger, see "The release pull request must not start a workflow" |
| `commits_manager.sh push` | `AGENTS.md`, section "Commit notes" | the AI agent working on the repository queues a Conventional Commit message after every finished change, the commit gets that message |

No semantic-release, no changesets, no commitlint, no manual `git tag`, no `npm version`.

## Commit message = version bump

release-please looks only at the first line (and at a `BREAKING CHANGE:` footer):

| commit | bump | in the changelog |
| --- | --- | --- |
| `feat(scope): ...` | minor `0.4.0 -> 0.5.0` | section "Features" |
| `fix(scope): ...`, `perf(scope): ...` | patch `0.4.0 -> 0.4.1` | "Bug Fixes" / "Performance Improvements" |
| any type with `!` (`feat!: ...`) + footer `BREAKING CHANGE: ...` | major | "⚠ BREAKING CHANGES" |
| `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `style` | none | not listed |

- The biggest bump among the commits since the last release wins: ten `fix` + one `feat` = one minor release.
- Only commits without a bump since the last release: no release pull request is opened at all.
- The rules are the same below `1.0.0` (no `bump-minor-pre-major` in the config): a breaking change means `1.0.0`.
- The rules for writing the messages (imperative lowercase subject, header up to 100 characters, final state
  instead of the process) are in `AGENTS.md`, "Commit notes".

**The first release.** The history up to now already contains `feat!` commits (local config replacing the global one,
removal of `when.exists`), so the first release pull request will propose **`1.0.0`**. To start lower, add to any commit
on `main` before merging the release pull request the footer `Release-As: 0.1.0`
(`git commit --allow-empty -m "chore: release 0.1.0" -m "Release-As: 0.1.0"`).

## What happens, step by step

1. **Push to `main`.** Workflow `release` starts, job `release-please` runs.
2. **Release pull request.** release-please takes all commits on `main` after the last release tag, and opens (or
   updates - there is always at most one) the pull request **"chore(main): release x.y.z"** from the branch
   `release-please--branches--main--components--vscode-buttons`. The pull request contains exactly one commit which changes:

   | file | change |
   | --- | --- |
   | `package.json` | `"version"` |
   | `package-lock.json` | version of the root package |
   | `.release-please-manifest.json` | the new version |
   | `CHANGELOG.md` | new section at the top (the file is created by the first release) |

   Every next push to `main` rewrites that pull request: the version may grow (a `feat` arrived after only `fix`
   commits), the changelog gets the new lines. Nothing is released yet, job `build` is skipped.
3. **Merge of the pull request = the release.** That is the only manual step and the moment of decision. Merge
   it in GitHub when you want the version out.
4. **Tag and GitHub release.** The merge is a push to `main`, so the workflow runs again. This time release-please
   sees its own merged release commit: it creates the tag `vx.y.z` on `main` and the GitHub release with the same
   notes as the new section of `CHANGELOG.md`. Output `release_created` is `true`.
5. **Build.** Job `build` (condition: `release_created == 'true'`) checks out that commit on `ubuntu-latest` and runs:
   `npm ci`, `tsc --noEmit`, `node --test "src/**/*.test.ts"`, `node esbuild.ts --production`,
   `vsce package --no-dependencies`, then `gh release upload vx.y.z vscode-buttons-x.y.z.vsix vscode-buttons.vsix --clobber`.
6. **Done.** The release page has two files with the same content:

   | file | why |
   | --- | --- |
   | `vscode-buttons-x.y.z.vsix` | the version is visible after download |
   | `vscode-buttons.vsix` | stable name: `https://github.com/stopsopa/vscode_buttons/releases/latest/download/vscode-buttons.vsix` always gives the newest one (used by `README.md`, "Install") |

7. **Registries.** Still job `build`, two independent steps publish that very file (`--packagePath`, nothing is
   rebuilt): "publish to Open VSX" and "publish to VS Code Marketplace". Behaviour of each:

   | situation | result |
   | --- | --- |
   | its secret is not set | skipped with a warning in the run, job stays green |
   | the other registry failed | still runs |
   | the version is already there (job re-run) | `--skip-duplicate`: nothing happens, green |
   | wrong / expired token, namespace or publisher missing | step fails, job red. GitHub release and the other registry are not affected. Fix, then "Re-run failed jobs" |

   The Marketplace verifies a new version for a few minutes before it is visible.

A failing test or type error in step 5 leaves a release without files: fix it on `main` and re-run the job, or
release the fix as the next patch version.

## How the commit messages end up in the release

The changelog is not written by anybody, it is assembled:

1. release-please lists the commits of `main` between the last release tag and `HEAD`.
2. Each first line is parsed as `type(scope): subject`. Commits with a type which doesn't bump the version
   (`docs`, `chore`, `style` ...) and commits which are not Conventional Commits are dropped.
3. The rest is grouped by type into sections, each line gets the scope in bold and a link to its commit:

   ```md
   ## [0.2.0](https://github.com/stopsopa/vscode_buttons/compare/v0.1.0...v0.2.0) (2026-12-24)

   ### Features

   * **editor:** add color picker to the color field ([e316458](...))
   * **icons:** one svg is enough, recolor it automatically for light and dark themes ([c5d0955](...))
   ```

4. That text goes to two places: the top of `CHANGELOG.md` (through the release pull request) and the body of the
   GitHub release (after the merge).

So the subject of a `feat` / `fix` commit is read by the users of the extension: it is worth writing it as a sentence
about the extension, not about the code. The body of a commit (the list of changes) is not copied, only the header -
and the text of a `BREAKING CHANGE:` footer.

## Everyday use

```sh
# is there something to release?  -> the open pull request "chore(main): release x.y.z"
gh pr list --search "chore(main): release"

# release it
gh pr merge <number> --merge

# watch the build, then see the files
gh run watch
gh release view --web
```

After the merge `main` has two new commits (the release commit of the bot and the merge commit): `git pull`
before the next work, otherwise the next push is rejected.

## Where the version is

One number, in `package.json`. Read from there by VS Code (Extensions view), by `vsce` (manifest of the `.vsix`) and by
the workflow (name of the attached file comes from the output `version` of release-please, which is the same number).
`xx package` / `xx "vsix install"` build `vscode-buttons.vsix` locally with whatever version `package.json` has at
the moment.

## One-time setup of the repository

- **Settings > Actions > General > Workflow permissions**: tick **Allow GitHub Actions to create and approve pull
  requests**. Without it the first run fails with "GitHub Actions is not permitted to create or approve pull
  requests" - the failed run prints this instruction in its summary. From a terminal:

  ```sh
  gh api -X PUT repos/stopsopa/vscode_buttons/actions/permissions/workflow \
    -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true
  ```

- The workflow itself asks for `contents: write` and `pull-requests: write`, the default `GITHUB_TOKEN` is enough:
  no secrets, no personal access token.
- No certificates, nothing to sign: a `.vsix` is a zip archive, VS Code installs it as it is.

## Tokens of the registries

Optional, each registry is switched on by adding its secret: repository **Settings > Secrets and variables > Actions >
New repository secret**, or `gh secret set <NAME>` (it asks for the value, nothing lands in shell history).
Until then its step is skipped and only the GitHub release is made.

### Open VSX: secret `OVSX_PAT`

1. https://open-vsx.org -> log in with GitHub.
2. Profile -> **Settings** -> sign the Eclipse Foundation **Publisher Agreement** (needs an Eclipse account
   connected to the same GitHub account). Without it publishing is refused.
3. Profile -> **Access Tokens** -> **Generate New Token** -> copy it.
4. Once, create the namespace = `"publisher"` of `package.json`:

   ```sh
   npx ovsx create-namespace stopsopa -p <token>
   ```

5. `gh secret set OVSX_PAT`

Page of this flow on their side: https://open-vsx.org/publish

### VS Code Marketplace: secret `VSCE_PAT`

1. https://marketplace.visualstudio.com/manage -> sign in with a Microsoft account -> **Create publisher** with ID
   `stopsopa` (= `"publisher"` of `package.json`; taken by somebody else: change it in `package.json`, in `xx.ts`
   and in the links of `README.md` / this file).
2. https://dev.azure.com -> user settings -> **Personal access tokens** -> **New Token**:
   Organization **All accessible organizations**, Scopes **Custom defined** -> Show all scopes -> **Marketplace: Manage**.
3. `gh secret set VSCE_PAT`

The token expires (1 year at most): the step then fails with 401, generate a new one and set the secret again.

Missing in `package.json` for a good looking Marketplace page: `"icon"` (PNG, at least 128x128, svg is refused).
Publishing works without it. Details: [PUBLISH.md](PUBLISH.md).

## The release pull request must not start a workflow

Symptom this setup avoids, on the pull request "chore(main): release x.y.z" and in the list of workflow runs:

> This workflow is awaiting approval from a maintainer in #3

Cause:

1. The release pull request is opened by GitHub Actions (`github-actions[bot]`, with the `GITHUB_TOKEN`).
2. GitHub does start workflows with the trigger `pull_request` for such a pull request, but holds every run
   until a maintainer approves it.
3. release-please updates that pull request after every push to `main`, so a new held run appears every time.

Applied here: **no `pull_request` trigger at all** in `.github/workflows/ci.yml`. Every branch is checked when it is
pushed, which covers the branches of pull requests too; `main` and `release-please--**` are excluded.

```yaml
on:
  push:
    branches-ignore:
      - main
      - "release-please--**"
```

Nothing is lost: the release pull request changes only version files and the changelog, the code in it was checked
when it was pushed, and job `build` tests it again after the merge.

Not covered: pull requests from forks. When the repository starts taking those, give release-please another token
(GitHub App or personal access token as input `token` of `googleapis/release-please-action`) and add `pull_request`
back. `paths-ignore` of the release files is **wrong for release type `node`**: release-please writes the version into
`package.json`, and a real pull request which changes only `package.json` (a dependency update) would then skip its
checks. A condition on the job (`if: github.actor != 'github-actions[bot]'`) doesn't work either: the whole run
waits for approval before any job is looked at.

Check after the setup, once the release pull request exists (after the first releasable push to `main`):

```sh
# must print nothing
gh api "repos/stopsopa/vscode_buttons/actions/runs?status=action_required" -q '.workflow_runs[] | [.name, .event, .head_branch] | @tsv'

# no run of ci for the release branch
gh run list --workflow ci --limit 5
```

## Good to know

- Force a version: a commit with the footer `Release-As: 1.0.0` makes the next release exactly that.
- Wrong line in the changelog before the release: edit `CHANGELOG.md` in the release pull request - but the next
  push to `main` regenerates it. A lasting fix is a correct commit message.
- Tags live on `main`. The release branch exists only as long as its pull request is open.
- `CHANGELOG.md` is shipped inside of the `.vsix` (`.vscodeignore`): VS Code shows it as the "Changelog" tab of the
  extension.
- Not taken over from the flow this one is modelled on (agentsmd-studio): the README inside of a `.dmg`. There is no
  `.dmg` here and nothing to unquarantine; how to install the `.vsix` is in `README.md`.
