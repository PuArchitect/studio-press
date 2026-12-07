#!/usr/bin/env node
/**
 * Studio Press — Playwright DOM Geometry & Craft Constitution QA (visual-qa.mjs)
 *
 * Audits rendered HTML via headless Chromium (Playwright):
 *  1. SVG <text> pairwise bounding-box overlap detection
 *  2. Horizontal & vertical layout overflow checks (scrollWidth > clientWidth)
 *  3. AP-01: Computed fontWeight >= 700 prohibition
 *  4. AP-02: Computed borderRadius outside 0px / 50% circular data dots
 *  5. AP-17: Computed fontSize < 13px on readable text elements
 *  6. AP-12: Unresolved data-flag="assumption" / review-overlay.js in dist
 *  7. AP-13: External http/https network requests
 *
 * Usage:
 *   node 03-workbench/visual-qa.mjs <htmlPath> [--viewport=1440x900] [--dist] [--allow-flags] [--json]
 */

import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

function parseArgs(argv) {
  const opts = {
    input: "",
    viewportWidth: 1440,
    viewportHeight: 900,
    dist: false,
    allowFlags: false,
    json: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dist") {
      opts.dist = true;
    } else if (arg === "--allow-flags") {
      opts.allowFlags = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg.startsWith("--viewport=")) {
      const m = arg.slice("--viewport=".length).match(/^(\d+)x(\d+)$/i);
      if (m) {
        opts.viewportWidth = Number(m[1]);
        opts.viewportHeight = Number(m[2]);
      }
    } else if (arg === "--input" && argv[i + 1]) {
      opts.input = argv[++i];
    } else if (!arg.startsWith("-") && !opts.input) {
      opts.input = arg;
    }
  }
  return opts;
}

export async function runVisualQa(options) {
  const absInput = path.resolve(options.input);
  if (!fs.existsSync(absInput)) {
    throw new Error(`Input HTML not found: ${absInput}`);
  }

  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new Error(
      "Playwright is not installed. Run `npm install` (and `npx playwright install chromium`), or use `03-workbench/studio-press.ps1 -Command qa` on Windows."
    );
  }

  const isDistMode =
    Boolean(options.dist) ||
    /[/\\]dist[/\\]/i.test(absInput) ||
    path.basename(absInput).toLowerCase() === "interactive.html";

  const externalRequests = [];
  const consoleErrors = [];

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: {
        width: options.viewportWidth || 1440,
        height: options.viewportHeight || 900
      }
    });
    const page = await context.newPage();

    page.on("request", (req) => {
      const url = req.url();
      if (/^https?:\/\//i.test(url)) {
        externalRequests.push({ method: req.method(), resourceType: req.resourceType(), url });
      }
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto(pathToFileURL(absInput).href, { waitUntil: "networkidle" });
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
    });

    const domAudit = await page.evaluate(() => {
      const root = document.documentElement;
      const metadata = {
        archetype: root.dataset.archetype || "unset",
        vocab: root.dataset.vocab || "unset",
        accent: root.dataset.accent || "unset",
        radius: root.dataset.radius || "unset",
        view: root.dataset.view || "final"
      };

      const isDevChrome = (el) =>
        Boolean(
          el.closest(
            ".sp-demo-bar, .sp-review-dock, .sp-review-popover, .sp-rv-toast, .sp-ann-pin, .sp-frame-sb-head"
          )
        );

      const isVisible = (el) => {
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0.5 && rect.height > 0.5;
      };

      const describeEl = (el) => {
        const tag = el.tagName.toLowerCase();
        const id = el.id ? `#${el.id}` : "";
        const cls =
          typeof el.className === "string" && el.className.trim()
            ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".")
            : "";
        const snippet = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 32);
        return `${tag}${id}${cls}${snippet ? ` ("${snippet}")` : ""}`;
      };

      // 1. SVG <text> pairwise bounding-box overlap check
      const svgOverlaps = [];
      document.querySelectorAll("svg").forEach((svg, svgIdx) => {
        if (isDevChrome(svg) || !isVisible(svg)) return;
        const label = svg.getAttribute("aria-label") || `svg#${svgIdx + 1}`;
        const texts = Array.from(svg.querySelectorAll("text"))
          .filter((t) => (t.textContent || "").trim().length > 0 && isVisible(t))
          .map((t) => ({
            text: (t.textContent || "").trim().replace(/\s+/g, " "),
            rect: t.getBoundingClientRect()
          }));

        for (let i = 0; i < texts.length; i++) {
          for (let j = i + 1; j < texts.length; j++) {
            const a = texts[i].rect;
            const b = texts[j].rect;
            const overlapW = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const overlapH = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (overlapW > 1.5 && overlapH > 1.5) {
              svgOverlaps.push({
                svg: label,
                a: texts[i].text,
                b: texts[j].text,
                overlapPx: `${overlapW.toFixed(1)}x${overlapH.toFixed(1)}`
              });
            }
          }
        }
      });

      // 2. Horizontal & vertical overflow checks
      const overflowIssues = [];
      const docOverflowX = root.scrollWidth - root.clientWidth;
      if (docOverflowX > 1) {
        overflowIssues.push({
          scope: "document",
          axis: "horizontal",
          detail: `scrollWidth(${root.scrollWidth}) > clientWidth(${root.clientWidth})`
        });
      }

      document
        .querySelectorAll(".sp-frame, .sp-kpi-cell, .sp-figure, .sp-epistemic-split, .sp-deck-stage, .sp-slide")
        .forEach((el) => {
          if (isDevChrome(el) || !isVisible(el)) return;
          const cs = getComputedStyle(el);
          if (cs.overflowX !== "auto" && cs.overflowX !== "scroll" && el.scrollWidth > el.clientWidth + 2) {
            overflowIssues.push({
              scope: describeEl(el),
              axis: "horizontal",
              detail: `scrollWidth(${el.scrollWidth}) > clientWidth(${el.clientWidth})`
            });
          }
          if (
            (el.classList.contains("sp-deck-stage") || el.classList.contains("sp-slide")) &&
            cs.overflowY === "hidden" &&
            el.scrollHeight > el.clientHeight + 2
          ) {
            overflowIssues.push({
              scope: describeEl(el),
              axis: "vertical",
              detail: `scrollHeight(${el.scrollHeight}) > clientHeight(${el.clientHeight})`
            });
          }
        });

      // 3, 4, 5. Computed AP-01 (fontWeight >= 700), AP-02 (borderRadius != 0px/50%), AP-17 (fontSize < 13px)
      const ap01 = [];
      const ap02 = [];
      const ap17 = [];
      const advisories = [];

      const allElements = document.querySelectorAll("body *");
      allElements.forEach((el) => {
        if (isDevChrome(el) || !isVisible(el)) return;
        const tag = el.tagName.toLowerCase();
        if (tag === "script" || tag === "style" || tag === "link" || tag === "meta") return;

        const cs = getComputedStyle(el);
        const hasDirectText = Array.from(el.childNodes).some(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim().length > 0
        );

        // AP-01: fontWeight >= 700
        if (hasDirectText) {
          const fw = Number(cs.fontWeight);
          if (Number.isFinite(fw) && fw >= 700) {
            ap01.push(`${describeEl(el)} -> fontWeight: ${fw}`);
          }
        }

        // AP-02: borderRadius not 0px and not 50% circular data dot
        if (!(el instanceof SVGElement)) {
          const radii = [
            cs.borderTopLeftRadius,
            cs.borderTopRightRadius,
            cs.borderBottomRightRadius,
            cs.borderBottomLeftRadius
          ];
          const nonZero = radii.some((r) => parseFloat(r) > 0.01);
          if (nonZero) {
            const rect = el.getBoundingClientRect();
            const isCircle =
              Math.abs(rect.width - rect.height) < 1.5 &&
              radii.every((r) => parseFloat(r) >= rect.width / 2 - 1);
            if (!isCircle) {
              ap02.push(`${describeEl(el)} -> borderRadius: ${cs.borderRadius}`);
            }
          }
        }

        // AP-17: fontSize < 13px on visible HTML text elements (skip SVG viewBox-scaled text)
        if (hasDirectText && !(el instanceof SVGElement)) {
          const fsPx = parseFloat(cs.fontSize);
          if (Number.isFinite(fsPx) && fsPx < 12.95) {
            if (el.closest(".sp-range-meta, .sp-deck-foot")) {
              advisories.push(`Foundation micro element <13px: ${describeEl(el)} -> ${fsPx.toFixed(1)}px`);
            } else {
              ap17.push(`${describeEl(el)} -> fontSize: ${fsPx.toFixed(1)}px (< 13px)`);
            }
          }
        }
      });

      // 6. AP-12 flags & dev overlay
      const flags = { assumption: 0, gap: 0, density: 0 };
      document.querySelectorAll("[data-flag]").forEach((el) => {
        const k = el.getAttribute("data-flag");
        if (k && Object.prototype.hasOwnProperty.call(flags, k)) {
          flags[k] += 1;
        }
      });

      const hasReviewScript = Boolean(
        document.querySelector('script[src*="review-overlay.js"]')
      );
      const hasReviewDock = Boolean(document.querySelector(".sp-review-dock"));
      const hasDemoBar = Boolean(document.querySelector(".sp-demo-bar"));

      return {
        metadata,
        flags,
        hasReviewScript,
        hasReviewDock,
        hasDemoBar,
        svgOverlaps,
        overflowIssues,
        ap01,
        ap02,
        ap17,
        advisories
      };
    });

    const ap12 = [];
    if (domAudit.flags.assumption > 0 && !options.allowFlags) {
      ap12.push(
        `${domAudit.flags.assumption} unresolved data-flag="assumption" (blocks delivery)`
      );
    }
    if (isDistMode) {
      if (domAudit.hasReviewScript || domAudit.hasReviewDock) {
        ap12.push("review-overlay.js / .sp-review-dock present in dist artifact");
      }
      if (domAudit.hasDemoBar) {
        ap12.push(".sp-demo-bar present in dist artifact");
      }
    }

    const ap13 = externalRequests.map((r) => `${r.resourceType} ${r.url}`);

    const summary = {
      file: absInput,
      mode: isDistMode ? "dist" : "authoring",
      viewport: `${options.viewportWidth || 1440}x${options.viewportHeight || 900}`,
      metadata: domAudit.metadata,
      flags: domAudit.flags,
      checks: {
        "SVG-OVERLAP": domAudit.svgOverlaps,
        OVERFLOW: domAudit.overflowIssues,
        "AP-01": domAudit.ap01,
        "AP-02": domAudit.ap02,
        "AP-12": ap12,
        "AP-13": ap13,
        "AP-17": domAudit.ap17
      },
      advisories: domAudit.advisories,
      consoleErrors
    };

    const hardFailures =
      domAudit.svgOverlaps.length +
      domAudit.overflowIssues.length +
      domAudit.ap01.length +
      domAudit.ap02.length +
      ap12.length +
      ap13.length +
      domAudit.ap17.length;

    summary.passed = hardFailures === 0;
    summary.hardFailures = hardFailures;
    return summary;
  } finally {
    await browser.close();
  }
}

function printReport(res) {
  console.log("");
  console.log("========================================================================");
  console.log("  STUDIO PRESS PLAYWRIGHT VISUAL & GEOMETRY QA REPORT");
  console.log("========================================================================");
  console.log(`  File     : ${res.file}`);
  console.log(`  Mode     : ${res.mode.toUpperCase()} | Viewport: ${res.viewport}`);
  console.log(
    `  Metadata : archetype=${res.metadata.archetype} | vocab=${res.metadata.vocab} | accent=${res.metadata.accent} | radius=${res.metadata.radius}`
  );
  console.log(
    `  Flags    : assumption=${res.flags.assumption} | gap=${res.flags.gap} | density=${res.flags.density}`
  );
  console.log("------------------------------------------------------------------------");

  for (const [id, items] of Object.entries(res.checks)) {
    const status = items.length === 0 ? "PASS" : "FAIL";
    console.log(`  [${status}] ${id.padEnd(12)} (${items.length} finding(s))`);
    for (const item of items.slice(0, 15)) {
      const line = typeof item === "string" ? item : JSON.stringify(item);
      console.log(`         -> ${line}`);
    }
    if (items.length > 15) {
      console.log(`         ... and ${items.length - 15} more`);
    }
  }

  if (res.advisories.length > 0) {
    console.log("------------------------------------------------------------------------");
    for (const adv of res.advisories.slice(0, 10)) {
      console.log(`  [INFO] ${adv}`);
    }
  }

  console.log("========================================================================");
  console.log(
    res.passed
      ? "  RESULT: PASS (0 hard violations)"
      : `  RESULT: FAIL (${res.hardFailures} hard violation(s))`
  );
  console.log("========================================================================");
  console.log("");
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.input) {
    console.error(
      "Usage: node 03-workbench/visual-qa.mjs <htmlPath> [--viewport=1440x900] [--dist] [--allow-flags] [--json]"
    );
    process.exit(1);
  }
  runVisualQa(opts)
    .then((res) => {
      if (opts.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        printReport(res);
      }
      process.exit(res.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error(`[VISUAL QA ERROR] ${err.message}`);
      process.exit(1);
    });
}
