# Studio Press 确定性工作台（03-workbench）

本目录提供 Studio Press 的**跨平台、零锁定确定性审校与双件套构建工具链**，覆盖静态反模式体检、三色待核实标记拦截与紧急导出、单文件离线打包（`interactive.html`）与矢量 PDF 导出（`reading.pdf`）。

---

## 一、工具清单

| 文件 | 运行环境 | 职责说明 |
| :--- | :--- | :--- |
| `review-overlay.js` | 浏览器（`file://` 离线） | 审阅与修改工具浮层：成品预览 / 结构草稿 / 大纲与分页切换、点选批注、对话改稿与紧急导出 |
| `studio-press.ps1` | **Windows PowerShell 5.1（零依赖，开箱即用）** | 无需 Node/Python，直接执行 `qa` / `pack` / `pdf` / `build` / `sync-dist` / `new` |
| `studio-press.py` | **macOS / Linux / Windows Python 3.8+（零依赖，纯标准库）** | 零 pip 依赖跨平台等价 CLI，支持 `qa` / `pack` / `pdf` / `build` / `sync-dist` / `new` |
| `visual-qa.mjs` | Node.js ≥ 18 + Playwright | 真实浏览器几何与渲染体检（SVG 文本碰撞、溢出、计算字重/圆角/字号、外链拦截） |
| `pack-single.mjs` | Node.js ≥ 18（可选 `subset-font`） | 跨平台离线单文件打包器（含 `vendor/fonts` WOFF2 字体按字裁切钩子、`--build` 与 `--force-export`） |
| `export-print.mjs` | Node.js ≥ 18 + Playwright（可选 Paged.js） | 自动识别 `data-archetype`：输出 A4 报告/文书 PDF 或 16:9 演示 PDF |

---

## 二、Windows 零依赖 CLI：`studio-press.ps1`（立即可用）

Windows 本机无需安装 Node.js 或 Python，直接调用自带 PowerShell 5.1 与本地 Chrome / Edge 即可运行。若系统执行策略为 `Restricted`，统一加 `-ExecutionPolicy Bypass` 运行：

### 1. 静态反模式与待确认体检（`qa`）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command qa -Input 04-specimens\living-specimen.html
```

检查项（任一硬违规即返回非零退出码）：
- **`AP-01`**：禁止 `font-weight >= 700` / `bold` / `bolder`
- **`AP-02`**：禁止非 `0px` 圆角（仅数据图纯圆点 `50%` 例外）
- **`AP-12`**：未消除的 `data-flag="assumption"` 拦截发布；`dist` 交付物中禁止残留 `review-overlay.js`、`.sp-demo-bar` 或 `localhost`
- **`AP-13`**：禁止外部 `http://` / `https://` CDN 样式、脚本、图片与字体请求
- **`AP-17`**：正文与内联样式禁止 `< 13px` 字号
- 同时统计三色标记数量：`assumption`（红）/ `gap`（橙）/ `density`（紫）

### 2. 离线单文件打包（`pack`）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command pack -Input projects\2026-12-lighting-room4-bloodtest\index.html -Out projects\2026-12-lighting-room4-bloodtest\dist\interactive.html
```

执行动作：
1. **待核实拦截与紧急导出**：存在任意 `data-flag="assumption"` 时默认阻断报错（仅测试草稿可加 `-AllowFlags` 放行；急着上会汇报时可加 `-ForceExport` 强制跳过拦截并生成 `FORCE_EXPORT_WARNINGS.txt`）。
2. **清理开发期临时组件**：自动剥离 `review-overlay.js`、`.sp-demo-bar`，并将 `data-view` 锁定为 `final`。
3. **全资产内联**：自动内联所有本地 `<link rel="stylesheet">`、`<script src>`、`<img>` 及 CSS 本地 `@import` / `url(...)`，输出双击 `file://` 可直接打开的零外链单文件 HTML。
4. **体积安检**：自动核验输出文件严格 `< 2MB`（可通过 `-MaxSizeMB` 调整；`-ForceExport` 下超限时改为告警放行）。

### 3. 矢量 PDF 导出（`pdf`）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command pdf -Input projects\2026-12-lighting-room4-bloodtest\dist\interactive.html -Out projects\2026-12-lighting-room4-bloodtest\dist\reading.pdf
```

自动探测本机 Chrome（`C:\Program Files\Google\Chrome\Application\chrome.exe`）或 Edge（`msedge.exe`），使用 `--headless=new --print-to-pdf --no-pdf-header-footer` 输出矢量 PDF，并通过 `$env:TEMP` 无空格临时路径中转拷贝，彻底规避路径含空格导致的静默失败。

### 4. 一键双件套构建（`build`）与紧急强行导出（`-ForceExport`）

按顺序执行 `源码 QA → 打包 interactive.html → 交付态 dist QA → 导出 reading.pdf`：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command build -Input projects\2026-12-lighting-room4-bloodtest\index.html -OutDir projects\2026-12-lighting-room4-bloodtest\dist
```

若急着汇报来不及清完待核实项或处理静态检查报错，追加 `-ForceExport`（同时在输出目录生成 `FORCE_EXPORT_WARNINGS.txt` 留存跳过项，并在 HTML 根节点标注 `data-export-mode="force-emergency"`）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command build -Input projects\2026-12-lighting-room4-bloodtest\index.html -OutDir projects\2026-12-lighting-room4-bloodtest\dist -ForceExport
```

### 5. 同步单文件 CSS 包与 Skill 镜像（`sync-dist`）

每次更新 `01-vocabularies/_base.css`、主题样式或 `.agents/skills/studio-press/SKILL.md` 后，一键重新生成 `01-vocabularies/dist/*.bundle.css` 并同步镜像到 `.workbuddy/`、`.codebuddy/`、`.zcode/`、`.deepcode/`：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command sync-dist
```

### 6. 快速新建项目骨架（`new`）

从 `02-primitives/layouts/` 复制对应原型起手模板至 `projects/<Name>/`（`deck` / `report` 自动以 `data-view="wireframe"` 起步落实 5 步闸门，`brief` 走快车道）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command new -Name 2026-12-my-report -Archetype report -Vocab mono-grid
```

---

## 三、macOS / Linux 零依赖 Python 3 CLI：`studio-press.py`

在 macOS / Linux（或已安装 Python 3.8+ 的 Windows）环境中，无需 `pip install` 任何第三方包，直接通过系统自带 `python3` 运行与 `studio-press.ps1` 完全对等的 6 个命令：

```bash
# 1. 静态反模式体检（支持位置参数或 --input）
python3 03-workbench/studio-press.py qa 04-specimens/living-specimen.html
python3 03-workbench/studio-press.py qa --input projects/demo/dist/interactive.html --dist

# 2. 离线单文件打包（支持 --allow-flags 与紧急 --force-export / --force）
python3 03-workbench/studio-press.py pack --input projects/demo/index.html --out projects/demo/dist/interactive.html
python3 03-workbench/studio-press.py pack --input projects/demo/index.html --force-export

# 3. 矢量 PDF 导出（自动探测 macOS/Linux/Windows 本机 Chrome / Edge / Chromium）
python3 03-workbench/studio-press.py pdf --input projects/demo/dist/interactive.html --out projects/demo/dist/reading.pdf

# 4. 完整双件套构建流水线（支持紧急 --force-export）
python3 03-workbench/studio-press.py build --input projects/demo/index.html --out-dir projects/demo/dist
python3 03-workbench/studio-press.py build --input projects/demo/index.html --force-export

# 5. 同步单文件 CSS 包与 Skill 镜像
python3 03-workbench/studio-press.py sync-dist

# 6. 新建项目骨架
python3 03-workbench/studio-press.py new --name 2026-12-my-report --archetype report --vocab mono-grid
```

---

## 四、跨平台 Node.js 工具链（Codex / macOS / Linux / CI）

在具备 Node.js ≥ 18 的环境中，可直接通过仓库根目录 `package.json` 脚本调用：

```bash
# 安装可选 Playwright 浏览器与字体子集化依赖
npm install
npx playwright install chromium

# 1. Playwright 真实 DOM 几何与工艺体检（SVG 文本防重叠 + 溢出 + 计算样式）
npm run qa -- 04-specimens/living-specimen.html
node 03-workbench/visual-qa.mjs projects/demo/dist/interactive.html --dist --viewport=1440x900

# 2. 离线单文件打包（可选开启 vendor/fonts WOFF2 按字裁切，支持 --force-export）
npm run pack -- projects/demo/index.html --out projects/demo/dist/interactive.html
node 03-workbench/pack-single.mjs projects/demo/index.html --out projects/demo/dist/interactive.html --subset-fonts

# 3. 矢量 PDF 导出（自动识别 A4 report/brief 或 16:9 deck；支持可选 Paged.js）
npm run pdf -- projects/demo/dist/interactive.html --out projects/demo/dist/reading.pdf
node 03-workbench/export-print.mjs projects/demo/dist/interactive.html --out projects/demo/dist/reading.pdf --pagedjs

# 4. 完整双件套构建流水线（支持 --force-export 跳过报错并写出 FORCE_EXPORT_WARNINGS.txt）
npm run build -- projects/demo/index.html --out-dir projects/demo/dist
node 03-workbench/pack-single.mjs projects/demo/index.html --build --out-dir projects/demo/dist --force-export
```

---

## 五、常见问题

- **为什么对 `living-specimen.html` 执行 `qa` 或 `pack` 会被拦截？**
  `04-specimens/living-specimen.html` 刻意保留了 1 处 `data-flag="assumption"` 用于演示发布待核实拦截与紧急导出。这是预期行为；如需演练打包流程，可追加 `-AllowFlags`（PS）/ `--allow-flags`（Python/Node），或使用 `-ForceExport` / `--force-export` 体验紧急强行导出（会在输出目录旁生成 `FORCE_EXPORT_WARNINGS.txt`）。
- **如何启用离线中文字体子集化？**
  将开源字体原件（如 `NotoSansSC-VF.ttf` / `NotoSerifSC-VF.ttf` / `NotoSansMono-VF.ttf`）放入仓库 `vendor/fonts/`，安装 `subset-font` 后在 `pack-single.mjs` 传入 `--subset-fonts`，系统将自动按页面实际出现的字符裁切为 WOFF2 并 Base64 内联，通常可将单文件整包压在 `< 2MB`。
- **如何启用 Paged.js 印刷级 A4 自动分页？**
  将离线 `paged.polyfill.js` 放入 `vendor/` 目录，在 `export-print.mjs` 传入 `--pagedjs` 即可在本地离线触发 Paged.js 分页渲染。
