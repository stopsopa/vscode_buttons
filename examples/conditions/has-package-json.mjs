/**
 * Example condition of a button of the "VSCode Buttons" extension (when.module in config.yaml).
 *
 * Called for every project (folder) opened in a VS Code window:
 *   return true  -> the button is shown in that project
 *   return false -> the button is hidden there
 *
 * projectRoot: absolute path of the main directory of the project.
 * After changing this file run command "VSCode Buttons: Reload config".
 */
import fs from "node:fs";
import path from "node:path";

export default async function (projectRoot) {
  return fs.existsSync(path.join(projectRoot, "package.json"));
}
