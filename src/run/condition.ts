/**
 * "when.module": user's own code deciding whether a button is shown in the given project.
 *
 * A fixed set of rules (file exists, name matches...) never covers real cases, things like "only in
 * repositories of my company", "only when package.json has script deploy", "not on this branch".
 * Instead of inventing a rule language, the button points to an ES module and its default export
 * is asked:
 *
 *   export default async function (projectRoot) { return true / false; }
 *
 * Details:
 *   - called once per reload of the config, for every folder opened in the window
 *   - the module is imported again when its file changed (modification time in the query string),
 *     so editing it + "Reload config" is enough, no restart
 *   - errors and timeouts are thrown: the caller hides the button and reports the reason
 *
 * No "vscode" import: covered by unit tests.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

export const CONDITION_TIMEOUT_MS = 5000;

// starting point written to the place user picks in the editor ("Create...")
export const CONDITION_TEMPLATE = `/**
 * Condition of a button of the "VSCode Buttons" extension (when.module in the config).
 *
 * Called for every project (folder) opened in a VS Code window:
 *   return true  -> the button is shown in that project
 *   return false -> the button is hidden there
 *
 * projectRoot: absolute path of the main directory of the project.
 * Runs in node.js inside of VS Code: node: modules are available, keep it fast (limit: 5 seconds).
 * After changing this file run command "VSCode Buttons: Reload config".
 */
import fs from "node:fs";
import path from "node:path";

export default async function (projectRoot) {
  // example: only projects which have package.json with script "build"
  const file = path.join(projectRoot, "package.json");

  if (!fs.existsSync(file)) {
    return false;
  }

  const content = fs.readFileSync(file, "utf8");
  const pkg = JSON.parse(content);

  return Boolean(pkg.scripts && pkg.scripts.build);
}
`;

type Condition = (projectRoot: string) => unknown;

export async function evaluateCondition(
  file: string,
  projectRoot: string,
  timeoutMs = CONDITION_TIMEOUT_MS,
): Promise<boolean> {
  const stat = fs.statSync(file);
  const url = `${pathToFileURL(file).href}?mtime=${stat.mtimeMs}`;

  const loaded = (await import(url)) as { default?: unknown };
  const condition = loaded.default;

  if (typeof condition !== "function") {
    throw new Error(`${file}: default export has to be a function (projectRoot) => boolean`);
  }

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${file}: no answer in ${timeoutMs}ms`)), timeoutMs);
  });

  try {
    const result = await Promise.race([Promise.resolve((condition as Condition)(projectRoot)), timeout]);
    return Boolean(result);
  } finally {
    clearTimeout(timer);
  }
}
