# 02-primitives — A 路线精品组件原语与原型启动器库

本目录采用 **所有权拷贝（Ownership-Copy）机制**，而非黑盒依赖引用。所有模板与组件均严格锁定 Studio Press 底层工艺宪法：

- **默认视觉语汇**：`mono-grid` 纯黑白灰（`data-vocab="mono-grid"`，`data-accent="mono"`）；按需切换 `stone-editorial` 或注入单一主题色（`data-accent="surgical"` + `--accent-custom`）。
- **几何锁定**：全站 `0px` 锐角（`data-radius="sharp"`），零卡片阴影，仅纯 SVG 数据圆点允许圆形。
- **排印纪律**：`Noto Sans / Noto Sans SC`，三档字重上限（`300` 仅限 `>=24px` 大标题/KPI，`400` 正文，`500` 表头/眉标，严禁 `700+`），可读字号底线 `13px`，正文 `16px`（行高 `1.68`），WCAG AA 次级灰阶（`#595959` / `#5e5d5b`）。
- **离线自洽**：零外部 CDN 依赖，经典 `<script>` IIFE，支持双击 `file://` 直接预览。

---

## 目录索引

### 一、同源三原型启动器（`layouts/`）

| 文件 | 原型 (`data-archetype`) | 核心能力与适用场景 |
| :--- | :--- | :--- |
| [layouts/deck-starter.html](layouts/deck-starter.html) | `deck`（16:9 交互汇报） | 章节顶栏、4 帧典型示范页（封面 / 双栏图解 / VUILD KPI 对比 / 认知决策页）、底栏演示快捷键（`←`/`→` 翻页、`T` 目录、`N` 讲述稿、`S` 依据、`F` 全屏、`P` 打印 16:9 PDF、实时计时器），内置 `review-overlay.js` 结构草稿与大纲与分页兼容。 |
| [layouts/report-starter.html](layouts/report-starter.html) | `report`（交互阅读 + A4 报告） | 双层目录顶栏、吸顶 VUILD 编号章头、无框细线 KPI 带、双轨横线校核表、认知判断与解释边界双栏、证据溯源页脚，以及干净的 `@media print` A4 竖版分页规则。 |
| [layouts/brief-starter.html](layouts/brief-starter.html) | `brief`（快车道 A4 商务文书） | 面向工作联系函、会议纪要与服务书：抬头元数据网格、编号行动清单（含 1 处橙色内联 `gap` 缺口示范标）、待确认口径表、双栏签字回执与非实施免责声明页脚。 |

### 二、数据图表与图解原语（`charts/`）

| 文件 | 原语标识 (`data-primitive`) | 说明 |
| :--- | :--- | :--- |
| [charts/kpi-range-band.html](charts/kpi-range-band.html) | `kpi-range-band@1.0` | VUILD 无框细线 KPI 带 + 内联 SVG 目标区间标尺（Bullet Range Gauge），含四栏/两栏实时预览、场景切换演示与可一键复制的源码片段。 |
| [charts/dimming-matrix.html](charts/dimming-matrix.html) | `dimming-matrix@1.0` | 场景 × 回路视觉调光条形矩阵（纯 HTML 表格 + 内联 SVG 水平条尺），替代晦涩文本串，支持行高亮与单格源码拷贝。 |
| [charts/staging-diagram.svg](charts/staging-diagram.svg) | `staging-diagram@1.0` | 可独立预览亦可内联嵌入的建筑标高/分期建设向量模板，内置 CSS 自定义属性回退值，自动继承当前语汇色板与字体栈。 |

### 三、Phase 1 内置基础原语（位于 `01-vocabularies/_base.css`）

- `topbar-2tier@1.0`：Slanted 式双层黑白顶栏
- `section-head-numbered@1.0`：VUILD 式编号细线章头
- `kpi-range-band@1.0`：VUILD 无框细线 KPI 带 + 目标区间标尺
- `table-horizontal@1.0`：极简纯横线表格（去竖线、小数点/等宽对齐）
- `epistemic-split@1.0`：判断 vs 解释边界双栏 + 证据溯源脚标
- `modular-grid-1px@1.0`：1px 精密网格与角标索引
- `deck-stage-shell@1.0`：16:9 演示帧与底栏交互控制壳

---

## 如何拷贝进新项目（`projects/`）

1. **创建项目目录**：在 `projects/YYYY-MM-<slug>/` 下建立 `brief.md` 与 `index.html`。
2. **拷贝原型启动器**：按目标介质从 `02-primitives/layouts/` 复制对应的 `deck-starter.html`、`report-starter.html` 或 `brief-starter.html` 为 `projects/YYYY-MM-<slug>/index.html`（确保相对路径 `../../01-vocabularies/` 与 `../../03-workbench/review-overlay.js` 保持正确）。
3. **按需拼装图表原语**：从 `02-primitives/charts/` 复制所需 HTML / SVG 源码片段进项目页面，并**保留根节点版本标记**（如 `data-primitive="dimming-matrix@1.0"`），方便后续复盘溯源与局部微调而不受上游升级影响。
4. **审阅与参数预览**：双击打开 `index.html` 即可在浏览器中使用网页底栏审阅工具切换 `最终排版 / 结构草稿 / 大纲与分页`；也支持通过 URL 参数即时预览语汇与单一主题色，例如：
   - `?vocab=stone-editorial`
   - `?vocab=mono-grid&accent=surgical&accentColor=0057b8`
   - `?view=wireframe`
5. **反哺回写**：在真实项目中打磨出更克制、信息密度更优的新原语或升级版时，复盘后重构回写本目录并递增版本号（如 `@1.0` → `@1.1`）。
