/**
 * Entry point of the "VSCode Buttons" extension.
 *
 * Purpose: user defines buttons in ~/.vscode_buttons/config.yaml (shared by all VS Code windows,
 * replaced per project by .vscode/vscode_buttons.yaml when that file exists) and this extension renders them in the
 * places VS Code allows (status bar, tree views in sidebar / explorer / scm / debug / panel, quick
 * pick) and runs their bash scripts from the root of the opened project.
 *
 * What happens in activate():
 *   1. create the pieces: Output channel, Runner, StatusBar, one ButtonsTree per tree view
 *   2. register commands (run, runById, open editor, add button, open yaml, reload, create example config)
 *   3. reload(): read the local config of the project, or the global one when there is none, filter by "when", hand buttons to all placements
 *   4. watch the config files, settings and workspace folders: any change -> reload()
 */
import * as vscode from "vscode";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { expandHome, globalConfigPath, PROJECT_CONFIG_RELATIVE } from "./config/paths.ts";
import { loadConfigFile, mergeButtons } from "./config/load.ts";
import { TREE_TYPES } from "./config/types.ts";
import type { Button, TreeType } from "./config/types.ts";
import { Runner } from "./run/runner.ts";
import { StatusBar } from "./placements/statusbar.ts";
import { ButtonsTree } from "./placements/tree.ts";
import { pickButton } from "./placements/quickpick.ts";
import { setIconCacheDir } from "./placements/icons.ts";
import { EditorPanel } from "./editor/panel.ts";
import type { EditorHost } from "./editor/panel.ts";
import { evaluateCondition } from "./run/condition.ts";

let buttons: Button[] = [];

function settings() {
  const config = vscode.workspace.getConfiguration("vscodeButtons");
  return {
    globalFile: globalConfigPath(config.get<string>("configPath"), os.homedir()),
    projectConfig: config.get<boolean>("projectConfig", true),
    showManageButton: config.get<boolean>("showManageButton", true),
  };
}

function projectFiles(): string[] {
  if (!settings().projectConfig || !vscode.workspace.isTrusted) {
    return [];
  }
  return (vscode.workspace.workspaceFolders ?? []).map((folder) =>
    path.join(folder.uri.fsPath, PROJECT_CONFIG_RELATIVE),
  );
}

// when.exists for one folder. Path: relative to the root of the project, ~/ or absolute.
// Plain path is checked directly, anything with glob characters through findFiles
async function existsMatches(pattern: string | undefined, folder: vscode.WorkspaceFolder): Promise<boolean> {
  if (!pattern) {
    return true;
  }

  const expanded = expandHome(pattern.trim(), os.homedir());
  if (path.isAbsolute(expanded)) {
    return fs.existsSync(expanded);
  }

  if (/[*?[\]{}]/.test(expanded)) {
    const found = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, expanded),
      "**/{node_modules,.git}/**",
      1,
    );
    return found.length > 0;
  }

  return fs.existsSync(path.join(folder.uri.fsPath, expanded));
}

// Button is visible when at least one opened folder passes all its conditions (when.exists and
// when.module). No condition: always visible. Failing module: hidden, with the reason to report
async function whenMatches(button: Button): Promise<{ visible: boolean; error?: string }> {
  const when = button.when;
  if (!when) {
    return { visible: true };
  }

  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    try {
      const exists = await existsMatches(when.exists, folder);
      if (!exists) {
        continue;
      }
      if (when.module) {
        const accepted = await evaluateCondition(when.module, folder.uri.fsPath);
        if (!accepted) {
          continue;
        }
      }
      return { visible: true };
    } catch (error) {
      return {
        visible: false,
        error: `button "${button.id}" hidden, when.module failed: ${(error as Error).message}`,
      };
    }
  }

  return { visible: false };
}

export function activate(context: vscode.ExtensionContext) {
  setIconCacheDir(path.join(context.globalStorageUri.fsPath, "icons"));

  const output = vscode.window.createOutputChannel("VSCode Buttons");
  const statusBar = new StatusBar();
  const runner = new Runner(output, (id, running) => statusBar.setRunning(id, running));

  const trees = new Map<TreeType, ButtonsTree>();
  for (const type of TREE_TYPES) {
    const tree = new ButtonsTree(type);
    trees.set(type, tree);
    context.subscriptions.push(vscode.window.registerTreeDataProvider(`vscodeButtons.${type}`, tree));
  }

  async function reload() {
    const home = os.homedir();
    const errors: string[] = [];
    let merged: Button[] = [];

    // local config of the project, when it exists, replaces the global one completely
    // (several folders in one window: buttons of all their local configs together)
    const localFiles = projectFiles().filter((file) => fs.existsSync(file));

    if (localFiles.length > 0) {
      for (const file of localFiles) {
        const projectResult = loadConfigFile({ file, home, source: "project" });
        merged = mergeButtons(merged, projectResult.buttons);
        errors.push(...projectResult.errors);
      }
    } else {
      const globalResult = loadConfigFile({ file: settings().globalFile, home, source: "global" });
      merged = globalResult.buttons;
      errors.push(...globalResult.errors);
    }

    const visible: Button[] = [];
    for (const button of merged) {
      const matches = await whenMatches(button);
      if (matches.visible) {
        visible.push(button);
      }
      if (matches.error) {
        errors.push(matches.error);
      }
    }
    buttons = visible;

    statusBar.update(buttons);
    for (const tree of trees.values()) {
      tree.update(buttons);
    }
    const hasEditorTitle = buttons.some((button) => button.types.includes("editorTitle"));
    vscode.commands.executeCommand("setContext", "vscodeButtons.has.editorTitle", hasEditorTitle);

    statusBar.setManage(settings().showManageButton);
    statusBar.setErrors(errors.length);
    if (errors.length > 0) {
      output.appendLine(`\n${new Date().toISOString()} config problems:`);
      for (const error of errors) {
        output.appendLine(`  ${error}`);
      }
    }
  }

  let timer: NodeJS.Timeout | undefined;
  function scheduleReload(changedFile?: string) {
    if (changedFile) {
      EditorPanel.fileChanged(changedFile);
    }
    clearTimeout(timer);
    timer = setTimeout(reload, 150);
  }

  // watchers depend on settings and workspace folders, so they are rebuilt when those change
  let watchers: vscode.Disposable[] = [];
  function watch() {
    for (const watcher of watchers) {
      watcher.dispose();
    }
    watchers = [];

    // project files are watched from the root of the folder: .vscode/ might not exist yet
    const targets = [
      { file: settings().globalFile, base: path.dirname(settings().globalFile), glob: path.basename(settings().globalFile) },
      ...projectFiles().map((file) => ({
        file,
        base: path.dirname(path.dirname(file)),
        glob: PROJECT_CONFIG_RELATIVE.split(path.sep).join("/"),
      })),
    ];

    for (const { file, base, glob } of targets) {
      const pattern = new vscode.RelativePattern(vscode.Uri.file(base), glob);
      const watcher = vscode.workspace.createFileSystemWatcher(pattern);
      watcher.onDidChange(() => scheduleReload(file));
      watcher.onDidCreate(() => scheduleReload(file));
      watcher.onDidDelete(() => scheduleReload(file));
      watchers.push(watcher);
    }
  }

  // what the builtin editor needs from here. Local file: of the first opened folder
  const editorHost: EditorHost = {
    extensionUri: context.extensionUri,
    files: () => {
      const folder = vscode.workspace.workspaceFolders?.[0];
      return {
        global: settings().globalFile,
        local: folder ? path.join(folder.uri.fsPath, PROJECT_CONFIG_RELATIVE) : undefined,
      };
    },
    onWritten: () => scheduleReload(),
  };

  async function runById(id: unknown) {
    const button = buttons.find((candidate) => candidate.id === id);
    if (button) {
      await runner.run(button);
    } else {
      vscode.window.showErrorMessage(`VSCode Buttons: button with id "${String(id)}" not found`);
    }
  }

  async function runPicked(onlyType?: "editorTitle") {
    const button = await pickButton(buttons, onlyType);
    if (button) {
      await runner.run(button);
    }
  }

  async function openConfigFile(file?: unknown) {
    const target = typeof file === "string" ? file : settings().globalFile;
    if (fs.existsSync(target)) {
      const document = await vscode.workspace.openTextDocument(target);
      await vscode.window.showTextDocument(document);
    } else {
      const answer = await vscode.window.showInformationMessage(
        `VSCode Buttons: ${target} doesn't exist yet`,
        "Create example config",
        "Open editor",
      );
      if (answer === "Create example config") {
        await createExampleConfig();
      } else if (answer === "Open editor") {
        EditorPanel.open(editorHost);
      }
    }
  }

  // copies examples/ shipped with the extension, never overwrites an existing config
  async function createExampleConfig() {
    const target = settings().globalFile;

    if (fs.existsSync(target)) {
      vscode.window.showInformationMessage(`VSCode Buttons: ${target} already exists, not touched`);
    } else {
      const examples = path.join(context.extensionUri.fsPath, "examples");
      const targetDir = path.dirname(target);
      fs.mkdirSync(targetDir, { recursive: true });
      fs.cpSync(path.join(examples, "icons"), path.join(targetDir, "icons"), { recursive: true, force: false });
      fs.copyFileSync(path.join(examples, "config.yaml"), target);
      scheduleReload(target);
    }

    await openConfigFile(target);
  }

  context.subscriptions.push(
    output,
    statusBar,
    runner,
    { dispose: () => watchers.forEach((watcher) => watcher.dispose()) },
    { dispose: () => clearTimeout(timer) },
    vscode.commands.registerCommand("vscodeButtons.run", () => runPicked()),
    vscode.commands.registerCommand("vscodeButtons.runEditorTitle", () => runPicked("editorTitle")),
    vscode.commands.registerCommand("vscodeButtons.runById", runById),
    vscode.commands.registerCommand("vscodeButtons.openEditor", () => EditorPanel.open(editorHost)),
    vscode.commands.registerCommand("vscodeButtons.addButton", () => EditorPanel.open(editorHost, { add: true })),
    vscode.commands.registerCommand("vscodeButtons.openProjectEditor", () =>
      EditorPanel.open(editorHost, { scope: "local" }),
    ),
    vscode.commands.registerCommand("vscodeButtons.openConfigFile", openConfigFile),
    vscode.commands.registerCommand("vscodeButtons.reload", reload),
    vscode.commands.registerCommand("vscodeButtons.createExampleConfig", createExampleConfig),
    vscode.commands.registerCommand("vscodeButtons.showOutput", () => output.show(true)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("vscodeButtons")) {
        EditorPanel.filesChanged();
        watch();
        scheduleReload();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      EditorPanel.filesChanged();
      watch();
      scheduleReload();
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      watch();
      scheduleReload();
    }),
  );

  watch();
  reload();
  watchOwnBundle(context);
}

// The code of an extension is loaded once, when the extension host starts. After a rebuild (xx build,
// xx watch, F5) or a reinstall the window keeps running the old code, while files of the webview are
// read fresh from disk: old code + new UI do not understand each other (editor opens empty).
// So: notice that the bundle on disk changed and offer the one click fix. "Restart Extension Host"
// restarts only extensions, the window, its tabs and terminals stay.
function watchOwnBundle(context: vscode.ExtensionContext) {
  const bundle = path.join(context.extensionUri.fsPath, "dist", "extension.cjs");
  let asked = false;
  let timer: NodeJS.Timeout | undefined;

  try {
    const watcher = fs.watch(path.dirname(bundle), (_event, name) => {
      if (name !== path.basename(bundle) || asked) {
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(async () => {
        asked = true;
        const answer = await vscode.window.showInformationMessage(
          "VSCode Buttons was rebuilt. This window still runs the old code.",
          "Restart extensions",
        );
        if (answer) {
          await vscode.commands.executeCommand("workbench.action.restartExtensionHost");
        } else {
          asked = false;
        }
      }, 500);
    });

    context.subscriptions.push({
      dispose: () => {
        clearTimeout(timer);
        watcher.close();
      },
    });
  } catch {
    // directory can not be watched: user reloads by hand
  }
}

export function deactivate() {}
