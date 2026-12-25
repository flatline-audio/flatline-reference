#!/usr/bin/env python3
"""Auto-updating Industrial DSP Manual PDF generator for FlatLine Pro.

Stamps the release version, effective date, git commit hash, and live CHANGELOG.md
Revision History into DSP_Industrial_Manual.md, caches Mermaid diagrams by SHA-256
hash under build/manual_diagrams/, and compiles a publication-grade A4 PDF with
WeasyPrint (cover page, automatic TOC with page numbers, headers/footers, math,
and bordered tables).
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html as html_lib
import pathlib
import re
import shutil
import subprocess
import sys

import httpx
import markdown

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
MD_PATH = REPO_ROOT / "DSP_Industrial_Manual.md"
CHANGELOG_PATH = REPO_ROOT / "CHANGELOG.md"
CACHE_DIR = REPO_ROOT / "build" / "manual_diagrams"
BUILD_HTML = REPO_ROOT / "build" / "manual.html"

MERMAID_INIT = (
    "%%{init: {'flowchart': {'htmlLabels': false, 'curve': 'basis'}, "
    "'theme': 'base', 'themeVariables': {'primaryColor': '#e0f2fe', "
    "'primaryTextColor': '#0f172a', 'primaryBorderColor': '#0284c7', "
    "'lineColor': '#334155', 'secondaryColor': '#f1f5f9', "
    "'tertiaryColor': '#f8fafc', 'clusterBkg': '#f8fafc', "
    "'clusterBorder': '#94a3b8', 'fontFamily': 'Helvetica, Arial, sans-serif', "
    "'fontSize': '13px'}}}%%\n"
)

FIGURE_CAPTIONS = {
    1: "Figure 2.1 — Multi-Process System Architecture (FlatLineApp · FastAPI Backend · FlatLineTap · WebAudioEngine)",
    2: "Figure 2.2 — Multi-Window Synchronization Topology (Authoritative Main DSP & BroadcastChannel Sync)",
    3: "Figure 3.1 — End-to-End 64-bit Uncompressed DSP Signal Chain & Parallel Metering",
}


def find_matching_brace(s: str, open_idx: int) -> int:
    depth = 0
    for i in range(open_idx, len(s)):
        if s[i] == "{" and (i == 0 or s[i - 1] != "\\"):
            depth += 1
        elif s[i] == "}" and (i == 0 or s[i - 1] != "\\"):
            depth -= 1
            if depth == 0:
                return i
    return -1


def replace_cmd_1(s: str, cmd: str, fn) -> str:
    token = f"\\{cmd}{{"
    while (idx := s.find(token)) != -1:
        open_idx = idx + len(token) - 1
        close_idx = find_matching_brace(s, open_idx)
        if close_idx == -1:
            break
        s = s[:idx] + fn(s[open_idx + 1 : close_idx]) + s[close_idx + 1 :]
    return s


def replace_cmd_2(s: str, cmd: str, fn) -> str:
    token = f"\\{cmd}{{"
    while (idx := s.find(token)) != -1:
        o1 = idx + len(token) - 1
        c1 = find_matching_brace(s, o1)
        if c1 == -1 or c1 + 1 >= len(s) or s[c1 + 1] != "{":
            break
        c2 = find_matching_brace(s, c1 + 1)
        if c2 == -1:
            break
        s = s[:idx] + fn(s[o1 + 1 : c1], s[c1 + 2 : c2]) + s[c2 + 1 :]
    return s


def latex_to_html(expr: str) -> str:
    s = expr.strip()

    def render_cases(m: re.Match) -> str:
        rows = [r.strip() for r in m.group(1).strip().split("\\\\") if r.strip()]
        out = []
        for r in rows:
            parts = [p.strip() for p in r.split("&")]
            val = latex_to_html(parts[0])
            cond = f'<span class="case-cond">&nbsp;&nbsp;if {latex_to_html(parts[1])}</span>' if len(parts) > 1 else ""
            out.append(f'<span class="cases-row"><span class="cases-val">{val}</span><span class="cases-c">{cond}</span></span>')
        return '<span class="cases"><span class="cases-brace">{</span><span class="cases-rows">' + "".join(out) + "</span></span>"

    s = re.sub(r"\\begin\{cases\}(.*?)\\end\{cases\}", render_cases, s, flags=re.S)
    s = s.replace(r"\{", "&#123;").replace(r"\}", "&#125;").replace(r"\_", "_")
    s = replace_cmd_1(s, "text", lambda x: f'<span class="m-text">{html_lib.escape(x)}</span>')
    s = replace_cmd_1(s, "mathrm", lambda x: f'<span class="m-text">{html_lib.escape(x)}</span>')
    for fcmd in ("dfrac", "frac"):
        s = replace_cmd_2(
            s,
            fcmd,
            lambda n, d: f'<span class="frac"><span class="frac-row"><span class="frac-n">{latex_to_html(n)}</span></span><span class="frac-row"><span class="frac-d">{latex_to_html(d)}</span></span></span>',
        )
    s = replace_cmd_1(s, "sqrt", lambda x: f'<span class="sqrt"><span class="rad">&radic;</span><span class="radicand">{latex_to_html(x)}</span></span>')
    s = re.sub(r"\\(left|right|big|Big|bigg|Bigg)", "", s)
    for k, v in (
        (r"\!", ""), (r"\,", "&thinsp;"), (r"\ ", " "), (r"\quad", "&emsp;"), (r"\qquad", "&emsp;&emsp;"),
        (r"\omega", "ω"), (r"\alpha", "α"), (r"\beta", "β"), (r"\phi", "φ"),
        (r"\pi", "π"), (r"\rho", "ρ"), (r"\cdot", "·"), (r"\times", "×"),
        (r"\le", "≤"), (r"\ge", "≥"), (r"\in", "∈"), (r"\sum", "∑"), (r"\approx", "≈"),
        (r"\max", '<span class="m-op">max</span>'), (r"\min", '<span class="m-op">min</span>'),
        (r"\log", '<span class="m-op">log</span>'), (r"\cos", '<span class="m-op">cos</span>'),
        (r"\cosh", '<span class="m-op">cosh</span>'), (r"\sin", '<span class="m-op">sin</span>'),
        (r"\exp", '<span class="m-op">exp</span>'),
    ):
        s = s.replace(k, v)

    def apply_scripts(txt: str) -> str:
        out, i = [], 0
        while i < len(txt):
            if txt[i] == "<":
                end = txt.find(">", i)
                if end != -1:
                    out.append(txt[i : end + 1])
                    i = end + 1
                    continue
            if txt[i] in ("^", "_") and i + 1 < len(txt):
                tag = "sup" if txt[i] == "^" else "sub"
                if txt[i + 1] == "{":
                    close = find_matching_brace(txt, i + 1)
                    if close != -1:
                        out.append(f"<{tag}>{apply_scripts(txt[i + 2 : close])}</{tag}>")
                        i = close + 1
                        continue
                else:
                    m = re.match(r"([A-Za-z0-9]+|[-+]?\d+(?:\.\d+)?)", txt[i + 1 :])
                    if m:
                        out.append(f"<{tag}>{m.group(1)}</{tag}>")
                        i += 1 + len(m.group(1))
                        continue
            out.append(txt[i])
            i += 1
        return "".join(out)

    return apply_scripts(s).replace("\\", "")


def slugify(text: str) -> str:
    clean = re.sub(r"[^a-z0-9\s-]", "", html_lib.unescape(re.sub(r"<[^>]+>", "", text)).lower())
    return re.sub(r"[\s-]+", "-", clean).strip("-") or "section"


def git_short_commit() -> str:
    try:
        return subprocess.check_output(["git", "-C", str(REPO_ROOT), "rev-parse", "--short", "HEAD"], text=True).strip()
    except Exception:
        return "local"


def detect_default_version() -> str:
    try:
        tag = subprocess.check_output(["git", "-C", str(REPO_ROOT), "describe", "--tags", "--abbrev=0"], text=True).strip()
        return tag.lstrip("v") or "1.3.9"
    except Exception:
        return "1.3.9"


def sync_revision_history_from_changelog(body_md: str, target_version: str) -> str:
    """Refresh Section 1.3 Revision History table with every release from CHANGELOG.md."""
    if not CHANGELOG_PATH.exists():
        return body_md
    cl = CHANGELOG_PATH.read_text(encoding="utf-8")
    matches = list(re.finditer(r"^## \[v?([^\]]+)\]\s*[—-]\s*(\d{4}-\d{2}-\d{2})(?:\s*[—-]\s*(.+?))?\s*$", cl, re.M))
    if not matches:
        return body_md
    rows = []
    for idx, m in enumerate(matches):
        ver, date = m.group(1).strip(), m.group(2).strip()
        headline = (m.group(3) or "").strip()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(cl)
        chunk = cl[m.end() : end]
        summary = headline
        if not summary:
            hm = re.search(r"^###\s+(.+)$", chunk, re.M)
            if hm:
                summary = re.sub(r"\s+", " ", hm.group(1).strip())
            else:
                bm = re.search(r"^-\s+\*\*(.+?)\*\*:?\s*(.*)$", chunk, re.M)
                if bm:
                    summary = f"{bm.group(1)} {bm.group(2)}".strip()
        summary = summary.replace("|", "\\|")
        ver_fmt = f"**`v{ver}`**" if idx == 0 else f"`v{ver}`"
        date_fmt = f"**{date}**" if idx == 0 else date
        sum_fmt = f"**{summary}**" if idx == 0 else summary
        rows.append(f"| {ver_fmt} | {date_fmt} | {sum_fmt} |")
    table = "| Version | Date | Update Headline / Key Changes |\n| --- | --- | --- |\n" + "\n".join(rows) + "\n"
    return re.sub(
        r"(### 1\.3 Revision History\s*\n\n)\|[^\n]+\n\|[^\n]+\n(?:\|[^\n]+\n)+",
        lambda m: m.group(1) + table,
        body_md,
        count=1,
    )


def build_release_archive_section() -> str:
    """Build complete Section 9 release archive directly from CHANGELOG.md."""
    if not CHANGELOG_PATH.exists():
        return ""
    cl = CHANGELOG_PATH.read_text(encoding="utf-8")
    matches = list(re.finditer(r"^## \[v?([^\]]+)\]\s*[—-]\s*(\d{4}-\d{2}-\d{2})(?:\s*[—-]\s*(.+?))?\s*$", cl, re.M))
    if not matches:
        return ""
    parts = [
        "\n\n---\n\n## 9. Complete Release Archive (Auto-Synced from CHANGELOG.md)\n",
        "> This chapter is automatically regenerated from `CHANGELOG.md` on every `./build_app.sh` run so every release headline and bullet-point summary is permanently archived inside the bundled PDF manual.\n",
    ]
    for idx, m in enumerate(matches):
        ver, date = m.group(1).strip(), m.group(2).strip()
        headline = (m.group(3) or "").strip()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(cl)
        chunk = cl[m.end() : end].strip()
        title = f"### v{ver} — {date}" + (f" · {headline}" if headline else "")
        # Keep top-level bullets and compact subheaders so archive stays readable in PDF
        kept_lines = []
        for ln in chunk.splitlines():
            s = ln.strip()
            if s == "---":
                continue
            if s.startswith("### "):
                kept_lines.append(f"**{s[4:].strip()}**\n")
            elif s.startswith("- "):
                kept_lines.append(ln)
            elif s.startswith("  - "):
                kept_lines.append(ln)
        if kept_lines:
            parts.append(title + "\n\n" + "\n".join(kept_lines) + "\n")
    return "\n".join(parts)


def render_mermaid_cached(code: str, idx: int) -> pathlib.Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(code.strip().encode("utf-8")).hexdigest()[:12]
    cached = CACHE_DIR / f"mermaid_{digest}.png"
    if cached.exists() and cached.stat().st_size > 1000:
        return cached
    full_code = MERMAID_INIT + code.replace("<br/>", "\\n").replace("<br>", "\\n")
    try:
        r = httpx.post("https://kroki.io/mermaid/png", content=full_code.encode("utf-8"), headers={"Content-Type": "text/plain"}, timeout=30.0)
        if r.status_code == 200 and r.content.startswith(b"\x89PNG"):
            cached.write_bytes(r.content)
            return cached
        raise RuntimeError(f"HTTP {r.status_code}")
    except Exception as exc:
        print(f"WARNING: Could not render Mermaid diagram {idx} via kroki.io ({exc}); checking stale cache.", file=sys.stderr)
        existing = sorted(CACHE_DIR.glob("mermaid_*.png"))
        if idx - 1 < len(existing):
            return existing[idx - 1]
        raise


def build_html(version: str, commit: str, iso_date: str, pretty_date: str) -> str:
    raw_md = MD_PATH.read_text(encoding="utf-8")
    m_sec1 = re.search(r"^## 1\. Document Control & Revision History", raw_md, re.M)
    if not m_sec1:
        sys.exit("Could not locate Section 1 header in DSP_Industrial_Manual.md")
    body_md = raw_md[m_sec1.start() :]
    body_md = re.sub(r"\n---\s*\n\*End of Document.*\*$", "", body_md, flags=re.S).strip()

    # Auto-update Section 1.1 metadata & Section 1.3 revision history
    body_md = re.sub(
        r"(\|\s*\*\*Software Version\*\*\s*\|)[^|\n]+\|",
        rf"\1 `{version}` (`CFBundleShortVersionString` / `CFBundleVersion`) |",
        body_md,
    )
    body_md = re.sub(
        r"(\|\s*\*\*Source Commit / Tag\*\*\s*\|)[^|\n]+\|",
        rf"\1 `{commit}` / `v{version}` |",
        body_md,
    )
    body_md = re.sub(
        r"(\|\s*\*\*Release Date\*\*\s*\|)[^|\n]+\|",
        rf"\1 {iso_date} |",
        body_md,
    )
    body_md = sync_revision_history_from_changelog(body_md, version)
    body_md += build_release_archive_section()

    placeholders: dict[str, str] = {}
    mermaid_idx = 0

    def stash_fence(m: re.Match) -> str:
        nonlocal mermaid_idx
        lang, code = (m.group(1) or "").strip().lower(), m.group(2)
        key = f"FLRPLACEHOLDER{len(placeholders)}END"
        if lang == "mermaid":
            mermaid_idx += 1
            png_path = render_mermaid_cached(code, mermaid_idx)
            cap = html_lib.escape(FIGURE_CAPTIONS.get(mermaid_idx, f"Figure {mermaid_idx}"))
            placeholders[key] = (
                f'<figure class="diagram"><div class="diagram-box">'
                f'<img src="file://{png_path}" alt="{cap}" />'
                f'</div><figcaption>{cap}</figcaption></figure>'
            )
        else:
            esc = html_lib.escape(code.rstrip("\n"))
            badge = f'<span class="code-lang">{html_lib.escape(lang.upper())}</span>' if lang else ""
            placeholders[key] = f'<div class="code-wrap">{badge}<pre><code>{esc}</code></pre></div>'
        return f"\n\n{key}\n\n"

    body_md = re.sub(r"```([A-Za-z0-9_-]*)\n(.*?)```", stash_fence, body_md, flags=re.S)
    body_md = re.sub(
        r"`([^`\n]+)`",
        lambda m: _stash(placeholders, "FLRINLINE", f"<code>{html_lib.escape(m.group(1))}</code>", block=False),
        body_md,
    )

    # Clean list spacing so Python-Markdown parses every bullet/numbered list
    fixed_lines: list[str] = []
    for ln in body_md.splitlines():
        is_item = bool(re.match(r"^(?:[-*+]|\d+\.)\s+", ln))
        prev = fixed_lines[-1] if fixed_lines else ""
        prev_is_item = bool(re.match(r"^(?:[-*+]|\d+\.)\s+", prev))
        if is_item and prev.strip() and not prev_is_item and not prev.startswith(("#", "|", "  ")):
            fixed_lines.append("")
        fixed_lines.append(ln)
    body_md = "\n".join(fixed_lines)

    body_md = re.sub(
        r"\$\$(.*?)\$\$",
        lambda m: _stash(placeholders, "FLRMATH", f'<div class="eq-block">{latex_to_html(m.group(1))}</div>', block=True),
        body_md,
        flags=re.S,
    )
    body_md = re.sub(
        r"(?<!\$)\$(?!\$)([^\$\n]+?)\$(?!\$)",
        lambda m: _stash(placeholders, "FLRIMATH", f'<span class="math">{latex_to_html(m.group(1))}</span>', block=False),
        body_md,
    )

    md_html = markdown.markdown(body_md, extensions=["tables", "sane_lists"])
    for key, val in placeholders.items():
        md_html = md_html.replace(f"<p>{key}</p>", val).replace(key, val)

    toc_items: list[tuple[int, str, str]] = []
    seen_ids: dict[str, int] = {}

    def add_heading_id(m: re.Match) -> str:
        level, inner = int(m.group(1)), m.group(2)
        base_id = slugify(inner)
        cnt = seen_ids.get(base_id, 0)
        seen_ids[base_id] = cnt + 1
        hid = base_id if cnt == 0 else f"{base_id}-{cnt}"
        if level in (2, 3):
            toc_items.append((level, hid, html_lib.unescape(re.sub(r"<[^>]+>", "", inner))))
        cls = ' class="chapter-head"' if level == 2 else ""
        return f'<h{level} id="{hid}"{cls}>{inner}</h{level}>'

    md_html = re.sub(r"<h([234])>(.*?)</h\1>", add_heading_id, md_html, flags=re.S)
    toc_html = '<ul class="toc-list">\n' + "\n".join(
        f'<li class="{"toc-l2" if lvl == 2 else "toc-l3"}"><a href="#{hid}">{html_lib.escape(txt)}</a></li>'
        for lvl, hid, txt in toc_items
    ) + "\n</ul>"

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>FlatLine Pro — Industrial DSP Technical &amp; User Manual (v{html_lib.escape(version)})</title>
<style>
  @page {{
    size: A4;
    margin: 22mm 14mm 20mm 14mm;
    @top-left {{
      content: "FLATLINE PRO — INDUSTRIAL DSP MANUAL";
      font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif;
      font-size: 7.2pt; font-weight: 600; letter-spacing: 0.08em; color: #64748b;
      border-bottom: 0.6pt solid #cbd5e1; padding-bottom: 3pt; margin-bottom: 8pt; width: 100%;
    }}
    @top-right {{
      content: "FLR-MAN-DSP-001  ·  REV {html_lib.escape(version)}";
      font-family: "SF Mono", "Menlo", monospace;
      font-size: 7pt; color: #475569;
      border-bottom: 0.6pt solid #cbd5e1; padding-bottom: 3pt; margin-bottom: 8pt; white-space: nowrap;
    }}
    @bottom-left {{
      content: "TECHNICAL & OPERATOR REFERENCE  ·  {iso_date}";
      font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif;
      font-size: 7pt; letter-spacing: 0.05em; color: #64748b;
      border-top: 0.6pt solid #cbd5e1; padding-top: 4pt;
    }}
    @bottom-right {{
      content: "Page " counter(page) " of " counter(pages);
      font-family: "SF Mono", "Menlo", monospace;
      font-size: 7.2pt; font-weight: 600; color: #334155;
      border-top: 0.6pt solid #cbd5e1; padding-top: 4pt;
    }}
  }}
  @page cover {{ margin: 0; @top-left {{ content: none; }} @top-right {{ content: none; }} @bottom-left {{ content: none; }} @bottom-right {{ content: none; }} }}
  @page toc {{
    @top-left {{
      content: "TABLE OF CONTENTS";
      font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif;
      font-size: 7.2pt; font-weight: 600; letter-spacing: 0.08em; color: #64748b;
      border-bottom: 0.6pt solid #cbd5e1; padding-bottom: 3pt;
    }}
    @top-right {{
      content: "FLR-MAN-DSP-001  ·  REV {html_lib.escape(version)}";
      font-family: "SF Mono", "Menlo", monospace;
      font-size: 7pt; color: #475569;
      border-bottom: 0.6pt solid #cbd5e1; padding-bottom: 3pt;
    }}
  }}
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0;
    font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif;
    font-size: 8.6pt; line-height: 1.48; color: #1e293b; background: #ffffff;
  }}
  .cover-page {{ page: cover; width: 210mm; height: 297mm; position: relative; background: #0b1120; color: #f8fafc; overflow: hidden; break-after: page; }}
  .cover-accent-bar {{ position: absolute; left: 0; top: 0; width: 8mm; height: 100%; background: linear-gradient(180deg, #38bdf8 0%, #0284c7 55%, #0f766e 100%); }}
  .cover-grid-bg {{ position: absolute; inset: 0; opacity: 0.14; }}
  .cover-inner {{ position: relative; z-index: 2; padding: 30mm 22mm 20mm 28mm; height: 100%; display: flex; flex-direction: column; justify-content: space-between; }}
  .cover-kicker {{ display: inline-block; font-family: "SF Mono", "Menlo", monospace; font-size: 8.5pt; letter-spacing: 0.14em; color: #38bdf8; border: 1px solid rgba(56,189,248,0.45); background: rgba(2,132,199,0.14); padding: 5pt 11pt; border-radius: 3pt; text-transform: uppercase; }}
  .cover-emblem {{ margin-top: 16mm; margin-bottom: 10mm; }}
  .cover-title {{ font-size: 32pt; font-weight: 800; letter-spacing: -0.02em; line-height: 1.08; color: #fff; margin: 0 0 8pt 0; }}
  .cover-subtitle {{ font-size: 14.5pt; font-weight: 400; color: #94a3b8; margin: 0 0 18pt 0; line-height: 1.35; }}
  .cover-rule {{ width: 68mm; height: 2.5pt; background: #38bdf8; margin: 0 0 18pt 0; }}
  .cover-desc {{ font-size: 9.8pt; color: #cbd5e1; max-width: 142mm; line-height: 1.6; margin: 0; }}
  .cover-meta-card {{ background: rgba(15,23,42,0.9); border: 1px solid rgba(148,163,184,0.28); border-radius: 4pt; padding: 14pt 16pt; margin-bottom: 14pt; }}
  .cover-meta-tbl {{ width: 100%; border-collapse: collapse; margin: 0; border: none; }}
  .cover-meta-tbl td, .cover-meta-tbl tr:nth-child(even) td, .cover-meta-tbl tbody tr:nth-child(even) td {{ border: none !important; border-bottom: 0.5pt solid rgba(148,163,184,0.22) !important; padding: 6.5pt 8pt; font-size: 8.5pt; color: #e2e8f0; background: transparent !important; }}
  .cover-meta-tbl tr:last-child td {{ border-bottom: none !important; }}
  .cover-meta-tbl .mk {{ width: 34%; font-family: "SF Mono", "Menlo", monospace; font-size: 7.6pt; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; }}
  .cover-meta-tbl .mv {{ font-weight: 600; color: #f8fafc; }}
  .cover-standards {{ font-family: "SF Mono", "Menlo", monospace; font-size: 7pt; color: #94a3b8; letter-spacing: 0.04em; line-height: 1.65; border-top: 0.6pt solid rgba(148,163,184,0.25); padding-top: 10pt; }}
  .cover-standards strong {{ color: #38bdf8; font-weight: 600; }}
  .toc-page {{ page: toc; break-after: page; }}
  .toc-heading {{ font-size: 16.5pt; font-weight: 800; color: #0f172a; border-bottom: 2.2pt solid #0284c7; padding-bottom: 4pt; margin: 0 0 10pt 0; letter-spacing: -0.01em; }}
  .toc-list {{ list-style: none; margin: 0; padding: 0; }}
  .toc-list li {{ margin: 0; padding: 0; }}
  .toc-list a {{ text-decoration: none; color: #1e293b; display: block; }}
  .toc-list a::after {{ content: " " leader('.') " " target-counter(attr(href), page); font-family: "SF Mono", "Menlo", monospace; font-size: 7.8pt; color: #475569; }}
  .toc-l2 {{ margin-top: 6pt !important; padding-top: 3.5pt !important; border-top: 0.5pt solid #e2e8f0; }}
  .toc-l2:first-child {{ border-top: none; margin-top: 0 !important; }}
  .toc-l2 a {{ font-size: 9.4pt; font-weight: 700; color: #0f172a; }}
  .toc-l2 a::after {{ font-weight: 700; color: #0284c7; }}
  .toc-l3 a {{ padding-left: 14pt; font-size: 8pt; font-weight: 400; color: #334155; line-height: 1.56; }}
  h2.chapter-head {{ font-size: 16pt; font-weight: 800; color: #0f172a; border-bottom: 2.2pt solid #0284c7; padding-bottom: 5pt; margin: 0 0 11pt 0; letter-spacing: -0.01em; break-before: page; break-after: avoid; }}
  h2.chapter-head:first-of-type {{ break-before: auto; }}
  h3 {{ font-size: 11.2pt; font-weight: 700; color: #0f172a; margin: 14pt 0 5pt 0; padding-left: 7pt; border-left: 3pt solid #0284c7; break-after: avoid; }}
  h4 {{ font-size: 9.2pt; font-weight: 700; color: #1e293b; margin: 10pt 0 4pt 0; break-after: avoid; }}
  p {{ margin: 0 0 6pt 0; }}
  ul, ol {{ margin: 3pt 0 7pt 0; padding-left: 16pt; }}
  li {{ margin-bottom: 2.5pt; }}
  hr {{ border: none; border-top: 0.75pt solid #cbd5e1; margin: 12pt 0; }}
  strong {{ color: #0f172a; }}
  blockquote {{ margin: 8pt 0 10pt 0; padding: 8pt 12pt; background: #f0f9ff; border: 0.75pt solid #bae6fd; border-left: 3.5pt solid #0284c7; border-radius: 2pt; font-size: 8.2pt; color: #0c4a6e; break-inside: avoid; }}
  blockquote p:last-child {{ margin-bottom: 0; }}
  .manual-body table {{ width: 100%; border-collapse: collapse; margin: 6pt 0 10pt 0; font-size: 7.45pt; line-height: 1.38; border: 0.75pt solid #cbd5e1; }}
  .manual-body thead {{ display: table-header-group; }}
  .manual-body tr {{ break-inside: avoid; }}
  .manual-body th {{ background: #1e293b; color: #ffffff; font-weight: 700; text-align: left; padding: 5pt 6pt; border: 0.5pt solid #334155; font-size: 7.1pt; letter-spacing: 0.02em; vertical-align: bottom; }}
  .manual-body td {{ padding: 4pt 6pt; border: 0.5pt solid #cbd5e1; vertical-align: top; overflow-wrap: anywhere; }}
  .manual-body tbody tr:nth-child(even) td {{ background: #f8fafc; }}
  .manual-body td code, .manual-body th code {{ font-size: 6.7pt; padding: 0.6pt 2.4pt; background: #e2e8f0; color: #0f172a; border: none; }}
  code {{ font-family: "SF Mono", "Menlo", monospace; font-size: 7.4pt; background: #f1f5f9; border: 0.5pt solid #e2e8f0; border-radius: 2pt; padding: 0.5pt 2.8pt; color: #0f172a; }}
  .code-wrap {{ position: relative; margin: 7pt 0 10pt 0; border: 0.75pt solid #cbd5e1; border-left: 3pt solid #0f172a; border-radius: 2pt; background: #f8fafc; break-inside: avoid; }}
  .code-lang {{ position: absolute; top: 3pt; right: 6pt; font-family: "SF Mono", "Menlo", monospace; font-size: 6pt; font-weight: 700; color: #64748b; letter-spacing: 0.06em; }}
  pre {{ margin: 0; padding: 8pt 10pt; white-space: pre-wrap; overflow-wrap: anywhere; }}
  pre code {{ font-family: "SF Mono", "Menlo", monospace; font-size: 6.95pt; line-height: 1.45; background: transparent; border: none; padding: 0; color: #0f172a; }}
  figure.diagram {{ margin: 10pt 0 12pt 0; padding: 0; break-inside: avoid; }}
  .diagram-box {{ border: 0.75pt solid #cbd5e1; border-radius: 3pt; background: #ffffff; padding: 8pt; text-align: center; }}
  .diagram-box img {{ max-width: 100%; max-height: 185mm; width: auto; height: auto; display: block; margin: 0 auto; }}
  figcaption {{ margin-top: 4pt; font-family: "SF Mono", "Menlo", monospace; font-size: 7pt; color: #475569; text-align: center; }}
  .eq-block {{ margin: 7pt 0 9pt 0; padding: 8pt 12pt; background: #f8fafc; border: 0.6pt solid #e2e8f0; border-left: 2.5pt solid #0284c7; border-radius: 2pt; font-family: "Georgia", "Times New Roman", serif; font-size: 8.8pt; line-height: 1.8; text-align: center; color: #0f172a; break-inside: avoid; }}
  .math {{ font-family: "Georgia", "Times New Roman", serif; font-size: 8.4pt; color: #0f172a; }}
  .m-text, .m-op {{ font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif; font-style: normal; font-size: 0.9em; }}
  .frac {{ display: inline-table; vertical-align: middle; margin: 0 2pt; font-size: 0.86em; line-height: 1.15; border-collapse: collapse; text-align: center; }}
  .frac-row {{ display: table-row; }}
  .frac-n, .frac-d {{ display: table-cell; padding: 0 2.5pt; text-align: center; }}
  .frac-n {{ border-bottom: 0.6pt solid #0f172a; padding-bottom: 1pt; }}
  .frac-d {{ padding-top: 1pt; }}
  .sqrt {{ display: inline; white-space: nowrap; }}
  .sqrt .rad {{ font-size: 1.02em; padding-right: 0.5pt; }}
  .sqrt .radicand {{ border-top: 0.6pt solid #0f172a; padding: 0 1.5pt; }}
  .cases {{ display: inline-table; vertical-align: middle; }}
  .cases-brace {{ display: table-cell; vertical-align: middle; font-size: 2.3em; font-weight: 300; line-height: 0.8; padding-right: 3pt; }}
  .cases-rows {{ display: table-cell; vertical-align: middle; text-align: left; font-size: 0.92em; line-height: 1.45; }}
  .cases-row {{ display: table-row; }}
  .cases-val, .cases-c {{ display: table-cell; padding: 1pt 4pt; vertical-align: middle; }}
  .case-cond {{ font-family: -apple-system, "SF Pro Text", "Helvetica Neue", Arial, sans-serif; font-size: 0.86em; color: #475569; }}
  sup, sub {{ font-size: 0.72em; line-height: 0; }}
</style>
</head>
<body>
  <section class="cover-page">
    <div class="cover-accent-bar"></div>
    <svg class="cover-grid-bg" viewBox="0 0 210 297" preserveAspectRatio="none">
      <defs><pattern id="g" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M 12 0 L 0 0 0 12" fill="none" stroke="#94a3b8" stroke-width="0.25"/></pattern></defs>
      <rect width="210" height="297" fill="url(#g)"/>
    </svg>
    <div class="cover-inner">
      <div>
        <div class="cover-kicker">FLR-MAN-DSP-001 &nbsp;·&nbsp; Technical &amp; User Manual</div>
        <div class="cover-emblem">
          <svg width="160" height="44" viewBox="0 0 160 44" fill="none">
            <path d="M4 26 C 24 26, 36 4, 62 4 C 88 4, 96 40, 126 32 C 142 28, 150 20, 156 18" stroke="#64748b" stroke-width="2.6" stroke-linecap="round" opacity="0.65"/>
            <line x1="4" y1="22" x2="156" y2="22" stroke="#f8fafc" stroke-width="3.4" stroke-linecap="round"/>
            <circle cx="80" cy="22" r="6" fill="#0b1120" stroke="#38bdf8" stroke-width="2.8"/>
          </svg>
        </div>
        <h1 class="cover-title">FlatLine Pro</h1>
        <p class="cover-subtitle">Industrial Digital Signal Processing<br/>Technical Reference &amp; Operator Manual</p>
        <div class="cover-rule"></div>
        <p class="cover-desc">Uncompressed 64-bit headphone calibration, reference headphone simulation, zero-cramping Vicanek/RBJ parametric equalization, Linear-Phase FIR convolution, and 60&nbsp;fps real-time acoustic metering for macOS (Apple Silicon) and Web Audio.</p>
      </div>
      <div>
        <div class="cover-meta-card">
          <table class="cover-meta-tbl">
            <tr><td class="mk">Document ID</td><td class="mv">FLR-MAN-DSP-001</td></tr>
            <tr><td class="mk">Software Version</td><td class="mv">v{html_lib.escape(version)} &nbsp;(Commit {html_lib.escape(commit)} · Tag v{html_lib.escape(version)})</td></tr>
            <tr><td class="mk">Effective Date</td><td class="mv">{pretty_date}</td></tr>
            <tr><td class="mk">Bundle Identifier</td><td class="mv">com.flatlinereference.studio</td></tr>
            <tr><td class="mk">Target Platform</td><td class="mv">macOS 14.2+ (arm64-apple-macosx14.2) &amp; Modern Web Browsers</td></tr>
            <tr><td class="mk">Classification</td><td class="mv">Engineering Documentation &amp; Operator Guide</td></tr>
            <tr><td class="mk">Source Repository</td><td class="mv">https://github.com/flatline-audio/flatline-reference</td></tr>
          </table>
        </div>
        <div class="cover-standards"><strong>STANDARDS &amp; COMPLIANCE:</strong> ITU-R BS.1770-4 (K-Weighting &amp; 4× Catmull-Rom True Peak) · EBU R128 Momentary LUFS · ANSI C16.5 (300&nbsp;ms VU) · IEC 61260 (32-Band 1/3-Octave RTA) · Martin Vicanek Analog-Matched IIR · RBJ Audio EQ Cookbook · EqualizerAPO Format · Zero-Compression Guarantee</div>
      </div>
    </div>
  </section>
  <section class="toc-page">
    <h1 class="toc-heading">Table of Contents</h1>
    {toc_html}
  </section>
  <main class="manual-body">
    {md_html}
  </main>
</body>
</html>
"""


def _stash(store: dict[str, str], prefix: str, html_val: str, *, block: bool) -> str:
    key = f"{prefix}{len(store)}END"
    store[key] = html_val
    return f"\n\n{key}\n\n" if block else key


def main() -> None:
    parser = argparse.ArgumentParser(description="Build FlatLine Pro DSP Industrial Manual PDF")
    parser.add_argument("--version", default=None, help="Release version string (e.g. 1.3.9)")
    parser.add_argument("--out", default=str(REPO_ROOT / "DSP_Industrial_Manual.pdf"), help="Output PDF path")
    args = parser.parse_args()

    weasy = shutil.which("weasyprint")
    if not weasy:
        sys.exit("ERROR: weasyprint not found on PATH (install with: brew install weasyprint)")

    version = (args.version or detect_default_version()).lstrip("v")
    commit = git_short_commit()
    today = dt.date.today()
    iso_date = today.isoformat()
    pretty_date = today.strftime("%B %d, %Y")

    full_html = build_html(version, commit, iso_date, pretty_date)
    BUILD_HTML.parent.mkdir(parents=True, exist_ok=True)
    BUILD_HTML.write_text(full_html, encoding="utf-8")

    out_pdf = pathlib.Path(args.out).resolve()
    subprocess.run([weasy, str(BUILD_HTML), str(out_pdf)], check=True)
    print(f"Generated {out_pdf} ({out_pdf.stat().st_size:,} bytes) for v{version} ({commit})")


if __name__ == "__main__":
    main()
