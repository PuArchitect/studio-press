# Studio Press 外部同步包（Single-Source Sync Pack）

本目录是 **Studio Press** 向外部工程仓库（如 `lightingdesign dev` 或其他 Python / HTML 自动化报告管线）提供的单源精简同步包。遵循「**单源导出 + 所有权拷贝（Ownership Copy）**」契约：外部仓库直接拷贝本目录文件即可离线独立运行，**不产生跨仓库、跨进程或外部 CDN 耦合**。

---

## 1. 同步包文件清单

| 文件 | 用途 | 核心工艺约束 |
| :--- | :--- | :--- |
| [`mono-grid.bundle.css`](./mono-grid.bundle.css) | 预拼接单文件 CSS（`_base.css` + `mono-grid/theme.css`） | 完整保留 7 级 `@layer` 级联秩序、零 `@import`、`file://` 直开、全 `0px` 锐角、`300/400/500` 字重上限、`13px` 最小字号、WCAG AA 灰阶（`#595959`） |
| [`stone-editorial.bundle.css`](./stone-editorial.bundle.css) | 预拼接单文件 CSS（`_base.css` + `stone-editorial/theme.css`） | 暖石灰 `#eae8e3` + 炭墨 `#232221` + 局部思源宋体 `400` 点题，其余底层宪法约束同上 |
| [`studio-press.mplstyle`](./studio-press.mplstyle) | Python Matplotlib 生产级绘图样式表 | 匹配 `mono-grid` 白底黑墨、去顶/右外框、`0.8pt` 细线轴、`#e2e2e2` 横向淡网格、黑白灰优先五色循环、中文字体栈与负号修正、`200 DPI` 紧致裁切 |

---

## 2. 外部项目接入步骤（以 `lightingdesign dev` 为例）

### 第一步：所有权拷贝同步包

将本目录的两个资产文件复制到外部项目的静态资源或模板目录中（例如 `templates/studio-press/`）：

```powershell
Copy-Item "01-vocabularies\dist\mono-grid.bundle.css" "<external-repo>\templates\studio-press\"
Copy-Item "01-vocabularies\dist\studio-press.mplstyle" "<external-repo>\templates\studio-press\"
```

### 第二步：HTML 模板挂载 `mono-grid.bundle.css`

在外部 HTML 报告母版的 `<html>` 标签显式声明原型与锁定默认态，并引入单文件 CSS（支持直接内联 `<style>` 以实现单文件 `<2MB` 离线交付）：

```html
<!DOCTYPE html>
<html lang="zh-CN" data-archetype="report" data-vocab="mono-grid" data-accent="mono" data-radius="sharp" data-view="final">
<head>
  <meta charset="utf-8" />
  <link rel="stylesheet" href="./studio-press/mono-grid.bundle.css" />
</head>
```

> 若特定项目需要启用单一主题色，仅需将 `data-accent` 改为 `"surgical"` 并在 `:root` 注入单一色值（如 `--accent-custom: #0057b8;`），不得在正文中泛滥使用。

### 第三步：Python Matplotlib 剥离冗余标题与外框（落实 `AP-07`）

在 Python 绘图管线（常规统计图、照度曲线或 Radiance 伪彩场输出）开头加载 `studio-press.mplstyle`，并严格遵守**「Python 只画纯数据场，HTML 管图号与图注」**铁律：

```python
import matplotlib.pyplot as plt

plt.style.use("templates/studio-press/studio-press.mplstyle")

fig, ax = plt.subplots(figsize=(6.4, 3.6))
ax.plot(x_values, y_values)

# 严禁在图内重复写大标题（反模式 AP-07）：不要调用 ax.set_title() / fig.suptitle()
ax.set_xlabel("测点距离 (m)")
ax.set_ylabel("工作面照度 (lx)")

# 若为 Radiance 照度/辉度伪彩图，额外隐藏四边黑色粗外框：
# for spine in ax.spines.values():
#     spine.set_visible(False)

fig.savefig("assets/illuminance-profile.png")  # 自动应用 200 DPI + bbox=tight
plt.close(fig)
```

### 第四步：由 HTML `.sp-figure` 统一排版图号、色标与图注

将导出的无标题纯图面嵌入 `.sp-figure` 容器，由外层 HTML 统一控制字体、色带物理口径与证据溯源：

```html
<figure class="sp-figure" data-primitive="figure-svg@1.0">
  <img src="data:image/png;base64,..." alt="房间四工作面照度分布伪彩场" />
  <figcaption class="sp-caption">
    <span>FIG 03 · 工作面水平照度伪彩场（h = 0.75 m，量程 0–300 lx）</span>
    <span class="mono">Radiance L3 · -ab 3</span>
  </figcaption>
</figure>
```

---

## 3. 版本演进与质量门禁

1. 当 Studio Press 上游 `01-vocabularies/_base.css` 或主题 CSS 更新后，执行 `studio-press.ps1 -Command sync-dist` 自动重新生成本目录两个 `.bundle.css` 文件，再按需覆盖拷贝至外部仓库。
2. 外部报告生成后，可直接调用本仓库 `03-workbench/studio-press.ps1 -Command qa` 检查 `AP-01`（禁粗黑）、`AP-02`（禁非 0px 圆角）、`AP-13`（禁外部 CDN）与 `AP-17`（禁低于 13px 字号）。
