# projects — 真实交付项目档案

每个真实项目在此拥有独立子目录（例如 `projects/2026-12-lighting-room4/`），完整归档：

- `brief.md`：原始简报、目标受众、选定原型（`deck` / `report` / `brief`）与视觉语汇（`mono-grid` / `stone-editorial`）。
- `index.html`：上游唯一母版源码（开发态挂载 `review-overlay.js`，交付前清除审片态）。
- `annotations.json`：网页底栏审阅工具导出的结构化修改单与待确认项处理记录。
- `dist/`（已 gitignore）：默认**交付双件套**：
  - `interactive.html`（离线单文件，`<2MB`，零外部请求、无未核实假设标记）
  - `reading.pdf`（同源 Paged.js + 无头浏览器导出的手机/打印速览版）
- `retrospective.md`：项目复盘及对应的仓库改进提交记录（新禁令 / 新原语 / 新切片）。
