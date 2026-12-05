import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const errors = [];
const approvedMainCdnPrefix = "https://cdn.jsdelivr.net/gh/markhitchk/hcf@main/";

function fail(file, message) {
  errors.push(`${relative(repositoryRoot, file)}: ${message}`);
}

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === ".git") return [];
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

function stripCssComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

function checkBalancedCss(file, source) {
  const pairs = { "{": "}", "(": ")", "[": "]" };
  const closing = new Set(Object.values(pairs));
  const stack = [];
  let quote = null;
  let escaped = false;
  let inComment = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inComment) {
      if (char === "*" && next === "/") {
        inComment = false;
        index += 1;
      }
      continue;
    }
    if (!quote && char === "/" && next === "*") {
      inComment = true;
      index += 1;
      continue;
    }
    if (quote) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (pairs[char]) stack.push(pairs[char]);
    else if (closing.has(char) && stack.pop() !== char) {
      fail(file, `unbalanced CSS near character ${index + 1}`);
      return;
    }
  }

  if (inComment || quote || stack.length) fail(file, "unclosed CSS token");
}

function checkRelativeImports(file, source) {
  const importPattern = /@import\s+url\(\s*["']?([^"')]+)["']?\s*\)/g;
  for (const match of source.matchAll(importPattern)) {
    const target = match[1];
    if (!target.startsWith(".")) continue;
    const path = resolve(dirname(file), target.split(/[?#]/, 1)[0]);
    if (!existsSync(path)) fail(file, `relative import does not exist: ${target}`);
  }
}

function checkFlarumPositioning(file, source) {
  const leafRule = /([^{}]+)\{([^{}]*)\}/g;
  const hostAtEnd = /(?:^|[\s>+~])\.(?:App-content|App-header|App-drawer|App-primaryControl|App-titleControl|App-backControl|Dropdown-menu)(?:\.[\w-]+)*\s*$/;

  for (const match of stripCssComments(source).matchAll(leafRule)) {
    const selectors = match[1].split(",").map((selector) => selector.trim());
    if (!selectors.some((selector) => hostAtEnd.test(selector))) continue;
    if (/(?:^|;)\s*(?:transform|filter)\s*:/m.test(match[2])) {
      fail(file, `transform/filter overrides a Flarum positioning host: ${selectors.join(", ")}`);
    }
  }
}

const files = walk(repositoryRoot);
for (const file of files) {
  if (statSync(file).size === 0) fail(file, "empty tracked file");

  const repositoryPath = relative(repositoryRoot, file);
  if (repositoryPath.startsWith("legacy/")) continue;

  const extension = extname(file);
  if (![".css", ".html", ".js", ".mjs", ".json", ".md", ".yml", ".yaml"].includes(extension)) continue;
  const source = readFileSync(file, "utf8");

  // HCF intentionally serves its own live runtime and shared assets from
  // @main. Continue rejecting mutable @main URLs from other repositories.
  const sourceWithoutApprovedMain = source.split(approvedMainCdnPrefix).join("");
  if (/https?:\/\/[^\s"')]+@main\//i.test(sourceWithoutApprovedMain)) {
    fail(file, "mutable external @main CDN URL");
  }

  if (/raw\.githubusercontent\.com\/HarleyTG-O\/logo\/main/i.test(source)) fail(file, "legacy external logo URL");
  if (/HTG-Icon\.(?:svg|png)/.test(source)) fail(file, "reference to retired empty logo asset");
  if (/^v[12]\.x\//.test(repositoryPath) && /(?:v[12]\.x\/assets\/logos\/|(?:\.\.\/)+assets\/logos\/)(?:HTG\.svg|HTG\.png)/i.test(source)) {
    fail(file, "version-local HTG logo reference; use global assets/logos");
  }
  if (/body\s+when\s*\(/.test(source)) fail(file, "Less-only conditional in a CSS file");
  if (/^v[12]\.x\//.test(repositoryPath) && /\b(?:console\.log|debugger)\b/.test(source)) {
    fail(file, "debug statement");
  }

  if (extension === ".css") {
    checkBalancedCss(file, source);
    checkRelativeImports(file, source);
    checkFlarumPositioning(file, source);
  }

  if (extension === ".html") {
    for (const match of source.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
      if (!match[1].trim()) continue;
      try {
        Function(match[1]);
      } catch (error) {
        fail(file, `invalid inline JavaScript: ${error.message}`);
      }
    }
    if (/<button(?![^>]*\btype=)[^>]*>/i.test(source)) {
      fail(file, "button without an explicit type attribute");
    }
  }

  if (extension === ".json") {
    try {
      JSON.parse(source);
    } catch (error) {
      fail(file, `invalid JSON: ${error.message}`);
    }
  }
}

for (const version of ["v1.x", "v2.x"]) {
for (const name of ["header.html", "footer.html"]) {
  const file = resolve(repositoryRoot, version, "core", name);
  const source = readFileSync(file, "utf8");
  if (/<!doctype|<\/?(?:html|head|body)\b/i.test(source)) {
    fail(file, "must remain a body-only Flarum custom HTML fragment");
  }
}
}

// Shared branding belongs only at repository level. Version folders must
// reference these canonical files instead of maintaining duplicate copies.
for (const name of ["HTG.svg", "htg-icon.png", "htg-neon.png"]) {
  const file = resolve(repositoryRoot, "assets/logos", name);
  if (!existsSync(file)) fail(file, "required global logo asset is missing");
}
for (const version of ["v1.x", "v2.x"]) {
  if (existsSync(resolve(repositoryRoot, version, "assets/logos"))) {
    errors.push(`${version}/assets/logos: duplicate version-local logo directory must not exist`);
  }
}

for (const version of ["v1.x", "v2.x"]) {
const entryFile = resolve(repositoryRoot, version, "core/htg.forum.css");
const entry = readFileSync(entryFile, "utf8");
for (const required of [
  ...(version === "v1.x" ? ['../add-ons/cookie-consent.css")'] : []),
  '../add-ons/motion.css") screen and (max-width: 767.98px)',
  '../add-ons/header-panels.css") screen and (max-width: 767.98px)',
  ...(version === "v1.x" ? ['../add-ons/direct-messages.css") screen and (max-width: 767.98px)'] : []),
  '../add-ons/loading-screen.css") screen and (max-width: 767.98px)',
  '../add-ons/mobile.css") screen and (max-width: 767.98px)',
  '../add-ons/mobile-auth-tooltip.css") screen and (max-width: 767.98px)',
  './htg.desktop.css") screen and (min-width: 768px)',
  '../add-ons/desktop-header-alerts.css") screen and (min-width: 768px)',
  '../add-ons/compact-laptop.css") screen and (min-width: 768px) and (max-width: 1366px) and (max-height: 760px)',
  '../add-ons/day-night-compat.css")',
]) {
  if (!entry.includes(required)) fail(entryFile, `missing Flarum breakpoint import: ${required}`);
}

const mobileFile = resolve(repositoryRoot, version, "add-ons/mobile.css");
const mobile = readFileSync(mobileFile, "utf8");
for (const required of [
  ".AlertManager-alert",
  ".AlertManager .Alert",
  ".Settings-notifications > ul > li > .Alert",
  ".Alert-controls .Button--link",
  ".Alert-dismiss",
  "bottom: calc(76px + var(--hc-mobile-safe-bottom)) !important",
  ".Composer-controls > .App-backControl",
  ".Composer.normal:not(.minimized)",
  ".ComposerBody-header > li:first-child",
  "> .item-submit.App-primaryControl",
  ".ComposerPageContainer h2.App-titleControl",
  ".App:has(.ComposerPageContainer) .App-navigation",
  "height: var(--header-height-phone, 46px) !important",
  ".ComposerPage",
  ".TextEditor-controls .item-submit",
  "position: fixed !important",
  "top: var(--hc-banner-height, 0px) !important",
  version === "v1.x" ? ".NotificationList-header .App-primaryControl" : ".HeaderList-header .App-primaryControl",
  "position: static !important",
  "min-height: 52px !important",
  "padding-left: 60px !important",
  "padding-right: 50px !important",
  ".DraftsPage",
]) {
  if (!mobile.includes(required)) fail(mobileFile, `missing mobile compatibility rule: ${required}`);
}
if (/html body \.App \.Dropdown-menu\s*,\s*html body \.App \.Search-results/.test(mobile)) {
  fail(mobileFile, "global phone dropdown width override replaces Flarum sheet geometry");
}

const panelFile = resolve(repositoryRoot, version, "add-ons/header-panels.css");
const panels = readFileSync(panelFile, "utf8");
if (!panels.includes(".DraftsDropdown")) {
  fail(panelFile, "FoF Drafts is missing from shared header panels");
}
if (!/App-drawer[\s\S]{0,800}NotificationsDropdown[\s\S]{0,800}display:\s*none\s*!important/.test(panels)) {
  fail(panelFile, "transient mobile dropdown is not hidden before route navigation");
}

const headerFile = resolve(repositoryRoot, version, "core/header.html");
const header = readFileSync(headerFile, "utf8");
if (header.includes("hcfMobileHeaderPanels")) {
  fail(headerFile, "mobile header override disables Flarum's native route navigation");
}

const motionFile = resolve(repositoryRoot, version, "add-ons/motion.css");
if (/@import\b/.test(readFileSync(motionFile, "utf8"))) {
  fail(motionFile, "motion layer must not import an external animation bundle");
}

const loaderFile = resolve(repositoryRoot, version, "add-ons/loading-screen.css");
const loader = readFileSync(loaderFile, "utf8");
if (!/@keyframes\s+hc-loader-progress/.test(loader) || !/100%\s*\{\s*background-size:\s*96%/s.test(loader)) {
  fail(loaderFile, "staged loading progress animation is missing");
}

// P3: optional live fragment importer must preserve the canonical body-only sources.
const fragmentImporterFile = resolve(repositoryRoot, version, "core/fragment-importer.js");
const fragmentImporter = readFileSync(fragmentImporterFile, "utf8");
for (const required of [
  "data-hcf-fragment",
  `https://cdn.jsdelivr.net/gh/markhitchk/hcf@main/${version}/core/`,
  "kind + '.html'",
  "template.content.cloneNode(true)",
  "scripts.reduce",
  "console.warn",
]) {
  if (!fragmentImporter.includes(required)) fail(fragmentImporterFile, `missing guarded fragment importer behavior: ${required}`);
}
const fragmentImporterSyntax = spawnSync(process.execPath, ["--check", fragmentImporterFile], { encoding: "utf8" });
if (fragmentImporterSyntax.status !== 0) {
  fail(fragmentImporterFile, fragmentImporterSyntax.stderr.trim() || "JavaScript syntax check failed");
}

// P3: error pages use the shared FoF Pages design. error.css is only a
// compatibility shell importing the shared page stylesheets; the HTML
// shells carry just the loading-placeholder style and boot error-loader.js,
// which links error.css and the page runtime. These checks verify that
// design: pasting the old standalone error stylesheet (or a full inline
// copy of it) back into any of these files must fail again.
const errorCssFile = resolve(repositoryRoot, version, "pages/errors/error.css");
const errorCss = readFileSync(errorCssFile, "utf8");
for (const shared of ["hcf-page-v2.1.css", "hcf-page-runtime.css"]) {
  if (!errorCss.includes(`${version}/pages/fof-pages/${shared}`)) {
    fail(errorCssFile, `error.css shell does not import the shared ${shared}`);
  }
}
if (/\.(hcf-hero|hcf-button|hcf-title|hcf-section|hcf-notice)\b/.test(errorCss)) {
  fail(errorCssFile, "error.css shell carries standalone design rules; the shared FoF page CSS owns them");
}
if (errorCss.length > 3000) fail(errorCssFile, "error.css is no longer a small compatibility shell");
const sharedPageCssFile = resolve(repositoryRoot, version, "pages/fof-pages/hcf-page-v2.1.css");
const sharedPageCss = readFileSync(sharedPageCssFile, "utf8");
if (!sharedPageCss.includes("--hcf-accent:") || !sharedPageCss.includes("#00dfe6")) {
  fail(sharedPageCssFile, "primary HCF cyan token is missing from the shared error-page design");
}
if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(sharedPageCss) || !/animation:\s*none\s*!important/.test(sharedPageCss)) {
  fail(sharedPageCssFile, "reduced-motion error-page fallback is missing from the shared page CSS");
}
for (const name of ["403.html", "404.html", "500.html", "503.html", "error.html"]) {
  const file = resolve(repositoryRoot, version, "pages/errors", name);
  const source = readFileSync(file, "utf8");
  if (!source.includes(`${version}/pages/errors/error-loader.js`)) fail(file, "error shell does not load error-loader.js");
  if (/<link\b[^>]*pages\/errors\/error\.css/i.test(source)) fail(file, "error shell links error.css directly; error-loader.js owns stylesheet loading");
  for (const styleBlock of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    if (!styleBlock[1].includes(".hcf-error-loader")) fail(file, "inline style is not the loading-placeholder style");
    if (/\.(hcf-hero|hcf-button|hcf-title|hcf-section|hcf-notice|hcf-page)\b/.test(styleBlock[1])) {
      fail(file, "duplicate inline error-page CSS remains");
    }
  }
}
const errorLoaderFile = resolve(repositoryRoot, version, "pages/errors/error-loader.js");
const errorLoader = readFileSync(errorLoaderFile, "utf8");
if (!errorLoader.includes("createElement('link')") || !errorLoader.includes(`${version}/pages/errors/error.css`) || !errorLoader.includes("data-hcf-error-styles")) {
  fail(errorLoaderFile, "error loader does not link the shared error.css shell");
}
if (!errorLoader.includes(`${version}/pages/fof-pages/hcf-page.js`)) {
  fail(errorLoaderFile, "error loader does not load the shared page runtime");
}
if (/createElement\(['"]style['"]\)/.test(errorLoader) || /\.(hcf-hero|hcf-button|hcf-title)\s*\{/.test(errorLoader)) {
  fail(errorLoaderFile, "error loader still injects the extracted stylesheet");
}

// P3: preserve reduced-motion behavior in both Flarum phone motion and FoF runtime motion.
const motionSource = readFileSync(motionFile, "utf8");
if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(motionSource) || !/transition-duration:\s*1ms\s*!important/.test(motionSource)) {
  fail(motionFile, "reduced-motion Flarum transition safeguard is missing");
}
if (!/Button:not\(\.Dropdown-toggle\):not\(:disabled\):active[\s\S]{0,120}transform:\s*none\s*!important/.test(motionSource)) {
  fail(motionFile, "reduced-motion touch transform reset is missing");
}
const fofRuntimeMotionFile = resolve(repositoryRoot, version, "pages/fof-pages/hcf-page-runtime.css");
const fofRuntimeMotion = readFileSync(fofRuntimeMotionFile, "utf8");
if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(fofRuntimeMotion) || !/transition:\s*none\s*!important/.test(fofRuntimeMotion)) {
  fail(fofRuntimeMotionFile, "FoF runtime reduced-motion coverage is missing");
}

const holidayFile = resolve(repositoryRoot, version, "add-ons/seasonal/holidays.js");
const syntax = spawnSync(process.execPath, ["--check", holidayFile], { encoding: "utf8" });
if (syntax.status !== 0) fail(holidayFile, syntax.stderr.trim() || "JavaScript syntax check failed");

}
if (errors.length) {
  console.error(`Validation failed with ${errors.length} issue(s):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Validated ${files.length} files for HCF and Flarum 1.x/2.x compatibility.`);
