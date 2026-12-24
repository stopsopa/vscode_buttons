# VSCode Buttons

VS Code extension: your own buttons, each running any bash script (or inline command) from the **root directory of
the project opened in the window**.

| get it from | for | link |
| --- | --- | --- |
| VS Code Marketplace | VS Code | https://marketplace.visualstudio.com/items?itemName=stopsopa.vscode-buttons |
| Open VSX | VSCodium, Cursor, Windsurf, Gitpod, Theia | https://open-vsx.org/extension/stopsopa/vscode-buttons |
| GitHub release | `.vsix` file, any of the above | https://github.com/stopsopa/vscode_buttons/releases/latest |

**Not published yet**: the first two links start working after the first release reaches the registries
([RELEASE.md](RELEASE.md), "Tokens of the registries"). Until then: "Install from the GitHub repository" below.

What it offers:

- **buttons where you want them**: status bar (left / right, any order), own sidebar, sections inside of Explorer /
  Source Control / Run and Debug, bottom panel, editor title bar, quick pick list
- **one global config** `~/.vscode_buttons/config.yaml`: defined once, present in every VS Code window
- **local config per project** `.vscode/vscode_buttons.yaml`: when it exists, the project uses only its own buttons
- **builtin editor**: form to add / edit / reorder / delete buttons (status bar `⚙ Buttons`), no yaml by hand needed.
  Editing the yaml by hand works too, changes are picked up immediately
- **how it runs is up to the button**: visible terminal, hidden in background (output in Output panel), or VS Code task;
  optional confirmation before running
- **conditions**: `when.module` points to your ES module, `export default async (projectRoot) => boolean` decides in
  which projects the button is shown
- **icons**: one svg per button (recolored automatically for light / dark themes), or builtin codicons
- scripts get `VSCODE_BUTTONS_WORKSPACE`, `_FILE`, `_RELATIVE_FILE`, `_LINE`, `_SELECTION`, `_ID` in environment

All options: [CONFIG.md](CONFIG.md).

## Install

From the editor: Extensions view (`Cmd+Shift+X`), search **VSCode Buttons** (`stopsopa.vscode-buttons`), `Install`.
From a terminal: `code --install-extension stopsopa.vscode-buttons`.

Without a registry, newest build from the [release page](https://github.com/stopsopa/vscode_buttons/releases/latest), no node needed:

```sh
curl -fsSL -o vscode-buttons.vsix https://github.com/stopsopa/vscode_buttons/releases/latest/download/vscode-buttons.vsix
code --install-extension vscode-buttons.vsix --force
```

or download `vscode-buttons-x.y.z.vsix` there and in VS Code: Extensions view -> `...` -> `Install from VSIX...`.
Then `Cmd+Shift+P` -> `Developer: Restart Extension Host`. How releases are made: [RELEASE.md](RELEASE.md).

## Install from the GitHub repository

Prerequisites:

- node from `.nvmrc` (24.12.0)
- VS Code cli `code` in PATH. If `code --version` doesn't work in your terminal: in VS Code press `Cmd+Shift+P` and
  run `Shell Command: Install 'code' command in PATH`. (xx commands work without it: they find `Visual Studio Code.app` wherever it is installed, env var `VSCODE_BIN` forces
  a particular `code` binary.)

```sh
git clone https://github.com/stopsopa/vscode_buttons.git
cd vscode_buttons
npm install
npm run package                                      # builds vscode-buttons.vsix
code --install-extension vscode-buttons.vsix --force
```

Or install the file from the UI: Extensions view -> `...` -> `Install from VSIX...`.

With [xx](https://github.com/stopsopa/xx) the last three lines are one command (it also finds VS Code by itself):

```sh
xx "vsix install"
```

Then in every opened VS Code window: `Cmd+Shift+P` -> `Developer: Restart Extension Host`.

First buttons: `Cmd+Shift+P` -> `VSCode Buttons: Create example config`, or `VSCode Buttons: Add button...`.

Update: `git pull`, install again the same way. Uninstall: `xx "vsix uninstall"` or
`code --uninstall-extension stopsopa.vscode-buttons`.

## Commands of the extension

`Cmd+Shift+P`, then:

| command                                                                      | what                                                            |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `VSCode Buttons: Run button...`                                              | pick any button from a list                                     |
| `VSCode Buttons: Add button...`                                              | editor with a new button ready to fill                          |
| `VSCode Buttons: Manage buttons (open editor, global config)`                | form for `~/.vscode_buttons/config.yaml`                        |
| `VSCode Buttons: Manage buttons (open editor, local config of this project)` | the same editor, tab of `<project>/.vscode/vscode_buttons.yaml` |
| `VSCode Buttons: Open config file (yaml)`                                    | the global yaml in text editor                                  |
| `VSCode Buttons: Reload config`                                              | force reload (normally automatic)                               |
| `VSCode Buttons: Create example config`                                      | copy the example when no config exists                          |
| `VSCode Buttons: Show output`                                                | Output channel: errors, background runs                         |

## Where `~/` works

Everywhere a path is expected: `script`, `icon`, `cwd`, `when.module`, items of `args` and values of
`env` which start with `~/`, setting `vscodeButtons.configPath`.

Also inside of inline `command`, where bash alone would not do it: bash expands `~/` only when it is **not** quoted, so
`"~/my dir/x.sh"` normally fails with "No such file or directory". The extension rewrites a quote followed by `~/`
(`"~/` and `'~/`) to the real home directory before running, the rest of the command is left to bash.

# dev

All commands are in the `xx` menu (`xx.ts`), ordered from most to least used. Run `xx` and pick, or `xx <name>`.
`xx help` prints what is where.

### 1. Install dependencies and build

```sh
xx install
xx build
```

### 2. Load the extension from source

```sh
xx dev                        # installs dependencies when missing, builds, opens a new VS Code window
xx dev /path/to/any/project   # the same, the new window opens that project
```

The new window is titled **[Extension Development Host]**. The extension is loaded there straight from this
directory, nothing is installed into your normal VS Code. Close the window and it is gone.

The same without terminal: open this repository in VS Code, press `F5`.

Step by step what to click to see everything working: [DEV.md](DEV.md).

### 3. After changing the code of the extension

With `F5` / `xx watch` running the build is automatic. In the dev host window run `Developer: Reload Window`
(`Cmd+R`) to load the new build.

Lighter than reloading the window: `Cmd+Shift+P` -> **`Developer: Restart Extension Host`**. It restarts only
extensions: the window, its tabs and terminals stay, VS Code is not restarted. The extension notices its own rebuild
and offers a `Restart extensions` button in a notification, which does the same.

When a reload is needed:

| you did                                              | reload needed                                    |
| ---------------------------------------------------- | ------------------------------------------------ |
| changed anything in `src/` and rebuilt               | yes, in the dev host window                      |
| `xx "vsix install"` / `xx "vsix uninstall"`          | yes, in every opened window                      |
| edited `config.yaml` / `.vscode/vscode_buttons.yaml` | no, picked up immediately                        |
| edited a `when.module` file                          | no restart, only `VSCode Buttons: Reload config` |

A forgotten reload looks like this: the editor of buttons opens empty ("No buttons yet") although the config has
buttons. New UI is talking to old code.

## Credits

Extension icon: "command-button-keyboard" from [Streamline Ultimate free icons](https://github.com/webalys-hq/streamline-vectors),
license [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
