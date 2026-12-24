/**
 * One place deciding what icon a button gets in tree views and quick pick (everywhere except the
 * status bar, which can't show image files at all):
 *   1. "icon" - svg file(s), when they exist on disk
 *   2. "codicon" - builtin VS Code icon
 *   3. generic "play" codicon
 */
import * as vscode from "vscode";
import fs from "node:fs";

import type { Button } from "../config/types.ts";

export type ButtonIcon = vscode.ThemeIcon | { light: vscode.Uri; dark: vscode.Uri };

export function buttonIcon(button: Button): ButtonIcon {
  if (button.icon && fs.existsSync(button.icon.light) && fs.existsSync(button.icon.dark)) {
    return { light: vscode.Uri.file(button.icon.light), dark: vscode.Uri.file(button.icon.dark) };
  }
  return new vscode.ThemeIcon(button.codicon ?? "play");
}

export function buttonTooltip(button: Button): vscode.MarkdownString {
  const what = button.script ?? button.command ?? "";
  const markdown = new vscode.MarkdownString(button.tooltip ?? button.label);
  markdown.appendMarkdown(`\n\n---\n\n`);
  markdown.appendCodeblock(what.length > 300 ? `${what.slice(0, 300)}...` : what, "bash");
  return markdown;
}
