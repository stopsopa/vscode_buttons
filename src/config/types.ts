/**
 * Types of the buttons config (~/.vscode_buttons/config.yaml and <project>/.vscode/vscode_buttons.yaml).
 *
 * Two shapes exist on purpose:
 *   - RawButton: exactly what user wrote in yaml (everything optional, loose). This is what the
 *     builtin editor reads and writes, so the file keeps the form user gave it.
 *   - Button: normalized form used by the rest of the extension (defaults applied, paths absolute,
 *     "type" always a list).
 *
 * No "vscode" import here: this module is shared with unit tests executed by plain node.
 */

export const BUTTON_TYPES = [
  "statusbar",
  "sidebar",
  "explorer",
  "scm",
  "debug",
  "panel",
  "editorTitle",
  "palette",
] as const;

export type ButtonType = (typeof BUTTON_TYPES)[number];

// types rendered as a tree view, id of the view is `vscodeButtons.<type>`
export const TREE_TYPES = ["sidebar", "explorer", "scm", "debug", "panel"] as const;

export type TreeType = (typeof TREE_TYPES)[number];

export const RUN_MODES = ["terminal", "background", "task"] as const;

export type RunMode = (typeof RUN_MODES)[number];

export const ALIGNS = ["left", "right"] as const;

export type Align = (typeof ALIGNS)[number];

export const BACKGROUNDS = ["warning", "error"] as const;

export type Background = (typeof BACKGROUNDS)[number];

export type IconPair = { light: string; dark: string };

export type RawButton = {
  id?: string;
  label?: string;
  tooltip?: string;
  icon?: string | Partial<IconPair>;
  codicon?: string;
  text?: string;
  script?: string;
  command?: string;
  args?: unknown[];
  cwd?: string;
  env?: Record<string, unknown>;
  type?: string | string[];
  position?: {
    align?: string;
    priority?: number;
    order?: number;
    group?: string;
  };
  color?: string;
  background?: string;
  run?: string;
  terminal?: {
    name?: string;
    reuse?: boolean;
    focus?: boolean;
    clear?: boolean;
  };
  confirm?: boolean;
  when?: { exists?: string; module?: string };
  enabled?: boolean;
};

export type RawConfig = {
  version?: number;
  defaults?: RawButton;
  buttons?: RawButton[];
};

export type ConfigSource = "global" | "project";

export type Button = {
  id: string;
  label: string;
  tooltip?: string;
  // absolute paths
  icon?: IconPair;
  codicon?: string;
  text?: string;
  // absolute path
  script?: string;
  command?: string;
  args: string[];
  // as written by user, resolved against root of the workspace at the moment of execution
  cwd?: string;
  env: Record<string, string>;
  types: ButtonType[];
  position: {
    align: Align;
    priority: number;
    order: number;
    group?: string;
  };
  color?: string;
  background?: Background;
  run: RunMode;
  terminal: {
    name: string;
    reuse: boolean;
    focus: boolean;
    clear: boolean;
  };
  confirm: boolean;
  // exists: as written (relative to root of the project, ~/ or absolute). module: absolute path
  when?: { exists?: string; module?: string };
  source: ConfigSource;
  // file the button was defined in
  file: string;
};

export type ParseResult = {
  buttons: Button[];
  errors: string[];
};
