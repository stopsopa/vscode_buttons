# Plan: `vscode-buttons` VS Code extension

## Context

Repo is empty (only `AGENTS.md`). Goal: VS Code extension rendering arbitrary user-defined buttons which run any
bash script, with cwd = root of project opened in that VS Code window. Buttons defined globally in
`~/.vscode_buttons/config.yaml`, editable through builtin editor (webview form). Also needed: `PLAN.md` in repo,
usage/testing instructions, `xx.ts` with all maintenance commands.

Decisions taken (user answers):

- footer icons: `codicon`/`text` in status bar, `icon` (svg file) everywhere else - status bar API cannot render svg
- editor: webview panel, vanilla JS, VS Code theme css variables
- xx config: `./xx.ts` committed
- execution: per button `run: terminal | background | task`, default `terminal`

Found during exploration: `.nvmrc` and `.tool-versions` both missing -> create both (node `24.12.0`, matches local).
`code` CLI not in PATH -> README explains "Shell Command: Install 'code' command in PATH".

## VS Code API limits (drive the design)

- Status bar items: dynamic, but only text + `$(codicon)`. No svg.
- Tree views: dynamic items, svg `iconPath` from any absolute path. Views themselves are static in `package.json`.
- Toolbar menus (`editor/title`, `view/title`): static, icons static -> one fixed launcher icon opening quick pick.
- Quick pick items: svg `iconPath` supported.

## Config: `~/.vscode_buttons/config.yaml`

Path overridable with setting `vscodeButtons.configPath`. Optional per-project `.vscode/buttons.yaml` merged on top
(same `id` overrides global). Both watched, live reload, validation errors -> Output channel + status bar warning.

```yaml
version: 1
defaults: # optional, applied to every button
  run: terminal
buttons:
  - id: build # required, unique
    label: Build # text in tree / quick pick
    tooltip: Run project build # markdown allowed
    icon: ~/.vscode_buttons/icons/build.svg # svg path: absolute, ~/, or relative to config dir
    codicon: tools # used in statusbar (and as fallback when no icon)
    text: Build # statusbar text next to codicon (optional)
    script: ~/scripts/build.sh # script file ...
    command: 'echo "inline bash"' # ... or inline bash (one of the two required)
    args: [--fast]
    cwd: . # relative to workspace root, default = workspace root
    env: { FOO: bar }
    type: statusbar # statusbar | sidebar | explorer | scm | debug | panel | editorTitle | palette
    position: # depends on type
      align: left # statusbar: left | right
      priority: 100 # statusbar: higher = closer to the edge side start
      order: 10 # tree types: sort order
      group: Deploy # tree types: collapsible group
    color: "#ffcc00" # statusbar: text color or theme color id
    background: warning # statusbar: warning | error
    run: terminal # terminal | background | task
    terminal: { name: build, reuse: true, focus: true, clear: true }
    confirm: false # modal "Run?" before execution
    when: { exists: package.json } # show only if file/glob exists in workspace
    enabled: true
```

`type` accepts single value or list (same button in many places).

Placements:

| type          | where                                                        | icon used      |
| ------------- | ------------------------------------------------------------ | -------------- |
| `statusbar`   | footer, `align` + `priority`                                 | codicon / text |
| `sidebar`     | own activity bar container "Buttons" (tree)                  | svg            |
| `explorer`    | tree view inside Explorer                                    | svg            |
| `scm`         | tree view inside Source Control                              | svg            |
| `debug`       | tree view inside Run and Debug                               | svg            |
| `panel`       | tree view in bottom panel                                    | svg            |
| `editorTitle` | fixed launcher icon in editor title bar -> quick pick        | svg            |
| `palette`     | only in command `VSCode Buttons: Run button...` (quick pick) | svg            |

Every button always reachable from `Run button...` quick pick. Empty views hidden through context keys.

Script receives env: `VSCODE_BUTTONS_WORKSPACE`, `VSCODE_BUTTONS_FILE`, `VSCODE_BUTTONS_RELATIVE_FILE`,
`VSCODE_BUTTONS_LINE`, `VSCODE_BUTTONS_SELECTION`, `VSCODE_BUTTONS_ID`. Multi-root workspace: folder of active file,
else pick. No workspace open: cwd = home + warning.

Run modes: `terminal` = integrated terminal (`/bin/bash script args`), `background` = `child_process.spawn`,
output to "VSCode Buttons" Output channel, spinner in statusbar item while running, notification on non-zero exit,
`task` = `vscode.Task` (ShellExecution) so problem matchers/task UI work.

## Commands contributed

- `vscodeButtons.run` (quick pick), `vscodeButtons.runById` (arg id, usable in keybindings.json)
- `vscodeButtons.openEditor` (webview form), `vscodeButtons.openConfigFile` (raw yaml)
- `vscodeButtons.reload`, `vscodeButtons.createExampleConfig`

## Builtin editor (webview, vanilla JS)

- left: list of buttons (reorder up/down, duplicate, delete, add), right: form with all fields above
- fields shown/hidden by `type` (align/priority only for statusbar etc.), svg preview, codicon preview,
  file pickers for `icon`/`script` through `showOpenDialog` on extension side
- validation inline, Save writes yaml through `yaml` Document API (comments in file preserved), "Open raw yaml" button
- styles only from VS Code theme variables (`--vscode-*`), css nesting, strict CSP with nonce
- every interactive element has unique `data-testid`
- delete guarded with `popover-vanilla-popconfirm` skill, tooltips with `popover-vanilla-tooltip` skill
  (no `title` attributes)

## Files to create

```
.nvmrc, .tool-versions            node 24.12.0
package.json                      manifest: contributes (commands, views, viewsContainers, menus, configuration)
tsconfig.json, esbuild.ts         bundle src/extension.ts -> dist/extension.js (cjs, external vscode) + webview assets
.gitignore, .vscodeignore
.vscode/launch.json, tasks.json   F5 "Run Extension" with watch preLaunchTask
src/extension.ts                  activate: load config, register commands, build placements, watchers
src/config/types.ts               types of config
src/config/paths.ts               ~/ expansion, config location, relative path resolving (pure)
src/config/load.ts                read + parse yaml + merge global/project (pure, no vscode import)
src/config/validate.ts            validation -> list of errors (pure)
src/config/save.ts                write through yaml Document API
src/run/runner.ts                 terminal / background / task execution, env, cwd, confirm
src/placements/statusbar.ts       status bar items
src/placements/tree.ts            one TreeDataProvider reused for sidebar/explorer/scm/debug/panel
src/placements/quickpick.ts       Run button... + editorTitle launcher
src/editor/panel.ts               webview panel, message protocol
src/editor/webview/editor.html|js|css
media/icon.svg                    activity bar + launcher icon (via stopsopa_icons skill)
examples/config.yaml              documented example, used by createExampleConfig
src/config/*.test.ts              node:test + node:assert (paths, load, validate, save)
xx.ts                             from `xx --esm ./xx.ts` template
README.md, PLAN.md
```

Dependencies: `yaml` (runtime, bundled), dev: `typescript`, `esbuild`, `@types/vscode`, `@types/node`, `@vscode/vsce`.
Pure modules keep `vscode` import out so tests run with plain `node --test`.

## xx.ts commands

Template from `xx --esm ./xx.ts`, top of file untouched, only `help` kept and rewritten, flat list:

| name             | does                                                               |
| ---------------- | ------------------------------------------------------------------ |
| `help`           | repo link, config location, how to F5                              |
| `install`        | `npm install`                                                      |
| `build`          | esbuild production bundle                                          |
| `watch`          | esbuild watch                                                      |
| `typecheck`      | `tsc --noEmit`                                                     |
| `test`           | `node --test "src/**/*.test.ts"`                                   |
| `format`         | prettier write                                                     |
| `dev`            | build + `code --extensionDevelopmentPath="$PWD"` (dev host window) |
| `package`        | `vsce package` -> `.vsix`                                          |
| `vsix install`   | package + `code --install-extension *.vsix --force`                |
| `vsix uninstall` | `code --uninstall-extension <publisher>.vscode-buttons`            |
| `config example` | copy `examples/config.yaml` to `~/.vscode_buttons/` if missing     |
| `config open`    | open `~/.vscode_buttons/config.yaml` in VS Code                    |
| `publish`        | `vsce publish`, `confirm: true`                                    |

Same set mirrored as `package.json` scripts where typical (`build`, `watch`, `typecheck`, `test`, `package`).

## README.md (usage + testing instructions, text)

1. Prerequisites: node from `.nvmrc`, `code` in PATH.
2. `xx install`, `xx build`.
3. Test in dev host: open repo in VS Code, press F5 ("Run Extension") - or `xx dev`. New window = Extension
   Development Host; open any project folder in it.
4. `xx config example` (or command "VSCode Buttons: Create example config"), check buttons in footer left/right,
   "Buttons" activity bar icon, Explorer view, panel, editor title launcher.
5. Click button -> script runs in terminal with cwd = project root (`pwd` example button proves it).
6. "VSCode Buttons: Open editor" -> add/edit/delete button, Save, buttons update without reload.
7. Edit yaml by hand -> live reload; break yaml -> error in Output "VSCode Buttons".
8. Real install: `xx vsix install`, reload window; uninstall: `xx vsix uninstall`.
9. Full config reference (table of every field per type) + limits (no svg in footer, why).

## Order of work

1. `.nvmrc`, `.tool-versions`, `package.json`, tsconfig, esbuild, `.vscode/`, ignore files
2. `xx.ts` (xx skill rules), verify `--list` / `--gen`
3. config modules + tests
4. runner, statusbar, tree, quick pick, `extension.ts`
5. webview editor (load popover-vanilla-popconfirm / popover-vanilla-tooltip / stopsopa_icons skills first)
6. `examples/config.yaml`, `README.md`, `PLAN.md` (this plan, repo version)
7. after each finished change: commit message to queue via `commits_manager.sh push` (never `git commit`)

## Verification

- `xx typecheck`, `xx test` green
- `xx build` produces `dist/extension.js`; `xx package` produces `.vsix` without warnings about missing files
- `"$XX" --list` shows all commands, `--gen` of each shows correct escaping
- manual (by user, no browser/UI launch by me): README steps 3-8 in Extension Development Host

## Status: implemented, differences from the plan above

- bundle is `dist/extension.cjs` (not `.js`): `package.json` has `"type": "module"` so node runs `esbuild.ts` and tests
  as ES modules without warnings, VS Code still needs CommonJS
- `icon` accepts also `{ light, dark }`: svg is rendered as an image, `currentColor` doesn't follow the theme
- added command `vscodeButtons.openProjectEditor` (form for `.vscode/buttons.yaml`) and `vscodeButtons.showOutput`
- project config is loaded only in trusted workspaces (it runs scripts), setting `vscodeButtons.projectConfig` turns it off
- run mode `terminal` writes a small launcher script to the temp directory and types only `/bin/bash '<launcher>'`
  into the terminal: reused terminal gets fresh cwd / env, selected text with quotes and new lines is safe
- added `src/run/shell.ts` (quoting, pure, tested) and `src/placements/icons.ts` (icon + tooltip shared by tree and quick pick)
- tests are in one file `src/config/config.test.ts`
- `interestfor` polyfill is a vendored copy (`src/editor/webview/vendor/`), not loaded from CDN: webview has strict CSP
  and has to work offline
- plugin icon: `streamline-ultimate:command-button-keyboard` in `media/` (CC BY 4.0), `examples/icons/*.svg` are hand drawn
- manual verification in Extension Development Host not done yet (README, "Quick start")
- local config renamed to `.vscode/vscode_buttons.yaml` and it now REPLACES the global config in its project (was: merged
  by id). Editor has tabs "Global config" / "Local config", local one is created by "Migrate to local"
- `when.module`: path of ES module, `export default async (projectRoot) => boolean`, editor can create a template
- `~/` accepted in every path, also quoted inside of inline `command`
- `when.exists` removed, `when.module` is the only condition (config with `when.exists` is reported as an error)
