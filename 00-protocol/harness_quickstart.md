# 同事快速上手指南（各大 AI 桌面端通用）

> 仓库地址：`https://github.com/PuArchitect/studio-press`
> 不需要懂代码、不用装复杂环境。只要把本仓库下载到本地，或用你常用的 AI 桌面端打开文件夹，就能直接做排版、画数据图、在浏览器里改大纲并导出离线网页和矢量 PDF。

---

## 1. 一次粘贴就能开干的两行提示词

打开任意 AI 工具后，直接把下面两行话复制发给它（按需要改一下括号里的内容）：

```text
请先按仓库根目录的 AGENTS.md 和 .agents/skills/studio-press/SKILL.md 规范执行，
我要做一份【汇报PPT(deck) / 研究报告(report) / 联系函(brief)】，先给我出结构草稿，资料如下：【贴入你的文字或表格】。
```

---

## 2. 四款常用桌面 AI 工具怎么用

### A. DeepSeek Desktop（本地工作区 / Harness）
- **怎么打开**：在 DeepSeek Desktop 中选择本仓库作为工作目录。
- **怎么生效**：它会自动识别本仓库的 `AGENTS.md`、`CLAUDE.md`，以及 `.agents/skills/` 和 `.deepcode/skills/` 里的 Studio Press 技能说明，不需要手动配置。

### B. WorkBuddy
- **怎么打开**：在 WorkBuddy 里打开本仓库根目录文件夹。
- **怎么生效**：仓库内已经放好了 `.workbuddy/skills/`、`.codebuddy/skills/`、`.agents/skills/` 和 `CLAUDE.md` / `AGENTS.md`，WorkBuddy 会直接按 Studio Press 规范出稿和改稿。

### C. ZCode Desktop
- **怎么打开**：在 ZCode Desktop 中打开本仓库目录。
- **怎么生效**：程序会自动加载 `.zcode/skills/`、`.agents/skills/` 以及根目录 `CLAUDE.md` / `AGENTS.md`，直接发上面的两行提示词就能开始。

### D. ChatGPT Desktop（支持两种用法）
- **用法一：本地文件夹 / Work / Codex 模式**（推荐）
  直接把本仓库设为当前工作文件夹，ChatGPT Desktop 会自动读取根目录 `AGENTS.md` 和 `.agents/skills/studio-press/SKILL.md`，在本地直接帮你生成和修改项目文件。
- **用法二：普通聊天上传文件模式**（未挂载本地文件夹时）
  如果当前聊天窗口没有绑定本地文件夹，把仓库里这 4 个文件拖进对话框作为参考附件，再发上面的提示词即可：
  1. `AGENTS.md`
  2. `00-protocol/constitution.md`
  3. `00-protocol/anti-patterns.md`
  4. `.agents/skills/studio-press/SKILL.md`
  *(如果要画统计图，顺手把 `02-data-viz/chart_selection_guide.md` 也一起拖进去。)*

---

## 3. 拿到草稿后怎么在浏览器里自己改

AI 输出草稿后，双击打开 `projects/<项目名>/index.html`，页面底部会有一排中文工具条：

1. **「大纲与分页」**：默认用 **横向思维导图** 展示全部页面（也可以切回「列表大纲」），能直接拖动调顺序、改标题、加页删页，改完点「复制新大纲给 AI」。
2. **「对话调整」**：像平时说话一样输入要求，比如“字大一点”“加个今年的水光青主题色”“恢复纯黑白”，字号、字距、主题色能当场生效；需要改文字或换图表时，点「复制给 AI 工具」贴回对话框就行。
3. **待核对三色标记**：红色（`assumption`，未证实估算）、橙色（`gap`，缺材料）、紫色（`density`，单页太满）。确认核实并消除红色标记后，就可以正式打包导出。

---

## 4. 一键质检与导出双件套（HTML + PDF）

在仓库根目录打开终端运行下面任意一条命令，就能同时生成离线单文件 `interactive.html`（双击即开，不依赖外网）和 `reading.pdf`：

### Windows（系统自带 PowerShell，无需装 Python/Node）
- **日常质检**：
  `powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command qa -Input projects\你的项目\index.html`
- **正常打包导出**：
  `powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command build -Input projects\你的项目\index.html -OutDir projects\你的项目\dist`
- **新建空白项目**：
  `powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command new -Name 2026-demo -Archetype deck`

### macOS / Linux（系统自带 Python 3，零额外安装包）
- **日常质检**：
  `python3 03-workbench/studio-press.py qa --input projects/你的项目/index.html`
- **正常打包导出**：
  `python3 03-workbench/studio-press.py build --input projects/你的项目/index.html --out-dir projects/你的项目/dist`
- **新建空白项目**：
  `python3 03-workbench/studio-press.py new --name 2026-demo --archetype deck`

---

## 5. 急着汇报来不及核对时：紧急强行导出

正常情况下，如果页面里还留着红色未核实项，打包工具会拦住不让导出。如果临时赶着开会汇报，有两条应急通道可用：

1. **网页端直接打印**：在浏览器底栏点击 **「紧急导出」**，勾选已知风险后即可直接打印 PDF，或一键复制带强行导出参数的命令。
2. **终端强行打包**：在原 `build` 命令末尾加上强行导出参数（工具仍会正常输出 HTML 和 PDF，并额外在输出目录留下一份 `FORCE_EXPORT_WARNINGS.txt` 记录跳过的问题，方便会后补查）：
   - **Windows**：`powershell -NoProfile -ExecutionPolicy Bypass -File 03-workbench\studio-press.ps1 -Command build -Input projects\你的项目\index.html -OutDir projects\你的项目\dist -ForceExport`
   - **macOS / Linux**：`python3 03-workbench/studio-press.py build --input projects/你的项目/index.html --out-dir projects/你的项目/dist --force-export`
