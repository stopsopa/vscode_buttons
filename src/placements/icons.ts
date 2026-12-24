/**
 * One place deciding what icon a button gets in tree views and quick pick (everywhere except the
 * status bar, which can't show image files at all):
 *   1. "icon" - svg file(s), when they exist on disk
 *   2. "codicon" - builtin VS Code icon
 *   3. generic "play" codicon
 *
 * One svg is enough for both kinds of themes: a one-color svg is recolored (see svg.ts) into two
 * generated files (for light and for dark themes) kept in the storage directory of the extension.
 * Name of a generated file contains a hash of the source path, its modification time and the color,
 * so an edited svg gets new files and the old ones are simply never used again.
 * Explicit `icon: { light, dark }` with two different files is used exactly as given.
 */
import * as vscode from "vscode";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import type { Button } from "../config/types.ts";
import { ICON_COLOR_DARK, ICON_COLOR_LIGHT, recolorSvg } from "./svg.ts";

export type ButtonIcon = vscode.ThemeIcon | { light: vscode.Uri; dark: vscode.Uri };

let cacheDir: string | undefined;

// called once from activate(): where generated light / dark variants are written
export function setIconCacheDir(dir: string) {
  cacheDir = dir;
}

// path of the recolored copy of the svg, or the source itself when it is multicolor / can't be processed
export function themedIconFile(file: string, color: string): string {
  if (!cacheDir) {
    return file;
  }

  try {
    const stat = fs.statSync(file);
    const hash = crypto.createHash("sha1").update(`${file}|${stat.mtimeMs}|${stat.size}|${color}`).digest("hex");
    const target = path.join(cacheDir, `${hash.slice(0, 20)}.svg`);

    if (fs.existsSync(target)) {
      return target;
    }

    const recolored = recolorSvg(fs.readFileSync(file, "utf8"), color);
    if (recolored === undefined) {
      return file;
    }

    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(target, recolored);
    return target;
  } catch {
    return file;
  }
}

export function buttonIcon(button: Button): ButtonIcon {
  const icon = button.icon;

  if (icon && fs.existsSync(icon.light) && fs.existsSync(icon.dark)) {
    if (icon.light === icon.dark) {
      return {
        light: vscode.Uri.file(themedIconFile(icon.light, ICON_COLOR_LIGHT)),
        dark: vscode.Uri.file(themedIconFile(icon.dark, ICON_COLOR_DARK)),
      };
    }
    return { light: vscode.Uri.file(icon.light), dark: vscode.Uri.file(icon.dark) };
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
