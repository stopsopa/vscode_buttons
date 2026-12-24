/**
 * Builtin editor of buttons: webview panel with a form, so the yaml doesn't have to be written by hand.
 * This file is the extension side of it, the UI itself is plain html / js / css in ./webview
 * (copied to dist/webview by esbuild.ts).
 *
 * The webview works on raw buttons (exactly what is in yaml, no defaults applied), so Save writes
 * back only what user really set. One panel per config file (global, or .vscode/buttons.yaml).
 *
 * Messages, webview -> extension:
 *   ready                      webview loaded, wants data
 *   save { buttons }           validate + write to yaml. Refused with errors when invalid
 *   pickFile { field, kind }   open native file dialog (kind: icon | script)
 *   preview { key, path }      read svg, send it back as data uri (webview can't read local files)
 *   openRaw                    open the yaml in text editor
 *
 * Messages, extension -> webview:
 *   load { file, buttons, error, external }   external: file changed on disk, not by this editor
 *   add                                       append a new button and select it (command "Add button...")
 *   saved { errors }
 *   picked { field, path }
 *   preview { key, dataUri }
 */
import * as vscode from "vscode";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

import { resolveFrom } from "../config/paths.ts";
import { readRawButtons, updateButtons } from "../config/save.ts";
import { validateButtons } from "../config/validate.ts";
import type { RawButton } from "../config/types.ts";
import { ICON_COLOR_DARK, ICON_COLOR_LIGHT, recolorSvg } from "../placements/svg.ts";

type FromWebview =
  | { type: "ready" }
  | { type: "save"; buttons: RawButton[] }
  | { type: "pickFile"; field: string; kind: "icon" | "script" }
  | { type: "preview"; key: string; path: string }
  | { type: "openRaw" };

export class EditorPanel {
  private static readonly panels = new Map<string, EditorPanel>();

  private readonly panel: vscode.WebviewPanel;
  private readonly file: string;
  private readonly extensionUri: vscode.Uri;
  // content written by the last Save, to tell own write from an external change of the file
  private lastWritten: string | undefined;
  // webview reported "ready": messages sent before that moment would be lost
  private ready = false;
  private pendingAdd = false;

  // add: open with a new button already appended to the list, ready to be filled and saved
  static open(extensionUri: vscode.Uri, file: string, add = false) {
    let panel = EditorPanel.panels.get(file);
    if (panel) {
      panel.panel.reveal();
    } else {
      panel = new EditorPanel(extensionUri, file);
      EditorPanel.panels.set(file, panel);
    }

    if (add) {
      if (panel.ready) {
        panel.panel.webview.postMessage({ type: "add" });
      } else {
        panel.pendingAdd = true;
      }
    }
  }

  // called by the extension when a config file changed on disk
  static fileChanged(file: string) {
    EditorPanel.panels.get(file)?.sendLoad(true);
  }

  private constructor(extensionUri: vscode.Uri, file: string) {
    this.file = file;
    this.extensionUri = extensionUri;

    const webviewRoot = vscode.Uri.joinPath(extensionUri, "dist", "webview");

    this.panel = vscode.window.createWebviewPanel(
      "vscodeButtons.editor",
      `Buttons: ${path.basename(path.dirname(file))}/${path.basename(file)}`,
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [webviewRoot] },
    );
    this.panel.iconPath = vscode.Uri.joinPath(extensionUri, "media", "streamline-ultimate-command-button-keyboard.svg");
    this.panel.webview.html = this.html(webviewRoot);

    this.panel.webview.onDidReceiveMessage((message: FromWebview) => this.onMessage(message));
    this.panel.onDidDispose(() => EditorPanel.panels.delete(file));
  }

  private html(webviewRoot: vscode.Uri): string {
    const webview = this.panel.webview;
    const template = fs.readFileSync(path.join(this.extensionUri.fsPath, "dist", "webview", "editor.html"), "utf8");
    const base = webview.asWebviewUri(webviewRoot).toString();
    const nonce = crypto.randomBytes(16).toString("hex");

    return template
      .replaceAll("{{base}}", base)
      .replaceAll("{{nonce}}", nonce)
      .replaceAll("{{cspSource}}", webview.cspSource);
  }

  private readFile(): string {
    return fs.existsSync(this.file) ? fs.readFileSync(this.file, "utf8") : "";
  }

  private sendLoad(external: boolean) {
    const yamlText = this.readFile();
    if (external && yamlText === this.lastWritten) {
      return;
    }
    const result = readRawButtons(yamlText);
    this.panel.webview.postMessage({
      type: "load",
      file: this.file,
      buttons: result.buttons,
      error: result.error,
      external,
    });
  }

  private async onMessage(message: FromWebview) {
    if (message.type === "ready") {
      this.sendLoad(false);
      this.ready = true;
      if (this.pendingAdd) {
        this.pendingAdd = false;
        this.panel.webview.postMessage({ type: "add" });
      }
    } else if (message.type === "save") {
      this.save(message.buttons);
    } else if (message.type === "pickFile") {
      await this.pickFile(message.field, message.kind);
    } else if (message.type === "preview") {
      this.preview(message.key, message.path);
    } else if (message.type === "openRaw") {
      await vscode.commands.executeCommand("vscodeButtons.openConfigFile", this.file);
    }
  }

  private save(buttons: RawButton[]) {
    const errors = validateButtons(buttons);

    if (errors.length === 0) {
      try {
        const updated = updateButtons(this.readFile(), buttons);
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        this.lastWritten = updated;
        fs.writeFileSync(this.file, updated);
      } catch (error) {
        errors.push(`can't write ${this.file}: ${(error as Error).message}`);
      }
    }

    this.panel.webview.postMessage({ type: "saved", errors });
  }

  private async pickFile(field: string, kind: "icon" | "script") {
    const configDir = path.dirname(this.file);
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      defaultUri: vscode.Uri.file(fs.existsSync(configDir) ? configDir : os.homedir()),
      filters: kind === "icon" ? { "SVG icon": ["svg"] } : undefined,
      openLabel: kind === "icon" ? "Use icon" : "Use script",
    });
    if (!picked || picked.length === 0) {
      return;
    }

    // keep the config portable: ~/ instead of the absolute home path
    let value = picked[0].fsPath;
    const home = os.homedir();
    if (value.startsWith(home + path.sep)) {
      value = `~/${path.relative(home, value).split(path.sep).join("/")}`;
    }

    this.panel.webview.postMessage({ type: "picked", field, path: value });
  }

  private preview(key: string, value: string) {
    let dataUri: string | null = null;

    try {
      const file = resolveFrom(value, path.dirname(this.file), os.homedir());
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

    this.panel.webview.postMessage({ type: "preview", key, dataUri });
  }
}
