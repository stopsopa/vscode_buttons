/**
 * Builtin editor of buttons: webview panel with a form, so the yaml doesn't have to be written by hand.
 * This file is the extension side of it, the UI itself is plain html / js / css in ./webview
 * (copied to dist/webview by esbuild.ts).
 *
 * One panel edits two files, each in its own tab ("scope") of the UI:
 *   global - ~/.vscode_buttons/config.yaml, buttons of every project
 *   local  - <project>/.vscode/vscode_buttons.yaml. While it exists, the project uses ONLY it and the
 *            global config is ignored there. The tab exists only when the file exists; it is created
 *            by "Migrate to local" (copy of the global config, see migrateConfig in config/save.ts)
 *
 * The webview works on raw buttons (exactly what is in yaml, no defaults applied), so Save writes
 * back only what user really set.
 *
 * Messages, webview -> extension (scope: "global" | "local"):
 *   ready                             webview loaded, wants data of both scopes
 *   reload { scope }                  discard changes of the scope, send the file again
 *   save { scope, buttons }           validate + write to yaml. Refused with errors when invalid
 *   migrate                           create the local file from the global one, then show its tab
 *   pickFile { scope, field, kind }   open native file dialog (kind: icon | script | module)
 *   createModule { scope, field }     ask where, write the template of a condition module there
 *                                     (never over an existing file), answer with its path
 *   preview { scope, key, path }      read svg, send it back as data uri (webview can't read local files)
 *   openRaw { scope }                 open the yaml in text editor
 *
 * Messages, extension -> webview:
 *   env { localFile }                 path the local file has / would have, null: no folder opened
 *   load { scope, file, exists, buttons, error, external, activate }
 *                                     external: file changed on disk, not by this editor
 *                                     activate: switch to the tab of that scope
 *   add                               append a new button and select it (command "Add button...")
 *   saved { scope, errors }
 *   picked { scope, field, path }
 *   preview { scope, key, dataUri }
 */
import * as vscode from "vscode";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

import { portablePath, resolveFrom } from "../config/paths.ts";
import { migrateConfig, readRawButtons, updateButtons } from "../config/save.ts";
import { validateButtons } from "../config/validate.ts";
import type { RawButton } from "../config/types.ts";
import { ICON_COLOR_DARK, ICON_COLOR_LIGHT, recolorSvg } from "../placements/svg.ts";
import { CONDITION_TEMPLATE } from "../run/condition.ts";

export type Scope = "global" | "local";

// local: undefined when no folder is opened (nowhere to put a local config)
export type EditorFiles = { global: string; local: string | undefined };

export type EditorHost = {
  extensionUri: vscode.Uri;
  // asked every time, settings and workspace folders can change while the panel is opened
  files: () => EditorFiles;
  // the editor wrote a config file: buttons have to be reloaded
  onWritten: () => void;
};

type PickKind = "icon" | "script" | "module";

type FromWebview =
  | { type: "ready" }
  | { type: "reload"; scope: Scope }
  | { type: "save"; scope: Scope; buttons: RawButton[] }
  | { type: "migrate" }
  | { type: "pickFile"; scope: Scope; field: string; kind: PickKind }
  | { type: "createModule"; scope: Scope; field: string }
  | { type: "preview"; scope: Scope; key: string; path: string }
  | { type: "openRaw"; scope: Scope };

const MODULE_FILTER = { "ES module": ["mjs", "js", "ts", "mts"] };

export class EditorPanel {
  private static current: EditorPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly host: EditorHost;
  // content written by the last Save, to tell own write from an external change of the file
  private readonly lastWritten: Record<Scope, string | undefined> = { global: undefined, local: undefined };
  // webview reported "ready": messages sent before that moment would be lost
  private ready = false;
  private pendingAdd = false;
  private pendingScope: Scope | undefined;

  // add: open with a new button already appended to the list, ready to be filled and saved
  // scope: tab to show (local is ignored when the local file doesn't exist)
  static open(host: EditorHost, options: { add?: boolean; scope?: Scope } = {}) {
    let panel = EditorPanel.current;
    if (panel) {
      panel.panel.reveal();
    } else {
      panel = new EditorPanel(host);
      EditorPanel.current = panel;
    }

    if (panel.ready) {
      if (options.scope) {
        panel.sendLoad(options.scope, true, true);
      }
      if (options.add) {
        panel.panel.webview.postMessage({ type: "add" });
      }
    } else {
      panel.pendingScope = options.scope ?? panel.pendingScope;
      panel.pendingAdd = options.add ?? panel.pendingAdd;
    }
  }

  // called by the extension when a config file changed on disk
  static fileChanged(file: string) {
    const panel = EditorPanel.current;
    if (panel && panel.ready) {
      const files = panel.host.files();
      if (file === files.global) {
        panel.sendLoad("global", true);
      }
      if (file === files.local) {
        panel.sendLoad("local", true);
      }
    }
  }

  // workspace folders or settings changed: paths of both files might be different now
  static filesChanged() {
    const panel = EditorPanel.current;
    if (panel && panel.ready) {
      panel.sendAll(true);
    }
  }

  private constructor(host: EditorHost) {
    this.host = host;

    const webviewRoot = vscode.Uri.joinPath(host.extensionUri, "dist", "webview");

    this.panel = vscode.window.createWebviewPanel("vscodeButtons.editor", "Buttons", vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [webviewRoot],
    });
    this.panel.iconPath = vscode.Uri.joinPath(
      host.extensionUri,
      "media",
      "streamline-ultimate-command-button-keyboard.svg",
    );
    this.panel.webview.html = this.html(webviewRoot);

    this.panel.webview.onDidReceiveMessage((message: FromWebview) => this.onMessage(message));
    this.panel.onDidDispose(() => {
      EditorPanel.current = undefined;
    });
  }

  private html(webviewRoot: vscode.Uri): string {
    const webview = this.panel.webview;
    const template = fs.readFileSync(
      path.join(this.host.extensionUri.fsPath, "dist", "webview", "editor.html"),
      "utf8",
    );
    const base = webview.asWebviewUri(webviewRoot).toString();
    const nonce = crypto.randomBytes(16).toString("hex");

    return template
      .replaceAll("{{base}}", base)
      .replaceAll("{{nonce}}", nonce)
      .replaceAll("{{cspSource}}", webview.cspSource);
  }

  private fileOf(scope: Scope): string | undefined {
    return this.host.files()[scope];
  }

  private read(file: string): string {
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  }

  private sendAll(external: boolean) {
    this.panel.webview.postMessage({ type: "env", localFile: this.fileOf("local") ?? null });
    this.sendLoad("global", external);
    this.sendLoad("local", external);
  }

  // external: true = don't throw away unsaved changes of the webview (it only shows a notice then)
  private sendLoad(scope: Scope, external: boolean, activate = false) {
    const file = this.fileOf(scope);
    const exists = file !== undefined && fs.existsSync(file);
    const yamlText = file !== undefined && exists ? this.read(file) : "";

    if (external && !activate && exists && yamlText === this.lastWritten[scope]) {
      return;
    }

    const result = readRawButtons(yamlText);
    this.panel.webview.postMessage({
      type: "load",
      scope,
      file: file ?? "",
      // the global file is edited also before it exists (Save creates it), the local one only after migration
      exists: scope === "global" ? true : exists,
      buttons: result.buttons,
      error: result.error,
      external,
      activate,
    });
  }

  private async onMessage(message: FromWebview) {
    if (message.type === "ready") {
      this.sendAll(false);
      this.ready = true;
      if (this.pendingScope) {
        this.sendLoad(this.pendingScope, true, true);
        this.pendingScope = undefined;
      }
      if (this.pendingAdd) {
        this.pendingAdd = false;
        this.panel.webview.postMessage({ type: "add" });
      }
    } else if (message.type === "reload") {
      this.sendLoad(message.scope, false);
    } else if (message.type === "save") {
      this.save(message.scope, message.buttons);
    } else if (message.type === "migrate") {
      this.migrate();
    } else if (message.type === "pickFile") {
      await this.pickFile(message.scope, message.field, message.kind);
    } else if (message.type === "createModule") {
      await this.createModule(message.scope, message.field);
    } else if (message.type === "preview") {
      this.preview(message.scope, message.key, message.path);
    } else if (message.type === "openRaw") {
      await vscode.commands.executeCommand("vscodeButtons.openConfigFile", this.fileOf(message.scope));
    }
  }

  private write(scope: Scope, file: string, content: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.lastWritten[scope] = content;
    fs.writeFileSync(file, content);
    this.host.onWritten();
  }

  private save(scope: Scope, buttons: RawButton[]) {
    const errors = validateButtons(buttons);
    const file = this.fileOf(scope);

    if (file === undefined) {
      errors.push("no folder opened, nowhere to save the local config");
    } else if (errors.length === 0) {
      try {
        this.write(scope, file, updateButtons(this.read(file), buttons));
      } catch (error) {
        errors.push(`can't write ${file}: ${(error as Error).message}`);
      }
    }

    this.panel.webview.postMessage({ type: "saved", scope, errors });
  }

  // local file = copy of the global one. An existing local file is never overwritten, only shown
  private migrate() {
    const files = this.host.files();
    if (files.local === undefined) {
      vscode.window.showWarningMessage("VSCode Buttons: no folder opened, nowhere to put the local config");
      return;
    }

    if (!fs.existsSync(files.local)) {
      try {
        const migrated = migrateConfig(this.read(files.global), path.dirname(files.global), os.homedir());
        this.write("local", files.local, migrated);
      } catch (error) {
        vscode.window.showErrorMessage(`VSCode Buttons: can't create ${files.local}: ${(error as Error).message}`);
        return;
      }
    }

    this.sendLoad("local", false, true);
  }

  private configDir(scope: Scope): string {
    const file = this.fileOf(scope) ?? this.host.files().global;
    const dir = path.dirname(file);
    return fs.existsSync(dir) ? dir : os.homedir();
  }

  // keep the config portable: ~/ instead of the absolute home path
  private sendPicked(scope: Scope, field: string, file: string) {
    this.panel.webview.postMessage({ type: "picked", scope, field, path: portablePath(file, os.homedir()) });
  }

  private async pickFile(scope: Scope, field: string, kind: PickKind) {
    let filters: Record<string, string[]> | undefined;
    if (kind === "icon") {
      filters = { "SVG icon": ["svg"] };
    } else if (kind === "module") {
      filters = MODULE_FILTER;
    }

    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      defaultUri: vscode.Uri.file(this.configDir(scope)),
      filters,
      openLabel: "Use this file",
    });
    if (picked && picked.length > 0) {
      this.sendPicked(scope, field, picked[0].fsPath);
    }
  }

  private async createModule(scope: Scope, field: string) {
    const target = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(this.configDir(scope), "when.mjs")),
      filters: MODULE_FILTER,
      saveLabel: "Create condition here",
      title: "Where to create the condition module",
    });
    if (!target) {
      return;
    }

    const file = target.fsPath;
    try {
      // the save dialog already asked about overwriting: user agreed, but an existing module is
      // more likely somebody's work than garbage, so it is reused instead of replaced
      if (fs.existsSync(file)) {
        vscode.window.showInformationMessage(`VSCode Buttons: ${file} already exists, used as it is (not overwritten)`);
      } else {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, CONDITION_TEMPLATE);
      }
    } catch (error) {
      vscode.window.showErrorMessage(`VSCode Buttons: can't create ${file}: ${(error as Error).message}`);
      return;
    }

    this.sendPicked(scope, field, file);

    const document = await vscode.workspace.openTextDocument(file);
    await vscode.window.showTextDocument(document, vscode.ViewColumn.Beside);
  }

  private preview(scope: Scope, key: string, value: string) {
    let dataUri: string | null = null;

    try {
      const configFile = this.fileOf(scope) ?? this.host.files().global;
      const file = resolveFrom(value, path.dirname(configFile), os.homedir());
      const isSvg = file.toLowerCase().endsWith(".svg");
      if (isSvg && fs.statSync(file).size < 512 * 1024) {
        // the same recoloring as in tree views (icons.ts), for the theme the editor is shown in
        const kind = vscode.window.activeColorTheme.kind;
        const isLight = kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight;
        const source = fs.readFileSync(file, "utf8");
        const svg = recolorSvg(source, isLight ? ICON_COLOR_LIGHT : ICON_COLOR_DARK) ?? source;
        dataUri = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
      }
    } catch {
      // not existing / not readable file: no preview
    }

    this.panel.webview.postMessage({ type: "preview", scope, key, dataUri });
  }
}
