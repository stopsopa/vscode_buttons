/**
 * Build script of the extension.
 *
 * VS Code loads one CommonJS file (package.json "main": dist/extension.cjs), so everything from src/
 * together with dependencies (yaml) is bundled into it. "vscode" module is provided by VS Code itself,
 * it stays external. Files of the webview editor are plain browser files (no bundling needed), they are
 * only copied to dist/webview.
 *
 * Steps:
 *   1. bundle src/extension.ts -> dist/extension.cjs
 *   2. copy src/editor/webview/ -> dist/webview/
 *
 * Usage:
 *   node esbuild.ts                 # one build with sourcemaps (development)
 *   node esbuild.ts --production    # one build, minified, no sourcemaps (for vsce package)
 *   node esbuild.ts --watch         # rebuild on every change, never ends
 *
 * In watch mode lines "[watch] build started" / "[watch] build finished" are printed on purpose:
 * problem matcher in .vscode/tasks.json waits for them to know when F5 can start the dev host.
 */
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

const root = import.meta.dirname;
const webviewSource = path.join(root, "src", "editor", "webview");
const webviewTarget = path.join(root, "dist", "webview");

function copyWebview() {
  fs.rmSync(webviewTarget, { recursive: true, force: true });
  fs.cpSync(webviewSource, webviewTarget, { recursive: true });
}

const reportPlugin: esbuild.Plugin = {
  name: "report-and-copy",
  setup(build) {
    build.onStart(() => {
      console.log("[watch] build started");
    });
    build.onEnd((result) => {
      for (const error of result.errors) {
        const location = error.location;
        console.error(`✘ [ERROR] ${error.text}`);
        if (location) {
          console.error(`    ${location.file}:${location.line}:${location.column}:`);
        }
      }
      copyWebview();
      console.log("[watch] build finished");
    });
  },
};

const context = await esbuild.context({
  entryPoints: [path.join(root, "src", "extension.ts")],
  outfile: path.join(root, "dist", "extension.cjs"),
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node20",
  external: ["vscode"],
  minify: production,
  sourcemap: production ? false : true,
  sourcesContent: false,
  logLevel: "silent",
  plugins: [reportPlugin],
});

if (watch) {
  // webview files are not part of the bundle graph, esbuild doesn't watch them: watch separately
  fs.watch(webviewSource, { recursive: true }, () => {
    copyWebview();
    console.log("[watch] webview copied");
  });
  await context.watch();
} else {
  const result = await context.rebuild();
  await context.dispose();
  if (result.errors.length > 0) {
    process.exit(1);
  }
}
