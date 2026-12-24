// github edit  : https://github.com/stopsopa/xx/edit/main/templates/xx.ts

// in order to run any xx command with custom export env var:
// (shopt -s expand_aliases; export ENVFILE=.env.ci; xx "docker up")

// 🚀 -
// ✅ -
// ⚙️  -
// 🗑️  -
// 🛑 -
// to call other xx commands from inside any xx command use:
//    shopt -s expand_aliases && source ~/.bashrc
// after that just do:
//   xx <command_name>
const S = "\\";
const GRAY = "\x1b[38;5;244m",
  BLACK = "\x1b[30m",
  RED = "\x1b[31m",
  GREEN = "\x1b[32m",
  YELLOW = "\x1b[33m",
  BLUE = "\x1b[34m",
  MAGENTA = "\x1b[35m",
  CYAN = "\x1b[36m",
  WHITE = "\x1b[37m",
  BOLD = "\x1b[1m",
  REVERSE = "\x1b[7m",
  RESET = "\x1b[0m";

const enter = `printf '\n${GREEN}Press Enter to continue (any other key exits)...${RESET}\n';old=$(stty -g);stty -icanon -echo
IFS= read -r -n1 k 2>/dev/null||IFS= read -r k;stty "$old"
[ -n "$k" ]&&exit 0;`;

const esc = `printf '\n${GREEN}Press any key to continue (Esc to exit)...${RESET}\n';old=$(stty -g);stty -icanon -echo
IFS= read -r -n1 k 2>/dev/null||IFS= read -r k;stty "$old"
[ "$k" = "$(printf '\\033')" ]&&exit 0;`;

type Command = {
  // required. Shell script, written to xx_generated.sh and executed with /bin/bash
  command: string;
  // default: name of the command. Shown under the menu for the selected row
  description?: string;
  // default: false = run straight away
  // true = ask "Run command?" first (XX_CONFIRM=false skips the question)
  confirm?: boolean;
  // default: false = executed with /bin/bash as a separate process
  // true = sourced in the current shell (cd, export, source venv/bin/activate stay after it ends)
  source?: boolean;
  // default: 0. Lower goes first: negative = top, positive = bottom
  // commands with the same order stay in the order of this file
  order?: number;
};

type Commands = Record<string, Command>;

type Ctx = {
  // arguments given after the name of the command: xx <name> [args]
  args: string[];
  // directory xx was called in. The script of the command is executed there,
  // also when this file lives somewhere else (xx --config <path>, XX_CONFIG)
  cwd: string;
  // absolute path of this file
  configPath: string;
  // absolute path of the directory of this file, to reach files living next to it:
  //   command: `/bin/bash "${ctx.configDir}/xx/tool.sh" "\${@}"`
  configDir: string;
};

// Finds VS Code cli, result in bash variable CODE. First found wins:
//   1. env var VSCODE_BIN (full path of the "code" binary), to force a particular installation
//   2. "code" from PATH
//   3. the binary inside of the macOS application bundle: /Applications, ~/Applications,
//      then anywhere on the disk (Spotlight, by bundle id) - VS Code doesn't have to live in /Applications
const findCode = `
CODE="\${VSCODE_BIN:-}"
if [ -z "\${CODE}" ] && command -v code > /dev/null 2>&1; then
  CODE="code"
fi
if [ -z "\${CODE}" ]; then
  while IFS= read -r APP; do
    if [ -x "\${APP}/Contents/Resources/app/bin/code" ]; then
      CODE="\${APP}/Contents/Resources/app/bin/code"
      break
    fi
  done <<EOF
/Applications/Visual Studio Code.app
\${HOME}/Applications/Visual Studio Code.app
\$(mdfind "kMDItemCFBundleIdentifier == 'com.microsoft.VSCode'" 2> /dev/null)
EOF
fi
if [ -z "\${CODE}" ] || ! command -v "\${CODE}" > /dev/null 2>&1; then
  echo "${RED}VS Code cli not found.${RESET}"
  echo "Either in VS Code run: Shell Command: Install 'code' command in PATH"
  echo "or: export VSCODE_BIN=\\"/path/to/Visual Studio Code.app/Contents/Resources/app/bin/code\\""
  exit 1
fi
echo "${GRAY}VS Code cli: \${CODE}${RESET}"
`;

export default (setup: Commands, ctx: Ctx): Commands => {
  return {
    // Order of the menu = order of this file: from "see it working fastest" down to rarely used.
    //   help           -> what is where, how to reload the extension after a change
    //   dev            -> everything needed to try the extension, also on a fresh checkout
    //   config ...     -> buttons to play with
    //   vsix install   -> use it for real
    //   the rest       -> maintenance
    help: {
      command: `
set -e
export NODE_OPTIONS=""

cat <<EEE

  🐙 GitHub: $(git ls-remote --get-url origin | awk '{\$1=\$1};1' | tr -d '\\n' | sed -E 's/git@github\\.com:([^/]+)\\/(.+)\\.git/https:\\/\\/github.com\\/\\1\\/\\2/g')

  ⚙️  After every rebuild / reinstall (xx build, xx watch, xx "vsix install") opened windows still run the OLD code.
     No restart of VS Code needed, in the window where the extension runs:
       Cmd+Shift+P -> Developer: Restart Extension Host
     Restarts only extensions: window, tabs and terminals stay. (Developer: Reload Window works too.)
     Forgotten restart looks like: editor of buttons opens empty although the config has buttons.

  VS Code extension: arbitrary buttons calling any bash script from the root of the opened project.

  buttons config (global)  : ~/.vscode_buttons/config.yaml
  buttons config (local)   : <project>/.vscode/vscode_buttons.yaml (when exists, replaces global in that project)
  example config           : examples/config.yaml
  docs                     : README.md, CONFIG.md (all options), DEV.md (try it), RELEASE.md (GitHub release), PUBLISH.md (Marketplace), PLAN.md

-- DEV NOTES --

  first time        : xx install
  try the extension : xx dev      (or open this repository in VS Code and press F5)
  install for real  : xx "vsix install"   then "Developer: Restart Extension Host" in VS Code
  before commit     : xx typecheck && xx test

EEE
`,
      description: "What is this project, where things are",
    },
    [`dev`]: {
      command: `
set -e
export NODE_OPTIONS=""
${findCode}
# fresh checkout: dependencies first
if [ ! -d node_modules ]; then
  npm install
fi

node esbuild.ts

# first argument: directory to open in the dev host, default: this repository
"\${CODE}" --extensionDevelopmentPath="\${PWD}" "\${1:-\${PWD}}"
`,
      description: `build + open Extension Development Host window. Argument: project directory to open in it`,
    },
    [`config example`]: {
      command: `
set -e
TARGET="\${HOME}/.vscode_buttons"

if [ -f "\${TARGET}/config.yaml" ]; then
  echo "${YELLOW}\${TARGET}/config.yaml already exists, not touched${RESET}"
  exit 0
fi

mkdir -p "\${TARGET}/icons"
cp examples/config.yaml "\${TARGET}/config.yaml"
cp examples/icons/*.svg "\${TARGET}/icons/"
mkdir -p "\${TARGET}/conditions"
cp examples/conditions/*.mjs "\${TARGET}/conditions/"

echo "${GREEN}created \${TARGET}/config.yaml${RESET}"
`,
      description: `copy examples/config.yaml to ~/.vscode_buttons/config.yaml (only when it doesn't exist)`,
    },
    [`config open`]: {
      command: `
set -e
${findCode}
"\${CODE}" "\${HOME}/.vscode_buttons/config.yaml"
`,
      description: `open ~/.vscode_buttons/config.yaml in VS Code`,
    },
    [`vsix install`]: {
      command: `
set -e
export NODE_OPTIONS=""
${findCode}
node esbuild.ts --production
npx vsce package --no-dependencies --out vscode-buttons.vsix
"\${CODE}" --install-extension vscode-buttons.vsix --force

echo ""
echo "${GREEN}installed. Opened windows still run the old code, in each of them: Cmd+Shift+P -> Developer: Restart Extension Host${RESET}"
echo "(restarts only extensions: window, tabs and terminals stay. Developer: Reload Window works too)"
`,
      description: `package + install the extension to your VS Code`,
    },
    [`vsix uninstall`]: {
      command: `
set -e
${findCode}

# "xx dev" only loads the extension into the dev host window, it installs nothing:
# after it there is nothing to uninstall, and that is not an error
if "\${CODE}" --list-extensions | grep -qix "stopsopa.vscode-buttons"; then
  "\${CODE}" --uninstall-extension stopsopa.vscode-buttons
else
  echo "${YELLOW}stopsopa.vscode-buttons is not installed in this VS Code, nothing to do${RESET}"
  echo "(installed only by: xx \\"vsix install\\". Dev host of \\"xx dev\\" goes away with its window)"
fi

echo ""
echo "${GREEN}Windows which are already opened keep the extension loaded until: Developer: Restart Extension Host (or Reload Window)${RESET}"
`,
      description: `uninstall the extension from your VS Code`,
    },
    [`watch`]: {
      command: `
set -e
export NODE_OPTIONS=""
node esbuild.ts --watch
`,
      description: `rebuild dist/ on every change (after it: "Developer: Restart Extension Host" in the dev host, the extension offers it itself)`,
    },
    [`build`]: {
      command: `
set -e
export NODE_OPTIONS=""
node esbuild.ts --production
`,
      description: `production bundle to dist/  [node esbuild.ts --production]`,
    },
    [`test`]: {
      command: `
set -e
export NODE_OPTIONS=""
node --test "src/**/*.test.ts" "\${@}"
`,
      description: `unit tests (node:test), extra arguments go to node --test`,
    },
    [`typecheck`]: {
      command: `
set -e
export NODE_OPTIONS=""
npx tsc --noEmit
`,
      description: `check types, emits nothing  [tsc --noEmit]`,
    },
    [`format`]: {
      command: `
set -e
export NODE_OPTIONS=""
npx prettier --write .
`,
      description: `format all files with prettier`,
    },
    [`install`]: {
      command: `
set -e
export NODE_OPTIONS=""
npm install
`,
      description: `install dependencies  [npm install]`,
    },
    [`package`]: {
      command: `
set -e
export NODE_OPTIONS=""
node esbuild.ts --production
npx vsce package --no-dependencies --out vscode-buttons.vsix
ls -la vscode-buttons.vsix
`,
      description: `build + create vscode-buttons.vsix  [vsce package]`,
    },
    [`publish`]: {
      command: `
set -e
export NODE_OPTIONS=""
node esbuild.ts --production
npx vsce publish --no-dependencies
`,
      description: `publish to VS Code Marketplace (needs vsce login stopsopa)`,
      confirm: true,
    },
    ...setup,
  };
};
