/**
 * Quick pick with buttons. Serves two purposes:
 *   - "VSCode Buttons: Run button..." - every button, whatever its type (also the only place
 *     where buttons of type "palette" appear)
 *   - launcher icon in the editor title bar - only buttons of type "editorTitle". Toolbar menus of
 *     VS Code are static (declared in package.json), dynamic buttons with own icons are not possible
 *     there, so one fixed icon opens this list instead.
 */
import * as vscode from "vscode";

import type { Button, ButtonType } from "../config/types.ts";
import { buttonIcon } from "./icons.ts";

type Item = vscode.QuickPickItem & { button: Button };

export async function pickButton(buttons: Button[], onlyType?: ButtonType): Promise<Button | undefined> {
  const list = onlyType ? buttons.filter((button) => button.types.includes(onlyType)) : buttons;

  if (list.length === 0) {
    const answer = await vscode.window.showInformationMessage("VSCode Buttons: no buttons defined", "Open editor");
    if (answer) {
      await vscode.commands.executeCommand("vscodeButtons.openEditor");
    }
    return undefined;
  }

  // the launcher with exactly one button: no reason to ask
  if (onlyType && list.length === 1) {
    return list[0];
  }

  const items: Item[] = list.map((button) => ({
    label: button.label,
    description: button.types.join(", "),
    detail: button.tooltip ?? button.script ?? button.command,
    iconPath: buttonIcon(button),
    button,
  }));

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: "Which button to run?",
    matchOnDescription: true,
    matchOnDetail: true,
  });

  return picked?.button;
}
