# 物理模型教练（wuli）· 高中物理模型学习插件

一套「按模型学物理」的开源学习工具，**同一份模型库**同时供给两种形态：

1. **OpenCode v2 插件**：提供 `wuli` 物理模型教练 agent、`/wuli` 系列斜杠命令和 `wuli_*` 工具，把 AI 讲课接到结构化的模型卡片与学习进度上。
2. **离线静态网页**：无需构建、无需联网，直接打开就能看模型卡、做识别训练、拖 10 个 Canvas 互动演示。

当前内容：**29 个模型卡**（力学 15、电磁学 8、热学·光学·原子物理 6）、**44 道模型识别题**、**10 个互动演示**。

> 🌐 想先看看效果：下载本仓库（`Code → Download ZIP`）或克隆后，双击 `web/index.html` 即可离线体验全部模型卡、识别训练和互动演示。

---

## 一、快速开始

### 方式 A：安装 OpenCode 插件（AI 教练）

需要 **OpenCode v2**（已在 2.6.6 上验证）。

```bash
opencode plugin add github:msh8151/opencode-wuli-models
```

或者手动把插件写进配置（全局 `~/.config/opencode/opencode.json` 或项目根目录 `opencode.json`）：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:msh8151/opencode-wuli-models"]
}
```

装好后，在任意项目里打开 OpenCode，就会多出：

- **agent**：`wuli`（物理模型教练）
- **命令**：`/wuli`、`/wuli-id`、`/wuli-progress`
- **工具**：`wuli_catalog`、`wuli_card`、`wuli_identify`、`wuli_progress`

可选：推荐同时安装 [`@bojackduy/opencode-learn`](https://www.npmjs.com/package/@bojackduy/opencode-learn) 以获得 `quiz` 互动出题工具（`opencode plugin add @bojackduy/opencode-learn`）。没装也能用——教练会退化为普通文字提问。

> 首次加载插件可能需要一点时间；如果斜杠菜单里暂时没看到 `/wuli`，直接对 AI 说「用 wuli 教练教我传送带模型」即可。
> 更新插件：`opencode plugin update`；想跟随 `main` 分支自动更新，可安装 `github:msh8151/opencode-wuli-models#main`。

#### 斜杠命令

| 命令 | 作用 |
| --- | --- |
| `/wuli` | 让教练查看你的进度、列出模型库，选一个起点开始学 |
| `/wuli 斜面模型` | 直接学指定模型（可写名称、别名或 id，如 `/wuli 板块`） |
| `/wuli-id` | 模型识别训练：一次一题，答完讲题眼、记录结果（共 5 题） |
| `/wuli-id 电磁学` | 只在某个分类里出识别题（力学 / 电磁学 / 热学·光学·原子物理） |
| `/wuli-progress` | 查看已学模型、掌握等级、识别薄弱点与下一步建议 |

#### 工具

| 工具 | 说明 |
| --- | --- |
| `wuli_catalog` | 按 `category` / `tag` / `query` 检索模型库（id、名称、难度、一句话本质） |
| `wuli_card` | 读取一个模型的完整卡片，`model` 可传 id、名称或别名，如 `incline` / `斜面` / `板块` |
| `wuli_identify` | 取一道识别题（教师版：含正确答案、题眼、解析，选项已打乱），由教练用 `quiz` 出题 |
| `wuli_progress` | `action=get` 查看；`mark` 记录掌握等级 L1/L2/L3；`recordIdentify` 记录识别对错；`reset` 清空 |

AI 端的学习进度保存在**当前项目**下的 `.opencode/wuli-progress.json`，每个项目独立；网页端进度保存在浏览器 `localStorage`（键 `wuli.web.progress.v1`），两边互不影响。

### 方式 B：只打开网页（零依赖）

下载本仓库（`Code → Download ZIP`）或克隆后，直接双击 `web/index.html`（`file://` 即可，不需要联网、不需要本地服务器）。

```bash
git clone https://github.com/msh8151/opencode-wuli-models.git
```

| 页面 | 能做什么 |
| --- | --- |
| 模型卡片 | 搜索 / 按分类筛选；查看完整模型卡（识别特征 → 物理本质 → 核心规律 → 核心方程 → 标准步骤 → 变式 → 易错点 → 例题解析 → 关联模型）；点 `L1 / L2 / L3` 标记掌握程度；有演示的卡片可一键跳到互动演示 |
| 识别训练 | 选范围（全部 / 力学 / 电磁学 / 热光原）和题量（5 / 10 题），一次一题、选项随机；答完看「题眼」与解析，展示连击、正确率与错题回顾 |
| 互动演示 | 10 个可拖参数的 Canvas 动画：斜面、平抛、水平转盘、竖直圆周（轻绳/轻杆）、一维碰撞、传送带、板块、电场偏转、磁场圆周、电磁感应单杆 |
| 学习进度 | 网页端标记与识别记录汇总、薄弱模型、最近记录；可导出 JSON 或清空 |
| AI 教练 | 安装说明、命令/工具速查，以及一键复制发给 OpenCode 教练的提示词 |

---

## 二、目录结构

```
opencode-wuli-models/
├─ opencode.json                 # 本地开发用：plugins: ["./"] 打开本仓库即自动加载插件
├─ package.json                  # OpenCode 插件包清单（exports → physics-models/src/server.ts）
├─ tsconfig.json
├─ physics-models/               # OpenCode 插件源码 + 模型库（唯一数据源）
│  ├─ src/
│  │  ├─ server.ts               # 插件入口：注册 agent / 命令 / 工具
│  │  ├─ agent.ts                # wuli 教练的系统提示词
│  │  ├─ tools.ts                # wuli_catalog / card / identify / progress
│  │  ├─ catalog.ts              # 加载数据、查找与检索
│  │  ├─ format.ts               # 模型卡、进度、识别题的文本渲染
│  │  ├─ progress.ts             # .opencode/wuli-progress.json 读写
│  │  └─ types.ts                # 数据类型定义
│  ├─ data/
│  │  ├─ models/<id>.json        # 每个模型一个 JSON 文件（29 个）
│  │  └─ identify.json           # 识别训练题库（44 题）
│  └─ test/                      # bun test（数据完整性、检索、工具）
├─ web/                          # 静态网页（无构建步骤、classic script，GitHub Pages 部署此目录）
│  ├─ index.html
│  ├─ css/styles.css
│  ├─ js/app.js                  # 路由、卡片库、进度、AI 页
│  ├─ js/identify.js             # 识别训练
│  ├─ js/sims.js                 # 10 个互动演示 + 动画引擎
│  └─ data.js / data.json        # 自动生成，勿手改
├─ scripts/
│  └─ sync-web.mjs               # 把 data 同步为 web/data.js，并做数据校验
├─ .github/workflows/            # CI（bun test + tsc）与可选的 GitHub Pages 部署
├─ LICENSE                       # MIT
└─ README.md
```

---

## 三、添加或修改一个模型

1. 在 `physics-models/data/models/` 新建 `<id>.json`（文件名 = `id`），字段见 `physics-models/src/types.ts`：

| 字段 | 说明 |
| --- | --- |
| `id` / `name` / `en`? | 唯一 id（英文短横线）/ 中文名 / 英文名（可选） |
| `aliases` | 别名数组：网页搜索、`wuli_card` 识别、`/wuli` 定位都靠它 |
| `category` | `mechanics` / `electromagnetism` / `thermal-optics-atom` |
| `chapter` / `tags` / `difficulty` | 章节 / 标签数组 / 难度 1–3 |
| `sim`? | 关联的互动演示 key（仅 10 个已有演示可填，见下） |
| `summary` | 一句话物理本质 |
| `recognize` | 识别特征（题眼）数组 |
| `essence` | 物理本质讲解 |
| `laws` | 核心规律数组 |
| `equations` | `[{ label, formula, note? }]` |
| `steps` | 标准解题步骤数组 |
| `variants` | `[{ name, note }]` 常见变式 |
| `pitfalls` | 易错点数组 |
| `example` | `{ question, solution, answer }` 典型例题 |
| `related` | 关联模型 id 数组（必须存在） |

2. 在 `physics-models/data/identify.json` 加题（每个模型至少 1 题）：

```json
{
  "id": "id-45",
  "model": "你的模型 id（正确答案，必须在 options 中）",
  "scenario": "题干情境……",
  "options": ["模型id1", "模型id2", "模型id3", "模型id4"],
  "cues": ["题眼 1", "题眼 2"],
  "explanation": "为什么是这个模型，而不是其他选项"
}
```

3. 运行同步脚本（会先校验分类、必填字段、`related`、题目选项、每模型至少一题等，校验失败会列出原因并退出）：

```bash
bun run sync
```

成功后刷新 `web/index.html` 即可看到新内容；OpenCode 里的插件会在下次加载 / 重载时读取新数据。

> 10 个互动演示的 key：`incline` `projectile` `turntable` `vertical-circle` `collision` `conveyor` `block-plank` `efield` `bfield` `rail`。
> 新增演示：在 `web/js/sims.js` 里 `sims.register(key, { title, modelId, desc, task, controls, init, step, draw, readouts })`，再在 `scripts/sync-web.mjs` 与 `web/js/app.js` 的 `SIM_NAMES` 里登记。

---

## 四、开发与验证

克隆本仓库后用 [Bun](https://bun.sh/) 运行：

```bash
bun install
bun run test        # 38 个测试：数据完整性、查找/检索、4 个工具的 run 逻辑
bun run typecheck   # TypeScript 类型检查
bun run sync        # 校验模型库并同步到 web/data.js / web/data.json
```

直接用 OpenCode 打开本仓库文件夹即可加载本地插件（根目录 `opencode.json` 的 `plugins: ["./"]` 指向本包）。

插件运行时依赖 `@opencode/plugin`（`^2.6.6`），由 Bun 直接加载 `physics-models/src/server.ts`（无需编译）。

### 插件接口速览

- 入口 `physics-models/src/server.ts`：`Plugin.define({ id: "wuli-models", setup(ctx) })`
  - `ctx.agent.transform`：写入 `wuli` agent 的描述与系统提示词（含演示网页与进度文件路径）
  - `ctx.command.transform`：注册 `wuli`、`wuli-id`、`wuli-progress` 三个服务端命令；命令执行时切换到 `wuli` agent 并发送引导提示
  - `ctx.tool.transform`：在命名空间 `wuli` 下注册 4 个工具，模型看到的名字是 `wuli_catalog` 等
- 进度文件：`<项目>/.opencode/wuli-progress.json`，结构见 `physics-models/src/types.ts` 的 `Progress`
- 识别训练流程：`wuli_identify`（随机抽题、打乱选项、返回教师版）→ agent 用 `quiz` 出题（不泄露答案）→ 答后讲评并调用 `wuli_progress(action: "recordIdentify")`

---

## 五、说明

- 网页不依赖任何 CDN、字体或框架，断网可用；`data.js` 以 `<script>` 方式加载（`window.WULI_DATA`），因此 `file://` 直接打开即可。
- 网页图片/动画全部由 Canvas 2D 实时绘制，会随窗口大小自适应（考虑高分屏缩放）。
- 在线版（可选）：仓库自带的 Pages 工作流可以把 `web/` 发布到 `https://<用户名>.github.io/opencode-wuli-models/`——在仓库 Settings → Pages 把 Source 设为 **GitHub Actions**，并确保账号已启用 GitHub Actions，之后推送 `web/` 的改动就会自动部署。Actions 被禁用时不影响本地使用。
- 每次运行 `sync-web.mjs` 会更新 `web/data.js` 里的 `generatedAt` 时间戳，属正常现象。
- 题目与模型卡内容面向中国高中物理（新高考）整理，仅供学习参考；发现错误欢迎提 Issue 或 PR。

## 许可证

[MIT](./LICENSE)
