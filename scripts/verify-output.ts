/**
 * Rendered-output checks — part of `npm run check`, runs after `next build`.
 *   npm run verify:output
 *
 * cms-verify checks the CMS content itself; this checks what the build actually wrote to
 * ./out, which content checks alone can't catch:
 *   1. Every page has exactly one canonical <link>, pointing at that page's own URL.
 *   2. Every <script type="application/ld+json"> block on the page is valid JSON.
 */
import fs from "node:fs";
import path from "node:path";
import { getSite } from "@/lib/content/store";
import { pageRegistry } from "@/lib/cms/registry";
import { SITE_URL } from "@/content/site";
import { localePath, locales } from "@/lib/i18n";

const outDir = path.resolve("out");
if (!fs.existsSync(outDir)) {
  console.error("verify:output — out/ not found; run `next build` first.");
  process.exit(1);
}

const site = getSite();

type PageToCheck = { file: string; url: string };
const pages: PageToCheck[] = [];

for (const lang of locales) {
  for (const p of pageRegistry) {
    if (p.template) continue; // article detail pages are handled via the collection below
    const file = path.join(outDir, lang, ...(p.route ? p.route.split("/") : []), "index.html");
    pages.push({ file, url: `${SITE_URL}${localePath(lang, p.route)}` });
  }
  for (const sv of site.collections.services) {
    if (!sv.visible) continue;
    const file = path.join(outDir, lang, "services", sv.slug, "index.html");
    pages.push({ file, url: `${SITE_URL}${localePath(lang, `services/${sv.slug}`)}` });
  }
  for (const a of site.collections.articles) {
    if (!a.visible) continue;
    const file = path.join(outDir, lang, "articles", a.slug, "index.html");
    pages.push({ file, url: `${SITE_URL}${localePath(lang, `articles/${a.slug}`)}` });
  }
}

// The "/" language gateway canonicalises to the default-language home page.
pages.push({ file: path.join(outDir, "index.html"), url: `${SITE_URL}${localePath("ar")}` });

const problems: string[] = [];
let checked = 0;

for (const { file, url } of pages) {
  const rel = path.relative(outDir, file).split(path.sep).join("/");
  if (!fs.existsSync(file)) {
    problems.push(`${rel}: page was not generated`);
    continue;
  }
  checked++;
  const html = fs.readFileSync(file, "utf8");

  // 1. Exactly one canonical tag, pointing at this page's own URL.
  const canonicalTags = [...html.matchAll(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi)];
  if (canonicalTags.length !== 1) {
    problems.push(`${rel}: expected exactly 1 canonical tag, found ${canonicalTags.length}`);
  } else {
    const href = canonicalTags[0][0].match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href !== url) problems.push(`${rel}: canonical is "${href}", expected "${url}"`);
  }

  // 2. Every JSON-LD block is valid JSON.
  const ldBlocks = [...html.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if (!ldBlocks.length && rel !== "index.html") problems.push(`${rel}: no JSON-LD block found`);
  ldBlocks.forEach((m, i) => {
    try {
      JSON.parse(m[1]);
    } catch (e) {
      problems.push(`${rel}: JSON-LD block ${i + 1} is not valid JSON (${(e as Error).message})`);
    }
  });
}

console.log(`${problems.length ? "FAIL" : "PASS"}  Rendered output  (${checked} page(s) checked)`);
for (const p of problems.slice(0, 50)) console.log(`      - ${p}`);
if (problems.length > 50) console.log(`      … ${problems.length - 50} more`);
console.log(problems.length ? `\nverify:output — ${problems.length} problem(s) found.` : "\nverify:output — all checks passed.");
process.exit(problems.length ? 1 : 0);
