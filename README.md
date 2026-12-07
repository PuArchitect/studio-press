# Studio Press

面向日常工作文件（演示汇报、研究与技术报告、联系函与商务文书）的排版、可视化与 HTML 导出规范库。所有规则和模板保存在本地仓库中，原生适配 **DeepSeek Desktop Harness、WorkBuddy、ZCode Desktop、ChatGPT Desktop** 以及 Codex、Antigravity 等工具。

> **一句话发给 AI 助手直接开干**（直接复制发给桌面端 AI）：
> 请读取本地仓库（或先克隆 `https://github.com/PuArchitect/studio-press`）中的 `AGENTS.md`、`00-protocol/harness_quickstart.md` 与 `00-protocol/constitution.md`，按我的材料选择合适的原型（`deck` / `report` / `brief`）先出「结构草稿」与横向思维导图大纲，核对无误后再装配成单文件离线 HTML 与矢量 PDF。

## 兼容环境与跨平台命令

- **桌面端 AI 兼容**：开箱自动发现 `AGENTS.md`、`CLAUDE.md` 与 `.agents/`、`.workbuddy/`、`.codebuddy/`、`.zcode/`、`.deepcode/` 技能目录；无本地目录权限时也可配合 `ChatGPT Desktop` 上传文件工作，详见 [00-protocol/harness_quickstart.md](00-protocol/harness_quickstart.md)。
- **Windows（零依赖 PowerShell）**：`powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench/studio-press.ps1 -Command build -Input <htmlPath> -OutDir <dir>`（急用时加 `-ForceExport` 强行导出并生成 `FORCE_EXPORT_WARNINGS.txt`）。
- **macOS / Linux（零依赖 Python 3）**：`python3 03-workbench/studio-press.py build --input <htmlPath> --out-dir <dir>`（急用时加 `--force-export`）。

## 核心规则

- **默认视觉风格**：默认采用 **`mono-grid` 纯黑白灰排版 + 全 `0px` 直角**；需要区分项目时，可开启单一**主题色**（内置 4 个基础色 + **2027 潘通年度色 `Aqua Splash #85CED1`** + 自由取色），或切换为暖石灰底色的 `stone-editorial`；最小字号不低于 `13px`，正文 `16px`。
- **三类文档原型（`data-archetype`）**：`deck`（16:9 交互汇报）、`report`（长报告与 A4 打印排版）、`brief`（轻量商务文书）。
- **锁定 `6px` 实心圆点状态标记**：全站状态提示（达标 / 待复核 / 未达标）去掉淡底色与外框，统一锁定为 `6px` 实心圆点 + 纯文字。
- **审阅、大纲与紧急导出**：页面右下角内置「大纲与分页」（默认横向思维导图视图，支持节点增删与排序）与「对话调整」，急着汇报时可通过网页底栏「紧急导出」或 `-ForceExport` / `--force-export` 强行导出并自动记账。
- **独立数据可视化分支（`02-data-viz/`）**：提供 4 套独立数据色板、选型指南、动态生长 SVG 图表（打印/PDF 自动静帧定格），以及 Flourish 风格的页内改数/换图型演示。
- **零构建离线打开**：原生 HTML5 + CSS `@layer` + 内联 SVG + 经典 JS，双击 `file://` 即可打开运行。

## 快速查看示例页

1. **排版示例页**（含纯黑白与主题色切换、4 基础色 + 2027 潘通色、实心圆点状态标记、右下角「对话调整」与「大纲与分页」横向思维导图/树状编辑）：
   [04-specimens/living-specimen.html](04-specimens/living-specimen.html)
2. **数据可视化示例页**（支持在线修改 CSV 数据、同数据切换图型、切换 4 套数据配色、重播动态生长动画并复制 SVG）：
   [02-data-viz/data_viz_playground.html](02-data-viz/data_viz_playground.html)

## 目录结构

```text
studio-press/
├── AGENTS.md                       # 仓库总入口协议
├── CLAUDE.md                       # 桌面端 Claude-Code 兼容包装器入口
├── .agents/skills/studio-press/    # 跨平台通用技能主源
├── .workbuddy/ .codebuddy/ .zcode/ .deepcode/  # 桌面端自动发现镜像技能目录
├── 00-protocol/                    # 排版规范、禁用清单、中文改稿对照表与 harness_quickstart.md
├── 01-vocabularies/                # CSS 底座、双主题（mono-grid / stone-editorial）与年度潘通色配置
├── 02-primitives/                  # 三类文档起手模板与结构模块
├── 02-data-viz/                    # 独立数据可视化分支（选型指南、动态 SVG 图表引擎、数据示例页）
├── 03-workbench/                   # 审阅脚本（review-overlay.js）及跨平台 CLI（.ps1 / .py / .mjs）
├── 04-specimens/                   # 排版示例页与样本库
├── 05-labs/                        # 特殊版式实验区
├── vendor/                         # 本地托管字体与工具库
└── projects/                       # 脱敏工程示例档案
```
