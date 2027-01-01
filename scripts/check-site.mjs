// Checks the built site in _site/ (run scripts/build-site.mjs first) for problems the HTML and CSS
// linters don't catch. Prints every problem and exits 1 if there are any.
//
// Each site sets "site" in package.json: "domain" (what CNAME must say) and, if the site hosts a
// Sparkle update feed, "feed" (its file name).
//
// * Every local href, src, srcset and poster points at a file that ships, and every #fragment at an id.
// * Each <picture> pairs a "-light" image with its "-dark" twin, so each colour scheme gets its own.
// * CNAME names the domain. GitHub Pages serves the site there.
// * The feed, if any, parses and lists releases with a download. Installed copies of the app read
//   it, so a malformed feed would stop every update. This checks its shape, not its content.
// * style.css uses no colour outside the palette, the first :root block and its dark-mode
//   counterpart. The sister sites share that palette.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const site = join(root, "_site");
const config = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).site;
if (!config?.domain) {
  console.error('package.json needs "site": { "domain": "example.org" }, plus "feed" if the site hosts one.');
  process.exit(1);
}
const { domain, feed } = config;
const problems = [];

if (!existsSync(site)) {
  console.error("_site/ is missing. Run `npm run build` first.");
  process.exit(1);
}
const read = (file) => readFileSync(join(site, file), "utf8");

const pages = readdirSync(site, { recursive: true }).filter((file) => file.endsWith(".html"));
// HTML comments can hold old markup; leave them out so they aren't checked as live references.
const htmlOf = new Map(pages.map((page) => [page, read(page).replace(/<!--[\s\S]*?-->/g, "")]));
const idsOf = new Map(pages.map((page) => [page, new Set([...htmlOf.get(page).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));

for (const [page, html] of htmlOf) {
  const references = [...html.matchAll(/\s(?:href|src|poster)="([^"]*)"/g)].map((m) => m[1]);
  for (const srcset of html.matchAll(/\ssrcset="([^"]*)"/g)) {
    if (srcset[1].startsWith("data:")) continue;
    references.push(...srcset[1].split(",").map((candidate) => candidate.trim().split(/\s+/)[0]));
  }
  for (const reference of references) {
    if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(reference)) continue;
    let decoded;
    try {
      decoded = decodeURI(reference);
    } catch {
      problems.push(`${page}: "${reference}" is not a valid URL`);
      continue;
    }
    const path = decoded.split(/[?#]/)[0];
    const fragment = decoded.split("#")[1];
    // "/x.png" starts at the site root; "x.png" starts at the page's own folder.
    const target = path === "" ? page : normalize(path.startsWith("/") ? path.slice(1) : join(dirname(page), path));
    if (target.startsWith("..") || !existsSync(join(site, target))) {
      problems.push(`${page}: "${reference}" points at a file that isn't published`);
      continue;
    }
    // "#top" always scrolls to the top of a page, with or without an id.
    if (fragment && fragment !== "top" && target.endsWith(".html") && !idsOf.get(target)?.has(fragment)) {
      problems.push(`${page}: "${reference}" points at a missing id`);
    }
  }

  for (const [, picture] of html.matchAll(/<picture\b[^>]*>([\s\S]*?)<\/picture>/g)) {
    // Attribute order and spacing vary, so find the dark-mode <source> tag first, then its srcset.
    const darkSource = [...picture.matchAll(/<source\b[^>]*>/g)].map((m) => m[0]).find((tag) => /media="\(\s*prefers-color-scheme:\s*dark\s*\)"/.test(tag));
    const dark = darkSource?.match(/\ssrcset="([^"]+)"/)?.[1];
    const light = picture.match(/<img\b[^>]*\ssrc="([^"]+)"/)?.[1];
    if (!dark || !light || !light.includes("-light.") || dark !== light.replace("-light.", "-dark.")) {
      problems.push(`${page}: <picture> must pair a "-light" <img> with its "-dark" <source>, found ${light} and ${dark}`);
    }
  }
}

if (!existsSync(join(site, "CNAME")) || read("CNAME").trim() !== domain) {
  problems.push(`CNAME: must contain exactly "${domain}"`);
}

if (feed) {
  try {
    // Node has no XML parser built in; Python's is on every GitHub runner.
    execFileSync("python3", [
      "-I",
      "-c",
      "import sys, xml.etree.ElementTree as ET\n" +
        "items = ET.parse(sys.argv[1]).getroot().findall('./channel/item')\n" +
        "ok = items and all((e := i.find('enclosure')) is not None and e.get('url', '').startswith('https://') for i in items)\n" +
        "sys.exit(0 if ok else 'needs releases that each have an https enclosure url')",
      join(site, feed),
    ], { stdio: ["ignore", "ignore", "pipe"] });
  } catch (error) {
    problems.push(`${feed}: ${error.stderr?.toString().trim().split("\n").at(-1) || error.message}`);
  }
}

// Remove comments, then exactly one palette :root block and one dark-mode :root block; any colour
// left over, including in a second :root block, is outside the palette.
const css = read("style.css").replace(/\/\*[\s\S]*?\*\//g, "");
const outsidePalette = css
  .replace(/(^|\n):root\s*\{[^}]*\}/, "")
  .replace(/@media\s*\(\s*prefers-color-scheme:\s*dark\s*\)\s*\{\s*:root\s*\{[^}]*\}\s*\}/, "");
// Only declaration values can hold a colour; scanning selectors would flag ids like #feed.
const values = [...outsidePalette.matchAll(/:\s*([^;{}]+)/g)].map((m) => m[1]).join(";");
for (const colour of values.match(/#[0-9a-f]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(|(?<![\w-])(?:white|black|red|blue|green|gray|grey|orange|navy)(?![\w-])/gi) ?? []) {
  problems.push(`style.css: "${colour}" is outside the palette; use a var(--…) colour`);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Checked ${pages.length} pages, CNAME${feed ? `, ${feed}` : ""} and the palette.`);
