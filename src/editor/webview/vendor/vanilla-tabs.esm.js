/**
 * https://github.com/stopsopa/tabs
 *
 * GENERATED FILE - don't edit. Edit vanilla-tabs.ts and run: /bin/bash transpile.sh
 */

// skills/vanilla-tabs/vanilla-tabs.ts
var vanillaTabs = (function () {
  let onChangeEvents = /* @__PURE__ */ new WeakMap();
  let ids = /* @__PURE__ */ new WeakMap();
  const dataidkey = "data-vanilla-tab-id";
  const changeEventName = "vanilla-tabs:change";
  const beforeChangeEventName = "vanilla-tabs:before-change";
  const rootSelector = "[data-vanilla-tabs]";
  const buttonSelector = "[data-vanilla-tabs] > [data-buttons] > *";
  const navSelector = "[data-vanilla-tabs] > [data-vanilla-tabs-nav]";
  const colors = [
    ["data-background-color", "--vanilla-tabs-background-color"],
    ["data-lines-color", "--vanilla-tabs-lines-color"],
  ];
  let i = 0;
  const scrolls = /* @__PURE__ */ new WeakMap();
  function scrollDuration(row) {
    const raw = getComputedStyle(row).getPropertyValue("--vanilla-tabs-scroll-duration").trim();
    const value = parseFloat(raw);
    if (Number.isNaN(value)) {
      return 300;
    }
    return /[\d.]s$/.test(raw) ? value * 1e3 : value;
  }
  function scrollTarget(row) {
    return scrolls.get(row)?.target ?? row.scrollLeft;
  }
  function scrollRow(row, left, animate) {
    const target = Math.max(0, Math.min(left, row.scrollWidth - row.clientWidth));
    const running = scrolls.get(row);
    if (running) {
      cancelAnimationFrame(running.frame);
      scrolls.delete(row);
    }
    const from = row.scrollLeft;
    const duration = animate && typeof requestAnimationFrame === "function" ? scrollDuration(row) : 0;
    if (!(duration > 0) || Math.abs(target - from) < 1) {
      row.scrollLeft = target;
      return;
    }
    let start;
    const step = (now) => {
      if (start === void 0) {
        start = now;
      }
      const t = Math.min(1, (now - start) / duration);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      row.scrollLeft = from + (target - from) * eased;
      if (t < 1) {
        scrolls.set(row, { target, frame: requestAnimationFrame(step) });
      } else {
        scrolls.delete(row);
      }
    };
    scrolls.set(row, { target, frame: requestAnimationFrame(step) });
  }
  function scrollRowToButton(row, button, animate) {
    const c = row.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const left = b.left - c.left + row.scrollLeft;
    const right = left + b.width;
    const base = scrollTarget(row);
    if (left < base) {
      scrollRow(row, left, animate);
    } else if (right > base + row.clientWidth) {
      scrollRow(row, right - row.clientWidth, animate);
    }
  }
  function scrollRowBy(row, direction) {
    scrollRow(row, scrollTarget(row) + direction * Math.max(row.clientWidth * 0.7, 50), true);
  }
  function warn(...args) {
    if (typeof console !== "undefined") {
      console.warn("vanilla-tabs:", ...args);
    }
  }
  function th(msg, ...context) {
    const error = new Error(`vanilla-tabs error: ${msg}`);
    error.context = context;
    return error;
  }
  function isElement(value) {
    return typeof value === "object" && value !== null && value.nodeType === 1;
  }
  function children(parent, selector) {
    const container = parent.querySelector(`:scope > ${selector}`);
    return container ? Array.from(container.children) : [];
  }
  function elementId(element, prefix) {
    if (!element.id) {
      i += 1;
      element.id = `${prefix}-${i}`;
    }
    return element.id;
  }
  function accessibility(parent, buttons, tabs, zeroIndex) {
    parent.querySelector(":scope > [data-buttons]")?.setAttribute("role", "tablist");
    buttons.forEach(function (button, i2) {
      const tab = tabs[i2];
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", i2 === zeroIndex ? "true" : "false");
      button.setAttribute("tabindex", i2 === zeroIndex ? "0" : "-1");
      button.setAttribute("aria-controls", elementId(tab, "vanilla-tabs-tab"));
      tab.setAttribute("role", "tabpanel");
      tab.setAttribute("aria-labelledby", elementId(button, "vanilla-tabs-button"));
    });
  }
  function applyColors(parent, remove) {
    colors.forEach(([attr, variable]) => {
      const value = parent.getAttribute(attr);
      if (typeof value === "string" && value.trim()) {
        parent.style.setProperty(variable, value.trim());
      } else if (remove) {
        parent.style.removeProperty(variable);
      }
    });
  }
  function activate(parent, onChange, silent) {
    tool.setup(parent);
    const buttons = children(parent, "[data-buttons]");
    if (silent && (buttons.length === 0 || buttons.length !== children(parent, "[data-tabs]").length)) {
      return;
    }
    const index = buttons.findIndex((button) => button.classList.contains("active"));
    tool.activeByIndex(parent, Math.max(index, 0), { buttons, onChange });
  }
  function request(parent, buttons, zeroIndex) {
    const tabs = children(parent, "[data-tabs]");
    const button = buttons[zeroIndex];
    const tab = tabs[zeroIndex];
    if (button && tab && !button.classList.contains("active")) {
      const detail = {
        parent,
        button,
        tab,
        index: zeroIndex,
        previousIndex: buttons.findIndex((b) => b.classList.contains("active")),
      };
      const allowed = tab.dispatchEvent(
        new CustomEvent(beforeChangeEventName, { bubbles: true, cancelable: true, detail }),
      );
      if (!allowed) {
        return false;
      }
    }
    tool.activeByIndex(parent, zeroIndex, { buttons, tabs });
    return true;
  }
  let unbind;
  let prepared = /* @__PURE__ */ new WeakSet();
  let listeners;
  let resizeObserver;
  let observer;
  const tool = {
    /**
     * One time preparation of single [data-vanilla-tabs] element:
     *  - colors from attributes data-background-color & data-lines-color
     *  - prev/next arrows for the case when buttons don't fit in available width
     */
    setup: function (parent) {
      const buttons = parent.querySelector(":scope > [data-buttons]");
      if (!buttons) {
        return;
      }
      applyColors(parent, false);
      [
        ["prev", "‹", "previous tabs"],
        ["next", "›", "next tabs"],
      ].forEach(([dir, label, aria]) => {
        if (parent.querySelector(`:scope > [data-vanilla-tabs-nav="${dir}"]`)) {
          return;
        }
        const nav = document.createElement("button");
        nav.setAttribute("type", "button");
        nav.setAttribute("data-vanilla-tabs-nav", dir);
        nav.setAttribute("aria-label", aria);
        nav.setAttribute("tabindex", "-1");
        nav.textContent = label;
        parent.appendChild(nav);
      });
      if (!prepared.has(buttons)) {
        prepared.add(buttons);
        if (!listeners && typeof AbortController === "function") {
          listeners = new AbortController();
        }
        buttons.addEventListener("scroll", () => this.updateOverflow(parent), {
          passive: true,
          signal: listeners?.signal,
        });
        if (typeof ResizeObserver === "function") {
          if (!resizeObserver) {
            resizeObserver = new ResizeObserver((entries) => {
              entries.forEach((entry) => {
                const root = entry.target.parentElement;
                if (root) {
                  this.updateOverflow(root);
                }
              });
            });
          }
          resizeObserver.observe(buttons);
        }
      }
      this.updateOverflow(parent);
    },
    /**
     * Shows/hides arrows and enables/disables them depending on scroll position.
     * Called automatically on resize, scroll and (in watch mode) when buttons are added/removed.
     * Call it manually if you change buttons and you don't use watchMutationsEnable()
     */
    updateOverflow: function (parent) {
      const buttons = parent.querySelector(":scope > [data-buttons]");
      if (!buttons) {
        return;
      }
      const overflow = buttons.scrollWidth > parent.clientWidth;
      if (overflow !== parent.hasAttribute("data-overflow")) {
        parent.toggleAttribute("data-overflow", overflow);
        const active = buttons.querySelector(":scope > .active");
        if (active) {
          this.scrollToButton(active, false);
        }
      }
      const max = buttons.scrollWidth - buttons.clientWidth;
      const prev = parent.querySelector(':scope > [data-vanilla-tabs-nav="prev"]');
      const next = parent.querySelector(':scope > [data-vanilla-tabs-nav="next"]');
      if (prev) {
        prev.disabled = buttons.scrollLeft <= 1;
      }
      if (next) {
        next.disabled = buttons.scrollLeft >= max - 1;
      }
    },
    /**
     * Scrolls only the row of buttons (never the page) to make given button fully visible
     */
    scrollToButton: function (button, animate = true) {
      const container = button.parentElement;
      if (container) {
        scrollRowToButton(container, button, animate);
      }
    },
    getNewId: function () {
      i += 1;
      return `vanilla-tabs-${i}`;
    },
    produceId: function (parent) {
      if (!isElement(parent)) {
        throw th(`parent argument is not valid DOM element`, parent);
      }
      let id = ids.get(parent);
      if (typeof id !== "string") {
        id = this.getNewId();
        ids.set(parent, id);
        parent.setAttribute(dataidkey, id);
      }
      return id;
    },
    active: function (opt) {
      const list = [];
      const { onChange, root } = { ...opt };
      const scope = root || document;
      const found = Array.from(scope.querySelectorAll(rootSelector));
      if (isElement(scope) && scope.matches(rootSelector)) {
        found.unshift(scope);
      }
      found.forEach((parent) => {
        list.push(this.produceId(parent));
        try {
          activate(parent, onChange, false);
        } catch (e) {
          warn(e, parent);
        }
      });
      return list;
    },
    activeByButtonElement: function (parent, target, extra) {
      const id = this.produceId(parent);
      let { buttons, onChange } = { ...extra };
      if (!buttons) {
        buttons = children(parent, "[data-buttons]");
      }
      const zeroIndex = buttons.indexOf(target);
      if (zeroIndex === -1) {
        throw th(`target is not a button (direct child of [data-buttons]) of given parent`, target, parent);
      }
      this.activeByIndex(parent, zeroIndex, { buttons, onChange });
      return id;
    },
    bindOnChange: function (parent, onChange) {
      const element =
        typeof parent === "string" ? document.querySelector(`[${dataidkey}=${JSON.stringify(parent)}]`) : parent;
      if (element && typeof onChange === "function") {
        onChangeEvents.set(element, onChange);
      }
    },
    activeByIndex: function (parent, zeroIndex = 0, extra) {
      const id = this.produceId(parent);
      let { buttons, tabs, onChange } = { ...extra };
      this.bindOnChange(parent, onChange);
      if (!buttons) {
        buttons = children(parent, "[data-buttons]");
      }
      if (buttons.length === 0) {
        warn(`buttons not found`, parent);
        return id;
      }
      if (!tabs) {
        tabs = children(parent, "[data-tabs]");
      }
      if (tabs.length === 0) {
        warn(`tabs not found`, parent);
        return id;
      }
      if (buttons.length !== tabs.length) {
        warn(`buttons (${buttons.length}) and tabs (${tabs.length}) length mismatch`, parent);
        return id;
      }
      if (!Number.isInteger(zeroIndex) || zeroIndex < 0 || zeroIndex >= buttons.length) {
        throw th(`zeroIndex ${zeroIndex} is not an integer from 0 to ${buttons.length - 1}`, zeroIndex, parent);
      }
      const list = tabs;
      const button = buttons[zeroIndex];
      const tab = list[zeroIndex];
      const previousIndex = buttons.findIndex((b, i2) => i2 !== zeroIndex && b.classList.contains("active"));
      const changed = !button.classList.contains("active") || !tab.classList.contains("active");
      buttons.forEach(function (b, i2) {
        b.classList.toggle("active", i2 === zeroIndex);
        list[i2].classList.toggle("active", i2 === zeroIndex);
      });
      accessibility(parent, buttons, list, zeroIndex);
      tool.scrollToButton(button, changed && previousIndex !== -1);
      if (changed) {
        const detail = { parent, button, tab, index: zeroIndex, previousIndex };
        tab.dispatchEvent(new CustomEvent(changeEventName, { bubbles: true, detail }));
        const callback = onChangeEvents.get(parent);
        if (callback) {
          callback({ button, tab, index: zeroIndex });
        }
      }
      return id;
    },
    bind: function () {
      if (unbind) {
        return unbind;
      }
      const click = (e) => {
        const target = e.target;
        if (!isElement(target)) {
          return;
        }
        const nav = target.closest(navSelector);
        if (nav) {
          const buttons2 = nav.parentElement?.querySelector(":scope > [data-buttons]");
          if (buttons2) {
            scrollRowBy(buttons2, nav.getAttribute("data-vanilla-tabs-nav") === "prev" ? -1 : 1);
          }
          return;
        }
        const button = target.closest(buttonSelector);
        const parent = button?.parentElement?.parentElement;
        if (!button || !parent) {
          return;
        }
        if (button.matches("a[href]")) {
          e.preventDefault();
        }
        const buttons = children(parent, "[data-buttons]");
        request(parent, buttons, buttons.indexOf(button));
      };
      const keydown = (e) => {
        const button = e.target;
        if (!isElement(button) || !button.matches(buttonSelector) || e.altKey || e.ctrlKey || e.metaKey) {
          return;
        }
        const parent = button.parentElement?.parentElement;
        if (!parent) {
          return;
        }
        const buttons = children(parent, "[data-buttons]");
        const current = buttons.indexOf(button);
        const last = buttons.length - 1;
        let index;
        switch (e.key) {
          case "ArrowRight":
            index = current === last ? 0 : current + 1;
            break;
          case "ArrowLeft":
            index = current === 0 ? last : current - 1;
            break;
          case "Home":
            index = 0;
            break;
          case "End":
            index = last;
            break;
          case "Enter":
          case " ":
            index = current;
            break;
          default:
            return;
        }
        e.preventDefault();
        if (request(parent, buttons, index)) {
          buttons[index].focus({ preventScroll: true });
        }
      };
      document.addEventListener("click", click);
      document.addEventListener("keydown", keydown);
      unbind = () => {
        document.removeEventListener("click", click);
        document.removeEventListener("keydown", keydown);
        unbind = void 0;
      };
      return unbind;
    },
    on: function (parent, callback) {
      if (!isElement(parent)) {
        throw th(`on(): parent argument is not valid DOM element`, parent);
      }
      const handler = (e) => {
        const detail = e.detail;
        if (detail && detail.parent === parent) {
          callback(detail, e);
        }
      };
      parent.addEventListener(changeEventName, handler);
      return () => {
        parent.removeEventListener(changeEventName, handler);
      };
    },
    watchMutationsEnable: function () {
      if (observer) {
        return;
      }
      observer = new MutationObserver(function (mutations) {
        const changed = /* @__PURE__ */ new Set();
        const collect = (node, deep) => {
          if (!isElement(node) || node.matches(navSelector)) {
            return;
          }
          const root = node.closest(rootSelector);
          if (root) {
            changed.add(root);
          }
          if (deep) {
            node.querySelectorAll(rootSelector).forEach((el) => changed.add(el));
          }
        };
        mutations.forEach(function (mutation) {
          const target = mutation.target;
          if (mutation.type === "attributes") {
            if (target instanceof HTMLElement && target.matches(rootSelector)) {
              applyColors(target, true);
            }
            return;
          }
          mutation.addedNodes.forEach((node) => collect(node, true));
          if (mutation.removedNodes.length > 0 && isElement(target) && target.matches("[data-buttons], [data-tabs]")) {
            const removed = Array.from(mutation.removedNodes).some((node) => isElement(node));
            if (removed) {
              collect(target, false);
            }
          }
        });
        changed.forEach(function (parent) {
          if (!parent.isConnected) {
            return;
          }
          try {
            activate(parent, void 0, true);
          } catch (e) {
            warn(e, parent);
          }
        });
      });
      observer.observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: colors.map(([attr]) => attr),
      });
    },
    watchMutationsDisable: function () {
      if (observer) {
        observer.disconnect();
      }
      observer = void 0;
    },
    autoenable: function () {
      if (tool.autoenableUnbind) {
        return;
      }
      const off = tool.bind();
      tool.active();
      tool.watchMutationsEnable();
      tool.autoenableUnbind = function () {
        tool.watchMutationsDisable();
        off();
        delete tool.autoenableUnbind;
      };
    },
    destroy: function () {
      tool.autoenableUnbind?.();
      unbind?.();
      tool.watchMutationsDisable();
      resizeObserver?.disconnect();
      resizeObserver = void 0;
      listeners?.abort();
      listeners = void 0;
      prepared = /* @__PURE__ */ new WeakSet();
      onChangeEvents = /* @__PURE__ */ new WeakMap();
      ids = /* @__PURE__ */ new WeakMap();
    },
  };
  if (typeof document !== "undefined") {
    const src = document.currentScript?.getAttribute("src");
    const byUrl =
      typeof src === "string" &&
      src.length > 0 &&
      new URL(src, window.location.href).searchParams.has("vanilla-tabs-autoenable");
    const byClass = () => Boolean(document.body?.classList.contains("vanilla-tabs-autoenable"));
    if (byUrl || byClass()) {
      tool.autoenable();
    } else if (!document.body) {
      document.addEventListener(
        "DOMContentLoaded",
        () => {
          if (byClass()) {
            tool.autoenable();
          }
        },
        { once: true },
      );
    }
  }
  return tool;
})();
if (typeof window !== "undefined") {
  window.vanillaTabs = vanillaTabs;
}
var vanilla_tabs_default = vanillaTabs;
export { vanilla_tabs_default as default, vanillaTabs };
if (typeof window !== "undefined" && new URL(import.meta.url).searchParams.has("vanilla-tabs-autoenable")) {
  window.vanillaTabs.autoenable();
}
