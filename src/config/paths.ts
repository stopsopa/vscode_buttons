/**
 * Path helpers of the config: where the config lives and how paths written in it (icon, script)
 * are turned into absolute ones.
 *
 * Rules for a path written in yaml:
 *   - "~/x"      -> inside of home directory
 *   - "/x"       -> absolute, untouched
 *   - "x", "./x" -> relative to the directory of the config file it was written in
 *
 * Home directory is always an argument (never os.homedir() here), so unit tests are deterministic.
 */
import path from "node:path";

export const DEFAULT_CONFIG_PATH = "~/.vscode_buttons/config.yaml";

// local config of a project. While it exists, the project uses only it and the global config is ignored there
export const PROJECT_CONFIG_RELATIVE = path.join(".vscode", "vscode_buttons.yaml");

export function expandHome(value: string, home: string): string {
  if (value === "~") {
    return home;
  }
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return path.join(home, value.slice(2));
  }
  return value;
}

export function resolveFrom(value: string, baseDir: string, home: string): string {
  const expanded = expandHome(value.trim(), home);
  if (path.isAbsolute(expanded)) {
    return path.normalize(expanded);
  }
  return path.resolve(baseDir, expanded);
}

export function globalConfigPath(setting: string | undefined, home: string): string {
  const value = setting && setting.trim() ? setting.trim() : DEFAULT_CONFIG_PATH;
  return resolveFrom(value, home, home);
}

// the opposite of expandHome: absolute path inside of home written as ~/..., so a config can be moved
// between machines / users. Paths outside of home stay absolute
export function portablePath(file: string, home: string): string {
  if (file === home) {
    return "~";
  }
  if (file.startsWith(home + path.sep)) {
    return `~/${path.relative(home, file).split(path.sep).join("/")}`;
  }
  return file;
}
