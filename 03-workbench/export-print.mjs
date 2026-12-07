#!/usr/bin/env node
/**
 * Studio Press — Vector PDF Exporter (export-print.mjs)
 *
 * Uses Playwright Chromium + optional local Paged.js polyfill to export crisp vector PDFs
 * aligned to the document's `data-archetype`:
 *  - `report` / `brief` -> A4 portrait PDF (respecting CSS @page rules + optional Paged.js)
 *  - `deck`             -> 16:9 landscape presentation PDF (1280x720 vector slides)
 *
 * Usage:
 *   node 03-workbench/export-print.mjs <inputHtml> [--out <outPdf>] [--archetype auto|report|brief|deck] [--pagedjs]
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

function parseArgs(argv) {
  const opts = {
    input: "",
    out: "",
    archetype: "auto",
    pagedjs: false,
    pagedjsPath: ""
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--pagedjs") opts.pagedjs = true;
    else if (arg === "--out" && argv[i + 1]) opts.out = argv[++i];
    else if (arg === "--archetype" && argv[i + 1]) opts.archetype = argv[++i];
    else if (arg === "--pagedjs-path" && argv[i + 1]) opts.pagedjsPath = argv[++i];
    else if (arg === "--input" && argv[i + 1]) opts.input = argv[++i];
    else if (!arg.startsWith("-") && !opts.input) opts.input = arg;
  }
  return opts;
}

export async function exportPrintPdf(options) {
  const absInput = path.resolve(options.input);
  if (!fs.existsSync(absInput)) {
    throw new Error(`Input HTML not found: ${absInput}`);
  }

  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new Error(
      "Playwright is not installed. Run `npm install` (and `npx playwright install chromium`), or use `03-workbench/studio-press.ps1 -Command pdf` on Windows."
    );
  }

  const defaultOut = path.join(
    path.dirname(absInput),
    `${path.basename(absInput, path.extname(absInput))}.pdf`
  );
  const absOut = path.resolve(options.out || defaultOut);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  const scriptDir = path.dirname(
    new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")
  );
  const vendorPagedJs = options.pagedjsPath
    ? path.resolve(options.pagedjsPath)
    : path.resolve(scriptDir, "..", "vendor", "paged.polyfill.js");

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 }
    });
    const page = await context.newPage();

    await page.goto(pathToFileURL(absInput).href, { waitUntil: "networkidle" });
    await page.evaluate(async () => {
      document.documentElement.dataset.view = "final";
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
    });

    const detectedArchetype = await page.evaluate(
      () => (document.documentElement.dataset.archetype || "report").toLowerCase()
    );
    const archetype =
      options.archetype && options.archetype !== "auto"
        ? options.archetype.toLowerCase()
        : detectedArchetype;

    // Ensure dev chrome is never printed
    await page.addStyleTag({
      content: `
        .sp-demo-bar, .sp-review-dock, .sp-review-popover, .sp-rv-toast, .sp-ann-pin {
          display: none !important;
        }
      `
    });

    let usedPagedJs = false;
    if (archetype === "deck") {
      // 16:9 vector slide pagination
      await page.addStyleTag({
        content: `
          @page { size: 1280px 720px; margin: 0; }
          @media print {
            html, body { width: 1280px; margin: 0; padding: 0; }
            .sp-slide, [data-slide] {
              display: flex !important;
              width: 1280px !important;
              height: 720px !important;
              page-break-after: always;
              break-after: page;
              overflow: hidden;
            }
            .sp-slide:last-of-type, [data-slide]:last-of-type {
              page-break-after: auto;
              break-after: auto;
            }
          }
        `
      });
    } else if (options.pagedjs && fs.existsSync(vendorPagedJs)) {
      // Optional Paged.js A4 print layout engine for long reports
      await page.evaluate(() => {
        window.PagedConfig = { auto: false };
      });
      await page.addScriptTag({ path: vendorPagedJs });
      await page.evaluate(async () => {
        if (window.PagedPolyfill && typeof window.PagedPolyfill.preview === "function") {
          await window.PagedPolyfill.preview();
        }
      });
      usedPagedJs = true;
    }

    await page.emulateMedia({ media: "print" });

    const pdfOptions =
      archetype === "deck"
        ? {
            path: absOut,
            width: "1280px",
            height: "720px",
            printBackground: true,
            preferCSSPageSize: true,
            margin: { top: "0px", right: "0px", bottom: "0px", left: "0px" }
          }
        : {
            path: absOut,
            format: "A4",
            printBackground: true,
            preferCSSPageSize: true
          };

    await page.pdf(pdfOptions);

    const sizeBytes = fs.statSync(absOut).size;
    console.log("");
    console.log("========================================================================");
    console.log("  STUDIO PRESS VECTOR PDF EXPORT (Playwright)");
    console.log("========================================================================");
    console.log(`  Input     : ${absInput}`);
    console.log(`  Output    : ${absOut}`);
    console.log(`  Archetype : ${archetype} (${archetype === "deck" ? "16:9 1280x720" : "A4 portrait"})`);
    console.log(`  Paged.js  : ${usedPagedJs ? "enabled" : "native CSS @page"}`);
    console.log(`  File Size : ${(sizeBytes / 1024).toFixed(2)} KB`);
    console.log("  RESULT    : PASS");
    console.log("========================================================================");
    console.log("");

    return { outputPath: absOut, sizeBytes, archetype, usedPagedJs };
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.input) {
    console.error(
      "Usage: node 03-workbench/export-print.mjs <inputHtml> [--out <outPdf>] [--archetype auto|report|brief|deck] [--pagedjs]"
    );
    process.exit(1);
  }
  exportPrintPdf(opts)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`\n[PDF EXPORT ERROR] ${err.message}\n`);
      process.exit(1);
    });
}
