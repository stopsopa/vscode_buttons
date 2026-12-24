/**
 * Recoloring of a one-color svg icon, so user gives one svg and it is readable in light and dark themes.
 *
 * Why it is needed: VS Code renders svg of a tree item / quick pick item as an image. Inside of an
 * image "currentColor" means black and nothing follows the theme, so a typical icon downloaded from
 * an icon set is invisible in dark themes. VS Code accepts a { light, dark } pair of files instead:
 * recolorSvg produces the content of those two files from one source.
 *
 * Rule:
 *   - all colors used in the svg (fill, stroke, stop-color, color; attributes and inline styles) are
 *     collected. "currentColor" and shapes with no color at all (default black) count as "the color
 *     of the icon"
 *   - at most one explicit color besides those: the icon is one-color, everything is replaced
 *     with the requested color
 *   - two or more different explicit colors: it is a multicolor picture (logo), undefined is
 *     returned and the caller uses the file as it is
 *
 * Pure, no "vscode" import: covered by unit tests.
 */

// icon foreground of the default VS Code themes
export const ICON_COLOR_LIGHT = "#424242";
export const ICON_COLOR_DARK = "#c5c5c5";

const COLOR_USE = /\b(fill|stroke|stop-color|color)(\s*=\s*)(["'])([^"']*)\3|\b(fill|stroke|stop-color|color)(\s*:\s*)([^;"'}]+)/gi;

const NOT_A_COLOR = new Set(["none", "transparent", "inherit", "initial", "unset", ""]);

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function isPaint(value: string): boolean {
  const normalized = normalize(value);
  return !NOT_A_COLOR.has(normalized) && !normalized.startsWith("url(");
}

export function recolorSvg(svg: string, color: string): string | undefined {
  const explicit = new Set<string>();

  for (const match of svg.matchAll(COLOR_USE)) {
    const value = normalize(match[4] ?? match[7] ?? "");
    if (isPaint(value) && value !== "currentcolor") {
      explicit.add(value);
    }
  }

  if (explicit.size > 1) {
    return undefined;
  }

  let result = svg.replace(
    COLOR_USE,
    (whole, attrName, attrEq, quote, attrValue, styleName, styleSep, styleValue) => {
      if (attrName !== undefined) {
        return isPaint(attrValue) ? `${attrName}${attrEq}${quote}${color}${quote}` : whole;
      }
      return isPaint(styleValue) ? `${styleName}${styleSep}${color}` : whole;
    },
  );

  // shapes without any fill are black by default: give the root a fill, children with own fill
  // (also fill="none" of stroke icons) still override it
  result = result.replace(/<svg\b[^>]*>/i, (tag) => {
    const hasFill = /\bfill\s*=/.test(tag) || /\bfill\s*:/.test(tag);
    return hasFill ? tag : tag.replace(/^<svg\b/i, `<svg fill="${color}"`);
  });

  return result;
}
