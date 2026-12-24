/**
 * Loading of the buttons config: yaml text -> list of normalized buttons + list of errors.
 *
 * Design decisions:
 *   - never throws: broken yaml or one broken button must not take down all other buttons,
 *     problems are returned as `errors` and shown to the user in the Output channel
 *   - missing file is not an error (fresh install has no config yet)
 *   - local config of a project (<project>/.vscode/vscode_buttons.yaml), when it exists, is used INSTEAD
 *     of the global one (decided in extension.ts). mergeButtons joins local configs of several folders
 *     opened in one window: the same id replaces in place, new ids are appended
 *
 * Steps of parseConfig:
 *   1. parse yaml
 *   2. merge "defaults" into every button (button wins)
 *   3. validate, skip invalid buttons and disabled ones (enabled: false)
 *   4. normalize: absolute paths, defaults of every field, "type" as a list
 *
 * No "vscode" import here: shared with unit tests executed by plain node.
 */
import fs from "node:fs";
import path from "node:path";
import { parseDocument } from "yaml";

import { resolveFrom } from "./paths.ts";
import { typesOf, validateButton } from "./validate.ts";
import type {
  Align,
  Background,
  Button,
  ButtonType,
  ConfigSource,
  IconPair,
  ParseResult,
  RawButton,
  RawConfig,
  RunMode,
} from "./types.ts";

export type ParseOptions = {
  // absolute path of the config file, relative paths inside of it are resolved against its directory
  file: string;
  home: string;
  source: ConfigSource;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function withDefaults(defaults: RawButton, raw: RawButton): RawButton {
  return {
    ...defaults,
    ...raw,
    position: { ...defaults.position, ...raw.position },
    terminal: { ...defaults.terminal, ...raw.terminal },
    env: { ...defaults.env, ...raw.env },
  };
}

function normalizeIcon(icon: RawButton["icon"], baseDir: string, home: string): IconPair | undefined {
  if (typeof icon === "string") {
    if (!icon.trim()) {
      return undefined;
    }
    const file = resolveFrom(icon, baseDir, home);
    return { light: file, dark: file };
  }
  if (isPlainObject(icon)) {
    const light = typeof icon.light === "string" ? icon.light : icon.dark;
    const dark = typeof icon.dark === "string" ? icon.dark : icon.light;
    if (typeof light === "string" && typeof dark === "string") {
      return { light: resolveFrom(light, baseDir, home), dark: resolveFrom(dark, baseDir, home) };
    }
  }
  return undefined;
}

function normalizeWhen(when: RawButton["when"], baseDir: string, home: string): Button["when"] {
  const exists = text(when?.exists);
  const module = text(when?.module);

  if (exists || module) {
    return { exists, module: module ? resolveFrom(module, baseDir, home) : undefined };
  }
  return undefined;
}

function text(value: string | undefined | null): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function normalize(raw: RawButton, options: ParseOptions): Button {
  const baseDir = path.dirname(options.file);
  const id = raw.id as string;
  const label = text(raw.label) ?? id;
  const types = typesOf(raw) as ButtonType[];

  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw.env ?? {})) {
    if (value !== undefined && value !== null) {
      env[name] = String(value);
    }
  }

  const script = text(raw.script);

  return {
    id,
    label,
    tooltip: text(raw.tooltip),
    icon: normalizeIcon(raw.icon, baseDir, options.home),
    codicon: text(raw.codicon)
      ?.trim()
      .replace(/^\$\((.*)\)$/, "$1"),
    text: text(raw.text),
    script: script ? resolveFrom(script, baseDir, options.home) : undefined,
    command: text(raw.command),
    args: (raw.args ?? []).map((arg) => String(arg)),
    cwd: text(raw.cwd),
    env,
    types: types.length > 0 ? [...new Set(types)] : ["statusbar"],
    position: {
      align: (raw.position?.align as Align | undefined) ?? "left",
      priority: raw.position?.priority ?? 0,
      order: raw.position?.order ?? 0,
      group: text(raw.position?.group),
    },
    color: text(raw.color),
    background: (raw.background as Background | undefined) ?? undefined,
    run: (raw.run as RunMode | undefined) ?? "terminal",
    terminal: {
      name: text(raw.terminal?.name) ?? label,
      reuse: raw.terminal?.reuse ?? true,
      focus: raw.terminal?.focus ?? true,
      clear: raw.terminal?.clear ?? false,
    },
    confirm: raw.confirm ?? false,
    when: normalizeWhen(raw.when, baseDir, options.home),
    source: options.source,
    file: options.file,
  };
}

export function parseConfig(yamlText: string, options: ParseOptions): ParseResult {
  const errors: string[] = [];
  const prefix = (message: string) => `${options.file}: ${message}`;

  const document = parseDocument(yamlText);
  if (document.errors.length > 0) {
    for (const error of document.errors) {
      errors.push(prefix(`yaml: ${error.message}`));
    }
    return { buttons: [], errors };
  }

  const config = document.toJS() as RawConfig | null;
  if (config === null || config === undefined) {
    return { buttons: [], errors };
  }
  if (!isPlainObject(config)) {
    return { buttons: [], errors: [prefix(`top level has to be an object with "buttons" list`)] };
  }

  const list = config.buttons ?? [];
  if (!Array.isArray(list)) {
    return { buttons: [], errors: [prefix(`"buttons" has to be a list`)] };
  }

  const defaults = isPlainObject(config.defaults) ? (config.defaults as RawButton) : {};
  const buttons: Button[] = [];
  const seen = new Set<string>();

  list.forEach((item, index) => {
    const raw = isPlainObject(item) ? withDefaults(defaults, item as RawButton) : item;
    const problems = validateButton(raw, index);

    if (problems.length > 0) {
      errors.push(...problems.map(prefix));
      return;
    }

    const valid = raw as RawButton;
    const id = valid.id as string;
    if (seen.has(id)) {
      errors.push(prefix(`buttons[${index}] (id "${id}"): duplicated id, button skipped`));
      return;
    }
    seen.add(id);

    if (valid.enabled === false) {
      return;
    }

    buttons.push(normalize(valid, options));
  });

  return { buttons, errors };
}

export function loadConfigFile(options: ParseOptions): ParseResult {
  if (fs.existsSync(options.file)) {
    try {
      const yamlText = fs.readFileSync(options.file, "utf8");
      return parseConfig(yamlText, options);
    } catch (error) {
      return { buttons: [], errors: [`${options.file}: can't read: ${(error as Error).message}`] };
    }
  }
  return { buttons: [], errors: [] };
}

// Project buttons on top of the global ones: the same id replaces in place, new ids go to the end.
export function mergeButtons(globalButtons: Button[], projectButtons: Button[]): Button[] {
  const result = [...globalButtons];

  for (const button of projectButtons) {
    const index = result.findIndex((existing) => existing.id === button.id);
    if (index >= 0) {
      result[index] = button;
    } else {
      result.push(button);
    }
  }

  return result;
}
