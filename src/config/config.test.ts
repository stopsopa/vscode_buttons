/**
 * Unit tests of the pure part of the extension: paths, validation, loading, merging and saving of the
 * buttons config, plus bash quoting. Nothing here needs VS Code.
 *
 * Run: node --test "src/**\/*.test.ts"     (or: xx test)
 */
import { describe, it } from "node:test";
import assert from "node:assert";
import { execFileSync } from "node:child_process";

import { expandHome, globalConfigPath, resolveFrom } from "./paths.ts";
import { validateButtons } from "./validate.ts";
import { mergeButtons, parseConfig } from "./load.ts";
import { readRawButtons, updateButtons } from "./save.ts";
import { bashArgs, expandTildeInCommand, launcherScript, shellQuote } from "../run/shell.ts";
import { migrateConfig } from "./save.ts";
import { portablePath } from "./paths.ts";
import { evaluateCondition } from "../run/condition.ts";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { recolorSvg } from "../placements/svg.ts";

const relativeFilename = "src/config/config.test.ts";

const options = { file: "/home/me/.vscode_buttons/config.yaml", home: "/home/me", source: "global" as const };

describe(`describe_test: ${relativeFilename} paths`, () => {
  it("expandHome", () => {
    assert.strictEqual(expandHome("~/a/b", "/home/me"), "/home/me/a/b");
    assert.strictEqual(expandHome("~", "/home/me"), "/home/me");
    assert.strictEqual(expandHome("/abs/~/x", "/home/me"), "/abs/~/x");
  });

  it("resolveFrom", () => {
    assert.strictEqual(resolveFrom("icons/a.svg", "/cfg", "/home/me"), "/cfg/icons/a.svg");
    assert.strictEqual(resolveFrom("./a.sh", "/cfg", "/home/me"), "/cfg/a.sh");
    assert.strictEqual(resolveFrom("/abs/a.sh", "/cfg", "/home/me"), "/abs/a.sh");
    assert.strictEqual(resolveFrom("~/a.sh", "/cfg", "/home/me"), "/home/me/a.sh");
  });

  it("globalConfigPath", () => {
    assert.strictEqual(globalConfigPath(undefined, "/home/me"), "/home/me/.vscode_buttons/config.yaml");
    assert.strictEqual(globalConfigPath("  ", "/home/me"), "/home/me/.vscode_buttons/config.yaml");
    assert.strictEqual(globalConfigPath("/etc/buttons.yaml", "/home/me"), "/etc/buttons.yaml");
  });
});

describe(`describe_test: ${relativeFilename} validate`, () => {
  it("valid list", () => {
    const errors = validateButtons([{ id: "a", command: "pwd", type: ["statusbar", "sidebar"] }]);
    assert.deepStrictEqual(errors, []);
  });

  it("reports problems", () => {
    const errors = validateButtons([
      { id: "a", command: "pwd" },
      { id: "a", script: "x.sh", command: "pwd" },
      { id: "b c", command: "pwd", type: "nowhere", run: "fast" },
      { command: "pwd" },
      { id: "d" },
    ]);
    const all = errors.join("\n");
    assert.match(all, /buttons\[1\] \(id "a"\): define "script" or "command", not both/);
    assert.match(all, /buttons\[1\] \(id "a"\): duplicated id/);
    assert.match(all, /"id" can contain only/);
    assert.match(all, /unknown type "nowhere"/);
    assert.match(all, /unknown run "fast"/);
    assert.match(all, /buttons\[3\]: "id" is required/);
    assert.match(all, /buttons\[4\] \(id "d"\): "script" .* is required/);
  });

  it("when.exists was removed", () => {
    const errors = validateButtons([{ id: "a", command: "pwd", when: { exists: "package.json" } }]);
    assert.match(errors.join("\n"), /"when.exists" is not supported anymore/);
    assert.deepStrictEqual(validateButtons([{ id: "a", command: "pwd", when: { module: "x.mjs" } }]), []);
  });

  it("not a list", () => {
    assert.deepStrictEqual(validateButtons({}), [`"buttons" has to be a list`]);
    assert.deepStrictEqual(validateButtons(undefined), []);
  });
});

describe(`describe_test: ${relativeFilename} parseConfig`, () => {
  it("normalizes with defaults", () => {
    const result = parseConfig(
      `
defaults:
  run: background
  position:
    align: right
buttons:
  - id: build
    script: scripts/build.sh
    icon: icons/build.svg
    codicon: $(tools)
    args: [--fast, 2]
    env: { N: 1 }
  - id: test
    command: npm test
    run: task
    type: [sidebar, statusbar, sidebar]
    icon: { dark: ~/dark.svg }
    position: { priority: 5 }
`,
      options,
    );

    assert.deepStrictEqual(result.errors, []);
    assert.strictEqual(result.buttons.length, 2);

    const [build, test] = result.buttons;
    assert.strictEqual(build.label, "build");
    assert.strictEqual(build.script, "/home/me/.vscode_buttons/scripts/build.sh");
    assert.deepStrictEqual(build.icon, {
      light: "/home/me/.vscode_buttons/icons/build.svg",
      dark: "/home/me/.vscode_buttons/icons/build.svg",
    });
    assert.strictEqual(build.codicon, "tools");
    assert.deepStrictEqual(build.args, ["--fast", "2"]);
    assert.deepStrictEqual(build.env, { N: "1" });
    assert.deepStrictEqual(build.types, ["statusbar"]);
    assert.strictEqual(build.run, "background");
    assert.strictEqual(build.position.align, "right");
    assert.deepStrictEqual(build.terminal, { name: "build", reuse: true, focus: true, clear: false });

    assert.strictEqual(test.run, "task");
    assert.deepStrictEqual(test.types, ["sidebar", "statusbar"]);
    assert.deepStrictEqual(test.icon, { light: "/home/me/dark.svg", dark: "/home/me/dark.svg" });
    assert.strictEqual(test.position.align, "right");
    assert.strictEqual(test.position.priority, 5);
  });

  it("skips invalid and disabled, keeps the rest", () => {
    const result = parseConfig(
      `
buttons:
  - id: ok
    command: pwd
  - id: broken
  - id: off
    command: pwd
    enabled: false
  - id: ok
    command: ls
`,
      options,
    );

    assert.deepStrictEqual(
      result.buttons.map((button) => button.id),
      ["ok"],
    );
    assert.strictEqual(result.errors.length, 2);
    assert.match(result.errors[0], /^\/home\/me\/\.vscode_buttons\/config\.yaml: buttons\[1\] \(id "broken"\)/);
    assert.match(result.errors[1], /duplicated id/);
  });

  it("broken yaml and empty file", () => {
    const broken = parseConfig(`buttons: [`, options);
    assert.strictEqual(broken.buttons.length, 0);
    assert.match(broken.errors[0], /yaml:/);

    assert.deepStrictEqual(parseConfig(``, options), { buttons: [], errors: [] });
  });

  it("mergeButtons", () => {
    const globalButtons = parseConfig(`buttons: [{ id: a, command: "1" }, { id: b, command: "2" }]`, options).buttons;
    const projectButtons = parseConfig(`buttons: [{ id: c, command: "3" }, { id: a, command: "4" }]`, {
      ...options,
      source: "project",
    }).buttons;

    const merged = mergeButtons(globalButtons, projectButtons);
    assert.deepStrictEqual(
      merged.map((button) => `${button.id}:${button.command}:${button.source}`),
      ["a:4:project", "b:2:global", "c:3:project"],
    );
  });
});

describe(`describe_test: ${relativeFilename} save`, () => {
  const source = `# my buttons
version: 1
defaults:
  run: terminal # keep me
buttons:
  # first
  - id: a
    command: pwd # inline comment
    label: A
  - id: b
    command: ls
`;

  it("readRawButtons", () => {
    const result = readRawButtons(source);
    assert.deepStrictEqual(result.buttons, [
      { id: "a", command: "pwd", label: "A" },
      { id: "b", command: "ls" },
    ]);
    assert.ok(readRawButtons(`buttons: [`).error);
    assert.deepStrictEqual(readRawButtons(``).buttons, []);
  });

  it("no change -> identical text", () => {
    const result = updateButtons(source, readRawButtons(source).buttons);
    assert.strictEqual(result, source);
  });

  it("keeps comments, updates in place, adds and removes", () => {
    const result = updateButtons(source, [
      { id: "a", command: "pwd -P", type: ["statusbar", "sidebar"] },
      { id: "c", script: "~/c.sh" },
    ]);

    assert.strictEqual(
      result,
      `# my buttons
version: 1
defaults:
  run: terminal # keep me
buttons:
  # first
  - id: a
    command: pwd -P # inline comment
    type:
      - statusbar
      - sidebar
  - id: c
    script: ~/c.sh
`,
    );
  });

  it("empty or broken file -> fresh document", () => {
    const expected = `version: 1\nbuttons:\n  - id: a\n    command: pwd\n`;
    assert.strictEqual(updateButtons(``, [{ id: "a", command: "pwd" }]), expected);
    assert.strictEqual(updateButtons(`buttons: [`, [{ id: "a", command: "pwd" }]), expected);
  });
});

describe(`describe_test: ${relativeFilename} shell`, () => {
  it("shellQuote", () => {
    assert.strictEqual(shellQuote("a b"), `'a b'`);
    assert.strictEqual(shellQuote("it's"), `'it'\\''s'`);
  });

  it("bashArgs", () => {
    assert.deepStrictEqual(bashArgs({ id: "a", script: "/x.sh", command: undefined, args: ["1"] }), ["/x.sh", "1"]);
    assert.deepStrictEqual(bashArgs({ id: "a", script: undefined, command: "echo hi", args: ["1"] }), [
      "-c",
      "echo hi",
      "vscode-buttons:a",
      "1",
    ]);
  });

  it("launcherScript executed by real bash", () => {
    const tricky = `line1\nit's "q" $HOME \`x\``;
    const script = launcherScript({
      bash: "/bin/bash",
      cwd: "/tmp",
      env: { SELECTION: tricky, "bad name": "skipped" },
      args: bashArgs({
        id: "a",
        script: undefined,
        command: `printf '%s|%s|%s' "$SELECTION" "$1" "$PWD"`,
        args: ["a b"],
      }),
    });

    assert.ok(!script.includes("bad name"));

    const output = execFileSync("/bin/bash", ["-c", script], { encoding: "utf8" });
    assert.match(output, /^line1\nit's "q" \$HOME `x`\|a b\|(\/private)?\/tmp$/);
  });
});

describe(`describe_test: ${relativeFilename} recolorSvg`, () => {
  it("currentColor stroke icon, fill none stays", () => {
    const svg = `<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor"><path d="M0 0"/></g></svg>`;
    assert.strictEqual(
      recolorSvg(svg, "#c5c5c5"),
      `<svg fill="#c5c5c5" viewBox="0 0 24 24"><g fill="none" stroke="#c5c5c5"><path d="M0 0"/></g></svg>`,
    );
  });

  it("no colors at all (default black) gets fill on root", () => {
    assert.strictEqual(
      recolorSvg(`<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>`, "#424242"),
      `<svg fill="#424242" viewBox="0 0 1 1"><path d="M0 0"/></svg>`,
    );
  });

  it("one explicit color, attributes and inline style", () => {
    const svg = `<svg fill="#000"><path style="stroke: #000; stroke-width: 2" fill="#000000"/></svg>`;
    // #000 and #000000 are written differently: treated as two colors, picture is left alone
    assert.strictEqual(recolorSvg(svg, "#fff"), undefined);

    const one = `<svg fill="#000"><path style="stroke: #000; stroke-width: 2"/></svg>`;
    assert.strictEqual(recolorSvg(one, "#fff"), `<svg fill="#fff"><path style="stroke: #fff; stroke-width: 2"/></svg>`);
  });

  it("multicolor picture is not touched", () => {
    const svg = `<svg><path fill="#ff0000"/><path fill="#00ff00"/></svg>`;
    assert.strictEqual(recolorSvg(svg, "#fff"), undefined);
  });
});

describe(`describe_test: ${relativeFilename} tilde`, () => {
  it("quoted ~/ in inline command, unquoted left to bash", () => {
    assert.strictEqual(
      expandTildeInCommand(`/bin/bash "~/a b/x.sh" '~/c' ~/d "x~/e"`, "/home/me"),
      `/bin/bash "/home/me/a b/x.sh" '/home/me/c' ~/d "x~/e"`,
    );
  });

  it("bashArgs with home", () => {
    assert.deepStrictEqual(
      bashArgs({ id: "a", script: undefined, command: `ls "~/x"`, args: ["~/y", "z~/"] }, "/home/me"),
      ["-c", `ls "/home/me/x"`, "vscode-buttons:a", "/home/me/y", "z~/"],
    );
  });

  it("portablePath", () => {
    assert.strictEqual(portablePath("/home/me/a/b", "/home/me"), "~/a/b");
    assert.strictEqual(portablePath("/home/meme/a", "/home/me"), "/home/meme/a");
  });
});

describe(`describe_test: ${relativeFilename} migrateConfig`, () => {
  it("rebases relative paths, keeps the rest, replaces header", () => {
    const result = migrateConfig(
      `# global header
version: 1
buttons:
  # keep me
  - id: a
    script: scripts/a.sh
    icon: icons/a.svg
    when: { module: when.mjs }
  - id: b
    command: pwd
    icon: { light: ~/l.svg, dark: /abs/d.svg }
`,
      "/home/me/.vscode_buttons",
      "/home/me",
    );

    assert.match(result, /^# Local buttons of this project/);
    assert.ok(!result.includes("global header"));
    assert.match(result, /# keep me/);
    assert.match(result, /script: ~\/\.vscode_buttons\/scripts\/a\.sh/);
    assert.match(result, /icon: ~\/\.vscode_buttons\/icons\/a\.svg/);
    assert.match(result, /module: ~\/\.vscode_buttons\/when\.mjs/);
    assert.match(result, /light: ~\/l\.svg, dark: \/abs\/d\.svg/);
  });

  it("empty global config", () => {
    assert.match(migrateConfig(``, "/cfg", "/home/me"), /version: 1\nbuttons: \[\]\n$/);
  });
});

describe(`describe_test: ${relativeFilename} evaluateCondition`, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vscode-buttons-test-"));
  const write = (name: string, content: string) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, content);
    return file;
  };

  it("async function gets project root", async () => {
    const file = write("ok.mjs", `export default async (root) => root === "/project";`);
    const yes = await evaluateCondition(file, "/project");
    const no = await evaluateCondition(file, "/other");
    assert.strictEqual(yes, true);
    assert.strictEqual(no, false);
  });

  it("no default function, throwing module, timeout", async () => {
    const noDefault = write("nodefault.mjs", `export const x = 1;`);
    const throwing = write("throwing.mjs", `export default () => { throw new Error("boom"); };`);
    const slow = write("slow.mjs", `export default () => new Promise(() => {});`);

    await assert.rejects(evaluateCondition(noDefault, "/p"), /default export has to be a function/);
    await assert.rejects(evaluateCondition(throwing, "/p"), /boom/);
    await assert.rejects(evaluateCondition(slow, "/p", 50), /no answer in 50ms/);
  });
});
