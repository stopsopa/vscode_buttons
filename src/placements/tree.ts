/**
 * Buttons rendered as a tree view. One class serves all tree placements (sidebar, explorer, scm,
 * debug, panel): views are declared statically in package.json as `vscodeButtons.<type>`, each gets
 * its own instance filtered by that type.
 *
 * Tree views are the place where svg icons from any path work.
 *
 * Ordering: by position.order (lower first), ties keep the order of the config. Buttons with
 * position.group are collected under a collapsible node placed where the first button of that
 * group would be.
 */
import * as vscode from "vscode";

import type { Button, TreeType } from "../config/types.ts";
import { buttonIcon, buttonTooltip } from "./icons.ts";

type Node = { kind: "button"; button: Button } | { kind: "group"; name: string; children: Node[] };

export class ButtonsTree implements vscode.TreeDataProvider<Node> {
  private readonly type: TreeType;
  private roots: Node[] = [];
  private readonly changed = new vscode.EventEmitter<void>();

  readonly onDidChangeTreeData = this.changed.event;

  constructor(type: TreeType) {
    this.type = type;
  }

  update(buttons: Button[]) {
    const own = buttons
      .filter((button) => button.types.includes(this.type))
      .map((button, index) => ({ button, index }))
      .sort((a, b) => a.button.position.order - b.button.position.order || a.index - b.index);

    const roots: Node[] = [];
    const groups = new Map<string, Node[]>();

    for (const { button } of own) {
      const node: Node = { kind: "button", button };
      const group = button.position.group;

      if (group) {
        let children = groups.get(group);
        if (!children) {
          children = [];
          groups.set(group, children);
          roots.push({ kind: "group", name: group, children });
        }
        children.push(node);
      } else {
        roots.push(node);
      }
    }

    this.roots = roots;
    this.changed.fire();

    vscode.commands.executeCommand("setContext", `vscodeButtons.has.${this.type}`, own.length > 0);
  }

  getChildren(node?: Node): Node[] {
    if (!node) {
      return this.roots;
    }
    return node.kind === "group" ? node.children : [];
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === "group") {
      const item = new vscode.TreeItem(node.name, vscode.TreeItemCollapsibleState.Expanded);
      item.id = `${this.type}:group:${node.name}`;
      return item;
    }

    const button = node.button;
    const item = new vscode.TreeItem(button.label, vscode.TreeItemCollapsibleState.None);
    item.id = `${this.type}:button:${button.id}`;
    item.iconPath = buttonIcon(button);
    item.tooltip = buttonTooltip(button);
    item.description = button.source === "project" ? "project" : undefined;
    item.command = { command: "vscodeButtons.runById", title: button.label, arguments: [button.id] };
    return item;
  }
}
