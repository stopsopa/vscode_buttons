/**
 * Browser side of the builtin buttons editor (runs inside of a VS Code webview, no build step,
 * no framework). Extension side and the message protocol: src/editor/panel.ts.
 *
 * Model: `buttons` is the list exactly as it is in yaml (raw, no defaults). The form edits the
 * selected item in place and removes a key when its field is emptied, so Save writes only what
 * was really set and the yaml stays as small as when written by hand.
 *
 * The form is generated from FIELDS below: adding a new option of a button = one more entry there
 * (+ handling in src/config). Fields which make no sense for the chosen types / run mode are hidden
 * (`show`), their values are kept. `note` is a warning shown under the field, for limits of VS Code
 * user would otherwise discover by "it doesn't work".
 *
 * Two configs ("scopes") are edited, each in its own tab: global (~/.vscode_buttons/config.yaml) and
 * local (<project>/.vscode/vscode_buttons.yaml, the tab exists only when the file does). There is one
 * copy of the editor in the page: variables `buttons`, `selected`, `dirty` always belong to the active
 * scope, the state of the other one waits in `scopes`. Switching a tab = stash(), restore(), move
 * #editor-root to the panel of that tab, refresh(). Unsaved changes of both scopes survive switching.
 */
import vanillaTabs from "./vendor/vanilla-tabs.esm.js";

const vscode = acquireVsCodeApi();

const TYPES = ["statusbar", "sidebar", "explorer", "scm", "debug", "panel", "editorTitle", "palette"];
const TREE_TYPES = ["sidebar", "explorer", "scm", "debug", "panel"];

const TYPE_HINTS = {
  statusbar: "footer of the window (codicon + text, no svg)",
  sidebar: 'own "Buttons" icon in the activity bar',
  explorer: "view inside of Explorer",
  scm: "view inside of Source Control",
  debug: "view inside of Run and Debug",
  panel: "view in the bottom panel (next to Terminal)",
  editorTitle: "launcher icon in the editor title bar",
  palette: 'only in command "Run button..."',
};

// tooltip of each type: where to look for the button and what it looks like there
const TYPE_WHERE = {
  statusbar:
    "Bottom edge of the window. A small item: builtin icon (codicon) + text. Left or right side: position.align, order within the side: position.priority.",
  sidebar:
    'Activity bar (the column of big icons at the edge) gets a new "Buttons" icon. Click it: the side bar shows the list of buttons, each a row with its svg icon and label.',
  explorer:
    'Open Explorer (the first icon of the activity bar). At the bottom of the side bar, under the files, there is a collapsible section "Buttons" with rows: icon + label.',
  scm: 'Open Source Control (the branch icon). Under the list of changes there is a collapsible section "Buttons" with rows: icon + label.',
  debug:
    'Open Run and Debug (the bug icon). Under Variables / Breakpoints there is a collapsible section "Buttons" with rows: icon + label.',
  panel:
    'Bottom panel, where Terminal, Problems and Output are: a tab "Buttons". Open it: list of rows, icon + label.',
  editorTitle:
    "Top right corner of every opened file, next to the split editor icon: one lightning icon. One button of this type: click runs it. More of them: click opens a list to choose from.",
  palette:
    'Not visible anywhere. Cmd+Shift+P, type "Run button", Enter: a list at the top of the window with all buttons. Every button is in that list, this type means: only there.',
};

// Schematic of the VS Code window, 220 x 140. Per type: rectangles to highlight [x, y, width, height]
const DIAGRAM_FRAME = [
  [0, 0, 220, 140], // window
  [0, 0, 16, 126], // activity bar
  [16, 0, 54, 126], // side bar
  [70, 0, 150, 12], // editor title bar
  [70, 90, 150, 36], // bottom panel
  [0, 126, 220, 14], // status bar
];
const DIAGRAM_ICONS = [6, 20, 34, 48, 62]; // y of the icons in the activity bar
const DIAGRAM_ROWS = (x, y, width) => [
  [x, y, width, 5],
  [x, y + 8, width - 8, 5],
  [x, y + 16, width - 4, 5],
];
const DIAGRAM_HITS = {
  statusbar: [
    [22, 129, 30, 8],
    [176, 129, 30, 8],
  ],
  sidebar: [[3, 62, 10, 10], ...DIAGRAM_ROWS(21, 8, 44)],
  explorer: [[3, 6, 10, 10], ...DIAGRAM_ROWS(21, 96, 44)],
  scm: [[3, 34, 10, 10], ...DIAGRAM_ROWS(21, 96, 44)],
  debug: [[3, 48, 10, 10], ...DIAGRAM_ROWS(21, 96, 44)],
  panel: [[74, 93, 26, 6], ...DIAGRAM_ROWS(76, 103, 70)],
  editorTitle: [[204, 2, 9, 8]],
  palette: [[100, 4, 90, 9], ...DIAGRAM_ROWS(104, 17, 82)],
};

function svg(tag, attributes = {}, ...children) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  element.append(...children);
  return element;
}

function typeDiagram(type) {
  const rect = ([x, y, width, height], cls) => svg("rect", { x, y, width, height, rx: 1.5, class: cls });

  return svg(
    "svg",
    { viewBox: "-1 -1 222 142", class: "diagram", "aria-hidden": "true" },
    ...DIAGRAM_FRAME.map((box) => rect(box, "diagram-frame")),
    ...DIAGRAM_ICONS.map((y) => rect([3, y, 10, 10], "diagram-icon")),
    ...DIAGRAM_HITS[type].map((box) => rect(box, "diagram-hit")),
  );
}

const typesOf = (button) => {
  if (Array.isArray(button.type)) {
    return button.type;
  }
  return typeof button.type === "string" && button.type ? [button.type] : [];
};
// no type at all means statusbar, the same default as in src/config/load.ts
const effectiveTypes = (button) => (typesOf(button).length > 0 ? typesOf(button) : ["statusbar"]);
const isStatusbar = (button) => effectiveTypes(button).includes("statusbar");
const isTree = (button) => effectiveTypes(button).some((type) => TREE_TYPES.includes(type));
const hasSvgPlace = (button) => effectiveTypes(button).some((type) => type !== "statusbar");
const usesTerminal = (button) => button.run !== "background";

const FIELDS = [
  { section: "General" },
  {
    key: "id",
    label: "id",
    kind: "text",
    help: "Required, unique. Letters, digits and _ . - only. Used by project config to override this button and by keybindings (vscodeButtons.runById).",
  },
  { key: "label", label: "label", kind: "text", help: "Name shown in tree views and quick pick. Default: id." },
  { key: "tooltip", label: "tooltip", kind: "textarea", help: "Shown on hover. Markdown allowed." },
  {
    key: "type",
    label: "type (where)",
    kind: "types",
    help: "Where the button is rendered. Several can be checked. None checked = statusbar.",
  },
  {
    key: "enabled",
    label: "enabled",
    kind: "bool",
    help: "false: button stays in the config but is not rendered. Default: true.",
  },

  { section: "Action" },
  {
    key: "script",
    label: "script",
    kind: "file",
    pick: "script",
    help: "Path of a bash script: absolute, ~/..., or relative to the directory of this config. Executed with /bin/bash from the root of the opened project. Use script OR command.",
  },
  {
    key: "command",
    label: "command",
    kind: "textarea",
    help: "Inline bash instead of a script file. Arguments are available as $1, $2...",
  },
  { key: "args", label: "args", kind: "lines", help: "Arguments of the script, one per line." },
  {
    key: "cwd",
    label: "cwd",
    kind: "text",
    help: "Working directory: relative to the root of the project, ~/... or absolute. Default: the root itself.",
  },
  {
    key: "env",
    label: "env",
    kind: "env",
    help: "Extra environment variables, one NAME=value per line. Always available: VSCODE_BUTTONS_WORKSPACE, _FILE, _RELATIVE_FILE, _LINE, _SELECTION, _ID.",
  },
  {
    key: "run",
    label: "run",
    kind: "select",
    options: ["terminal", "background", "task"],
    help: "terminal: visible integrated terminal (default). background: hidden, output in Output channel, notification on failure. task: VS Code task.",
  },
  { key: "confirm", label: "confirm", kind: "bool", help: 'true: ask "Run?" before execution. Default: false.' },
  {
    key: "terminal.name",
    label: "terminal.name",
    kind: "text",
    show: usesTerminal,
    help: "Name of the terminal tab. Buttons with the same name share one terminal. Default: label.",
  },
  {
    key: "terminal.reuse",
    label: "terminal.reuse",
    kind: "bool",
    show: usesTerminal,
    help: "true (default): run again in the same terminal. false: new terminal for every click.",
  },
  {
    key: "terminal.focus",
    label: "terminal.focus",
    kind: "bool",
    show: usesTerminal,
    help: "true (default): keyboard focus moves to the terminal. false: terminal is shown, focus stays in the editor.",
  },
  {
    key: "terminal.clear",
    label: "terminal.clear",
    kind: "bool",
    show: usesTerminal,
    help: "true: clear the terminal before the run. Default: false.",
  },

  { section: "Look" },
  {
    key: "icon",
    label: "icon (svg)",
    kind: "file",
    pick: "icon",
    preview: true,
    show: hasSvgPlace,
    note: (button) =>
      isStatusbar(button)
        ? "Not shown in the status bar: VS Code can render only text and builtin icons there, never an image. For the status bar set codicon and / or text below. The svg is used in the other checked places."
        : undefined,
    help: "Svg file: absolute, ~/..., or relative to the directory of this config. Used in tree views and quick pick. One file is enough: a one-color svg is recolored automatically for light and dark themes, a multicolor svg is shown as it is. Not possible in the status bar (VS Code limit), use codicon there.",
  },
  {
    key: "codicon",
    label: "codicon",
    kind: "text",
    help: "Name of a builtin VS Code icon, e.g. rocket, play, tools. Icon of the button in the status bar, fallback elsewhere when no svg is set. List: https://microsoft.github.io/vscode-codicons/dist/codicon.html",
  },
  {
    key: "text",
    label: "text",
    kind: "text",
    show: isStatusbar,
    help: "Text in the status bar next to the codicon. Neither codicon nor text set: label is shown.",
  },
  {
    key: "color",
    label: "color",
    kind: "color",
    show: isStatusbar,
    note: (button) =>
      button.background
        ? "Ignored while background is set: VS Code then picks the text color itself to keep it readable."
        : undefined,
    help: "Status bar text color. Pick it with the color picker, or type: #rrggbb or id of a theme color (e.g. charts.green), which follows the theme.",
  },
  {
    key: "background",
    label: "background",
    kind: "select",
    options: ["warning", "error"],
    show: isStatusbar,
    help: "Status bar background. VS Code allows only these two.",
  },

  { section: "Position" },
  {
    key: "position.align",
    label: "position.align",
    kind: "select",
    options: ["left", "right"],
    show: isStatusbar,
    help: "Side of the status bar. Default: left.",
  },
  {
    key: "position.priority",
    label: "position.priority",
    kind: "number",
    show: isStatusbar,
    help: "Status bar: higher number = more to the left within its side. Default: 0.",
  },
  {
    key: "position.order",
    label: "position.order",
    kind: "number",
    show: isTree,
    help: "Tree views: lower number goes first, the same number keeps the order of this list. Default: 0.",
  },
  {
    key: "position.group",
    label: "position.group",
    kind: "text",
    show: isTree,
    help: "Tree views: buttons with the same group are collected under one collapsible node.",
  },

  { section: "Show only in some projects" },
  {
    key: "when.exists",
    label: "when.exists",
    kind: "text",
    placeholder: "empty = button is shown in every project",
    help: [
      "Buttons are global: by default every button is in every VS Code window.",
      "Put a file name here and the button is shown only in windows whose project contains that file. In all other projects the button is hidden.",
      "",
      "Examples:",
      "package.json  -> only in projects with package.json in their main directory (node projects)",
      "docker-compose.yml  -> only in projects with docker compose",
      "scripts/deploy.sh  -> path inside of the project, counted from its main directory",
      "**/*.tf  -> pattern: only in projects with any .tf file in any directory",
      "~/work/.marker or /etc/hosts  -> ~/ and absolute paths work too (then it is not about the project)",
      "",
      "Empty: no condition, shown everywhere.",
    ].join("\n"),
  },
  {
    key: "when.module",
    label: "when.module",
    kind: "file",
    pick: "module",
    create: true,
    placeholder: "empty = no own condition",
    help: [
      "Your own code deciding where the button is shown. Path of an ES module (.mjs): absolute, ~/..., or relative to the directory of this config.",
      "",
      "Its default export is called for the project opened in the window:",
      "export default async function (projectRoot) { return true; }",
      "true -> button shown, false -> hidden. Error or no answer in 5 seconds -> hidden, reason in Output.",
      "",
      "Create...: you pick the place, a working example is written there, its path lands in this field and the file opens for editing.",
      "Used together with when.exists: both have to agree. After editing the module run: Reload config.",
    ].join("\n"),
  },
];

// Always visible line under a field saying which of the checked places it affects. Fields of places
// which are not checked are hidden altogether (`show` in FIELDS), so what is on the screen always applies.
const STATUSBAR_ONLY = "Status bar only.";
const TREE_ONLY = "Lists only (sidebar, explorer, scm, debug, panel). No effect in the status bar.";

const INFO = {
  codicon: "Icon in the status bar. In lists and quick pick it is used only when no svg icon is set.",
  text: `${STATUSBAR_ONLY} Lists and quick pick show label instead.`,
  color: STATUSBAR_ONLY,
  background: STATUSBAR_ONLY,
  "position.align": `${STATUSBAR_ONLY} Side of the footer the button sits on.`,
  "position.priority": `${STATUSBAR_ONLY} Higher number = more to the left within the chosen side.`,
  "position.order": `${TREE_ONLY} Lower number = higher in the list.`,
  "position.group": `${TREE_ONLY} Name of the collapsible folder the button is put in.`,
  "terminal.name": "Used by run: terminal (default) and task. Not by background.",
  "terminal.reuse": "Used by run: terminal (default) and task. Not by background.",
  "terminal.focus": "Used by run: terminal (default) and task. Not by background.",
  "terminal.clear": "Used by run: terminal (default) and task. Not by background.",
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

// state of one scope while its tab is not the active one, see the top comment
const newScopeState = () => ({
  buttons: [],
  selected: -1,
  dirty: false,
  file: "",
  errors: [],
  // "file changed on disk while you have unsaved changes"
  notice: false,
  // the file exists. Always true for global (Save creates it), local: only after migration
  exists: false,
});
const scopes = { global: newScopeState(), local: newScopeState() };
let scope = "global";
// path the local config has / would have, null: no folder opened
let localFile = null;

let buttons = [];
let selected = -1;
let dirty = false;
let previewTimer;

const $ = (id) => document.getElementById(id);

function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === true) {
      element.setAttribute(name, "");
    } else if (value !== false && value !== undefined && value !== null) {
      element.setAttribute(name, String(value));
    }
  }
  element.append(...children);
  return element;
}

// ---- model: read / write one field of a raw button ----

function getPath(button, key) {
  let value = button;
  for (const part of key.split(".")) {
    value = value === null || typeof value !== "object" ? undefined : value[part];
  }
  return value;
}

// undefined removes the key, and the parent object too when it became empty
function setPath(button, key, value) {
  const parts = key.split(".");
  if (parts.length === 1) {
    if (value === undefined) {
      delete button[key];
    } else {
      button[key] = value;
    }
    return;
  }

  const [parent, child] = parts;
  const object = button[parent] !== null && typeof button[parent] === "object" ? button[parent] : {};
  if (value === undefined) {
    delete object[child];
  } else {
    object[child] = value;
  }
  if (Object.keys(object).length > 0) {
    button[parent] = object;
  } else {
    delete button[parent];
  }
}

function iconParts(button) {
  if (typeof button.icon === "string") {
    return { light: button.icon, dark: "" };
  }
  if (button.icon !== null && typeof button.icon === "object") {
    return { light: button.icon.light ?? "", dark: button.icon.dark ?? "" };
  }
  return { light: "", dark: "" };
}

// text shown in the control
function readField(button, field) {
  if (field.key === "icon") {
    return iconParts(button).light;
  }
  if (field.key === "iconDark") {
    return iconParts(button).dark;
  }

  const value = getPath(button, field.key);

  if (field.kind === "lines") {
    return Array.isArray(value) ? value.join("\n") : "";
  }
  if (field.kind === "env") {
    if (value === null || typeof value !== "object") {
      return "";
    }
    return Object.entries(value)
      .map(([name, item]) => `${name}=${item}`)
      .join("\n");
  }
  return value === undefined || value === null ? "" : String(value);
}

function writeField(button, field, text) {
  if (field.key === "icon" || field.key === "iconDark") {
    const parts = iconParts(button);
    if (field.key === "icon") {
      parts.light = text.trim();
    } else {
      parts.dark = text.trim();
    }

    if (parts.dark) {
      button.icon = parts.light ? { light: parts.light, dark: parts.dark } : { dark: parts.dark };
    } else if (parts.light) {
      button.icon = parts.light;
    } else {
      delete button.icon;
    }
    return;
  }

  let value;
  if (field.kind === "bool") {
    value = text === "" ? undefined : text === "true";
  } else if (field.kind === "number") {
    value = text.trim() === "" || Number.isNaN(Number(text)) ? undefined : Number(text);
  } else if (field.kind === "lines") {
    const lines = text.split("\n").filter((line) => line !== "");
    value = lines.length > 0 ? lines : undefined;
  } else if (field.kind === "env") {
    const env = {};
    for (const line of text.split("\n")) {
      const index = line.indexOf("=");
      if (index > 0) {
        env[line.slice(0, index).trim()] = line.slice(index + 1);
      }
    }
    value = Object.keys(env).length > 0 ? env : undefined;
  } else if (field.kind === "textarea") {
    value = text.trim() === "" ? undefined : text;
  } else {
    value = text.trim() === "" ? undefined : text.trim();
  }

  setPath(button, field.key, value);
}

// ---- rendering ----

function setDirty(value) {
  dirty = value;
  $("save").disabled = !dirty;
  $("revert").disabled = !dirty;
  $("status").textContent = dirty ? "unsaved changes" : "";
}

function showErrors(errors) {
  scopes[scope].errors = errors;
  const list = $("errors");
  list.replaceChildren(...errors.map((error) => h("li", {}, error)));
  list.hidden = errors.length === 0;
}

function renderList() {
  const items = buttons.map((button, index) => {
    const item = h(
      "li",
      {},
      h(
        "button",
        {
          type: "button",
          class: index === selected ? "item selected" : "item",
          "data-testid": `list-item-${index}`,
          "data-index": index,
        },
        h("span", { class: "item-label" }, button.label || button.id || "(no id)"),
        h("span", { class: "item-types" }, effectiveTypes(button).join(", ")),
      ),
    );
    return item;
  });

  $("buttons").replaceChildren(...items);

  const has = selected >= 0;
  $("duplicate").disabled = !has;
  $("delete").disabled = !has;
  $("up").disabled = !has || selected === 0;
  $("down").disabled = !has || selected === buttons.length - 1;
  $("confirm-delete-name").textContent = has ? buttons[selected].id || "(no id)" : "";
}

function control(button, field, testId) {
  const value = readField(button, field);

  if (field.kind === "types") {
    const current = typesOf(button);
    return h(
      "div",
      { class: "types" },
      ...TYPES.map((type) => {
        const checkbox = h("input", {
          type: "checkbox",
          value: type,
          checked: current.includes(type),
          "data-field": field.key,
          "data-testid": `${testId}-${type}`,
        });
        const tipId = `tip-type-${type}`;
        return h(
          "div",
          { class: "type" },
          h("label", {}, checkbox, h("b", {}, type), h("span", {}, TYPE_HINTS[type])),
          h(
            "button",
            {
              type: "button",
              class: "help",
              interestfor: tipId,
              "aria-label": `where is ${type}`,
              "data-testid": `help-type-${type}`,
            },
            "?",
          ),
          h(
            "span",
            { id: tipId, popover: "hint", "data-popover": true, class: "right tooltip tooltip-diagram" },
            typeDiagram(type),
            h("span", {}, TYPE_WHERE[type]),
          ),
        );
      }),
    );
  }

  if (field.kind === "bool" || field.kind === "select") {
    const options = field.kind === "bool" ? ["true", "false"] : field.options;
    return h(
      "select",
      { "data-field": field.key, "data-testid": testId },
      h("option", { value: "" }, "(default)"),
      ...options.map((option) => h("option", { value: option, selected: option === value }, option)),
    );
  }

  if (field.kind === "textarea" || field.kind === "lines" || field.kind === "env") {
    const textarea = h("textarea", { rows: 3, spellcheck: "false", "data-field": field.key, "data-testid": testId });
    textarea.value = value;
    return textarea;
  }

  const input = h("input", {
    type: field.kind === "number" ? "number" : "text",
    placeholder: field.placeholder,
    spellcheck: "false",
    "data-field": field.key,
    "data-testid": testId,
  });
  input.value = value;

  // color picker writes #rrggbb to the text input next to it, the text input stays the source of truth:
  // it can also hold what a picker can not express (id of a theme color)
  if (field.kind === "color") {
    const picker = h("input", {
      type: "color",
      class: "color-picker",
      "data-color-for": field.key,
      "aria-label": `pick ${field.label}`,
      "data-testid": `${testId}-picker`,
    });
    if (HEX_COLOR.test(value)) {
      picker.value = value;
    }
    return h("div", { class: "file-row" }, picker, input);
  }

  if (field.kind === "file") {
    const row = h(
      "div",
      { class: "file-row" },
      input,
      h(
        "button",
        { type: "button", class: "secondary", "data-pick": field.key, "data-testid": `${testId}-pick` },
        "Browse...",
      ),
    );
    if (field.create) {
      row.append(
        h(
          "button",
          { type: "button", class: "secondary", "data-create": field.key, "data-testid": `${testId}-create` },
          "Create...",
        ),
      );
    }
    if (field.preview) {
      row.append(h("img", { class: "preview", alt: "", hidden: true, "data-preview": field.key }));
    }
    return row;
  }

  return input;
}

function renderForm() {
  const form = $("form");

  if (selected < 0) {
    form.replaceChildren(
      h("p", { class: "empty" }, buttons.length > 0 ? "Select a button on the left." : 'No buttons yet. Press "Add".'),
    );
    return;
  }

  const button = buttons[selected];
  const children = [];

  for (const field of FIELDS) {
    if (field.section) {
      children.push(h("h2", {}, field.section));
      continue;
    }
    if (field.show && !field.show(button)) {
      continue;
    }

    const slug = field.key.replace(/\./g, "-");
    const tipId = `tip-${slug}`;

    children.push(
      h(
        "div",
        { class: "field" },
        h(
          "div",
          { class: "field-label" },
          h("span", {}, field.label),
          h(
            "button",
            {
              type: "button",
              class: "help",
              interestfor: tipId,
              "aria-label": `help: ${field.label}`,
              "data-testid": `help-${slug}`,
            },
            "?",
          ),
          h("span", { id: tipId, popover: "hint", "data-popover": true, class: "right-top tooltip" }, field.help),
        ),
        h(
          "div",
          { class: "field-value" },
          control(button, field, `field-${slug}`),
          ...(INFO[field.key] ? [h("div", { class: "info" }, INFO[field.key])] : []),
          ...(field.note && field.note(button) ? [h("div", { class: "note" }, field.note(button))] : []),
        ),
      ),
    );
  }

  form.replaceChildren(...children);
  requestPreviews();
}

function render() {
  renderList();
  renderForm();
}

function requestPreviews() {
  if (selected < 0) {
    return;
  }
  const parts = iconParts(buttons[selected]);
  vscode.postMessage({ type: "preview", scope, key: "icon", path: parts.light });
}

// ---- actions ----

function uniqueId(base) {
  const ids = new Set(buttons.map((button) => button.id));
  if (!ids.has(base)) {
    return base;
  }
  let counter = 2;
  while (ids.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

function move(delta) {
  const target = selected + delta;
  if (selected < 0 || target < 0 || target >= buttons.length) {
    return;
  }
  const [button] = buttons.splice(selected, 1);
  buttons.splice(target, 0, button);
  selected = target;
  setDirty(true);
  render();
}

function onFieldInput(element) {
  const key = element.dataset.field;
  const field = FIELDS.find((candidate) => candidate.key === key);
  const button = buttons[selected];
  if (!field || !button) {
    return;
  }

  if (field.kind === "types") {
    const checked = [...document.querySelectorAll('input[data-field="type"]:checked')].map((input) => input.value);
    if (checked.length === 0) {
      delete button.type;
    } else {
      button.type = checked.length === 1 ? checked[0] : checked;
    }
  } else {
    writeField(button, field, element.value);
  }

  setDirty(true);
  renderList();

  // these two decide which fields are visible
  if (key === "type" || key === "run" || key === "background") {
    renderForm();
  }
  if (field.preview) {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(requestPreviews, 300);
  }
}

$("form").addEventListener("input", (event) => {
  const target = event.target;

  if (target.dataset.colorFor) {
    const input = document.querySelector(`[data-field="${target.dataset.colorFor}"]`);
    input.value = target.value;
    onFieldInput(input);
  } else if (target.dataset.field) {
    onFieldInput(target);

    // typed valid hex: keep the picker next to the input in sync
    const picker = document.querySelector(`[data-color-for="${target.dataset.field}"]`);
    if (picker && HEX_COLOR.test(target.value.trim())) {
      picker.value = target.value.trim();
    }
  }
});

$("form").addEventListener("click", (event) => {
  const pick = event.target.closest("[data-pick]");
  if (pick) {
    const field = FIELDS.find((candidate) => candidate.key === pick.dataset.pick);
    vscode.postMessage({ type: "pickFile", scope, field: field.key, kind: field.pick });
  }

  const create = event.target.closest("[data-create]");
  if (create) {
    vscode.postMessage({ type: "createModule", scope, field: create.dataset.create });
  }
});

$("buttons").addEventListener("click", (event) => {
  const item = event.target.closest("[data-index]");
  if (item) {
    selected = Number(item.dataset.index);
    render();
  }
});

function addButton() {
  buttons.push({
    id: uniqueId("button"),
    label: "New button",
    command: 'echo "hello from ${PWD}"',
    type: "statusbar",
    codicon: "play",
    text: "New",
  });
  selected = buttons.length - 1;
  setDirty(true);
  render();
  document.querySelector('[data-field="id"]')?.focus();
}

$("add").addEventListener("click", addButton);

$("duplicate").addEventListener("click", () => {
  if (selected < 0) {
    return;
  }
  const copy = structuredClone(buttons[selected]);
  copy.id = uniqueId(`${copy.id || "button"}-copy`);
  buttons.splice(selected + 1, 0, copy);
  selected += 1;
  setDirty(true);
  render();
});

$("up").addEventListener("click", () => move(-1));
$("down").addEventListener("click", () => move(1));

$("confirm-delete-yes").addEventListener("click", () => {
  $("confirm-delete").hidePopover();
  if (selected < 0) {
    return;
  }
  buttons.splice(selected, 1);
  selected = Math.min(selected, buttons.length - 1);
  setDirty(true);
  render();
});

$("save").addEventListener("click", () => {
  vscode.postMessage({ type: "save", scope, buttons });
});

function reloadFromDisk() {
  setDirty(false);
  scopes[scope].notice = false;
  $("notice").hidden = true;
  vscode.postMessage({ type: "reload", scope });
}

$("migrate").addEventListener("click", () => {
  vscode.postMessage({ type: "migrate" });
});

$("revert").addEventListener("click", reloadFromDisk);
$("notice-reload").addEventListener("click", reloadFromDisk);

$("file").addEventListener("click", () => {
  vscode.postMessage({ type: "openRaw", scope });
});

// ---- scopes: tabs "Global config" / "Local config" ----

const tabsRoot = $("scopes");

// variables of the active scope -> its stored state, and back
function stash() {
  Object.assign(scopes[scope], { buttons, selected, dirty });
}

function restore() {
  ({ buttons, selected, dirty } = scopes[scope]);
}

function renderScopeInfo() {
  const info = $("scope-info");
  const localExists = scopes.local.exists;
  let text = "";

  if (scope === "local") {
    text =
      "Local config of this project. While this file exists, this project uses only the buttons below, the global config is ignored here. Other projects are not affected. Delete the file to return to the global buttons.";
  } else if (localExists) {
    text = `Not used in this project: it has a local config (${scopes.local.file}), which replaces the global one here. Buttons below are used in every project without a local config.`;
  }

  info.textContent = text;
  info.hidden = text === "";

  // offered only when there is a project to migrate to and it has no local config yet
  $("migrate").hidden = !(scope === "global" && localFile && !localExists);
  $("tip-migrate").textContent = [
    `Creates ${localFile}`,
    "with a copy of all global buttons, and opens it in a second tab next to this one.",
    "",
    "From then on this project uses ONLY its local buttons: the global config is ignored here, so you can add, change and remove buttons for this project without touching other projects.",
    "",
    "The global config stays as it is and keeps working everywhere else. To undo: delete that file.",
  ].join("\n");
}

// state of the active scope -> screen
function refresh() {
  const state = scopes[scope];
  $("file").textContent = `Open ${state.file}`;
  $("notice").hidden = !state.notice;
  showErrors(state.errors);
  setDirty(dirty);
  renderScopeInfo();
  render();
}

function switchScope(next) {
  if (next === scope) {
    return;
  }
  stash();
  scope = next;
  restore();
  tabsRoot.querySelector(`[data-scope-panel="${next}"]`).append($("editor-root"));
  refresh();
}

function hasLocalTab() {
  return Boolean(tabsRoot.querySelector('[data-scope="local"]'));
}

// vanilla-tabs watches the DOM: a button + a panel appended in one go become a working tab
function addLocalTab() {
  tabsRoot
    .querySelector("[data-buttons]")
    .append(h("span", { "data-scope": "local", "data-testid": "tab-local" }, "Local config (this project)"));
  tabsRoot.querySelector("[data-tabs]").append(h("div", { "data-scope-panel": "local" }));
}

function removeLocalTab() {
  if (scope === "local") {
    activateTab("global");
  }
  tabsRoot.querySelector('[data-scope="local"]').remove();
  tabsRoot.querySelector('[data-scope-panel="local"]').remove();
}

function activateTab(target) {
  try {
    vanillaTabs.activeByIndex(tabsRoot, target === "global" ? 0 : 1);
    switchScope(target);
  } catch (error) {
    // tab not known to the library yet: nothing is switched, user can click the tab
    console.warn(error);
  }
}

document.addEventListener("vanilla-tabs:change", (event) => {
  if (event.detail.parent === tabsRoot) {
    switchScope(event.detail.index === 0 ? "global" : "local");
  }
});

// ---- messages from the extension ----

function applyLoad(state, message) {
  state.exists = message.exists;
  state.file = message.file;

  if (!message.exists) {
    Object.assign(state, newScopeState(), { file: message.file });
    return;
  }

  if (message.external && state.dirty) {
    state.notice = true;
    return;
  }

  const previousId = state.selected >= 0 && state.buttons[state.selected] ? state.buttons[state.selected].id : undefined;
  state.buttons = message.buttons;
  const found = state.buttons.findIndex((button) => button.id === previousId);
  if (found >= 0) {
    state.selected = found;
  } else {
    state.selected = state.buttons.length > 0 ? 0 : -1;
  }

  state.notice = false;
  state.errors = message.error ? [`yaml of the file is broken, Save will replace it: ${message.error}`] : [];
  state.dirty = false;
}

window.addEventListener("message", (event) => {
  const message = event.data;

  if (message.type === "env") {
    localFile = message.localFile;
    renderScopeInfo();
  } else if (message.type === "add") {
    addButton();
  } else if (message.type === "load") {
    stash();
    applyLoad(scopes[message.scope], message);
    restore();

    if (message.scope === "local") {
      if (message.exists && !hasLocalTab()) {
        addLocalTab();
      }
      if (!message.exists && hasLocalTab()) {
        removeLocalTab();
      }
    }

    refresh();

    if (message.activate && message.exists) {
      // the tab might have been added a moment ago: let vanilla-tabs notice it first
      requestAnimationFrame(() => activateTab(message.scope));
    }
  } else if (message.type === "saved") {
    stash();
    const state = scopes[message.scope];
    state.errors = message.errors;
    if (message.errors.length === 0) {
      state.dirty = false;
    }
    restore();
    refresh();
    if (message.scope === scope && message.errors.length === 0) {
      $("status").textContent = "saved";
    }
  } else if (message.type === "picked") {
    const field = FIELDS.find((candidate) => candidate.key === message.field);
    if (field && message.scope === scope && selected >= 0) {
      writeField(buttons[selected], field, message.path);
      setDirty(true);
      render();
    }
  } else if (message.type === "preview") {
    const image = document.querySelector(`[data-preview="${message.key}"]`);
    if (image && message.scope === scope) {
      if (message.dataUri) {
        image.src = message.dataUri;
        image.hidden = false;
      } else {
        image.hidden = true;
      }
    }
  }
});

scopes.global.exists = true;
vanillaTabs.autoenable();
refresh();
vscode.postMessage({ type: "ready" });
