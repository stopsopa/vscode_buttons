/**
 * Validation of buttons exactly as written in yaml (RawButton).
 *
 * Used in two places, which is why it is separated from loading:
 *   - loading of the config: invalid button is skipped and reported, the rest still works
 *   - builtin editor: Save is refused until the list of errors is empty
 *
 * Every error is one human readable line starting with the place of the problem: `buttons[2] (id "build"): ...`
 */
import { ALIGNS, BACKGROUNDS, BUTTON_TYPES, RUN_MODES } from "./types.ts";
import type { RawButton } from "./types.ts";

const ID_PATTERN = /^[A-Za-z0-9_.-]+$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOptional(value: unknown, type: "string" | "number" | "boolean"): boolean {
  return value === undefined || value === null || typeof value === type;
}

export function typesOf(raw: RawButton): string[] {
  if (Array.isArray(raw.type)) {
    return raw.type;
  }
  if (typeof raw.type === "string") {
    return [raw.type];
  }
  return [];
}

export function validateButton(raw: unknown, index: number): string[] {
  if (!isPlainObject(raw)) {
    return [`buttons[${index}]: has to be an object`];
  }

  const button = raw as RawButton;
  const where = typeof button.id === "string" ? `buttons[${index}] (id "${button.id}")` : `buttons[${index}]`;
  const errors: string[] = [];
  const add = (message: string) => errors.push(`${where}: ${message}`);

  if (typeof button.id !== "string" || !button.id) {
    add(`"id" is required`);
  } else if (!ID_PATTERN.test(button.id)) {
    add(`"id" can contain only letters, digits and _ . -`);
  }

  const hasScript = typeof button.script === "string" && button.script.trim() !== "";
  const hasCommand = typeof button.command === "string" && button.command.trim() !== "";
  if (hasScript && hasCommand) {
    add(`define "script" or "command", not both`);
  }
  if (!hasScript && !hasCommand) {
    add(`"script" (path of bash script) or "command" (inline bash) is required`);
  }

  for (const key of ["label", "tooltip", "codicon", "text", "script", "command", "cwd", "color"] as const) {
    if (!isOptional(button[key], "string")) {
      add(`"${key}" has to be a string`);
    }
  }

  const types = typesOf(button);
  if (button.type !== undefined && typeof button.type !== "string" && !Array.isArray(button.type)) {
    add(`"type" has to be a string or a list of strings`);
  }
  for (const type of types) {
    if (!(BUTTON_TYPES as readonly unknown[]).includes(type)) {
      add(`unknown type "${String(type)}", allowed: ${BUTTON_TYPES.join(", ")}`);
    }
  }

  if (button.icon !== undefined && button.icon !== null && typeof button.icon !== "string") {
    if (isPlainObject(button.icon)) {
      if (typeof button.icon.light !== "string" && typeof button.icon.dark !== "string") {
        add(`"icon" object needs "light" and/or "dark" path`);
      }
    } else {
      add(`"icon" has to be a path or an object { light, dark }`);
    }
  }

  if (button.args !== undefined && button.args !== null && !Array.isArray(button.args)) {
    add(`"args" has to be a list`);
  }

  if (button.env !== undefined && button.env !== null && !isPlainObject(button.env)) {
    add(`"env" has to be an object NAME: value`);
  }

  if (button.run !== undefined && button.run !== null && !(RUN_MODES as readonly unknown[]).includes(button.run)) {
    add(`unknown run "${String(button.run)}", allowed: ${RUN_MODES.join(", ")}`);
  }

  if (
    button.background !== undefined &&
    button.background !== null &&
    !(BACKGROUNDS as readonly unknown[]).includes(button.background)
  ) {
    add(`unknown background "${String(button.background)}", allowed: ${BACKGROUNDS.join(", ")}`);
  }

  if (button.position !== undefined && button.position !== null) {
    if (isPlainObject(button.position)) {
      const position = button.position;
      if (
        position.align !== undefined &&
        position.align !== null &&
        !(ALIGNS as readonly unknown[]).includes(position.align)
      ) {
        add(`unknown position.align "${String(position.align)}", allowed: ${ALIGNS.join(", ")}`);
      }
      if (!isOptional(position.priority, "number")) {
        add(`"position.priority" has to be a number`);
      }
      if (!isOptional(position.order, "number")) {
        add(`"position.order" has to be a number`);
      }
      if (!isOptional(position.group, "string")) {
        add(`"position.group" has to be a string`);
      }
    } else {
      add(`"position" has to be an object`);
    }
  }

  if (button.terminal !== undefined && button.terminal !== null) {
    if (isPlainObject(button.terminal)) {
      const terminal = button.terminal;
      if (!isOptional(terminal.name, "string")) {
        add(`"terminal.name" has to be a string`);
      }
      for (const key of ["reuse", "focus", "clear"] as const) {
        if (!isOptional(terminal[key], "boolean")) {
          add(`"terminal.${key}" has to be true or false`);
        }
      }
    } else {
      add(`"terminal" has to be an object`);
    }
  }

  for (const key of ["confirm", "enabled"] as const) {
    if (!isOptional(button[key], "boolean")) {
      add(`"${key}" has to be true or false`);
    }
  }

  if (button.when !== undefined && button.when !== null) {
    if (isPlainObject(button.when)) {
      // removed option: say it loudly instead of silently showing the button everywhere
      if ("exists" in button.when) {
        add(`"when.exists" is not supported anymore, use "when.module" (module deciding by its own code)`);
      }
      if (!isOptional(button.when.module, "string")) {
        add(`"when.module" has to be a string (path of a module with the condition)`);
      }
    } else {
      add(`"when" has to be an object`);
    }
  }

  return errors;
}

// Validates the list and uniqueness of ids. Returns all errors, empty list = valid.
export function validateButtons(list: unknown): string[] {
  if (list === undefined || list === null) {
    return [];
  }
  if (!Array.isArray(list)) {
    return [`"buttons" has to be a list`];
  }

  const errors: string[] = [];
  const seen = new Map<string, number>();

  list.forEach((raw, index) => {
    errors.push(...validateButton(raw, index));

    const id = isPlainObject(raw) ? raw.id : undefined;
    if (typeof id === "string" && id) {
      const first = seen.get(id);
      if (first === undefined) {
        seen.set(id, index);
      } else {
        errors.push(`buttons[${index}] (id "${id}"): duplicated id, first used in buttons[${first}]`);
      }
    }
  });

  return errors;
}
