# VSCode Buttons

VS Code extension: any number of your own buttons, each running any bash script. The script is always executed from
the **root directory of the project opened in the given VS Code window**.

Buttons are defined once, globally, in `~/.vscode_buttons/config.yaml` and appear in every VS Code window. The
extension has a builtin editor (form) for that file, editing yaml by hand works too.

- [Quick start (how to test it)](#quick-start-how-to-test-it)
- [Where a button can be placed](#where-a-button-can-be-placed)
- [Config reference](#config-reference)
- [Environment variables given to the script](#environment-variables-given-to-the-script)
- [Builtin editor](#builtin-editor)
- [Commands of the extension](#commands-of-the-extension)
- [Local config of a project](#local-config-of-a-project)
- [Condition module (`when.module`)](#condition-module-whenmodule)
- [Where `~/` works](#where--works)
- [Limits of VS Code](#limits-of-vs-code)
- [Development](#development)

## Quick start (how to test it)

Prerequisites:

- node from `.nvmrc` (24.12.0)
- VS Code cli `code` in PATH. If `code --version` doesn't work in your terminal: in VS Code press `Cmd+Shift+P` and
  run `Shell Command: Install 'code' command in PATH`. (xx commands work without it: they find `Visual Studio Code.app` wherever it is installed, env var `VSCODE_BIN` forces
  a particular `code` binary.)

### 1. Install dependencies and build

```sh
xx install
xx build
```

### 2. Start VS Code with the extension loaded (nothing is installed yet)

Either of:

- open this repository in VS Code and press `F5` (launch configuration "Run Extension"). It starts the build in watch
  mode and opens a second window titled **[Extension Development Host]**
- or from terminal: `xx dev` (opens the dev host with this repository), `xx dev /path/to/any/project` (opens the dev
  host with that project)

The extension lives only in that second window. In it open any project folder (`File -> Open Folder...`).

### 3. Create the example config

In the dev host window: `Cmd+Shift+P` -> `VSCode Buttons: Create example config`
(the same from terminal: `xx "config example"`).

It creates `~/.vscode_buttons/config.yaml` + `~/.vscode_buttons/icons/` and opens the yaml. An existing config is never
overwritten.

### 4. Check that the buttons are there

| Where to look                                              | What you should see                           |
| ---------------------------------------------------------- | --------------------------------------------- |
| status bar (footer), left                                  | `pwd` with a folder icon                      |
| status bar (footer), right                                 | green `bg` with a rocket                      |
| activity bar (the column of big icons), new icon "Buttons" | group `Git` with two buttons, `npm scripts`\* |
| Explorer sidebar, section "Buttons" at the bottom          | `git status` with svg icon                    |
| bottom panel (where Terminal is), tab "Buttons"            | `git status`                                  |
| top right corner of any opened file (editor title bar)     | ⚡ icon, runs `git log (last 10)`             |
| `Cmd+Shift+P` -> `VSCode Buttons: Run button...`           | list of all buttons                           |

\* `npm scripts` is visible only when the opened project has `package.json` in its root (`when.exists`).

### 5. Click them

- `pwd`: a terminal opens and prints `cwd`: it has to be the root of the project opened in this window. That is the
  proof scripts run from the project directory.
- `bg`: nothing opens, the button gets a spinner for 2 seconds, then "done" appears shortly in the status bar. Output:
  `View -> Output`, choose "VSCode Buttons" in the dropdown.
- `git log (last 10)`: asks "Run?" first (`confirm: true`), then runs as a VS Code task.

### 6. Test the builtin editor

`Cmd+Shift+P` -> `VSCode Buttons: Manage buttons (open editor, global config)` (or the gear icon in the header of any "Buttons" view).

1. press `Add`: new button appears in the list, form on the right
2. change `text`, check more boxes in `type (where)`, press `Save`
3. the button appears immediately in the chosen places, no reload
4. select it, `Delete` -> small confirmation next to the button -> `Yes, delete` -> `Save`
5. button `Open <path of the config>` (top right) shows the file: your comments in it are still there

### 7. Test live reload and error reporting

Edit `~/.vscode_buttons/config.yaml` by hand (`xx "config open"`), save: buttons change at once.

Break it (e.g. remove `command` from one button), save: the other buttons still work, a yellow `⚠ Buttons: 1` appears
on the right of the status bar, click on it shows the reason in Output.

### 8. After changing the code of the extension

With `F5` / `xx watch` running the build is automatic. In the dev host window run `Developer: Reload Window`
(`Cmd+R`) to load the new build.

### 9. Install for real

```sh
xx "vsix install"
```

It builds `vscode-buttons.vsix` and installs it into your VS Code. Then run `Developer: Reload Window` in every opened
window. Uninstall: `xx "vsix uninstall"`.

## Where a button can be placed

`type` of a button, one value or a list (the same button in several places):

| type          | where                                                                   | icon used       | position fields     |
| ------------- | ----------------------------------------------------------------------- | --------------- | ------------------- |
| `statusbar`   | footer of the window                                                    | `codicon`, text | `align`, `priority` |
| `sidebar`     | own "Buttons" icon in the activity bar                                  | svg / codicon   | `order`, `group`    |
| `explorer`    | "Buttons" section inside of Explorer                                    | svg / codicon   | `order`, `group`    |
| `scm`         | "Buttons" section inside of Source Control                              | svg / codicon   | `order`, `group`    |
| `debug`       | "Buttons" section inside of Run and Debug                               | svg / codicon   | `order`, `group`    |
| `panel`       | "Buttons" tab in the bottom panel                                       | svg / codicon   | `order`, `group`    |
| `editorTitle` | ⚡ launcher in the editor title bar (one button: runs it, more: a list) | svg / codicon   | -                   |
| `palette`     | only in the command `VSCode Buttons: Run button...`                     | svg / codicon   | -                   |

No `type` = `statusbar`. Every button, whatever its type, is in `Run button...`.

The sections ("Buttons" in Explorer etc.) can be dragged by their header to any other place of VS Code UI (other
sidebar, secondary sidebar, panel): that is a standard VS Code feature and gives even more positions.

## Config reference

```yaml
version: 1

defaults: # optional: any field of a button, applied to all of them
  run: terminal

buttons:
  - id: build
    script: ~/scripts/build.sh
```

| field               | type                    | default        | meaning                                                                                                                                 |
| ------------------- | ----------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | string                  | **required**   | unique, letters digits `_ . -`                                                                                                          |
| `label`             | string                  | `id`           | name in tree views and quick pick                                                                                                       |
| `tooltip`           | string                  | `label`        | shown on hover, markdown allowed. The script / command is always appended                                                               |
| `script`            | path                    | one of the two | bash script file, executed with `/bin/bash <script> <args>`                                                                             |
| `command`           | string                  | one of the two | inline bash, `/bin/bash -c <command>`, `args` are `$1`, `$2`...                                                                         |
| `args`              | list                    | `[]`           | arguments of the script                                                                                                                 |
| `cwd`               | path                    | project root   | relative to the root of the project, `~/...` or absolute |
| `env`               | map                     | `{}`           | extra environment variables                                                                                                             |
| `type`              | string or list          | `statusbar`    | where it is rendered, see the table above                                                                                               |
| `icon`              | path                    | -              | svg file, one is enough: a one-color svg is recolored automatically for light and dark themes, a multicolor one is shown as it is. Not used in the status bar. `{ light, dark }` with two files is still accepted and used as given |
| `codicon`           | string                  | -              | name of a [builtin icon](https://microsoft.github.io/vscode-codicons/dist/codicon.html) (`rocket`). Status bar icon, fallback elsewhere |
| `text`              | string                  | -              | status bar text next to the codicon. No codicon and no text: `label`                                                                    |
| `color`             | string                  | theme          | status bar text color: `#rrggbb` or theme color id (`charts.green`)                                                                     |
| `background`        | `warning`/`error`       | -              | status bar background (VS Code allows only these two)                                                                                   |
| `position.align`    | `left`/`right`          | `left`         | side of the status bar                                                                                                                  |
| `position.priority` | number                  | `0`            | status bar: higher = more to the left within its side                                                                                   |
| `position.order`    | number                  | `0`            | tree views: lower goes first, ties keep the order of the file                                                                           |
| `position.group`    | string                  | -              | tree views: collapsible node collecting buttons with the same group                                                                     |
| `run`               | see below               | `terminal`     | how the script is executed                                                                                                              |
| `terminal.name`     | string                  | `label`        | name of the terminal tab, buttons with the same name share one terminal                                                                 |
| `terminal.reuse`    | boolean                 | `true`         | `false`: new terminal for every click                                                                                                   |
| `terminal.focus`    | boolean                 | `true`         | `false`: terminal is shown but keyboard focus stays in the editor                                                                       |
| `terminal.clear`    | boolean                 | `false`        | clear the terminal before the run                                                                                                       |
| `confirm`           | boolean                 | `false`        | ask before execution: small list at the top with Run / Cancel (Enter runs, Esc cancels) |
| `when.exists`       | path or glob            | -              | condition. Empty: button is in every project. Set: button is shown only in projects containing that file, hidden in all others. Also `~/...` and absolute paths. `package.json` = file in the main directory of the project, `scripts/deploy.sh` = path inside of it, `**/*.tf` = pattern, any `.tf` file anywhere |
| `when.module`       | path                    | -              | your own condition: ES module, `export default async (projectRoot) => boolean`. See "Condition module" |
| `enabled`           | boolean                 | `true`         | `false`: kept in the file, not rendered                                                                                                 |

Paths in `script`, `icon` and `when.module`: absolute, `~/...` (home), or relative to the directory of the config file they are
written in.

`run`:

| value        | behaviour                                                                                                             |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `terminal`   | visible integrated terminal, you can interact with the script (prompts, Ctrl+C)                                       |
| `background` | hidden process. Output in `Output -> VSCode Buttons`, spinner on the status bar button, notification on exit code ≠ 0 |
| `task`       | VS Code task: visible in the tasks UI, `Tasks: Terminate Task` / `Rerun Last Task` work                               |

Keyboard shortcut for a button, in `keybindings.json`:

```json
{ "key": "cmd+alt+b", "command": "vscodeButtons.runById", "args": "build" }
```

## Environment variables given to the script

| variable                       | value                                            |
| ------------------------------ | ------------------------------------------------ |
| `VSCODE_BUTTONS_WORKSPACE`     | root of the project (also when `cwd` is changed) |
| `VSCODE_BUTTONS_FILE`          | absolute path of the file in the active editor   |
| `VSCODE_BUTTONS_RELATIVE_FILE` | the same, relative to the root of the project    |
| `VSCODE_BUTTONS_LINE`          | line of the cursor (from 1)                      |
| `VSCODE_BUTTONS_SELECTION`     | selected text                                    |
| `VSCODE_BUTTONS_ID`            | id of the button                                 |

Empty when there is no active editor. Several folders in one window (multi-root workspace): the folder of the active
file is used, when there is none you are asked. No folder opened at all: home directory, with a warning.

## Builtin editor

Ways to open it (form to add / edit / delete buttons in `~/.vscode_buttons/config.yaml`):

- click **⚙ Buttons** on the right of the status bar (always there, setting `vscodeButtons.showManageButton` hides it)
- `+` (new button) or gear icon in the header of any "Buttons" view
- `Cmd+Shift+P` -> `VSCode Buttons: Manage buttons (open editor, global config)` or `VSCode Buttons: Add button...`
- bottom of the list of `VSCode Buttons: Run button...`

What it has: list of buttons on the left (add, duplicate, move up / down, delete with
confirmation), form on the right with every field from the reference above. Fields which make no sense for the chosen
`type` / `run` are hidden. `?` next to a field explains it. `Browse...` picks a script or svg with a file dialog, svg
is previewed.

Save refuses invalid buttons and lists the reasons. It rewrites only `buttons` in the yaml: `version`, `defaults`, your
comments and the order of keys of existing buttons are kept.

## Commands of the extension

| command                                            | what                                      |
| -------------------------------------------------- | ----------------------------------------- |
| `VSCode Buttons: Run button...`                    | pick any button from a list               |
| `VSCode Buttons: Manage buttons (open editor, global config)`      | form for `~/.vscode_buttons/config.yaml`  |
| `VSCode Buttons: Manage buttons (open editor, local config of this project)` | the same editor, tab of `<project>/.vscode/vscode_buttons.yaml` |
| `VSCode Buttons: Open config file (yaml)`          | the global yaml in text editor            |
| `VSCode Buttons: Reload config`                    | force reload (normally automatic)         |
| `VSCode Buttons: Create example config`            | copy the example when no config exists    |
| `VSCode Buttons: Show output`                      | Output channel: errors, background runs   |

Settings: `vscodeButtons.configPath` (default `~/.vscode_buttons/config.yaml`), `vscodeButtons.projectConfig`
(default `true`).

## Local config of a project

`<project>/.vscode/vscode_buttons.yaml`, the same format as the global config.

**While this file exists, the project uses only the buttons defined in it. The global config is ignored in that
project** (not merged). Other projects are not affected. Delete the file and the project is back on global buttons.

How to get it: open the editor, in the tab "Global config" press **Migrate to local** (visible when a folder is opened
and it has no local config yet). It copies the whole global config to `.vscode/vscode_buttons.yaml` (paths which were
relative to `~/.vscode_buttons/` are rewritten to `~/.vscode_buttons/...`, so they still work) and adds a second tab
"Local config (this project)" with the same editor. From then on you manage both: the local tab for this project, the
global tab for all projects without a local config. The global tab says when it is not used in the current project.

Several folders in one window: buttons of all their local configs together; the editor edits the one of the first folder.

Because it can run scripts, the local config is loaded only in **trusted** workspaces.

## Condition module (`when.module`)

For rules a file check can not express. Path of an ES module, its default export decides:

```js
// ~/.vscode_buttons/when-deploy.mjs
import fs from "node:fs";
import path from "node:path";

export default async function (projectRoot) {
  // true: button shown in this project, false: hidden
  return fs.existsSync(path.join(projectRoot, "deploy.sh"));
}
```

```yaml
when:
  module: ~/.vscode_buttons/when-deploy.mjs
```

- called with the absolute path of the main directory of the project, on every reload of the config
- runs inside of VS Code (node.js): keep it fast, no answer in 5 seconds = hidden
- error in the module = button hidden, reason in `Output -> VSCode Buttons`
- after editing the module run `VSCode Buttons: Reload config`
- together with `when.exists`: both have to agree
- in the editor: `Create...` next to the field asks where to put it, writes a working example there, fills the field
  and opens the file

## Where `~/` works

Everywhere a path is expected: `script`, `icon`, `cwd`, `when.exists`, `when.module`, items of `args` and values of
`env` which start with `~/`, setting `vscodeButtons.configPath`.

Also inside of inline `command`, where bash alone would not do it: bash expands `~/` only when it is **not** quoted, so
`"~/my dir/x.sh"` normally fails with "No such file or directory". The extension rewrites a quote followed by `~/`
(`"~/` and `'~/`) to the real home directory before running, the rest of the command is left to bash.

## Limits of VS Code

These come from the extension API, not from this extension:

- **No svg in the status bar.** Status bar items are text + builtin codicons only. That is why a button has both
  `icon` (svg, everywhere else) and `codicon` / `text` (status bar).
- **svg is rendered as an image**, so `currentColor` in it can not follow the theme by itself. The extension works
  around it: a one-color svg (uses `currentColor`, one color, or no color at all) is recolored into two generated
  copies, dark gray for light themes and light gray for dark ones. A svg with two or more colors is left as it is.
- **Toolbars (editor title bar) are static**: an extension can't add buttons there at runtime. `editorTitle` is
  therefore one fixed ⚡ icon opening the list of buttons of that type.
- **Views are static too**: a tree view can be placed only where the extension declared it (sidebar, explorer, scm,
  debug, panel). You can still drag those views anywhere yourself.

## Development

Everything is in the `xx` menu (`xx.ts`):

| command               | what                                                    |
| --------------------- | ------------------------------------------------------- |
| `xx help`             | what is where                                           |
| `xx install`          | `npm install`                                           |
| `xx build`            | production bundle to `dist/`                            |
| `xx watch`            | rebuild on change                                       |
| `xx typecheck`        | `tsc --noEmit`                                          |
| `xx test`             | unit tests (`node:test`)                                |
| `xx format`           | prettier                                                |
| `xx dev [dir]`        | build + open Extension Development Host                 |
| `xx package`          | `vscode-buttons.vsix`                                   |
| `xx "vsix install"`   | package + install to your VS Code                       |
| `xx "vsix uninstall"` | uninstall                                               |
| `xx "config example"` | create `~/.vscode_buttons/config.yaml` from `examples/` |
| `xx "config open"`    | open the global config in VS Code                       |
| `xx publish`          | publish to the Marketplace                              |

Layout:

```
src/extension.ts          entry: commands, reload, file watchers
src/config/               types, paths, validation, loading, saving of yaml (no vscode import, unit tested)
src/run/                  runner.ts (terminal / background / task), shell.ts (quoting, unit tested)
src/placements/           statusbar, tree views, quick pick
src/editor/panel.ts       extension side of the builtin editor
src/editor/webview/       its UI: plain html / js / css, copied to dist/webview
examples/                 example config + icons, shipped with the extension
esbuild.ts                build script
```

Design and decisions: [PLAN.md](PLAN.md).

## Credits

Extension icon: "command-button-keyboard" from [Streamline Ultimate free icons](https://github.com/webalys-hq/streamline-vectors),
license [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
