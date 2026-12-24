# Review

State on 2026-12-24, after the first day of work. Review of the whole project by reading the code (about 3700 lines
of own code), plus what was executed for this review:

| check                              | result                                                        |
| ---------------------------------- | ------------------------------------------------------------- |
| `tsc --noEmit`                     | clean                                                         |
| `node --test "src/**/*.test.ts"`   | 29 pass, 0 fail                                               |
| `prettier --check .`               | 11 files not formatted                                        |
| `npm audit`                        | 12 vulnerabilities (4 moderate, 8 high), all in devDependencies |
| GitHub Actions, workflow `release` | run 51508676885 green: release `v1.0.0` has both `.vsix` files   |

**What the checks do not cover.** Tests exist only for the pure modules (config, quoting, svg, condition). Nothing
tests the extension inside of VS Code and nothing tests the webview editor (about 900 lines of `editor.js`). Those
parts were written without being run by their author; what works there is known only from manual clicking. Every
finding below marked _(not reproduced)_ comes from reading the code, not from seeing it fail.

Order inside of each chapter: most important first.

## 1. Security

### 1.1 Local config runs code by itself when a folder is opened

`.vscode/vscode_buttons.yaml` belongs to the project, so it arrives with `git clone`. Its `command` / `script` run
only after a click. But `when.module` is imported and executed on every load of the config
(`src/extension.ts`, `whenMatches` -> `src/run/condition.ts`), with no click, as soon as the workspace is trusted.
Somebody else's repository can therefore execute node code in the extension host the moment its folder is trusted.

Workspace trust is the only guard today. VS Code itself asks separately before running tasks automatically on folder
open, for this reason.

Fix options: ignore `when.module` of a local config unless a setting allows it; or ask once per file (remember hash
of the module + config in `globalState`); at least say it in the trust description of `package.json`.

### 1.2 `when.module` runs inside of the extension host

A condition with an endless synchronous loop freezes all extensions of the window; the 5 second timeout in
`evaluateCondition` only stops waiting, it can not stop the function. A throwing top level import is caught, a
`process.exit()` is not. Running conditions in a child process (`node file.mjs <root>`, exit code = answer) would
isolate both, and would also make changes in files imported by the module visible (see 2.6).

### 1.3 Rewriting `~/` inside of inline commands changes what user wrote

`expandTildeInCommand` (`src/run/shell.ts`) replaces every `"~/` and `'~/` with the home directory. It can not know
whether the quote opens a path: `echo "~/ is your home"`, a heredoc, or a string for another program are rewritten
too. And the home path is pasted into a double quoted string as it is: a home directory containing `$`, a backtick
or `"` would be interpreted by bash. Rare, but it is silent. Safer: export `HOME`-based variable and document
`"${HOME}/..."`, or do the rewrite only when the quoted word is the whole argument.

### 1.4 Editor Save replaces a broken yaml

When the yaml of a config can not be parsed, the editor shows a warning and the next Save writes a fresh document
over it (`updateButtons`, branch "not usable"). Everything in the file which was not a button is lost. A copy
(`config.yaml.bak`) before such a write costs one line.

## 2. Bugs and wrong behaviour

### 2.1 Editor ignores the rules the extension uses for the local config

`projectFiles()` in `src/extension.ts` returns nothing when the workspace is not trusted or setting
`vscodeButtons.projectConfig` is off: the local config is then not used. The editor (`editorHost.files`) doesn't
look at either: it offers "Migrate to local", shows the local tab, and the global tab says "Not used in this
project" although it is the one in use. Both sides should ask one function.

### 2.2 Editor doesn't know about `defaults`

The editor works on raw buttons and never reads `defaults` of the file.

- Save validates raw buttons (`validateButtons`): a button which gets its `command` / `script` from `defaults` is
  accepted by the loader and refused by the editor.
- Visibility of fields uses raw values: with `defaults.run: background` the `terminal.*` fields are shown,
  with `defaults.type: sidebar` the status bar fields are shown.
- `defaults` itself can be edited only by hand.

### 2.3 Opening the editor from a command can show a false "changed on disk" notice

`EditorPanel.open(host, { scope })` with the panel already opened sends `load` with `external: true` (to protect
unsaved changes). With unsaved changes in that scope the webview then shows "The file changed on disk..." although
nothing changed. Needs its own message type ("just switch the tab"). _(not reproduced)_

### 2.4 A reused terminal gets the next command typed into a running one

Run mode `terminal` with `reuse: true` does `terminal.sendText(...)` (`src/run/runner.ts`). If the previous script
in that terminal still runs (a watcher, a server, a prompt), the new command line is typed into its stdin. The
extension doesn't know whether the terminal is idle. Options: shell integration API
(`terminal.shellIntegration.executeCommand`, tells when a command ended), or a button option "restart": dispose the
terminal and start a new one.

Related: the map of reused terminals lives in memory. After `Restart Extension Host` the terminals survive and the
map doesn't, so every button opens a second terminal with the same name. Looking up `vscode.window.terminals` by
name fixes it.

### 2.5 Background runs can not be stopped and are not limited

`run: background` spawns a process and forgets it: no cancel, a second click starts a second copy, nothing is
killed when the window closes or extensions restart. The spinner is a boolean, with two runs of one button the
first finished run removes it. Minimum: keep the child per button, second click offers "Stop / Run another".

### 2.6 Conditions are evaluated only on reload of the config

A button with `when.module` appears / disappears only when a config file changes or after `Reload config`. Creating
`package.json` in the project doesn't show the example button until then. Files imported by the condition module
are cached by node for the life of the extension host (only the module itself is re-imported, by `?mtime=`), and
every edit of the module leaves one more copy of it in memory. Also: with no folder opened a button with a
condition is always hidden, which is nowhere documented.

### 2.7 Any message from the extension rebuilds the whole form

`refresh()` in `editor.js` re-renders list and form on every `load` and `saved`. A change of the other config on
disk while typing drops the focus and the caret. Same for checking a box in `type (where)` with the keyboard: the
form is rebuilt, focus is gone. _(not reproduced)_

### 2.8 Opening the editor during a rebuild can fail

`esbuild.ts` in watch mode deletes `dist/webview` and copies it again. `EditorPanel.html()` reads `editor.html`
with no error handling: in that moment the command fails with a raw exception. Copy over instead of delete + copy,
and catch in `html()`.

### 2.9 Small ones

- `recolorSvg` (`src/placements/svg.ts`) compares colors as text: `#000` and `#000000`, or `black`, in one file
  count as two colors and the icon is not recolored. Normalizing the few common forms is enough.
- Generated icons in the storage directory are never removed (one pair per version of every svg).
- `watchOwnBundle` asks again after every rebuild when its notification was dismissed; in `xx watch` that is every
  save.
- Unknown keys in yaml (`tooltop:`) are ignored silently. A warning in Output would catch typos.
- `package.json` has `"engines": { "node": ">=24" }`. For an extension that field says nothing true (the code runs
  on the node of VS Code), and it is published with the manifest.
- Confirmation quick pick has `Run` as the first, preselected row: Enter right after an accidental click runs it.
  For a guard `Cancel` first is the safer default.

## 3. Not tested, not verified

- **Windows.** Everything goes through `bash` (`/bin/bash` on mac / linux, `bash` from PATH on Windows), paths are
  quoted for bash, `xx.ts` finds VS Code with `mdfind`. Never run there. Either test it or say "macOS / Linux" in
  README and in `package.json` description.
- **Linux**: expected to work, never run.
- **Webview editor**: tabs, migrate, diagrams in tooltips, color picker, "Create..." of a condition module. Its
  model functions (`getPath`, `setPath`, `readField`, `writeField`, `applyLoad`) are pure and could move to a module
  tested by `node --test`, like `src/config`.
- **Extension host**: activation, placements, runner. One smoke test with `@vscode/test-electron` (activate, load a
  config, assert commands and status bar items) would catch the class of error "works in tests, broken in VS Code".
- **Minimal VS Code version**: `engines.vscode` says `^1.90.0`, tried only on 1.149. The dynamic `import()` used
  for `when.module` and popover / anchor positioning css used by the editor depend on the Electron inside.

## 4. Code and repository

- **Formatting**: 11 files fail `prettier --check`. Run `xx format` once, then add the check to `ci.yml`, otherwise
  it drifts again.
- **No linter.** `tsc` is strict, but there is no eslint; `editor.js` (plain JavaScript, the biggest file) has no
  static check at all. `// @ts-check` + a `jsconfig` or moving it to TypeScript in the existing esbuild step.
- **`editor.js` is one 900 line file** holding field definitions, model, rendering, tabs and messaging. The field
  definitions (`FIELDS`, `INFO`, `TYPE_WHERE`, diagram data) are data and could be their own file.
- **Protocol of the editor is described twice**: the comment at the top of `panel.ts` and the handlers in
  `editor.js`, typed only on the extension side. The empty editor after a rebuild (old code + new UI) was this
  protocol changing. A `version` in the first message, checked by the webview, would turn that into a readable
  "restart extensions" notice.
- **Tests are in one file** `src/config/config.test.ts`, which also tests `src/run` and `src/placements`.
- **`npm audit`**: 12 findings, all through `@vscode/vsce` / `ovsx` (build tools, not shipped: the `.vsix` contains
  only the bundle). Still worth `npm audit fix` and a look at what remains.
- **Vendored files** in `src/editor/webview/` (`popover.css`, `vanilla-tabs.*`, `interestfor.min.js`) have no
  recorded version or update procedure. `interestfor` is BSD licensed, its header points to a LICENSE file which is
  not in this repository.
- `.gitignore` lists `xx_generated.sh`, which xx writes to `.git/`: unused line.

## 5. Release and publishing

### 5.1 Pipeline works up to the GitHub release, registries never ran

Checked on the real run (51508676885): release-please, type check, tests, bundle, package and upload are green,
release `v1.0.0` has `vscode-buttons-1.0.0.vsix` and `vscode-buttons.vsix`. The two registry steps finished as
"skipped with a warning" because secrets `OVSX_PAT` and `VSCE_PAT` are not set, so the commands `ovsx publish` /
`vsce publish` themselves have never been executed. Nothing is published to Open VSX or the Marketplace.

### 5.2 Links at the top of README point to pages which don't exist yet

Marketplace and Open VSX links are built from `publisher` + `name`. They return 404 until the first publish, and
stay wrong if the publisher id `stopsopa` turns out to be taken in either registry. Until then README should say
"not published yet" or not show them.

### 5.3 First version is 1.0.0

Two `feat!` commits were in the history, so the first release became `1.0.0`, for something one day old with
the open points of this review. It is released, nothing to undo; just know that the next breaking change is `2.0.0`.

### 5.4 Marketplace page

- no `"icon"` in `package.json` (PNG, at least 128x128): the page shows a placeholder
- `description` of `package.json` still describes the first version (no local config, no conditions)
- README is the page: it starts well, but half of it is the `# dev` chapter, which a user of the Marketplace
  doesn't need. `--readme-path` of vsce can publish a shorter file
- `categories: ["Other"]` only

### 5.5 Workflow details

- `permissions` are set for the whole workflow: job `build` gets `pull-requests: write` it doesn't need
- `vsce package` runs `vscode:prepublish`, which bundles again right after the explicit bundle step
- `ci.yml` has no `pull_request` trigger (on purpose, see `RELEASE.md`): pull requests from forks are not checked

## 6. Documentation

- `PLAN.md`: the upper part is the original plan (`.vscode/buttons.yaml`, merge by id, `when.exists`), corrections
  are appended at the bottom. Somebody reading from the top gets a design which no longer exists. Either rewrite
  to the current state or rename to what it is, a history.
- `examples/config.yaml` line 5 names the command `Open editor (global config)`; it is `Manage buttons (open
  editor, global config)` now. This comment is copied into every user's config.
- README, `CONFIG.md`, `DEV.md`, `PUBLISH.md`, `RELEASE.md`, `PLAN.md`: six documents for a small extension, with
  the install / reload instructions repeated in three of them. They already disagree in details (Reload Window vs
  Restart Extension Host).

## 7. Ideas, not defects

- right click on a button in a tree view -> "Edit this button" (open the editor on it), "Run", "Copy id"
- "Run" inside of the editor, to try a button before saving
- running state for buttons in tree views (spinner icon), not only in the status bar
- real icons in the status bar: only possible through an icon font declared in `package.json`; a fixed set of
  slots filled at runtime would work for one-color svg after a window reload. Considered at the start, skipped
- `position.before` / `position.after` another button instead of numeric priority
- import of existing `tasks.json` tasks / npm scripts as buttons

## Suggested order

1. 5.1 + 5.2: set the tokens of the registries (or drop their links from README), publish
2. 1.1: decide how a local `when.module` is allowed to run
3. 2.1, 2.2: editor and extension agree about local config and `defaults`
4. 2.4, 2.5: terminal reuse and background processes
5. tests for the editor model + one smoke test in VS Code (chapter 3), prettier in CI (chapter 4)
6. the rest
