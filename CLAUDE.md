# CLAUDE.md — Studio Press 项目入口说明

本仓库是 **Studio Press** 的核心模板与规范库。当你在 **WorkBuddy**、**ZCode Desktop**、**DeepSeek Harness** 或其他支持 `CLAUDE.md` 的桌面助手中使用本目录时，请把本文件作为入口，按下面顺序直接读取完整规则后再动手修改或出稿。

## 1. 必读规范（按顺序读取）

1. [AGENTS.md](AGENTS.md) — 跨平台约定、三类原型分工与五步核对流程
2. [00-protocol/constitution.md](00-protocol/constitution.md) — 字阶、字重、直角、配色与版面边界规范
3. [00-protocol/anti-patterns.md](00-protocol/anti-patterns.md) — 禁用清单（`AP-01`–`AP-19`）
4. [00-protocol/natural_edit_map.md](00-protocol/natural_edit_map.md) — 同事日常中文改稿说法与对应改法
5. [02-data-viz/chart_selection_guide.md](02-data-viz/chart_selection_guide.md) — 数据图表选型与 4 套数据配色
6. [.agents/skills/studio-press/SKILL.md](.agents/skills/studio-press/SKILL.md) — 标准出稿与交付操作流程

## 2. 核心红线速览

- **三类原型只选一种（`data-archetype`）**：`deck`（16:9 横屏演示，一页一结论）、`report`（交互长阅读 + A4 印刷报告）、`brief`（轻量商务文书快车道）。严禁把 16:9 演示密度和 A4 报告密度混在一起。
- **纯黑白默认 + 可选单色点亮**：默认用 `mono-grid` 纯黑白灰（`data-accent="mono"`）；如需重点提亮，开启 `data-accent="surgical"` 并只选 1 个主题色——4 个固定基础色（`#FFFF00`、`#01FF01`、`#EB4433`、`#0530AD`）、2027 年度潘通水光青 `Aqua Splash`（`#85CED1`）或自定义十六进制色；策规/建筑研究类可选 `stone-editorial`。
- **全直角与细线网格**：全站结构、按钮、图框一律 `0px` 直角（仅纯 SVG 数据圆点可用圆角），用 `1px` 细线和留白分层，不用阴影卡片和四边全框表格。
- **字重与字号底线**：全站字重上限 `500`（`300` 仅用于 `>=24px` 大标题/大数值，`400` 正文，`500` 表头/小标签），严禁 `700+`；最小可读字号 `>=13px`，正文 `16px`。
- **状态标记锁定圆点**：全站统一使用 `6px` 实心圆点 + 纯文字（`data-status-style="dot"`），禁用半透明彩色底框或竖线样式。
- **大纲与图表规范**：草稿页通过 `03-workbench/review-overlay.js` 提供「大纲与分页」（默认 **横向思维导图**，可切列表大纲）和「对话调整」；统计图采用 `02-data-viz/` 动态生长纯内联 SVG（支持 4 套数据色板，导出 PDF/打印时自动静止定格在最终数值）。
- **两步核对与应急导出**：`deck` / `report` 首轮先出带 `data-view="wireframe"` 和三色待核对标记（`assumption`/`gap`/`density`）的结构草稿，确认后再出终稿；正常导出若含未核实 `assumption` 会拦截，急着汇报可用网页底栏 **「紧急导出」** 或命令行 `-ForceExport` / `--force-export`（同时生成 `FORCE_EXPORT_WARNINGS.txt`）。
- **平实中文**：直接写清对象、做法、理由和成立条件，禁止使用“赋能、抓手、底盘、闭环、转译、不是X而是Y”等生硬套话。

## 3. 跨平台命令行

- **Windows（PowerShell 5.1）**：`powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command build -Input projects\<name>\index.html -OutDir projects\<name>\dist`（应急加 `-ForceExport`）
- **macOS / Linux（Python 3.8+ 零依赖）**：`python3 03-workbench/studio-press.py build --input projects/<name>/index.html --out-dir projects/<name>/dist`（应急加 `--force-export`）
