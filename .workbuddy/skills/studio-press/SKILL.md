---
name: studio-press
description: Author, review, and export zero-build HTML/SVG deliverables under Studio Press rules. Triggers on 汇报/PPT/deck, 技术与研究报告/report, 商务联系函与纪要/brief, 动态数据可视化图表/SVG data-viz, and 离线HTML与矢量PDF导出. Compatible with DeepSeek Desktop, WorkBuddy, ZCode Desktop, ChatGPT Desktop, Codex, and Antigravity.
---

# Studio Press 操作技能（Skill）

使用本技能时，必须先读取根目录的 [AGENTS.md](../../../AGENTS.md)、[00-protocol/constitution.md](../../../00-protocol/constitution.md)、[00-protocol/anti-patterns.md](../../../00-protocol/anti-patterns.md)、[00-protocol/natural_edit_map.md](../../../00-protocol/natural_edit_map.md) 与 [02-data-viz/chart_selection_guide.md](../../../02-data-viz/chart_selection_guide.md)。

## 1. 启动新作品的决策顺序

收到素材（笔记、数据表、项目目录或初稿）后，按以下顺序定调：

1. **定原型（`data-archetype`）**：
   - 汇报 / PPT / 阶段提案 → `deck`（16:9 横屏低密度，一页一结论，配章节顶栏与底栏工具条）
   - 技术与研究长报告 / 仿真总册 → `report`（交互长阅读 + A4 竖版分页，高密度数据与边界说明）
   - 商务联系函 / 服务书 / 会议纪要 / 请款函 / CV → `brief`（轻量 A4 文书快车道，单轮可出初稿）
2. **定视觉默认态（`data-vocab` / `data-accent` / `data-radius`）**：
   - **默认首选**：`mono-grid`（纯无衬线 + 等宽数字 + 1px 细线网格）+ **纯黑白灰（`data-accent="mono"`）** + **全 `0px` 直角（`data-radius="sharp"`）**。
   - **可选单一主题色**：需重点提亮时开启 `data-accent="surgical"`，从 [pantone_yearly.json](../../../01-vocabularies/pantone_yearly.json) 选用 4 个基础色（`#FFFF00`、`#01FF01`、`#EB4433`、`#0530AD`）、2027 年度潘通水光青 `Aqua Splash`（`#85CED1`）或自选色注入 `--accent-custom`。
   - 策规研究 / 城市更新 / 建筑概念 → 可切换 `stone-editorial`（暖石灰 `#EAE8E3` + 编号章头 + 局部思源宋体 `400` 点题）。
   - 破格实验 → 放进 `05-labs/<experiment>/`，不得改动 `01-vocabularies/`。
3. **分阶段核对与审阅面板**：
   - `deck` / `report`：**首轮严禁直接生成成品**。先在 `projects/<project-slug>/index.html` 输出挂有 `../../03-workbench/review-overlay.js`、初始 `data-view="wireframe"` 的结构草稿，默认用「大纲与分页」中的 **横向思维导图**（可切列表大纲）核对页序，并用三色标记标出 `data-flag="assumption"`（红）、`gap`（橙）、`density`（紫）。
   - `brief`：可直接按对应样式输出初稿，未确认数据必须挂上 `data-flag`。

## 2. 排版、图表与写作规则（快速自查）

- **字体与字重**：无衬线主栈 `"Noto Sans", "Noto Sans SC", ...`；仅 `stone-editorial` 重点标题/引文/章号可用 `"Noto Serif SC"`（`400`）。全站字重上限 `500`：`300` 仅用于 `>=24px` 大标题或大数字，`400` 正文，`500` 表头与小标签，**严禁 `700+`**。最小可读字号 `13px`，正文 `16px`。
- **直角与状态标记**：容器、按钮、图框一律 `0px` 直角；状态标记（达标 / 待复核 / 未达标）已锁定 **`6px` 实心圆点 + 纯文字（`data-status-style="dot"`）**，禁用半透明底框或描边盒子。
- **表格与指标**：表格只保留横线（`0` 竖线），数字列 `.num` 右对齐；核心指标用无框细线带（`sp-kpi-band`），有目标区间时附带区间标尺。
- **动态 SVG 数据图表**：常规统计图使用 [02-data-viz/](../../../02-data-viz/chart_selection_guide.md) 模板与 **4 套独立数据色板**（`focus`、`categorical`、`pantone2027`、`theme`），做到图内图外不重复写标题；屏幕浏览时支持平滑「生长」动画与重播，打印或导出 PDF 时自动静止定格在最终数值，并完整保留已选配色。
- **平实中文写作**：遵守 `00-protocol/constitution.md` 第五节与 `AP-18`，用日常具体的中文写清对象、做法、理由和成立条件，禁用“赋能、抓手、底盘、闭环、转译、不是X而是Y”等套话。

## 3. 质检、双件套打包与紧急导出

- **Windows（PowerShell 5.1，零额外依赖）**：
  - 检查：`powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench/studio-press.ps1 -Command qa -Input projects/<slug>/index.html`
  - 打包与导出：`powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench/studio-press.ps1 -Command build -Input projects/<slug>/index.html -OutDir projects/<slug>/dist`
- **macOS / Linux（Python 3.8+ 标准库，零 pip 依赖）**：
  - 检查：`python3 03-workbench/studio-press.py qa --input projects/<slug>/index.html`
  - 打包与导出：`python3 03-workbench/studio-press.py build --input projects/<slug>/index.html --out-dir projects/<slug>/dist`
- **默认输出**：`interactive.html`（离线自包含单文件，`<2MB`，双击 `file://` 可开）+ `reading.pdf`（矢量 PDF）。
- **紧急强行导出**：正常情况残留未核实 `assumption` 会拦截打包导出；急着汇报时，可在网页底栏点 **「紧急导出」**，或在终端加 `-ForceExport`（Windows）/ `--force-export`（macOS/Linux），工具会强行输出并在输出目录生成 `FORCE_EXPORT_WARNINGS.txt` 留痕。

## 4. 项目结束后沉淀

根据改稿批注至少做一项更新：补充 `00-protocol/anti-patterns.md` 禁用项，扩充 `02-primitives/` 或 `02-data-viz/` 模板，或将脱敏样本切片归档到 `04-specimens/`。
