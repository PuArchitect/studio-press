#!/usr/bin/env python3
"""
Studio Press Deterministic Workbench CLI (Zero-Dependency Python 3.8+ Stdlib)

Cross-platform parity CLI for macOS, Linux, and Windows (zero pip dependencies):
  - qa        Static anti-pattern & red-flag audit (AP-01, AP-02, AP-12, AP-13, AP-17)
  - pack      Offline single-file interactive.html packer (< 2MB, file:// safe)
  - pdf       Headless Chrome / Edge / Chromium vector PDF export
  - build     Dual-pack pipeline: source qa -> pack -> dist qa -> pdf
  - sync-dist Regenerate 01-vocabularies/dist/*.bundle.css and mirror SKILL.md
  - new       Scaffold projects/<Name>/ from 02-primitives/layouts/<archetype>-starter.html
"""

import argparse
import base64
import datetime
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any, Dict, List, Optional, Tuple


MIME_MAP = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
}

SKILL_MIRROR_TARGETS = (
    ".workbuddy/skills/studio-press/SKILL.md",
    ".codebuddy/skills/studio-press/SKILL.md",
    ".zcode/skills/studio-press/SKILL.md",
    ".deepcode/skills/studio-press/SKILL.md",
)

VALID_COMMANDS = ("qa", "pack", "pdf", "build", "sync-dist", "new")


# ============================================================================
# Helper Utilities
# ============================================================================

def resolve_abs_path(path_value: str, must_exist: bool = False) -> Path:
    if not path_value or not path_value.strip():
        raise ValueError("Path argument cannot be empty.")
    p = Path(path_value)
    if not p.is_absolute():
        p = Path.cwd() / p
    full = p.resolve()
    if must_exist and not full.exists():
        raise FileNotFoundError(f"File not found: {full}")
    return full


def read_utf8_text(file_path: Path) -> str:
    return file_path.read_text(encoding="utf-8-sig")


def write_utf8_text(file_path: Path, text: str) -> None:
    file_path.parent.mkdir(parents=True, exist_ok=True)
    with open(file_path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def remove_html_comments(html: str) -> str:
    return re.sub(r"<!--[\s\S]*?-->", "", html)


def remove_style_and_script_blocks(html: str) -> str:
    no_style = re.sub(r"<style\b[^>]*>[\s\S]*?</style>", "", html, flags=re.IGNORECASE)
    return re.sub(r"<script\b[^>]*>[\s\S]*?</script>", "", no_style, flags=re.IGNORECASE)


def remove_css_comments(css: str) -> str:
    return re.sub(r"/\*[\s\S]*?\*/", "", css)


def remove_balanced_at_block(css: str, header_pattern: str) -> str:
    rx = re.compile(header_pattern, re.IGNORECASE)
    result = css
    while True:
        m = rx.search(result)
        if not m:
            break
        open_brace = result.find("{", m.start())
        if open_brace < 0:
            break
        depth = 0
        end_idx = -1
        for i in range(open_brace, len(result)):
            ch = result[i]
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    end_idx = i
                    break
        if end_idx < 0:
            break
        result = result[: m.start()] + result[end_idx + 1 :]
    return result


def remove_element_by_class(html: str, class_name: str) -> Tuple[str, int]:
    pattern = (
        r"<(?P<tag>header|div|nav|aside|section)\b[^>]*\bclass\s*=\s*[\"'][^\"']*\b"
        + re.escape(class_name)
        + r"\b[^\"']*[\"'][^>]*>"
    )
    rx_open = re.compile(pattern, re.IGNORECASE)
    result = html
    removed = 0

    while True:
        m = rx_open.search(result)
        if not m:
            break
        tag = m.group("tag")
        rx_tag = re.compile(r"</?" + re.escape(tag) + r"\b[^>]*>", re.IGNORECASE)
        depth = 0
        end_pos = -1
        for tm in rx_tag.finditer(result, m.start()):
            tok = tm.group(0)
            if tok.startswith("</"):
                depth -= 1
                if depth == 0:
                    end_pos = tm.end()
                    break
            elif not tok.endswith("/>"):
                depth += 1
        if end_pos < 0:
            break
        result = result[: m.start()] + result[end_pos:]
        removed += 1

    return result, removed


def get_mime_type(file_path: Path) -> str:
    return MIME_MAP.get(file_path.suffix.lower(), "application/octet-stream")


def parse_css_declarations(css: str) -> List[Dict[str, Any]]:
    clean = remove_css_comments(css)
    clean = remove_balanced_at_block(clean, r"@layer\s+review\b")
    rules: List[Dict[str, Any]] = []

    def extract_block(body: str, in_print: bool = False) -> None:
        length = len(body)
        pos = 0
        while pos < length:
            brace = body.find("{", pos)
            if brace < 0:
                break

            header_raw = body[pos:brace]
            last_semi = header_raw.rfind(";")
            if last_semi >= 0:
                header_raw = header_raw[last_semi + 1 :]
            header = header_raw.strip()

            depth = 0
            close = -1
            for i in range(brace, length):
                ch = body[i]
                if ch == "{":
                    depth += 1
                elif ch == "}":
                    depth -= 1
                    if depth == 0:
                        close = i
                        break
            if close < 0:
                break

            inner = body[brace + 1 : close]
            if re.match(r"^@(layer|media|supports|document|container)\b", header, re.IGNORECASE):
                child_print = (
                    in_print
                    or bool(re.match(r"^@layer\s+print\b", header, re.IGNORECASE))
                    or bool(re.match(r"^@media\b[^{]*\bprint\b", header, re.IGNORECASE))
                )
                extract_block(inner, child_print)
            elif not re.match(r"^@(keyframes|-webkit-keyframes|font-face|page)\b", header, re.IGNORECASE):
                rules.append({"selector": header, "body": inner, "in_print": in_print})
            pos = close + 1

    extract_block(clean, False)
    return rules


def is_zero_or_circle_radius(value: str) -> bool:
    v = re.sub(r"\s*!important\s*$", "", value, flags=re.IGNORECASE).strip().lower()
    if not v:
        return True
    if v in {"0", "0px", "0rem", "0em", "0%", "none", "inherit", "initial", "unset", "50%", "50% 50%"}:
        return True
    if re.match(r"^var\(\s*--r-(?:struct|control|chip|cta)\s*(?:,\s*0(?:px)?\s*)?\)$", v):
        return True
    for token in v.split():
        if token == "/":
            continue
        if not re.match(r"^0(?:px|rem|em|%)?$", token):
            return False
    return True


def check_sub_13px_font_size(value: str) -> Tuple[bool, Optional[float]]:
    v = re.sub(r"\s*!important\s*$", "", value, flags=re.IGNORECASE).strip().lower()
    m_px = re.match(r"^(\d+(?:\.\d+)?)px$", v)
    if m_px:
        px = float(m_px.group(1))
        if px < 13.0:
            return True, px
        return False, None

    m_rem = re.match(r"^(\d+(?:\.\d+)?)rem$", v)
    if m_rem:
        px = float(m_rem.group(1)) * 16.0
        if px < 12.99:
            return True, round(px, 2)
        return False, None

    m_pt = re.match(r"^(\d+(?:\.\d+)?)pt$", v)
    if m_pt:
        px = float(m_pt.group(1)) * (96.0 / 72.0)
        if px < 12.99:
            return True, round(px, 2)
        return False, None

    return False, None


def is_dev_or_decorative_selector(selector: str) -> bool:
    if re.search(
        r"\.(sp-demo-[a-z0-9_-]+|sp-review-[a-z0-9_-]+|sp-rv-[a-z0-9_-]+|sp-ann-pin|sp-sb-pill|sp-frame-sb-head)\b",
        selector,
    ):
        return True
    if re.search(r"::(?:before|after)\b", selector):
        return True
    return False


def is_foundation_legacy_small_selector(selector: str, source_label: str) -> bool:
    if re.search(r"(_base\.css|mono-grid\.bundle\.css|theme\.css)", source_label):
        if re.search(r"\.(sp-range-meta|sp-deck-foot)\b", selector):
            return True
    return False


def is_external_url(url: Optional[str]) -> bool:
    if not url or not url.strip():
        return False
    return bool(re.match(r"^(https?:)?//", url.strip(), re.IGNORECASE))


def get_html_tag_attribute(tag_text: str, attr_name: str) -> Optional[str]:
    pattern = r"\b" + re.escape(attr_name) + r'\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s>]+))'
    m = re.search(pattern, tag_text, re.IGNORECASE)
    if not m:
        return None
    if m.group(1) is not None:
        return m.group(1)
    if m.group(2) is not None:
        return m.group(2)
    return m.group(3)


# ============================================================================
# Command 1: QA — Deterministic Static Anti-Pattern & Red-Flag Audit
# ============================================================================

def invoke_qa(
    html_path: str,
    is_dist_check: bool = False,
    waive_assumption_flags: bool = False,
) -> Dict[str, Any]:
    full_path = resolve_abs_path(html_path, must_exist=True)
    html_dir = full_path.parent
    raw_html = read_utf8_text(full_path)
    clean_html = remove_html_comments(raw_html)
    markup_only = remove_style_and_script_blocks(clean_html)

    dist_mode = (
        is_dist_check
        or bool(re.search(r"[/\\]dist[/\\]", str(full_path)))
        or full_path.name.lower() == "interactive.html"
    )

    html_tag_m = re.search(r"<html\b[^>]*>", clean_html, re.IGNORECASE)
    html_tag = html_tag_m.group(0) if html_tag_m else ""
    meta_archetype = get_html_tag_attribute(html_tag, "data-archetype") if html_tag else None
    meta_vocab = get_html_tag_attribute(html_tag, "data-vocab") if html_tag else None
    meta_accent = get_html_tag_attribute(html_tag, "data-accent") if html_tag else None
    meta_radius = get_html_tag_attribute(html_tag, "data-radius") if html_tag else None

    v_ap01: List[str] = []
    v_ap02: List[str] = []
    v_ap12: List[str] = []
    v_ap13: List[str] = []
    v_ap17: List[str] = []
    notices: List[str] = []

    css_sources: List[Dict[str, Any]] = []

    for style_idx, sm in enumerate(
        re.finditer(r"<style\b([^>]*)>([\s\S]*?)</style>", clean_html, re.IGNORECASE), start=1
    ):
        attrs = sm.group(1)
        inlined_from = get_html_tag_attribute(f"<style {attrs}>", "data-sp-inlined")
        label = f"inlined:{inlined_from}" if inlined_from else f"inline-<style>#{style_idx}"
        is_linked_foundation = bool(
            inlined_from and re.search(r"(_base\.css|mono-grid\.bundle\.css|theme\.css)", inlined_from)
        )
        css_sources.append(
            {
                "label": label,
                "css": sm.group(2),
                "check_ap17": True,
                "is_foundation": is_linked_foundation,
            }
        )

    for lm in re.finditer(r"<link\b[^>]*>", clean_html, re.IGNORECASE):
        tag = lm.group(0)
        rel = get_html_tag_attribute(tag, "rel")
        href = get_html_tag_attribute(tag, "href")
        if not href or not href.strip():
            continue
        if is_external_url(href):
            if rel and re.search(r"(stylesheet|preload|icon|font|modulepreload)", rel, re.IGNORECASE):
                v_ap13.append(f'<link rel="{rel}" href="{href}">')
            continue
        if rel and rel.lower() == "stylesheet":
            css_full = (html_dir / href).resolve()
            if css_full.exists():
                is_found = bool(re.search(r"(_base\.css|mono-grid\.bundle\.css|theme\.css)", href))
                css_sources.append(
                    {
                        "label": f"linked:{href}",
                        "css": read_utf8_text(css_full),
                        "check_ap17": not is_found,
                        "is_foundation": is_found,
                    }
                )
            else:
                notices.append(f"Linked stylesheet not found on disk: {href}")

    for src in css_sources:
        clean_css = remove_css_comments(src["css"])

        for im in re.finditer(
            r'@import\s+(?:url\(\s*)?["\']?(?P<url>(?:https?:)?//[^"\'\)\s;]+)',
            clean_css,
            re.IGNORECASE,
        ):
            v_ap13.append(f"{src['label']} @import {im.group('url')}")

        for um in re.finditer(
            r'url\(\s*["\']?(?P<url>(?:https?:)?//[^"\'\)\s]+)',
            clean_css,
            re.IGNORECASE,
        ):
            v_ap13.append(f"{src['label']} url({um.group('url')})")

        rules = parse_css_declarations(src["css"])
        for rule in rules:
            sel = re.sub(r"\s+", " ", rule["selector"]).strip()
            body = rule["body"]

            # AP-01: font-weight >= 700 or bold/bolder
            for fw in re.finditer(r"(?<![a-zA-Z0-9-])font-weight\s*:\s*([^;\}]+)", body, re.IGNORECASE):
                val = re.sub(r"\s*!important\s*$", "", fw.group(1), flags=re.IGNORECASE).strip().lower()
                is_bold = val in {"bold", "bolder"} or (val.isdigit() and int(val) >= 700)
                if is_bold:
                    v_ap01.append(f"{src['label']} [{sel}] font-weight: {val}")

            # AP-02: border-radius != 0px / 50%
            for br in re.finditer(
                r"(?<![a-zA-Z0-9-])border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;\}]+)",
                body,
                re.IGNORECASE,
            ):
                val = br.group(1).strip()
                if not is_zero_or_circle_radius(val):
                    v_ap02.append(f"{src['label']} [{sel}] border-radius: {val}")

            # AP-02: radius CSS variables overridden to non-zero
            for rv in re.finditer(r"(--r-(?:struct|control|chip|cta))\s*:\s*([^;\}]+)", body, re.IGNORECASE):
                val = rv.group(2).strip()
                if not is_zero_or_circle_radius(val):
                    v_ap02.append(f"{src['label']} [{sel}] {rv.group(1)}: {val}")

            # AP-17: font-size < 13px (screen rules only)
            if src["check_ap17"] and not rule["in_print"]:
                if not is_dev_or_decorative_selector(sel):
                    for fs in re.finditer(r"(?<![a-zA-Z0-9-])font-size\s*:\s*([^;\}]+)", body, re.IGNORECASE):
                        val = fs.group(1).strip()
                        is_small, px = check_sub_13px_font_size(val)
                        if is_small:
                            if is_foundation_legacy_small_selector(sel, src["label"]):
                                notices.append(f"Foundation CSS micro token: {src['label']} [{sel}] font-size: {val}")
                            else:
                                v_ap17.append(f"{src['label']} [{sel}] font-size: {val} ({px}px < 13px)")

    # Audit inline style="..." attributes (markup only)
    inline_style_rx = re.compile(
        r'<(?P<tag>[a-zA-Z][a-zA-Z0-9:-]*)\b(?P<attrs>[^>]*\bstyle\s*=\s*(?:"[^"]*"|\'[^\']*\'))[^>]*>',
        re.IGNORECASE,
    )
    for ist in inline_style_rx.finditer(markup_only):
        tag_text = ist.group(0)
        tag_name = ist.group("tag").lower()
        cls = get_html_tag_attribute(tag_text, "class")
        style_val = get_html_tag_attribute(tag_text, "style")
        if not style_val or not style_val.strip():
            continue

        is_dev_el = bool(cls and re.search(r"\b(sp-demo-|sp-review-|sp-rv-)", cls))

        # AP-01 inline
        for fw in re.finditer(r"(?<![a-zA-Z0-9-])font-weight\s*:\s*([^;]+)", style_val, re.IGNORECASE):
            val = re.sub(r"\s*!important\s*$", "", fw.group(1), flags=re.IGNORECASE).strip().lower()
            if val in {"bold", "bolder"} or (val.isdigit() and int(val) >= 700):
                v_ap01.append(f"inline <{tag_name}> style font-weight: {val}")

        # AP-02 inline
        for br in re.finditer(
            r"(?<![a-zA-Z0-9-])border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;]+)",
            style_val,
            re.IGNORECASE,
        ):
            val = br.group(1).strip()
            if not is_zero_or_circle_radius(val):
                v_ap02.append(f"inline <{tag_name}> style border-radius: {val}")

        # AP-13 inline url(...)
        for um in re.finditer(r'url\(\s*["\']?(?P<url>(?:https?:)?//[^"\'\)\s]+)', style_val, re.IGNORECASE):
            v_ap13.append(f"inline <{tag_name}> style url({um.group('url')})")

        # AP-17 inline font-size < 13px (exempt SVG text/tspan and dev overlay elements)
        if not is_dev_el and tag_name not in {"svg", "text", "tspan"}:
            for fs in re.finditer(r"(?<![a-zA-Z0-9-])font-size\s*:\s*([^;]+)", style_val, re.IGNORECASE):
                val = fs.group(1).strip()
                is_small, px = check_sub_13px_font_size(val)
                if is_small:
                    v_ap17.append(f"inline <{tag_name}> style font-size: {val} ({px}px < 13px)")

    # AP-01 SVG <text font-weight="...">
    for sfw in re.finditer(
        r'<text\b[^>]*\bfont-weight\s*=\s*["\'](?P<val>[^"\']+)["\'][^>]*>',
        markup_only,
        re.IGNORECASE,
    ):
        val = sfw.group("val").strip().lower()
        if val in {"bold", "bolder"} or (val.isdigit() and int(val) >= 700):
            v_ap01.append(f'SVG <text font-weight="{val}">')

    # AP-13 external src attributes
    for rt in re.finditer(r"<(?P<tag>script|img|source|iframe|audio|video)\b[^>]*>", clean_html, re.IGNORECASE):
        src_attr = get_html_tag_attribute(rt.group(0), "src")
        if is_external_url(src_attr):
            v_ap13.append(f'<{rt.group("tag")} src="{src_attr}">')

    # AP-12 flags & dev overlay checks
    assumption_count = len(re.findall(r'\bdata-flag\s*=\s*["\']assumption["\']', markup_only, re.IGNORECASE))
    gap_count = len(re.findall(r'\bdata-flag\s*=\s*["\']gap["\']', markup_only, re.IGNORECASE))
    density_count = len(re.findall(r'\bdata-flag\s*=\s*["\']density["\']', markup_only, re.IGNORECASE))

    has_review_overlay = bool(
        re.search(r'<script\b[^>]*\bsrc\s*=\s*["\'][^"\']*review-overlay\.js[^"\']*["\']', clean_html, re.IGNORECASE)
    )
    has_demo_bar = bool(
        re.search(r'<[a-zA-Z]+\b[^>]*\bclass\s*=\s*["\'][^"\']*\bsp-demo-bar\b', markup_only, re.IGNORECASE)
    )
    has_localhost = bool(
        re.search(r'\b(?:src|href)\s*=\s*["\']https?://(?:localhost|127\.0\.0\.1)(?::\d+)?', markup_only, re.IGNORECASE)
    )

    if assumption_count > 0:
        if waive_assumption_flags:
            notices.append(f'AP-12 WAIVED (--allow-flags): {assumption_count} unresolved data-flag="assumption" present.')
        else:
            v_ap12.append(f'{assumption_count} unresolved data-flag="assumption" (blocks release/pack until resolved)')

    if dist_mode:
        if has_review_overlay:
            v_ap12.append("review-overlay.js script still present in dist deliverable")
        if has_demo_bar:
            v_ap12.append(".sp-demo-bar control bar still present in dist deliverable")
        if has_localhost:
            v_ap12.append("localhost/127.0.0.1 reference found in dist deliverable")
    else:
        if has_review_overlay:
            notices.append("Dev authoring mode: review-overlay.js detected (auto-stripped on pack)")
        if has_demo_bar:
            notices.append("Dev authoring mode: .sp-demo-bar detected (auto-stripped on pack)")

    mode_label = "DIST (Release Gate)" if dist_mode else "AUTHORING (Source Audit)"
    print("")
    print("========================================================================")
    print("  STUDIO PRESS STATIC QA REPORT (Python)")
    print("========================================================================")
    print(f"  File      : {full_path}")
    print(f"  Mode      : {mode_label}")
    print(
        "  Metadata  : archetype={} | vocab={} | accent={} | radius={}".format(
            meta_archetype or "unset",
            meta_vocab or "unset",
            meta_accent or "unset",
            meta_radius or "unset",
        )
    )
    print(f"  Flags     : assumption={assumption_count} | gap={gap_count} | density={density_count}")
    print("------------------------------------------------------------------------")

    checks = [
        ("AP-01", "Font-Weight Limit (No >=700/bold)", v_ap01),
        ("AP-02", "Sharp 0px Corners (Only 0px/50%)", v_ap02),
        ("AP-12", "Red-Flag Gate & Clean Dist Overlay", v_ap12),
        ("AP-13", "Zero External http/https CDN Assets", v_ap13),
        ("AP-17", "Minimum Readable Font Size (>=13px)", v_ap17),
    ]

    hard_failures = 0
    for cid, cname, items in checks:
        cnt = len(items)
        status = "PASS" if cnt == 0 else "FAIL"
        hard_failures += cnt
        print(f"  [{status}] {cid:<6} {cname:<40} ({cnt} finding(s))")
        for item in items:
            print(f"         -> {item}")

    if notices:
        print("------------------------------------------------------------------------")
        for n in notices:
            print(f"  [INFO] {n}")

    print("========================================================================")
    passed = hard_failures == 0
    if passed:
        print("  RESULT: PASS (0 hard violations)")
    else:
        print(f"  RESULT: FAIL ({hard_failures} hard violation(s))")
    print("========================================================================")
    print("")

    return {
        "passed": passed,
        "hard_failures": hard_failures,
        "assumption_count": assumption_count,
        "gap_count": gap_count,
        "density_count": density_count,
        "ap01_count": len(v_ap01),
        "ap02_count": len(v_ap02),
        "ap12_count": len(v_ap12),
        "ap13_count": len(v_ap13),
        "ap17_count": len(v_ap17),
    }


# ============================================================================
# Command 2: PACK — Offline Single-File HTML Packer (< 2MB, file:// safe)
# ============================================================================

def resolve_css_assets_inline(css_text: str, css_dir: Path) -> str:
    import_rx = re.compile(r'@import\s+(?:url\(\s*)?["\'](?P<href>[^"\']+)["\']\s*\)?\s*;', re.IGNORECASE)

    def _replace_import(m: re.Match) -> str:
        href = m.group("href").strip()
        if is_external_url(href):
            raise RuntimeError(f"AP-13 BLOCKED: External CSS @import forbidden in offline pack: {href}")
        target = (css_dir / href).resolve()
        if not target.exists():
            raise FileNotFoundError(f"Missing local CSS @import target: {target}")
        sub_css = read_utf8_text(target)
        return resolve_css_assets_inline(sub_css, target.parent)

    resolved = import_rx.sub(_replace_import, css_text)

    url_rx = re.compile(r'url\(\s*(["\']?)(?P<ref>[^"\'\)]+)\1\s*\)', re.IGNORECASE)

    def _replace_url(m: re.Match) -> str:
        ref = m.group("ref").strip()
        if ref.startswith("data:") or ref.startswith("#"):
            return m.group(0)
        if is_external_url(ref):
            raise RuntimeError(f"AP-13 BLOCKED: External CSS url() forbidden in offline pack: {ref}")
        clean_ref = re.split(r"[\?#]", ref)[0]
        asset_path = (css_dir / clean_ref).resolve()
        if asset_path.exists() and asset_path.is_file():
            b64 = base64.b64encode(asset_path.read_bytes()).decode("ascii")
            mime = get_mime_type(asset_path)
            return f'url("data:{mime};base64,{b64}")'
        return m.group(0)

    return url_rx.sub(_replace_url, resolved)


def write_force_export_sidecar(
    out_dir: Path,
    source_path: Path,
    source_qa: Optional[Dict[str, Any]],
    dist_qa: Optional[Dict[str, Any]],
    flag_details: List[str],
) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    sidecar_path = out_dir / "FORCE_EXPORT_WARNINGS.txt"
    now_str = datetime.datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S %z")
    lines = [
        "========================================================================",
        "  STUDIO PRESS EMERGENCY FORCE EXPORT REPORT",
        "========================================================================",
        f"  Exported At : {now_str}",
        f"  Source File : {source_path}",
        "  Mode        : --force-export (Emergency Deadline Override)",
        "------------------------------------------------------------------------",
    ]
    if source_qa is not None:
        lines.append(
            "  Source QA   : Passed={} | HardFailures={} | assumption={} | gap={} | density={}".format(
                source_qa["passed"],
                source_qa["hard_failures"],
                source_qa["assumption_count"],
                source_qa["gap_count"],
                source_qa["density_count"],
            )
        )
        lines.append(
            "  By Rule     : AP-01={} | AP-02={} | AP-12={} | AP-13={} | AP-17={}".format(
                source_qa["ap01_count"],
                source_qa["ap02_count"],
                source_qa["ap12_count"],
                source_qa["ap13_count"],
                source_qa["ap17_count"],
            )
        )
    if dist_qa is not None:
        lines.append(
            "  Dist QA     : Passed={} | HardFailures={} | assumption={} | gap={} | density={}".format(
                dist_qa["passed"],
                dist_qa["hard_failures"],
                dist_qa["assumption_count"],
                dist_qa["gap_count"],
                dist_qa["density_count"],
            )
        )
    if flag_details:
        lines.append("------------------------------------------------------------------------")
        lines.append("  Unresolved Flag Notes:")
        for d in flag_details:
            lines.append(f"    - {d}")
    lines.extend(
        [
            "------------------------------------------------------------------------",
            "  Reminder: Please resolve the warnings above after the urgent meeting.",
            "========================================================================",
        ]
    )
    write_utf8_text(sidecar_path, "\n".join(lines) + "\n")
    return sidecar_path


def invoke_pack(
    html_path: str,
    out_html_path: Optional[str] = None,
    waive_assumption_flags: bool = False,
    force_export: bool = False,
    budget_mb: float = 2.0,
) -> Dict[str, Any]:
    full_input = resolve_abs_path(html_path, must_exist=True)
    html_dir = full_input.parent
    if not out_html_path or not out_html_path.strip():
        full_out = (html_dir / "dist" / "interactive.html").resolve()
    else:
        full_out = resolve_abs_path(out_html_path)

    html = read_utf8_text(full_input)
    clean_for_flags = remove_style_and_script_blocks(remove_html_comments(html))

    # 1. Hard Red-Flag Gate: data-flag="assumption"
    assumption_matches = list(
        re.finditer(r'<[^>]*\bdata-flag\s*=\s*["\']assumption["\'][^>]*>', clean_for_flags, re.IGNORECASE)
    )
    gap_matches = list(
        re.finditer(r'<[^>]*\bdata-flag\s*=\s*["\'](?:assumption|gap)["\'][^>]*>', clean_for_flags, re.IGNORECASE)
    )
    flag_details: List[str] = []
    for fm in gap_matches:
        tag_str = fm.group(0)
        ftype = get_html_tag_attribute(tag_str, "data-flag") or "unknown"
        fnote = get_html_tag_attribute(tag_str, "data-flag-note") or "(no note)"
        fbid = get_html_tag_attribute(tag_str, "data-block-id") or "(none)"
        flag_details.append(f"flag={ftype} | block={fbid} | note={fnote}")

    effective_waive = waive_assumption_flags or force_export

    if assumption_matches and not effective_waive:
        print("")
        print(f'[PACK BLOCKED - AP-12] Found {len(assumption_matches)} unresolved data-flag="assumption" in {full_input}')
        for am in assumption_matches:
            tag_str = am.group(0)
            note = get_html_tag_attribute(tag_str, "data-flag-note") or "(no note)"
            bid = get_html_tag_attribute(tag_str, "data-block-id") or "(none)"
            print(f"  -> block={bid} | note={note}")
        print("Resolve all assumption flags before delivery (or pass --force-export for emergency deadline export).")
        print("")
        return {"success": False, "output_path": full_out, "size_bytes": 0, "flag_details": flag_details}

    if force_export and assumption_matches:
        print("")
        print(f'[EMERGENCY FORCE EXPORT] Bypassing {len(assumption_matches)} unresolved data-flag="assumption" for urgent delivery.')

    # 2. Strip review-overlay.js script tags
    review_rx = re.compile(
        r'[ \t]*<script\b[^>]*\bsrc\s*=\s*["\'][^"\']*review-overlay\.js[^"\']*["\'][^>]*>\s*</script>[ \t]*\r?\n?',
        re.IGNORECASE,
    )
    stripped_review_count = len(review_rx.findall(html))
    html = review_rx.sub("", html)

    # 3. Strip .sp-demo-bar container(s)
    html, stripped_demo_count = remove_element_by_class(html, "sp-demo-bar")

    # 4. Force data-view="final"
    html = re.sub(
        r'(<html\b[^>]*\bdata-view\s*=\s*["\'])(?:wireframe|storyboard)(["\'])',
        r"\1final\2",
        html,
        flags=re.IGNORECASE,
    )

    # 4b. Mark emergency export metadata attribute if --force-export
    if force_export and not re.search(r"<html\b[^>]*\bdata-export-mode\s*=", html, re.IGNORECASE):
        html = re.sub(r"<html\b", '<html data-export-mode="force-emergency"', html, count=1, flags=re.IGNORECASE)

    inline_counts = {"css": 0, "js": 0, "img": 0}

    # 5. Inline local <link rel="stylesheet" href="...">
    def _inline_link(m: re.Match) -> str:
        tag = m.group(0)
        rel = get_html_tag_attribute(tag, "rel")
        href = get_html_tag_attribute(tag, "href")
        if not rel or rel.lower() != "stylesheet" or not href or not href.strip():
            return tag
        if is_external_url(href):
            raise RuntimeError(f"AP-13 BLOCKED: External stylesheet link forbidden in offline pack: {href}")
        css_full = (html_dir / href).resolve()
        if not css_full.exists():
            raise FileNotFoundError(f"Stylesheet file not found: {css_full} (referenced as {href})")
        css_raw = read_utf8_text(css_full)
        css_resolved = resolve_css_assets_inline(css_raw, css_full.parent)
        inline_counts["css"] += 1
        safe_href = href.replace('"', "&quot;")
        return f'<style data-sp-inlined="{safe_href}">\n{css_resolved}\n</style>'

    html = re.sub(r"<link\b[^>]*>", _inline_link, html, flags=re.IGNORECASE)

    # 6. Inline remaining local <script src="...">...</script>
    script_rx = re.compile(
        r'<script\b([^>]*)\bsrc\s*=\s*(?:"([^"]+)"|\'([^\']+)\')([^>]*)>\s*</script>',
        re.IGNORECASE,
    )

    def _inline_script(m: re.Match) -> str:
        src = m.group(2) if m.group(2) is not None else m.group(3)
        if is_external_url(src):
            raise RuntimeError(f"AP-13 BLOCKED: External script src forbidden in offline pack: {src}")
        js_full = (html_dir / src).resolve()
        if not js_full.exists():
            raise FileNotFoundError(f"Script file not found: {js_full} (referenced as {src})")
        js_raw = read_utf8_text(js_full)
        js_safe = re.sub(r"</script", r"<\/script", js_raw, flags=re.IGNORECASE)
        inline_counts["js"] += 1
        safe_src = src.replace('"', "&quot;")
        return f'<script data-sp-inlined="{safe_src}">\n{js_safe}\n</script>'

    html = script_rx.sub(_inline_script, html)

    # 7. Inline local <img src="...">
    def _inline_img(m: re.Match) -> str:
        tag = m.group(0)
        src = get_html_tag_attribute(tag, "src")
        if not src or not src.strip() or src.startswith("data:"):
            return tag
        if is_external_url(src):
            raise RuntimeError(f"AP-13 BLOCKED: External image src forbidden in offline pack: {src}")
        clean_src = re.split(r"[\?#]", src)[0]
        img_full = (html_dir / clean_src).resolve()
        if not img_full.exists():
            raise FileNotFoundError(f"Image file not found: {img_full} (referenced as {src})")
        b64 = base64.b64encode(img_full.read_bytes()).decode("ascii")
        mime = get_mime_type(img_full)
        data_uri = f"data:{mime};base64,{b64}"
        inline_counts["img"] += 1
        return re.sub(
            r'(\bsrc\s*=\s*)(?:"[^"]*"|\'[^\']*\')',
            lambda sm: f'{sm.group(1)}"{data_uri}"',
            tag,
            count=1,
            flags=re.IGNORECASE,
        )

    html = re.sub(r"<img\b[^>]*>", _inline_img, html, flags=re.IGNORECASE)

    # 8. Write packed HTML & check budget
    write_utf8_text(full_out, html)
    size_bytes = full_out.stat().st_size
    size_kb = round(size_bytes / 1024.0, 2)
    size_mb = round(size_bytes / (1024.0 * 1024.0), 3)
    limit_bytes = int(budget_mb * 1024 * 1024)

    print("")
    print("========================================================================")
    print("  STUDIO PRESS OFFLINE PACK REPORT (Python)")
    print("========================================================================")
    print(f"  Input     : {full_input}")
    print(f"  Output    : {full_out}")
    print(f"  Inlined   : CSS={inline_counts['css']} | JS={inline_counts['js']} | IMG={inline_counts['img']}")
    print(f"  Stripped  : review-overlay.js={stripped_review_count} | .sp-demo-bar={stripped_demo_count}")
    print(f"  File Size : {size_kb} KB ({size_mb} MB) / Budget: {budget_mb:.2f} MB")
    print("========================================================================")

    if size_bytes > limit_bytes:
        if force_export:
            print(f"  [EMERGENCY WARN] Output exceeds {budget_mb:.2f} MB offline budget ({size_mb} MB), continuing due to --force-export.")
        else:
            print(f"  RESULT: FAIL - Output exceeds {budget_mb:.2f} MB offline single-file budget!")
            print("")
            return {"success": False, "output_path": full_out, "size_bytes": size_bytes, "flag_details": flag_details}

    if force_export:
        sidecar = write_force_export_sidecar(full_out.parent, full_input, None, None, flag_details)
        print(f"  RESULT: EMERGENCY PASS (--force-export) | Warnings logged: {sidecar}")
    else:
        print("  RESULT: PASS (Self-contained file:// deliverable ready)")
    print("")
    return {"success": True, "output_path": full_out, "size_bytes": size_bytes, "flag_details": flag_details}


# ============================================================================
# Command 3: PDF — Headless Chrome / Edge / Chromium Vector PDF Export
# ============================================================================

def find_headless_browser() -> Optional[str]:
    if sys.platform == "darwin":
        candidates = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ]
        for c in candidates:
            if os.path.isfile(c):
                return c
        for name in ("google-chrome", "chromium", "microsoft-edge"):
            found = shutil.which(name)
            if found:
                return found
    elif os.name == "nt":
        candidates = [
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        ]
        for c in candidates:
            if os.path.isfile(c):
                return c
        for name in ("chrome.exe", "msedge.exe", "chrome", "msedge"):
            found = shutil.which(name)
            if found:
                return found
    else:
        for name in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge"):
            found = shutil.which(name)
            if found:
                return found
        for c in (
            "/usr/bin/google-chrome",
            "/usr/bin/chromium",
            "/usr/bin/chromium-browser",
            "/usr/bin/microsoft-edge",
        ):
            if os.path.isfile(c):
                return c
    return None


def invoke_pdf(html_path: str, out_pdf_path: Optional[str] = None) -> Dict[str, Any]:
    full_input = resolve_abs_path(html_path, must_exist=True)
    if not out_pdf_path or not out_pdf_path.strip():
        full_out = (full_input.parent / f"{full_input.stem}.pdf").resolve()
    else:
        full_out = resolve_abs_path(out_pdf_path)

    full_out.parent.mkdir(parents=True, exist_ok=True)

    browser = find_headless_browser()
    if not browser:
        print("[PDF FAIL] Neither Google Chrome, Chromium, nor Microsoft Edge was found.")
        return {"success": False, "output_path": full_out, "size_bytes": 0}

    file_uri = full_input.resolve().as_uri()
    temp_base: Optional[str] = None
    if os.name == "nt" and " " in tempfile.gettempdir() and os.path.isdir(r"C:\Windows\Temp"):
        temp_base = r"C:\Windows\Temp"

    try:
        ctx = tempfile.TemporaryDirectory(prefix="sp_pdf_", dir=temp_base)
    except OSError:
        ctx = tempfile.TemporaryDirectory(prefix="sp_pdf_")

    with ctx as tmp_dir:
        tmp_path = Path(tmp_dir)
        temp_pdf = tmp_path / "print_output.pdf"
        temp_profile = tmp_path / "browser_profile"
        temp_profile.mkdir(parents=True, exist_ok=True)

        cmd = [
            browser,
            "--headless=new",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-extensions",
            f"--user-data-dir={temp_profile}",
            f"--print-to-pdf={temp_pdf}",
            "--no-pdf-header-footer",
            file_uri,
        ]

        print(f"  [PDF] Browser : {browser}")
        print(f"  [PDF] Source  : {file_uri}")

        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if not temp_pdf.exists():
            print(f"[PDF FAIL] Browser exited ({proc.returncode}) without producing PDF at {temp_pdf}.")
            return {"success": False, "output_path": full_out, "size_bytes": 0}

        pdf_bytes = temp_pdf.read_bytes()
        if len(pdf_bytes) < 5 or not pdf_bytes.startswith(b"%PDF-"):
            print("[PDF FAIL] Generated file is empty or lacks a valid %PDF- header.")
            return {"success": False, "output_path": full_out, "size_bytes": 0}

        shutil.copyfile(str(temp_pdf), str(full_out))
        size_kb = round(len(pdf_bytes) / 1024.0, 2)

        print("")
        print("========================================================================")
        print("  STUDIO PRESS VECTOR PDF EXPORT (Python)")
        print("========================================================================")
        print(f"  Input     : {full_input}")
        print(f"  Output    : {full_out}")
        print(f"  File Size : {size_kb} KB")
        print("  RESULT    : PASS")
        print("========================================================================")
        print("")
        return {"success": True, "output_path": full_out, "size_bytes": len(pdf_bytes)}


# ============================================================================
# Command 4: BUILD — Dual-Pack Pipeline (qa -> pack -> dist-qa -> pdf)
# ============================================================================

def invoke_build(
    html_path: str,
    target_dir: Optional[str] = None,
    waive_assumption_flags: bool = False,
    force_export: bool = False,
    budget_mb: float = 2.0,
) -> bool:
    full_input = resolve_abs_path(html_path, must_exist=True)
    if not target_dir or not target_dir.strip():
        full_out_dir = (full_input.parent / "dist").resolve()
    else:
        full_out_dir = resolve_abs_path(target_dir)
    full_out_dir.mkdir(parents=True, exist_ok=True)

    interactive_path = full_out_dir / "interactive.html"
    reading_pdf_path = full_out_dir / "reading.pdf"

    print("")
    print(">>> [BUILD 1/4] Running source static QA...")
    qa1 = invoke_qa(
        str(full_input),
        is_dist_check=False,
        waive_assumption_flags=(waive_assumption_flags or force_export),
    )
    if not qa1["passed"]:
        if force_export:
            print(f"[EMERGENCY FORCE EXPORT] Bypassing {qa1['hard_failures']} source QA violation(s) and continuing build...")
        else:
            print("[BUILD ABORTED] Source QA failed. Fix violations before packing (or re-run with --force-export).")
            return False

    print(">>> [BUILD 2/4] Packing offline single-file interactive.html...")
    pack_res = invoke_pack(
        str(full_input),
        out_html_path=str(interactive_path),
        waive_assumption_flags=waive_assumption_flags,
        force_export=force_export,
        budget_mb=budget_mb,
    )
    if not pack_res["success"]:
        print("[BUILD ABORTED] Offline pack failed.")
        return False

    print(">>> [BUILD 3/4] Auditing packed dist deliverable (AP-12 / AP-13 / craft check)...")
    qa2 = invoke_qa(
        str(interactive_path),
        is_dist_check=True,
        waive_assumption_flags=(waive_assumption_flags or force_export),
    )
    if not qa2["passed"]:
        if force_export:
            print(f"[EMERGENCY FORCE EXPORT] Bypassing {qa2['hard_failures']} dist QA violation(s) and continuing PDF export...")
        else:
            print("[BUILD ABORTED] Packed deliverable failed dist QA (or re-run with --force-export).")
            return False

    print(">>> [BUILD 4/4] Exporting vector reading.pdf from packed interactive.html...")
    pdf_res = invoke_pdf(str(interactive_path), out_pdf_path=str(reading_pdf_path))
    if not pdf_res["success"]:
        print("[BUILD ABORTED] Vector PDF export failed.")
        return False

    html_kb = round(pack_res["size_bytes"] / 1024.0, 2)
    pdf_kb = round(pdf_res["size_bytes"] / 1024.0, 2)
    sidecar_path: Optional[Path] = None
    if force_export:
        sidecar_path = write_force_export_sidecar(
            full_out_dir, full_input, qa1, qa2, pack_res["flag_details"]
        )

    print("========================================================================")
    if force_export:
        print("  STUDIO PRESS DUAL-PACK BUILD COMPLETE (EMERGENCY FORCE EXPORT)")
    else:
        print("  STUDIO PRESS DUAL-PACK BUILD COMPLETE")
    print("========================================================================")
    print(f"  interactive.html : {interactive_path} ({html_kb} KB)")
    print(f"  reading.pdf      : {reading_pdf_path} ({pdf_kb} KB)")
    if sidecar_path:
        print(f"  warnings log     : {sidecar_path}")
    print("========================================================================")
    print("")
    return True


# ============================================================================
# Command 5: SYNC-DIST — Regenerate CSS Bundles & Mirror SKILL.md
# ============================================================================

def invoke_sync_dist() -> bool:
    repo_root = Path(__file__).resolve().parent.parent
    base_css_path = repo_root / "01-vocabularies" / "_base.css"
    if not base_css_path.exists():
        raise FileNotFoundError(f"Base CSS not found: {base_css_path}")

    base_css = read_utf8_text(base_css_path)
    dist_dir = repo_root / "01-vocabularies" / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)

    print("")
    print("========================================================================")
    print("  STUDIO PRESS SYNC-DIST (Single-Source CSS Bundles & Skill Mirrors)")
    print("========================================================================")

    for v in ("mono-grid", "stone-editorial"):
        theme_path = repo_root / "01-vocabularies" / v / "theme.css"
        if not theme_path.exists():
            raise FileNotFoundError(f"Theme CSS not found: {theme_path}")
        theme_css = read_utf8_text(theme_path)
        banner = (
            f'/* Auto-generated by studio-press.py sync-dist ("{v}"). '
            f"Do not edit directly; edit 01-vocabularies/_base.css and 01-vocabularies/{v}/theme.css. */\n"
        )
        raw_bundle = banner + base_css.rstrip() + "\n\n" + theme_css.lstrip()
        bundle = re.sub(r"^\s*@import\s+[^\r\n;]+;\s*\r?\n?", "", raw_bundle, flags=re.IGNORECASE | re.MULTILINE)
        if re.search(r"@import\s", bundle, re.IGNORECASE):
            raise RuntimeError(f"Unexpected @import detected in generated bundle for {v}")
        out_path = dist_dir / f"{v}.bundle.css"
        write_utf8_text(out_path, bundle)
        size_bytes = out_path.stat().st_size
        print(f"  [OK] {v + '.bundle.css':<28} ({size_bytes} bytes, 0 @import)")

    skill_src = repo_root / ".agents" / "skills" / "studio-press" / "SKILL.md"
    if skill_src.exists():
        skill_text = read_utf8_text(skill_src)
        for rel_target in SKILL_MIRROR_TARGETS:
            dest = repo_root / rel_target
            write_utf8_text(dest, skill_text)
            print(f"  [OK] Mirrored SKILL.md -> {rel_target} ({dest.stat().st_size} bytes)")
    else:
        print("  [INFO] .agents/skills/studio-press/SKILL.md not found; skipped skill mirroring.")

    print("========================================================================")
    print("")
    return True


# ============================================================================
# Command 6: NEW — Scaffold Project from Archetype Starter
# ============================================================================

def invoke_new_project(project_name: Optional[str], archetype: str, vocab: str) -> bool:
    if not project_name or not project_name.strip():
        raise ValueError("--name <project-slug> is required for new.")
    if re.search(r'[\\/:*?"<>|\s]', project_name):
        raise ValueError(f"Project slug must not contain spaces or path characters: {project_name}")

    repo_root = Path(__file__).resolve().parent.parent
    starter_path = repo_root / "02-primitives" / "layouts" / f"{archetype}-starter.html"
    if not starter_path.exists():
        raise FileNotFoundError(f"Archetype starter not found: {starter_path}")

    proj_dir = repo_root / "projects" / project_name
    if proj_dir.exists():
        raise FileExistsError(f"Project directory already exists (refusing to overwrite): {proj_dir}")
    proj_dir.mkdir(parents=True, exist_ok=True)

    html = read_utf8_text(starter_path)
    initial_view = "final" if archetype == "brief" else "wireframe"

    html = re.sub(r'\bdata-vocab\s*=\s*"[^"]*"', f'data-vocab="{vocab}"', html, flags=re.IGNORECASE)
    if re.search(r'\bdata-view\s*=\s*"[^"]*"', html, re.IGNORECASE):
        html = re.sub(r'\bdata-view\s*=\s*"[^"]*"', f'data-view="{initial_view}"', html, flags=re.IGNORECASE)
    else:
        html = re.sub(r"<html\b", f'<html data-view="{initial_view}"', html, count=1, flags=re.IGNORECASE)

    index_out = proj_dir / "index.html"
    write_utf8_text(index_out, html)

    today = datetime.date.today().strftime("%Y-%m-%d")
    if archetype == "brief":
        gate_note = 'Fast-track (`brief`): initial `data-view="final"`, resolve inline red/orange flags before packing.'
    else:
        gate_note = (
            f'5-step hard gate (`{archetype}`): starts in `data-view="wireframe"`; '
            "review/annotate storyboard & clear all `assumption` flags before final visual sign-off."
        )

    brief_text = (
        f"# {project_name}\n\n"
        f"- **Created**: {today}\n"
        f"- **Archetype**: `{archetype}`\n"
        f"- **Vocabulary**: `{vocab}` (accent: `mono`, radius: `sharp`)\n"
        f"- **Workflow Gate**: {gate_note}\n\n"
        "## Audience & Goal\n\n"
        "- [ ] Fill target audience, core takeaway, and source materials before clearing flags.\n\n"
        "## Deliverables\n\n"
        "- `dist/interactive.html` (offline single-file `<2MB`)\n"
        "- `dist/reading.pdf` (vector print/mobile edition)\n"
    )
    write_utf8_text(proj_dir / "brief.md", brief_text)

    print("")
    print("========================================================================")
    print("  STUDIO PRESS NEW PROJECT SCAFFOLDED (Python)")
    print("========================================================================")
    print(f"  Directory  : {proj_dir}")
    print(f"  Archetype  : {archetype} (initial view: {initial_view})")
    print(f"  Vocabulary : {vocab}")
    print("  Files      : index.html, brief.md")
    print("========================================================================")
    print("")
    return True


# ============================================================================
# Entrypoint Dispatch
# ============================================================================

def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="studio-press.py",
        description="Studio Press Zero-Dependency Python 3.8+ Workbench CLI",
    )
    parser.add_argument(
        "positionals",
        nargs="*",
        help="Optional positional <command> [inputPath]",
    )
    parser.add_argument(
        "--command",
        choices=VALID_COMMANDS,
        help="Subcommand to execute (qa | pack | pdf | build | sync-dist | new)",
    )
    parser.add_argument("-i", "--input", help="Input HTML file path")
    parser.add_argument("-o", "--out", help="Output file path (pack / pdf)")
    parser.add_argument("--out-dir", help="Output directory for build (default: <inputDir>/dist)")
    parser.add_argument(
        "--archetype",
        choices=("deck", "report", "brief"),
        default="report",
        help="Project archetype for 'new' (default: report)",
    )
    parser.add_argument("--name", help="Project slug name for 'new'")
    parser.add_argument(
        "--vocab",
        choices=("mono-grid", "stone-editorial"),
        default="mono-grid",
        help="Visual vocabulary for 'new' (default: mono-grid)",
    )
    parser.add_argument(
        "--allow-flags",
        action="store_true",
        help="Waive unresolved data-flag=\"assumption\" for draft QA/packing",
    )
    parser.add_argument(
        "--force-export",
        "--force",
        dest="force_export",
        action="store_true",
        help="Emergency deadline override: bypass QA/flag/budget blocks and log FORCE_EXPORT_WARNINGS.txt",
    )
    parser.add_argument(
        "--dist",
        action="store_true",
        help="Audit HTML in dist release-gate mode (for 'qa')",
    )
    parser.add_argument(
        "--max-mb",
        type=float,
        default=2.0,
        help="Maximum single-file interactive.html budget in MB (default: 2.0)",
    )
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    pos = list(args.positionals)
    cmd = args.command
    if cmd is None:
        if not pos:
            parser.error("A command is required (qa | pack | pdf | build | sync-dist | new).")
        cmd = pos.pop(0)
        if cmd not in VALID_COMMANDS:
            parser.error(f"Invalid command '{cmd}'. Must be one of: {', '.join(VALID_COMMANDS)}")

    input_path = args.input
    if not input_path and pos:
        input_path = pos.pop(0)
    if pos:
        parser.error(f"Unexpected positional arguments: {' '.join(pos)}")

    try:
        if cmd == "qa":
            if not input_path:
                raise ValueError("--input (or positional HTML path) is required for qa.")
            res = invoke_qa(input_path, is_dist_check=args.dist, waive_assumption_flags=args.allow_flags)
            return 0 if res["passed"] else 1

        if cmd == "pack":
            if not input_path:
                raise ValueError("--input (or positional HTML path) is required for pack.")
            res = invoke_pack(
                input_path,
                out_html_path=args.out,
                waive_assumption_flags=args.allow_flags,
                force_export=args.force_export,
                budget_mb=args.max_mb,
            )
            return 0 if res["success"] else 1

        if cmd == "pdf":
            if not input_path:
                raise ValueError("--input (or positional HTML path) is required for pdf.")
            res = invoke_pdf(input_path, out_pdf_path=args.out)
            return 0 if res["success"] else 1

        if cmd == "build":
            if not input_path:
                raise ValueError("--input (or positional HTML path) is required for build.")
            ok = invoke_build(
                input_path,
                target_dir=args.out_dir,
                waive_assumption_flags=args.allow_flags,
                force_export=args.force_export,
                budget_mb=args.max_mb,
            )
            return 0 if ok else 1

        if cmd == "sync-dist":
            ok = invoke_sync_dist()
            return 0 if ok else 1

        if cmd == "new":
            ok = invoke_new_project(args.name, args.archetype, args.vocab)
            return 0 if ok else 1

        return 1
    except Exception as exc:
        print("")
        print(f"[STUDIO PRESS ERROR] {exc}")
        print("")
        return 1


if __name__ == "__main__":
    sys.exit(main())
