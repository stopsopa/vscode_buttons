/**
 * Buttons of type "statusbar" (the footer of VS Code).
 *
 * Status bar API renders only text and builtin icons written as $(codicon), never image files,
 * that is why these buttons use "codicon" + "text" and ignore "icon" (svg).
 *
 * All items are recreated on every reload of the config: there are few of them and alignment /
 * priority of an existing item can't be changed anyway.
 */
import * as vscode from "vscode";

import type { Button } from "../config/types.ts";
import { buttonTooltip } from "./icons.ts";

export class StatusBar {
  private items = new Map<string, { item: vscode.StatusBarItem; text: string }>();
  private errorItem: vscode.StatusBarItem | undefined;
  private manageItem: vscode.StatusBarItem | undefined;

  update(buttons: Button[]) {
    this.disposeItems();

    for (const button of buttons) {
      if (!button.types.includes("statusbar")) {
        continue;
      }

      const alignment =
        button.position.align === "right" ? vscode.StatusBarAlignment.Right : vscode.StatusBarAlignment.Left;
      // side and priority are part of the id on purpose: VS Code keeps a status bar entry of a known id
      // where it was first placed, a moved button has to be a new entry to really move
      const item = vscode.window.createStatusBarItem(
        `vscodeButtons.${button.id}.${button.position.align}.${button.position.priority}`,
        alignment,
        button.position.priority,
      );

      const parts: string[] = [];
      if (button.codicon) {
        parts.push(`$(${button.codicon})`);
      }
      if (button.text) {
        parts.push(button.text);
      }
      const text = parts.length > 0 ? parts.join(" ") : button.label;

      item.name = `Button: ${button.label}`;
      item.text = text;
      item.tooltip = buttonTooltip(button);
      item.command = { command: "vscodeButtons.runById", title: button.label, arguments: [button.id] };

      if (button.color) {
        item.color = button.color.startsWith("#") ? button.color : new vscode.ThemeColor(button.color);
      }
      if (button.background) {
        item.backgroundColor = new vscode.ThemeColor(`statusBarItem.${button.background}Background`);
      }

      item.show();
      this.items.set(button.id, { item, text });
    }
  }

  // spinner while a background script of the button is running
  setRunning(id: string, running: boolean) {
    const entry = this.items.get(id);
    if (entry) {
      entry.item.text = running ? `$(sync~spin) ${entry.text}` : entry.text;
    }
  }

  // always visible entry point to the list of buttons and their editor (setting vscodeButtons.showManageButton)
  setManage(visible: boolean) {
    if (visible) {
      if (!this.manageItem) {
        this.manageItem = vscode.window.createStatusBarItem(
          "vscodeButtons.manage",
          vscode.StatusBarAlignment.Right,
          -999,
        );
        this.manageItem.name = "VSCode Buttons: manage";
        this.manageItem.text = "$(gear) Buttons";
        this.manageItem.tooltip = "VSCode Buttons: add, edit, delete buttons";
        this.manageItem.command = "vscodeButtons.openEditor";
      }
      this.manageItem.show();
    } else {
      this.manageItem?.hide();
    }
  }

  setErrors(count: number) {
    if (count > 0) {
      if (!this.errorItem) {
        this.errorItem = vscode.window.createStatusBarItem(
          "vscodeButtons.errors",
          vscode.StatusBarAlignment.Right,
          -1000,
        );
        this.errorItem.name = "VSCode Buttons: config errors";
        this.errorItem.command = "vscodeButtons.showOutput";
        this.errorItem.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground");
      }
      this.errorItem.text = `$(warning) Buttons: ${count}`;
      this.errorItem.tooltip = `VSCode Buttons: ${count} problem(s) in the config, click to see`;
      this.errorItem.show();
    } else {
      this.errorItem?.hide();
    }
  }

  dispose() {
    this.disposeItems();
    this.errorItem?.dispose();
    this.manageItem?.dispose();
  }

  private disposeItems() {
    for (const entry of this.items.values()) {
      entry.item.dispose();
    }
    this.items.clear();
  }
}
