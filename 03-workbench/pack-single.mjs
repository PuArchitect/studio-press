#!/usr/bin/env node
/**
 * Studio Press — Offline Single-File HTML Packer (pack-single.mjs)
 *
 * Produces a 100% self-contained interactive.html (< 2MB, zero external requests, file:// safe):
 *  - Hard-blocks on unresolved data-flag="assumption" (unless --allow-flags)
 *  - Strips <script src="...review-overlay.js"></script> and .sp-demo-bar
 *  - Forces data-view="final"
 *  - Inlines local <link rel="stylesheet">, <script src="...">, local CSS @import/url(...), and local <img> assets
 *  - Optional WOFF2 dynamic font subsetting via `subset-font` when vendor fonts are present
 *  - Verifies final bundle size < 2MB (configurable via --max-mb)
 *  - Optional --build mode orchestrating QA -> pack -> dist QA -> PDF dual-pack build
 *
 * Usage:
 *   node 03-workbench/pack-single.mjs <inputHtml> [--out <outHtml>] [--allow-flags] [--force-export] [--max-mb 2] [--subset-fonts]
 *   node 03-workbench/pack-single.mjs <inputHtml> --build [--out-dir <dir>] [--allow-flags] [--force-export]
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MIME_MAP = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf"
};

function getMimeType(filePath) {
  return MIME_MAP[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

function isExternalUrl(url) {
  return /^(https?:)?\/\//i.test((url || "").trim());
}

function stripHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

function getTagAttr(tagText, attrName) {
  const rx = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = tagText.match(rx);
  if (!m) return null;
  return m[1] ?? m[2] ?? m[3] ?? null;
}

function removeElementByClass(html, className) {
  const openRx = new RegExp(
    `<(header|div|nav|aside|section)\\b[^>]*\\bclass\\s*=\\s*["'][^"']*\\b${className}\\b[^"']*["'][^>]*>`,
    "i"
  );
  let out = html;
  let count = 0;

  while (true) {
    const m = openRx.exec(out);
    if (!m) break;
    const tag = m[1];
    const tagRx = new RegExp(`</?${tag}\\b[^>]*>`, "gi");
    tagRx.lastIndex = m.index;

    let depth = 0;
    let endPos = -1;
    let tm;
    while ((tm = tagRx.exec(out)) !== null) {
      if (tm[0].startsWith("</")) {
        depth -= 1;
        if (depth === 0) {
          endPos = tm.index + tm[0].length;
          break;
        }
      } else if (!tm[0].endsWith("/>")) {
        depth += 1;
      }
    }
    if (endPos < 0) break;
    out = out.slice(0, m.index) + out.slice(endPos);
    count += 1;
  }
  return { html: out, count };
}

function resolveCssAssets(cssText, cssDir) {
  let resolved = cssText.replace(
    /@import\s+(?:url\(\s*)?["']([^"']+)["']\s*\)?\s*;/gi,
    (_full, href) => {
      const cleanHref = href.trim();
      if (isExternalUrl(cleanHref)) {
        throw new Error(`AP-13 BLOCKED: External CSS @import forbidden: ${cleanHref}`);
      }
      const target = path.resolve(cssDir, cleanHref);
      if (!fs.existsSync(target)) {
        throw new Error(`Missing local CSS @import target: ${target}`);
      }
      const subCss = fs.readFileSync(target, "utf8");
      return resolveCssAssets(subCss, path.dirname(target));
    }
  );

  resolved = resolved.replace(
    /url\(\s*(["']?)([^"')]+)\1\s*\)/gi,
    (full, _quote, ref) => {
      const trimmed = ref.trim();
      if (trimmed.startsWith("data:") || trimmed.startsWith("#")) return full;
      if (isExternalUrl(trimmed)) {
        throw new Error(`AP-13 BLOCKED: External CSS url() forbidden: ${trimmed}`);
      }
      const cleanRef = trimmed.split(/[?#]/)[0];
      const assetPath = path.resolve(cssDir, cleanRef);
      if (!fs.existsSync(assetPath)) return full;
      const b64 = fs.readFileSync(assetPath).toString("base64");
      return `url("data:${getMimeType(assetPath)};base64,${b64}")`;
    }
  );

  return resolved;
}

function extractVisibleTextChars(html) {
  const withoutScripts = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  const chars = new Set(withoutScripts);
  // Always keep basic ASCII printable range for dynamic JS labels/numbers
  for (let code = 32; code <= 126; code++) {
    chars.add(String.fromCharCode(code));
  }
  return Array.from(chars).join("");
}

async function buildFontSubsetCss(html, repoRoot, explicitFontsDir) {
  const fontsDir = explicitFontsDir
    ? path.resolve(explicitFontsDir)
    : path.resolve(repoRoot, "vendor", "fonts");

  if (!fs.existsSync(fontsDir)) {
    return { css: "", count: 0, note: "vendor/fonts not present (using local Noto font stack)" };
  }

  const fontFiles = fs
    .readdirSync(fontsDir)
    .filter((f) => /\.(ttf|otf|woff2)$/i.test(f));

  if (fontFiles.length === 0) {
    return { css: "", count: 0, note: "no font files in vendor/fonts" };
  }

  let subsetFont;
  try {
    const mod = await import("subset-font");
    subsetFont = mod.default || mod;
  } catch {
    return {
      css: "",
      count: 0,
      note: "optional `subset-font` package not installed (skipping WOFF2 subsetting)"
    };
  }

  const text = extractVisibleTextChars(html);
  const rules = [];
  let subsetCount = 0;

  const fontSpecs = [
    { match: /notosanssc/i, family: "Noto Sans SC", weight: "300 500" },
    { match: /notoserifsc/i, family: "Noto Serif SC", weight: "400" },
    { match: /notosansmono/i, family: "Noto Sans Mono", weight: "400 500" }
  ];

  for (const file of fontFiles) {
    const spec = fontSpecs.find((s) => s.match.test(file.replace(/[-_\s]/g, "")));
    if (!spec) continue;
    const rawBuf = fs.readFileSync(path.join(fontsDir, file));
    const subsetBuf = await subsetFont(rawBuf, text, { targetFormat: "woff2" });
    const b64 = Buffer.from(subsetBuf).toString("base64");
    rules.push(
      `@font-face{font-family:"${spec.family}";font-weight:${spec.weight};font-style:normal;font-display:swap;src:url("data:font/woff2;base64,${b64}") format("woff2");}`
    );
    subsetCount += 1;
  }

  return {
    css: rules.join("\n"),
    count: subsetCount,
    note: subsetCount > 0 ? `subsetted ${subsetCount} WOFF2 font(s)` : "no matching Noto font filenames"
  };
}

function writeForceExportSidecar({ outDir, sourcePath, sourceQa, distQa, flagDetails }) {
  if (!outDir) return null;
  fs.mkdirSync(outDir, { recursive: true });
  const sidecarPath = path.join(outDir, "FORCE_EXPORT_WARNINGS.txt");
  const lines = [
    "========================================================================",
    "  STUDIO PRESS EMERGENCY FORCE EXPORT REPORT",
    "========================================================================",
    `  Exported At : ${new Date().toISOString()}`,
    `  Source File : ${sourcePath}`,
    "  Mode        : --force-export (Emergency Deadline Override)",
    "------------------------------------------------------------------------"
  ];
  if (sourceQa) {
    const f = sourceQa.flags || {};
    const c = sourceQa.checks || {};
    lines.push(
      `  Source QA   : Passed=${sourceQa.passed} | HardFailures=${sourceQa.hardFailures} | assumption=${f.assumption ?? 0} | gap=${f.gap ?? 0} | density=${f.density ?? 0}`
    );
    lines.push(
      `  By Rule     : AP-01=${(c["AP-01"] || []).length} | AP-02=${(c["AP-02"] || []).length} | AP-12=${(c["AP-12"] || []).length} | AP-13=${(c["AP-13"] || []).length} | AP-17=${(c["AP-17"] || []).length}`
    );
  }
  if (distQa) {
    const f = distQa.flags || {};
    lines.push(
      `  Dist QA     : Passed=${distQa.passed} | HardFailures=${distQa.hardFailures} | assumption=${f.assumption ?? 0} | gap=${f.gap ?? 0} | density=${f.density ?? 0}`
    );
  }
  if (flagDetails && flagDetails.length > 0) {
    lines.push("------------------------------------------------------------------------");
    lines.push("  Unresolved Flag Notes:");
    for (const detail of flagDetails) {
      lines.push(`    - ${detail}`);
    }
  }
  lines.push("------------------------------------------------------------------------");
  lines.push("  Reminder: Please resolve the warnings above after the urgent meeting.");
  lines.push("========================================================================");
  fs.writeFileSync(sidecarPath, `${lines.join("\n")}\n`, "utf8");
  return sidecarPath;
}

export async function packSingleHtml(options) {
  const absInput = path.resolve(options.input);
  if (!fs.existsSync(absInput)) {
    throw new Error(`Input HTML not found: ${absInput}`);
  }

  const htmlDir = path.dirname(absInput);
  const absOut = path.resolve(
    options.out || path.join(htmlDir, "dist", "interactive.html")
  );
  const maxMb = Number(options.maxMb || 2.0);
  const forceExport = Boolean(options.forceExport);
  const effectiveWaive = Boolean(options.allowFlags) || forceExport;
  const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

  let html = fs.readFileSync(absInput, "utf8");
  const cleanHtml = stripHtmlComments(html)
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");

  // 1. AP-12 Hard Red-Flag Blocker
  const assumptionTags = cleanHtml.match(/<[^>]*\bdata-flag\s*=\s*["']assumption["'][^>]*>/gi) || [];
  const gapTags = cleanHtml.match(/<[^>]*\bdata-flag\s*=\s*["'](?:assumption|gap)["'][^>]*>/gi) || [];
  const flagDetails = gapTags.map((t) => {
    const ftype = getTagAttr(t, "data-flag") || "unknown";
    const bid = getTagAttr(t, "data-block-id") || "(none)";
    const note = getTagAttr(t, "data-flag-note") || "(no note)";
    return `flag=${ftype} | block=${bid} | note=${note}`;
  });

  if (assumptionTags.length > 0 && !effectiveWaive) {
    const details = assumptionTags.map((t) => {
      const bid = getTagAttr(t, "data-block-id") || "(none)";
      const note = getTagAttr(t, "data-flag-note") || "(no note)";
      return `  -> block=${bid} | note=${note}`;
    });
    throw new Error(
      `[PACK BLOCKED - AP-12] Found ${assumptionTags.length} unresolved data-flag="assumption":\n${details.join("\n")}\nResolve all assumption flags before delivery (or pass --force-export for emergency deadline export).`
    );
  }

  if (forceExport && assumptionTags.length > 0) {
    console.warn(
      `\n[EMERGENCY FORCE EXPORT] Bypassing ${assumptionTags.length} unresolved data-flag="assumption" for urgent delivery.`
    );
  }

  // 2. Strip review-overlay.js
  let strippedReview = 0;
  html = html.replace(
    /[ \t]*<script\b[^>]*\bsrc\s*=\s*["'][^"']*review-overlay\.js[^"']*["'][^>]*>\s*<\/script>[ \t]*\r?\n?/gi,
    () => {
      strippedReview += 1;
      return "";
    }
  );

  // 3. Strip .sp-demo-bar
  const demoRes = removeElementByClass(html, "sp-demo-bar");
  html = demoRes.html;
  const strippedDemo = demoRes.count;

  // 4. Force data-view="final"
  html = html.replace(
    /(<html\b[^>]*\bdata-view\s*=\s*["'])(?:wireframe|storyboard)(["'])/i,
    "$1final$2"
  );

  // 4b. Mark emergency export metadata attribute if --force-export
  if (forceExport && !/<html\b[^>]*\bdata-export-mode\s*=/i.test(html)) {
    html = html.replace(/<html\b/i, '<html data-export-mode="force-emergency"');
  }

  // 5. Inline local <link rel="stylesheet" href="...">
  let inlinedCss = 0;
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    const rel = getTagAttr(tag, "rel");
    const href = getTagAttr(tag, "href");
    if (!rel || rel.toLowerCase() !== "stylesheet" || !href) return tag;
    if (isExternalUrl(href)) {
      throw new Error(`AP-13 BLOCKED: External stylesheet forbidden: ${href}`);
    }
    const cssFull = path.resolve(htmlDir, href);
    if (!fs.existsSync(cssFull)) {
      throw new Error(`Missing local stylesheet: ${cssFull}`);
    }
    const cssRaw = fs.readFileSync(cssFull, "utf8");
    const cssResolved = resolveCssAssets(cssRaw, path.dirname(cssFull));
    inlinedCss += 1;
    const safeHref = href.replace(/"/g, "&quot;");
    return `<style data-sp-inlined="${safeHref}">\n${cssResolved}\n</style>`;
  });

  // 6. Inline remaining local <script src="...">
  let inlinedJs = 0;
  html = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)')([^>]*)>\s*<\/script>/gi,
    (_full, _a, srcD, srcS) => {
      const src = srcD || srcS;
      if (isExternalUrl(src)) {
        throw new Error(`AP-13 BLOCKED: External script forbidden: ${src}`);
      }
      const jsFull = path.resolve(htmlDir, src);
      if (!fs.existsSync(jsFull)) {
        throw new Error(`Missing local script: ${jsFull}`);
      }
      const jsRaw = fs.readFileSync(jsFull, "utf8");
      const jsSafe = jsRaw.replace(/<\/script/gi, "<\\/script");
      inlinedJs += 1;
      const safeSrc = src.replace(/"/g, "&quot;");
      return `<script data-sp-inlined="${safeSrc}">\n${jsSafe}\n</script>`;
    }
  );

  // 7. Inline local <img src="...">
  let inlinedImg = 0;
  html = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = getTagAttr(tag, "src");
    if (!src || src.startsWith("data:")) return tag;
    if (isExternalUrl(src)) {
      throw new Error(`AP-13 BLOCKED: External image forbidden: ${src}`);
    }
    const cleanSrc = src.split(/[?#]/)[0];
    const imgFull = path.resolve(htmlDir, cleanSrc);
    if (!fs.existsSync(imgFull)) {
      throw new Error(`Missing local image: ${imgFull}`);
    }
    const b64 = fs.readFileSync(imgFull).toString("base64");
    const dataUri = `data:${getMimeType(imgFull)};base64,${b64}`;
    inlinedImg += 1;
    return tag.replace(/(\bsrc\s*=\s*)(?:"[^"]*"|'[^']*')/i, `$1"${dataUri}"`);
  });

  // 8. Optional WOFF2 Font Subsetting Hook
  let fontNote = "not requested (using local Noto stack)";
  if (options.subsetFonts) {
    const fontRes = await buildFontSubsetCss(html, repoRoot, options.fontsDir);
    fontNote = fontRes.note;
    if (fontRes.css) {
      html = html.replace(
        /<\/head>/i,
        `<style data-sp-fonts="subset-woff2">\n${fontRes.css}\n</style>\n</head>`
      );
    }
  }

  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, html, "utf8");

  const sizeBytes = fs.statSync(absOut).size;
  const sizeKB = (sizeBytes / 1024).toFixed(2);
  const sizeMB = (sizeBytes / (1024 * 1024)).toFixed(3);
  const overBudget = sizeBytes > maxMb * 1024 * 1024;

  console.log("");
  console.log("========================================================================");
  console.log("  STUDIO PRESS OFFLINE PACK REPORT (Node.js)");
  console.log("========================================================================");
  console.log(`  Input     : ${absInput}`);
  console.log(`  Output    : ${absOut}`);
  console.log(`  Inlined   : CSS=${inlinedCss} | JS=${inlinedJs} | IMG=${inlinedImg}`);
  console.log(`  Stripped  : review-overlay.js=${strippedReview} | .sp-demo-bar=${strippedDemo}`);
  console.log(`  Fonts     : ${fontNote}`);
  console.log(`  File Size : ${sizeKB} KB (${sizeMB} MB) / Budget: ${maxMb.toFixed(2)} MB`);
  console.log("========================================================================");
  if (overBudget && forceExport) {
    console.warn(
      `  [EMERGENCY WARN] Output exceeds ${maxMb.toFixed(2)} MB budget (${sizeMB} MB), continuing due to --force-export.`
    );
  } else {
    console.log(overBudget ? "  RESULT: FAIL (exceeds size budget)" : "  RESULT: PASS");
  }
  console.log("");

  if (overBudget && !forceExport) {
    throw new Error(`Packed HTML exceeds ${maxMb} MB budget (${sizeMB} MB).`);
  }

  if (forceExport) {
    const sidecarPath = writeForceExportSidecar({
      outDir: path.dirname(absOut),
      sourcePath: absInput,
      sourceQa: null,
      distQa: null,
      flagDetails
    });
    console.log(`  [EMERGENCY] Warnings logged: ${sidecarPath}`);
  }

  return { outputPath: absOut, sizeBytes, inlinedCss, inlinedJs, inlinedImg, flagDetails };
}

function parseArgs(argv) {
  const opts = {
    input: "",
    out: "",
    outDir: "",
    allowFlags: false,
    forceExport: false,
    subsetFonts: false,
    fontsDir: "",
    maxMb: 2.0,
    build: false,
    pagedjs: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--allow-flags") opts.allowFlags = true;
    else if (arg === "--force-export" || arg === "--force") opts.forceExport = true;
    else if (arg === "--subset-fonts") opts.subsetFonts = true;
    else if (arg === "--build") opts.build = true;
    else if (arg === "--pagedjs") opts.pagedjs = true;
    else if (arg === "--out" && argv[i + 1]) opts.out = argv[++i];
    else if (arg === "--out-dir" && argv[i + 1]) opts.outDir = argv[++i];
    else if (arg === "--fonts-dir" && argv[i + 1]) opts.fontsDir = argv[++i];
    else if (arg === "--max-mb" && argv[i + 1]) opts.maxMb = Number(argv[++i]);
    else if (arg === "--input" && argv[i + 1]) opts.input = argv[++i];
    else if (!arg.startsWith("-") && !opts.input) opts.input = arg;
  }
  return opts;
}

async function runDualPackBuild(opts) {
  const absInput = path.resolve(opts.input);
  const outDir = path.resolve(opts.outDir || path.join(path.dirname(absInput), "dist"));
  const interactivePath = path.join(outDir, "interactive.html");
  const readingPdfPath = path.join(outDir, "reading.pdf");
  const forceExport = Boolean(opts.forceExport);
  const effectiveAllowFlags = Boolean(opts.allowFlags) || forceExport;

  const { runVisualQa } = await import("./visual-qa.mjs");
  const { exportPrintPdf } = await import("./export-print.mjs");

  console.log(">>> [BUILD 1/4] Running Playwright visual & geometry QA on source...");
  const qa1 = await runVisualQa({ input: absInput, dist: false, allowFlags: effectiveAllowFlags });
  if (!qa1.passed) {
    if (forceExport) {
      console.warn(
        `[EMERGENCY FORCE EXPORT] Bypassing ${qa1.hardFailures} source QA violation(s) and continuing build...`
      );
    } else {
      throw new Error(`Source QA failed with ${qa1.hardFailures} hard violation(s).`);
    }
  }

  console.log(">>> [BUILD 2/4] Packing offline single-file interactive.html...");
  const packRes = await packSingleHtml({
    ...opts,
    input: absInput,
    out: interactivePath
  });

  console.log(">>> [BUILD 3/4] Auditing packed dist interactive.html...");
  const qa2 = await runVisualQa({ input: interactivePath, dist: true, allowFlags: effectiveAllowFlags });
  if (!qa2.passed) {
    if (forceExport) {
      console.warn(
        `[EMERGENCY FORCE EXPORT] Bypassing ${qa2.hardFailures} dist QA violation(s) and continuing PDF export...`
      );
    } else {
      throw new Error(`Dist QA failed with ${qa2.hardFailures} hard violation(s).`);
    }
  }

  console.log(">>> [BUILD 4/4] Exporting vector reading.pdf...");
  const pdfRes = await exportPrintPdf({
    input: interactivePath,
    out: readingPdfPath,
    pagedjs: opts.pagedjs
  });

  let sidecarPath = null;
  if (forceExport) {
    sidecarPath = writeForceExportSidecar({
      outDir,
      sourcePath: absInput,
      sourceQa: qa1,
      distQa: qa2,
      flagDetails: packRes.flagDetails
    });
  }

  console.log("========================================================================");
  console.log(
    forceExport
      ? "  STUDIO PRESS DUAL-PACK BUILD COMPLETE (EMERGENCY FORCE EXPORT)"
      : "  STUDIO PRESS DUAL-PACK BUILD COMPLETE (Node.js)"
  );
  console.log("========================================================================");
  console.log(`  interactive.html : ${packRes.outputPath} (${(packRes.sizeBytes / 1024).toFixed(2)} KB)`);
  console.log(`  reading.pdf      : ${pdfRes.outputPath} (${(pdfRes.sizeBytes / 1024).toFixed(2)} KB)`);
  if (sidecarPath) {
    console.log(`  warnings log     : ${sidecarPath}`);
  }
  console.log("========================================================================");
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.input) {
    console.error(
      "Usage: node 03-workbench/pack-single.mjs <inputHtml> [--out <outHtml>] [--out-dir <dir>] [--allow-flags] [--force-export] [--subset-fonts] [--build]"
    );
    process.exit(1);
  }
  const runner = opts.build ? runDualPackBuild(opts) : packSingleHtml(opts);
  runner
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`\n[PACK ERROR] ${err.message}\n`);
      process.exit(1);
    });
}
