/**
 * Writing the list of buttons back to yaml, used by the builtin editor.
 *
 * The config is also edited by hand, so Save from the editor must not destroy what user wrote there.
 * That is why the yaml is not regenerated from scratch: existing document is parsed to its AST
 * (yaml Document API) and only "buttons" is updated in place:
 *   - everything outside of "buttons" (version, defaults, comments) stays untouched
 *   - a button which already exists (matched by id) keeps its node: its comments and the order of keys
 *     survive, only changed / added / removed keys are touched
 *   - new buttons are created as new nodes
 *
 * readRawButtons is the other direction: the list exactly as written (no defaults, no normalization).
 *
 * migrateConfig makes the content of a local config (<project>/.vscode/vscode_buttons.yaml) out of the
 * global one: the same document, only paths which were relative to the directory of the global config
 * are rewritten (they would point nowhere from the new location) and the header comment is replaced.
 */
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Document, isMap, isNode, isSeq, parseDocument, YAMLMap, YAMLSeq } from "yaml";

import { expandHome, portablePath, resolveFrom } from "./paths.ts";
import type { RawButton } from "./types.ts";

export function readRawButtons(yamlText: string): { buttons: RawButton[]; error?: string } {
  const document = parseDocument(yamlText);
  if (document.errors.length > 0) {
    return { buttons: [], error: document.errors.map((error) => error.message).join("\n") };
  }

  const config = document.toJS() as { buttons?: unknown } | null;
  const list = config?.buttons;
  if (Array.isArray(list)) {
    return { buttons: list.filter((item) => typeof item === "object" && item !== null) as RawButton[] };
  }
  return { buttons: [] };
}

export function updateButtons(yamlText: string, buttons: RawButton[]): string {
  const parsed = parseDocument(yamlText);
  const usable = parsed.errors.length === 0 && isMap(parsed.contents);
  // not usable = nothing worth preserving (empty or broken file): start from scratch
  const document = usable ? parsed : new Document({ version: 1 });

  const existingById = new Map<string, YAMLMap>();
  const existing = document.get("buttons");
  if (isSeq(existing)) {
    for (const item of existing.items) {
      if (isMap(item)) {
        const id = item.get("id");
        if (typeof id === "string" && !existingById.has(id)) {
          existingById.set(id, item);
        }
      }
    }
  }

  const sequence = new YAMLSeq();
  if (isSeq(existing)) {
    sequence.commentBefore = existing.commentBefore;
    sequence.comment = existing.comment;
  }

  for (const button of buttons) {
    const node = typeof button.id === "string" ? existingById.get(button.id) : undefined;

    if (node) {
      const current = node.toJS(document) as Record<string, unknown>;

      for (const key of Object.keys(current)) {
        if (!(key in button)) {
          node.delete(key);
        }
      }
      for (const [key, value] of Object.entries(button)) {
        if (!isDeepStrictEqual(current[key], value)) {
          const isScalar = value === null || typeof value !== "object";
          // scalar: YAMLMap.set updates the existing scalar node, its comment stays
          node.set(key, isScalar ? value : document.createNode(value));
        }
      }
      sequence.add(node);
    } else {
      sequence.add(document.createNode(button));
    }
  }

  document.set("buttons", sequence);

  return document.toString({ lineWidth: 0 });
}

const LOCAL_HEADER = [
  " Local buttons of this project (\"VSCode Buttons\" extension).",
  " While this file exists, this project uses ONLY the buttons defined here:",
  " the global config (~/.vscode_buttons/config.yaml) is ignored in this project.",
  " Other projects are not affected. Delete this file to return to the global buttons.",
].join("\n");

export function migrateConfig(yamlText: string, fromDir: string, home: string): string {
  const parsed = parseDocument(yamlText);
  const usable = parsed.errors.length === 0 && isMap(parsed.contents);
  const document = usable ? parsed : new Document({ version: 1, buttons: [] });

  // relative to the directory of the old config -> absolute (~/ when inside of home)
  const rebase = (value: unknown): unknown => {
    if (typeof value === "string" && value.trim() !== "" && !path.isAbsolute(expandHome(value.trim(), home))) {
      return portablePath(resolveFrom(value, fromDir, home), home);
    }
    return value;
  };

  const rebaseKey = (node: YAMLMap, key: string) => {
    const value = node.get(key);
    const rebased = rebase(value);
    if (rebased !== value) {
      node.set(key, rebased);
    }
  };

  const rebaseButton = (node: unknown) => {
    if (!isMap(node)) {
      return;
    }
    rebaseKey(node, "script");

    const icon = node.get("icon");
    if (isMap(icon)) {
      rebaseKey(icon, "light");
      rebaseKey(icon, "dark");
    } else {
      rebaseKey(node, "icon");
    }

    const when = node.get("when");
    if (isMap(when)) {
      rebaseKey(when, "module");
    }
  };

  rebaseButton(document.get("defaults"));
  const buttons = document.get("buttons");
  if (isSeq(buttons)) {
    buttons.items.forEach(rebaseButton);
  }

  // comment at the top of the global file describes the global file: it would mislead in the local one
  // (the parser attaches it to the first key of the top level map)
  if (isMap(document.contents)) {
    document.contents.commentBefore = undefined;
    const firstKey = document.contents.items[0]?.key;
    if (isNode(firstKey)) {
      firstKey.commentBefore = undefined;
    }
  }
  document.commentBefore = LOCAL_HEADER;

  return document.toString({ lineWidth: 0 });
}
