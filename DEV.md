# Try it

Shortest path from fresh checkout to clicking a button. Details and config reference: [README.md](README.md).

Commands in the `xx` menu are ordered from the fastest way to see it working (top) to rarely used (bottom).

## 1. Node

```sh
nvm use            # node 24.12.0 from .nvmrc
```

## 2. Start VS Code with the extension loaded

One command: installs dependencies when missing, builds, opens the dev host.

```sh
xx dev                        # dev host opens this repository
xx dev /path/to/any/project   # dev host opens that project
```

A new window titled **[Extension Development Host]** opens. The extension exists only in that window, nothing is
installed into your normal VS Code.

`xx dev` prints which VS Code it uses (`VS Code cli: ...`). Wrong one or not found:

```sh
export VSCODE_BIN="/path/to/Visual Studio Code.app/Contents/Resources/app/bin/code"
```

Alternative without terminal: open this repository in VS Code and press `F5`.

## 3. Create example buttons

In the dev host window: `Cmd+Shift+P` -> `VSCode Buttons: Create example config`.

Creates `~/.vscode_buttons/config.yaml` and `~/.vscode_buttons/icons/`, opens the yaml. Existing config is never
overwritten (then just add buttons to yours).

## 4. Look for the buttons

| Where                                                  | Expected                                  |
| ------------------------------------------------------ | ----------------------------------------- |
| status bar, left                                       | `pwd`                                     |
| status bar, right                                      | green `bg`                                |
| activity bar, new "Buttons" icon                       | group `Git` with 2 buttons                |
| Explorer, section "Buttons" at the bottom              | `git status` with svg icon                |
| bottom panel, tab "Buttons"                            | `git status`                              |
| top right corner of an opened file                     | ⚡ icon                                   |
| `Cmd+Shift+P` -> `VSCode Buttons: Run button...`       | all buttons                               |

`npm scripts` button shows only when the opened project has `package.json` in its root.

## 5. Click

1. `pwd` -> terminal opens, `cwd` printed there has to be the root of the project opened in this window
2. `bg` -> spinner for 2 seconds, no terminal. Output: `View -> Output` -> "VSCode Buttons"
3. ⚡ (`git log`) -> asks "Run?", then runs as a task

## 6. Builtin editor

Ways to open it (form to add / edit / delete buttons in `~/.vscode_buttons/config.yaml`):

- click **⚙ Buttons** on the right of the status bar (always there, setting `vscodeButtons.showManageButton` hides it)
- `+` (new button) or gear icon in the header of any "Buttons" view
- `Cmd+Shift+P` -> `VSCode Buttons: Manage buttons (open editor, global config)` or `VSCode Buttons: Add button...`
- bottom of the list of `VSCode Buttons: Run button...`

1. `Add` -> change `text` -> check more boxes in `type (where)` -> `Save`
2. the new button appears at once in the chosen places
3. select it -> `Delete` -> `Yes, delete` -> `Save`
4. button `Open <path of the config>` (top right): comments in the file are still there

## 7. Edit yaml by hand

```sh
xx "config open"
```

Change something, save: buttons update immediately. Remove `command` from one button, save: the rest still works,
yellow `⚠ Buttons: 1` appears in the status bar on the right, click it to see why.

## After changing the code of the extension

Code of an extension is loaded once, when the window starts. New build on disk does nothing until extensions are
restarted. No restart of VS Code needed:

```sh
xx watch     # keep running in one terminal (F5 does it by itself), or xx build once
```

Then in the window where the extension runs, either:

- click **Restart extensions** in the notification "VSCode Buttons was rebuilt" (the extension shows it by itself)
- `Cmd+Shift+P` -> `Developer: Restart Extension Host`: restarts only extensions, window, tabs and terminals stay
- `Cmd+Shift+P` -> `Developer: Reload Window` (`Cmd+R` in the dev host): reloads that one window

Symptom of a forgotten restart: the editor of buttons opens empty ("No buttons yet") although the config has buttons,
because the new UI talks to the old code.

Before commit: `xx typecheck` and `xx test`.

## Install into your normal VS Code

```sh
xx "vsix install"     # then "Developer: Restart Extension Host" in every opened window
xx "vsix uninstall"
```

## Something is wrong

- no buttons at all: `Cmd+Shift+P` -> `VSCode Buttons: Show output`
- extension itself crashed: in the dev host `Help -> Toggle Developer Tools` -> Console
- editor form looks broken: `Cmd+Shift+P` -> `Developer: Open Webview Developer Tools`
