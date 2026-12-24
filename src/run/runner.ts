/**
 * Execution of a button: runs its bash script / inline command with cwd = root of the project opened
 * in this VS Code window.
 *
 * Steps of run():
 *   1. optional confirmation (confirm: true), a themed quick pick
 *   2. find the workspace folder: the only one, or in multi-root workspace the folder of the active
 *      file, or ask. No folder opened at all: home directory + warning
 *   3. build environment: user's "env" + VSCODE_BUTTONS_* variables describing the editor state
 *   4. execute in the mode of the button:
 *        terminal   - visible integrated terminal. A small launcher script is written to a temporary
 *                     directory (see shell.ts), so a reused terminal gets fresh cwd / env every time
 *        background - hidden process, output to the "VSCode Buttons" Output channel, spinner on the
 *                     status bar item, notification when exit code is not 0
 *        task       - VS Code task, visible in the tasks UI (terminate / rerun task work)
 */
import * as vscode from "vscode";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { expandHome } from "../config/paths.ts";
import type { Button } from "../config/types.ts";
import { bashArgs, expandTildeValue, launcherScript, shellQuote } from "./shell.ts";

const BASH = process.platform === "win32" ? "bash" : "/bin/bash";

export class Runner {
  private readonly output: vscode.OutputChannel;
  private readonly onRunning: (id: string, running: boolean) => void;
  private readonly terminals = new Map<string, vscode.Terminal>();
  private readonly launcherDir = path.join(os.tmpdir(), `vscode-buttons-${process.pid}`);
  private readonly disposables: vscode.Disposable[] = [];

  constructor(output: vscode.OutputChannel, onRunning: (id: string, running: boolean) => void) {
    this.output = output;
    this.onRunning = onRunning;

    this.disposables.push(
      vscode.window.onDidCloseTerminal((closed) => {
        for (const [name, terminal] of this.terminals) {
          if (terminal === closed) {
            this.terminals.delete(name);
          }
        }
      }),
    );
  }

  dispose() {
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    fs.rmSync(this.launcherDir, { recursive: true, force: true });
  }

  async run(button: Button): Promise<void> {
    if (button.confirm) {
      const confirmed = await this.confirm(button);
      if (!confirmed) {
        return;
      }
    }

    if (button.script && !fs.existsSync(button.script)) {
      vscode.window.showErrorMessage(`VSCode Buttons: script of button "${button.id}" not found: ${button.script}`);
      return;
    }

    const folder = await this.pickFolder();
    if (folder === null) {
      return;
    }

    let root = os.homedir();
    if (folder) {
      root = folder.uri.fsPath;
    } else {
      vscode.window.showWarningMessage(
        `VSCode Buttons: no folder opened, "${button.label}" runs in home directory ${root}`,
      );
    }

    // relative to the root of the project, ~/ and absolute paths work too
    const cwd = button.cwd ? path.resolve(root, expandHome(button.cwd.trim(), os.homedir())) : root;
    const env = this.buildEnv(button, root);
    const args = bashArgs(button, os.homedir());

    if (button.run === "background") {
      this.runBackground(button, cwd, env, args);
    } else if (button.run === "task") {
      await this.runTask(button, folder, cwd, env, args);
    } else {
      this.runTerminal(button, cwd, env, args);
    }
  }

  // Quick pick instead of a modal message: a modal one is a native dialog of the operating system,
  // which ignores the theme of VS Code. Quick pick is themed, shows what is going to be executed and
  // works with keyboard only: Enter runs, Esc cancels.
  private async confirm(button: Button): Promise<boolean> {
    const what = (button.script ?? button.command ?? "").trim().split("\n")[0];
    const run: vscode.QuickPickItem = { label: "$(play) Run", description: button.label, detail: what };
    const cancel: vscode.QuickPickItem = { label: "$(close) Cancel" };

    const picked = await vscode.window.showQuickPick([run, cancel], {
      title: `Run "${button.label}"?`,
      placeHolder: "Enter: run, Esc: cancel",
      ignoreFocusOut: false,
    });

    return picked === run;
  }

  // undefined: no folder opened. null: user cancelled the pick
  private async pickFolder(): Promise<vscode.WorkspaceFolder | undefined | null> {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length === 0) {
      return undefined;
    }
    if (folders.length === 1) {
      return folders[0];
    }

    const active = vscode.window.activeTextEditor?.document.uri;
    const ofActive = active ? vscode.workspace.getWorkspaceFolder(active) : undefined;
    if (ofActive) {
      return ofActive;
    }

    const picked = await vscode.window.showWorkspaceFolderPick({ placeHolder: "Run the button in which folder?" });
    return picked ?? null;
  }

  private buildEnv(button: Button, root: string): Record<string, string> {
    const editor = vscode.window.activeTextEditor;
    const isFile = editor?.document.uri.scheme === "file";
    const file = editor && isFile ? editor.document.uri.fsPath : "";

    return {
      ...Object.fromEntries(
        Object.entries(button.env).map(([name, value]) => [name, expandTildeValue(value, os.homedir())]),
      ),
      VSCODE_BUTTONS_ID: button.id,
      VSCODE_BUTTONS_WORKSPACE: root,
      VSCODE_BUTTONS_FILE: file,
      VSCODE_BUTTONS_RELATIVE_FILE: file ? path.relative(root, file) : "",
      VSCODE_BUTTONS_LINE: editor ? String(editor.selection.active.line + 1) : "",
      VSCODE_BUTTONS_SELECTION: editor ? editor.document.getText(editor.selection) : "",
    };
  }

  private runTerminal(button: Button, cwd: string, env: Record<string, string>, args: string[]) {
    fs.mkdirSync(this.launcherDir, { recursive: true, mode: 0o700 });
    const launcher = path.join(this.launcherDir, `${button.id}.sh`);
    fs.writeFileSync(launcher, launcherScript({ bash: BASH, cwd, env, args }), { mode: 0o600 });

    const name = button.terminal.name;
    let terminal = button.terminal.reuse ? this.terminals.get(name) : undefined;

    if (!terminal || terminal.exitStatus !== undefined) {
      terminal = vscode.window.createTerminal({ name, cwd });
      if (button.terminal.reuse) {
        this.terminals.set(name, terminal);
      }
    }

    terminal.show(!button.terminal.focus);

    const line = `${shellQuote(BASH)} ${shellQuote(launcher)}`;
    terminal.sendText(button.terminal.clear ? `clear; ${line}` : line);
  }

  private runBackground(button: Button, cwd: string, env: Record<string, string>, args: string[]) {
    this.output.appendLine(`\n[${button.id}] start: ${BASH} ${args.map(shellQuote).join(" ")}   (cwd: ${cwd})`);
    this.onRunning(button.id, true);

    const child = spawn(BASH, args, { cwd, env: { ...process.env, ...env } });

    child.stdout.on("data", (chunk: Buffer) => this.output.append(chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => this.output.append(chunk.toString()));

    let finished = false;
    const finish = (message: string, failed: boolean) => {
      if (finished) {
        return;
      }
      finished = true;
      this.onRunning(button.id, false);
      this.output.appendLine(`[${button.id}] ${message}`);

      if (failed) {
        vscode.window
          .showErrorMessage(`VSCode Buttons: "${button.label}" failed: ${message}`, "Show output")
          .then((answer) => {
            if (answer) {
              this.output.show(true);
            }
          });
      } else {
        vscode.window.setStatusBarMessage(`$(check) ${button.label} done`, 3000);
      }
    };

    child.on("error", (error) => finish(`error: ${error.message}`, true));
    child.on("close", (code, signal) => {
      if (code === 0) {
        finish("exit code 0", false);
      } else {
        finish(signal ? `killed by ${signal}` : `exit code ${code}`, true);
      }
    });
  }

  private async runTask(
    button: Button,
    folder: vscode.WorkspaceFolder | undefined,
    cwd: string,
    env: Record<string, string>,
    args: string[],
  ) {
    const task = new vscode.Task(
      { type: "vscodeButtons", id: button.id },
      folder ?? vscode.TaskScope.Global,
      button.label,
      "VSCode Buttons",
      new vscode.ShellExecution(BASH, args, { cwd, env }),
    );

    task.presentationOptions = {
      reveal: vscode.TaskRevealKind.Always,
      focus: button.terminal.focus,
      clear: button.terminal.clear,
      panel: button.terminal.reuse ? vscode.TaskPanelKind.Dedicated : vscode.TaskPanelKind.New,
    };

    await vscode.tasks.executeTask(task);
  }
}
