import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// CSS forbids nesting :has() inside :has() (or inside :not() that is itself
// an argument of :has()).  Chromium drops the entire rule, so a nested
// pattern ships as silently dead styling — v1.3.1 lost the full-window home
// and every task-route ambient background this way.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const files = [
  "runtime/dream-skin.css",
  "macos/assets/dream-skin.css",
  "windows/assets/dream-skin.css",
];

const findNestedHas = (css) => {
  const findings = [];
  for (let index = css.indexOf(":has("); index !== -1; index = css.indexOf(":has(", index + 1)) {
    const open = index + ":has(".length - 1;
    let depth = 0;
    for (let cursor = open; cursor < css.length; cursor += 1) {
      const char = css[cursor];
      if (char === "(") depth += 1;
      else if (char === ")") {
        depth -= 1;
        if (depth === 0) {
          const argument = css.slice(open + 1, cursor);
          if (argument.includes(":has(")) {
            findings.push(css.slice(index, Math.min(cursor + 1, index + 160)));
          }
          break;
        }
      }
    }
  }
  return findings;
};

for (const file of files) {
  test(`Home suggestion text supports old and current native classes in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const home = file.startsWith("runtime/")
      ? "__DREAM_SELECTOR_HOME_ROUTE__ __DREAM_SELECTOR_HOME_SUGGESTIONS__"
      : '[role="main"]:has([data-testid="home-icon"]) .group\\/home-suggestions';
    const labels = ':is([class~="text-token-text-primary"], [class~="text-default"])';
    const selector = `html[data-dream-skin="active"] ${home} button ${labels}`;
    assert.ok(css.includes(`${selector} {\n  color: var(--ds-text) !important;\n}`),
      "Both observed label classes must receive theme text color only inside Home suggestion buttons.");
    const iconSelector = `html[data-dream-skin="active"] ${home} button svg`;
    const iconRule = css.slice(css.indexOf(`${iconSelector} {`)).split("}")[0];
    assert.ok(css.includes(`${iconSelector} {`));
    assert.match(iconRule, /color:\s*var\(--ds-accent\)\s*!important;/,
      "Suggestion icons must retain their distinct theme accent color.");
  });

  test(`base skin preserves native body fonts in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const bodyRule = css.match(/html\[data-dream-skin="active"\] body\s*\{([^}]*)\}/);
    assert.ok(bodyRule, "The base body rule must remain present.");
    assert.doesNotMatch(bodyRule[1], /\bfont(?:-family)?\s*:/i,
      "The base skin must not override native UI or inherited code fonts (#399).");
  });

  test(`no nested :has() in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const findings = findNestedHas(css);
    assert.deepEqual(findings, [], `nested :has() found in ${file}`);
  });

  test(`wide full-mode Markdown retains themed light text in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const selectorToken = file.startsWith("runtime/")
      ? "__DREAM_SELECTOR_SHELL_MAIN__:not\\(:has\\(__DREAM_SELECTOR_HOME_ROUTE_CSS__\\)\\) __DREAM_SELECTOR_MARKDOWN__"
      : "main:is\\(\\.main-surface, \\[data-app-shell-main-surface\\], \\[class\\*=\"_MainContentSurface_\"\\]\\):not\\(:has\\(\\[role=\"main\"\\]\\)\\) \\[class\\*=\"_markdown\"\\]";
    const fullMode = ':is\\([^)]*\\[data-dream-task-mode="full"\\][^)]*\\[data-dream-art-task-mode="full"\\][^)]*\\)\\[data-dream-art-wide="true"\\]';
    const markdownRule = new RegExp(`${fullMode}\\s*\\n?\\s*${selectorToken}\\s*\\{\\s*\\n?\\s*color:\\s*var\\(--ds-text\\)\\s*!important;`);
    const lightShadowRule = new RegExp(`\\[data-dream-shell="light"\\]${fullMode}\\s*\\n?\\s*${selectorToken}\\s*\\{\\s*\\n?\\s*text-shadow:`);
    assert.match(css, markdownRule,
      "Full task mode must override native dark-shell Markdown foreground (#309).");
    assert.match(css, lightShadowRule,
      "Full task mode must retain the light-shell Markdown contrast shadow (#309).");
  });

  test(`sticky composer fade clears legacy and Codex 26.1021 CSS Modules fades in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    assert.ok(
      css.includes(".thread-scroll-container .pointer-events-none.sticky > [aria-hidden=\"true\"].pointer-events-none.absolute.bg-gradient-to-t.from-surface"),
      "Legacy sticky composer gradient fade selector must remain present.",
    );
    const cssModuleSelector = ".thread-scroll-container .pointer-events-none.sticky.bottom-0 > .pointer-events-none.absolute.from-surface[class*=\"_background_\"][class*=\"_fade_\"]";
    assert.ok(
      css.includes(cssModuleSelector),
      "Codex 26.1021 CSS Modules sticky composer fade selector must be present (#449).",
    );
    const ruleBody = css.slice(css.indexOf(cssModuleSelector)).split("}")[0];
    assert.match(ruleBody, /background:\s*transparent\s*!important;/);
    assert.match(ruleBody, /background-image:\s*none\s*!important;/);
  });

  test(`Codex 26.1120+ surface backing and composer body stay transparent in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const backingNeedle = 'html[data-dream-skin="active"] [data-app-shell-surface-backing="true"]';
    assert.ok(css.includes(backingNeedle),
      "Codex 26.1120+ full-pane surface backing must be cleared so the wallpaper is not double-veiled (#472).");
    const backingRule = css.slice(css.indexOf(backingNeedle)).split("}")[0];
    assert.match(backingRule, /background:\s*transparent\s*!important;/);
    const bodyNeedle = '[data-ds-part="composer"] [data-composer-body]';
    assert.ok(css.includes(bodyNeedle),
      "Codex 26.1117+ [data-composer-body] must be cleared alongside legacy _ComposerLayoutBody_.");
  });

  test(`macOS unfocused .macos-window-backdrop stays hidden while skin is active in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const backdropSelector = 'html[data-dream-skin="active"] .macos-window-backdrop';
    assert.ok(
      css.includes(`${backdropSelector} {`),
      "Active skin must scope-hide Codex's .macos-window-backdrop so window blur does not cover body wallpaper.",
    );
    const backdropRule = css.slice(css.indexOf(`${backdropSelector} {`)).split("}")[0];
    assert.match(backdropRule, /display:\s*none\s*!important;/);
    assert.match(backdropRule, /opacity:\s*0\s*!important;/);
    assert.match(backdropRule, /background:\s*transparent\s*!important;/);
  });
}
