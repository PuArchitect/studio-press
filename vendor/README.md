# vendor — 本地字体与零依赖资产托管

为保证离线单文件 HTML 永不断链（不依赖随时可能失效或内网不可达的外部 CDN），所有核心字体原件与第三方轻量库均计划托管于此目录。

## 当前字体策略（Phase 1）

- 系统已验证在 Windows 本机安装有 `NotoSansSC-VF.ttf` 与 `NotoSerifSC-VF.ttf`（位于 `C:\Windows\Fonts\`）。
- Phase 1 通过本地系统字体栈优先加载（`"Noto Sans", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif` 与 `"Noto Serif SC", "Source Han Serif SC", serif`），保证零构建、双击 `file://` 即开即看。

## Phase 2 离线封装计划

- 放入开源可嵌入的 `Noto Sans SC` / `Noto Serif SC` / `Noto Sans Mono` 字体原件，配合 `pack-single.mjs` 对每份交付文档执行**动态按字裁切（Font Subsetting）**生成 WOFF2 子集并 Base64 内联，将单文件整包体积压在 `<2MB`。
- 托管轻量离线库：`paged.polyfill.js`（印刷级分页 PDF）、`d3` / `@observablehq/plot` 本地构建包。
