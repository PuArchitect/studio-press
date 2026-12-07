# AGENTS.md — Studio Press 单一真相源入口协议

本仓库是 **Studio Press** 的核心资产库与唯一真相源（Single Source of Truth）。无论当前运行环境是 **Codex**、**Antigravity** 还是其他 Coding Agent，处理任何排版、HTML 页面、演示文稿、打印报告或数据可视化任务时，必须严格遵守本文件。

---

## 1. 强制启动读取顺序

开始任何交付物设计或修改前，必须先读取：
1. [00-protocol/constitution.md](00-protocol/constitution.md) — 不可妥协的底层排版与表达规范（原型、字阶、字重、直角、色彩、图表与边界标注）。
2. [00-protocol/anti-patterns.md](00-protocol/anti-patterns.md) — 禁用清单（`AP-01`–`AP-19`）。
3. [00-protocol/natural_edit_map.md](00-protocol/natural_edit_map.md) — 日常中文改稿对照表（供普通同事与各 AI 工具协同修改）。

---

## 2. 跨平台零锁定铁律

- **禁止平台特权语法**：在共享协议、Skill（`.agents/skills/`）及工作流脚本说明中，只写标准终端命令与通用文件操作，**严禁写死**任何单一 IDE/Agent 的独占命令或私有工具名。
- **审阅界面独立于编辑器**：结构草稿、可编辑大纲（思维导图/树状大纲）与对话改稿面板全部由页面注入的 [03-workbench/review-overlay.js](03-workbench/review-overlay.js) 承载，不依赖任何 IDE 侧边栏私有功能。
- **零构建与 `file://` 兼容性**：前端输出严格坚持原生 HTML5 + CSS `@layer` + 内联 SVG + 经典 IIFE JS / 零依赖运行，确保双击 `file://` 即可打开，无 CORS 死锁。

---

## 3. 同源三原型（`data-archetype`）

构建任何新项目前，必须在 `<html>` 显式声明单一主画布原型，**严禁在 16:9 演示密度与 A4 分页高密度之间强行混用**：
- `data-archetype="deck"`：16:9 横屏交互汇报（强叙事、一页一结论、低文字密度，配章节顶栏与底栏工具条）→ 导出 16:9 演示 PDF + 交互 HTML。
- `data-archetype="report"`：交互阅读页 / 技术与研究长报告（多栏结构、高信息密度、数据与合规矩阵）→ 导出 A4 印刷级 PDF + 交互 HTML。
- `data-archetype="brief"`：轻量商务文书（工作联系函、策规服务书、会议纪要、请款函、CV）→ 导出简洁 A4 单/多页 PDF + 离线浏览 HTML。

---

## 4. A / B 双轨与分级双速工作流闸门

### 轨道选择
- **A 路线（稳态主力）**：从 `01-vocabularies/` 选用 **`mono-grid`**（冷峻工业网格）或 **`stone-editorial`**（温润建筑编辑），并从 `02-primitives/` 以**所有权拷贝**方式复制原语源码进项目（保留 `data-primitive="name@ver"`）。
- **B 路线（灵光乍现）**：需要破格实验新视觉隐喻时，必须隔离在 `05-labs/` 下进行；仅当通过真实项目交付考验后，才允许重构毕业合入 A 路线。

### 分级双速核对流程
- **汇报与长报告（`deck` / `report`）—— 五步核对**：
  1. **需求与结构确认**：明确读者、`data-archetype`、视觉基调及各页逻辑大纲。
  2. **大纲与结构草稿**：首轮**严禁直接输出精致成品**。先输出去装饰的 `data-view="wireframe"` / `data-view="storyboard"` 草稿，在「大纲与分页」里展示逻辑树并用三色标签标出待核对问题：
     - `data-flag="assumption"`（**红**：未证实的前提或估算）
     - `data-flag="gap"`（**橙**：缺少一手资料或待补论据）
     - `data-flag="density"`（**紫**：单页内容过载或图不对文）
  3. **结构调整与批注确认**：用户在浏览器中调整大纲顺序/增删页、用「对话调整」或点选批注提出修改；结构确定且假设项核实消除后，才进入视觉装配。
  4. **视觉装配、自检与双件套交付**：套入对应视觉样式、通过 `studio-press.ps1` 检查后，输出干净交付物。
  5. **项目总结沉淀**：每次项目结束后，将改稿经验转化为至少一项仓库改进（补充 `anti-patterns.md` 禁用项 / 扩充 `02-primitives/` 或 `02-data-viz/` 模板 / 归档示例）。
- **轻量文书（`brief`）—— 快车道**：
  - 允许单轮直出清晰排版初稿，并在存疑处挂上内联 `data-flag` 标记；核实消除后直接导出。

---

## 5. 默认交付与外部同步约定

- **默认交付双件套**：每个项目默认同时准备 `interactive.html`（离线自包含单文件，`<2MB`，零外链）与 `reading.pdf`（同源印刷/手机速览版）。
- **导出拦截与紧急强行导出**：正常流程下，若文档中仍残留未核实的 `data-flag="assumption"`，或静态检查报错，打包脚本会拦截对外导出。遇到急着汇报、实在没时间处理的情况，提供两条**紧急强行导出**通道（同时在输出目录留存 `FORCE_EXPORT_WARNINGS.txt` 记录跳过的问题，方便会后补齐）：
  - **终端命令**：在 `pack` 或 `build` 后加 `-ForceExport` 参数（如 `studio-press.ps1 -Command build -Input ... -ForceExport`）；
  - **网页端**：在底栏点击 **「紧急导出」**，勾选确认已知风险后，即可直接打印紧急 PDF 或复制带 `-ForceExport` 的打包命令。
- **外部开发项目同步（如 `lightingdesign dev`）**：采用「**单源导出 + 所有权拷贝**」模式。由 Studio Press 导出精简同步包（预拼接 CSS + Python `studio-press.mplstyle`）拷贝进外部项目独立运行，不跨进程耦合；常规统计图由 `02-data-viz/` 承担，外部科学伪彩图由 Python 去掉多余标题与框线后，交由 HTML 统一配图号、色标说明与图注。
