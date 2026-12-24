/**
 * Entry point of the "VSCode Buttons" extension.
 *
 * Purpose: user defines buttons in ~/.vscode_buttons/config.yaml (shared by all VS Code windows,
 * optionally extended per project by .vscode/buttons.yaml) and this extension renders them in the
 * places VS Code allows (status bar, tree views in sidebar / explorer / scm / debug / panel, quick
 * pick) and runs their bash scripts from the root of the opened project.
 *
 * What happens in activate():
 *   1. create the pieces: Output channel, Runner, StatusBar, one ButtonsTree per tree view
 *   2. register commands (run, runById, open editor, add button, open yaml, reload, create example config)
 *   3. reload(): read global + project configs, filter by "when", hand buttons to all placements
 *   4. watch the config files, settings and workspace folders: any change -> reload()
 */
import * as vscode from "vscode";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { globalConfigPath, PROJECT_CONFIG_RELATIVE } from "./config/paths.ts";
import { loadConfigFile, mergeButtons } from "./config/load.ts";
import { TREE_TYPES } from "./config/types.ts";
import type { Button, TreeType } from "./config/types.ts";
import { Runner } from "./run/runner.ts";
import { StatusBar } from "./placements/statusbar.ts";
import { ButtonsTree } from "./placements/tree.ts";
import { pickButton } from "./placements/quickpick.ts";
import { setIconCacheDir } from "./placements/icons.ts";
import { EditorPanel } from "./editor/panel.ts";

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

// when.exists: plain relative path is checked directly, anything with glob characters through findFiles
async function whenMatches(button: Button): Promise<boolean> {
  const pattern = button.when?.exists;
  if (!pattern) {
    return true;
  }

  const folders = vscode.workspace.workspaceFolders ?? [];
  const isGlob = /[*?[\]{}]/.test(pattern);

  for (const folder of folders) {
    if (isGlob) {
      const found = await vscode.workspace.findFiles(
        new vscode.RelativePattern(folder, pattern),
        "**/{node_modules,.git}/**",
        1,
      );
      if (found.length > 0) {
        return true;
      }
    } else if (fs.existsSync(path.join(folder.uri.fsPath, pattern))) {
      return true;
    }
  }

  return false;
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
    const globalResult = loadConfigFile({ file: settings().globalFile, home, source: "global" });

    let merged = globalResult.buttons;
    const errors = [...globalResult.errors];

    for (const file of projectFiles()) {
      const projectResult = loadConfigFile({ file, home, source: "project" });
      merged = mergeButtons(merged, projectResult.buttons);
      errors.push(...projectResult.errors);
    }

    const visible: Button[] = [];
    for (const button of merged) {
      const matches = await whenMatches(button);
      if (matches) {
        visible.push(button);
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

    for (const file of [settings().globalFile, ...projectFiles()]) {
      const pattern = new vscode.RelativePattern(vscode.Uri.file(path.dirname(file)), path.basename(file));
      const watcher = vscode.workspace.createFileSystemWatcher(pattern);
      watcher.onDidChange(() => scheduleReload(file));
      watcher.onDidCreate(() => scheduleReload(file));
      watcher.onDidDelete(() => scheduleReload(file));
      watchers.push(watcher);
    }
  }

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
        EditorPanel.open(context.extensionUri, target);
      }
    }
  }

  async function openProjectEditor() {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length === 0) {
      vscode.window.showWarningMessage("VSCode Buttons: no folder opened");
      return;
    }

    let folder: vscode.WorkspaceFolder | undefined = folders[0];
    if (folders.length > 1) {
      folder = await vscode.window.showWorkspaceFolderPick({ placeHolder: "Buttons of which folder?" });
    }
    if (folder) {
      EditorPanel.open(context.extensionUri, path.join(folder.uri.fsPath, PROJECT_CONFIG_RELATIVE));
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
    vscode.commands.registerCommand("vscodeButtons.openEditor", () =>
      EditorPanel.open(context.extensionUri, settings().globalFile),
    ),
    vscode.commands.registerCommand("vscodeButtons.addButton", () =>
      EditorPanel.open(context.extensionUri, settings().globalFile, true),
    ),
    vscode.commands.registerCommand("vscodeButtons.openProjectEditor", openProjectEditor),
    vscode.commands.registerCommand("vscodeButtons.openConfigFile", openConfigFile),
    vscode.commands.registerCommand("vscodeButtons.reload", reload),
    vscode.commands.registerCommand("vscodeButtons.createExampleConfig", createExampleConfig),
    vscode.commands.registerCommand("vscodeButtons.showOutput", () => output.show(true)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("vscodeButtons")) {
        watch();
        scheduleReload();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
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
}

export function deactivate() {}
