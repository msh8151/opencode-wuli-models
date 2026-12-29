# 物理模型教练（wuli）· 高中物理模型学习插件

一套「按模型学物理」的开源学习工具，**同一份模型库**同时供给两种形态：

1. **OpenCode v2 插件**：提供 `wuli` 物理模型教练 agent、`/wuli` 系列斜杠命令和 `wuli_*` 工具，把 AI 讲课接到结构化的模型卡片与学习进度上；**每次出题或解题，解答都以离线交互式解题网页呈现；题目涉及图示时必须带图（出题用带图题目卡，解答网页内嵌同一组题图）**。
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
- **命令**：`/wuli`、`/wuli-id`、`/wuli-solve`、`/wuli-progress`
- **工具**：`wuli_catalog`、`wuli_card`、`wuli_identify`、`wuli_question`、`wuli_solution`、`wuli_progress`

可选：推荐同时安装 [`@bojackduy/opencode-learn`](https://www.npmjs.com/package/@bojackduy/opencode-learn) 以获得 `quiz` 互动出题工具（`opencode plugin add @bojackduy/opencode-learn`）。没装也能用——教练会退化为普通文字提问。

> 首次加载插件可能需要一点时间；如果斜杠菜单里暂时没看到 `/wuli`，直接对 AI 说「用 wuli 教练教我传送带模型」即可。
> 更新插件：`opencode plugin update`；想跟随 `main` 分支自动更新，可安装 `github:msh8151/opencode-wuli-models#main`。

#### 斜杠命令

| 命令 | 作用 |
| --- | --- |
| `/wuli` | 让教练查看你的进度、列出模型库，选一个起点开始学；出的典型例题、变式题在你作答后以交互式解题网页解答 |
| `/wuli 斜面模型` | 直接学指定模型（可写名称、别名或 id，如 `/wuli 板块`）；出的题以交互式解题网页解答 |
| `/wuli-id` | 模型识别训练：一次一题，答完讲题眼、记录结果（共 5 题；识别题不生成解题网页） |
| `/wuli-id 电磁学` | 只在某个分类里出识别题（力学 / 电磁学 / 热学·光学·原子物理） |
| `/wuli-solve` | **题目截图解题**：在输入框粘贴/拖入题目截图后发送，教练按模型库流程解出并生成**交互式解题网页**（自动在浏览器打开） |
| `/wuli-solve 只给思路` | 引导模式：只在聊天里给读题结论、模型名和第一步提示，不生成完整解答网页、不直接给最终答案 |
| `/wuli-progress` | 查看已学模型、掌握等级、识别薄弱点与下一步建议 |

#### 题目截图解题（/wuli-solve）

题目不会做？把题目截图发给教练，它会生成一个**离线可用的交互式解题网页**：

1. 在 OpenCode 输入框里**粘贴（Ctrl+V）或拖入**题目截图（也可以一次附多张：题干 + 图）。
2. 输入 `/wuli-solve` 回车；可加要求，如 `/wuli-solve 只看第 2 问`、`/wuli-solve 用 3 位有效数字`。
3. 教练先自己把题解对：
   - **读题转录**：逐字转录题干、图表、已知量和设问，看不清的地方明确说「不确定」，不臆造数字；
   - **识别模型**：用 `wuli_catalog` 定位模型并找题眼；跨多个模型/过程时按顺序列出；
   - **取权威卡片**：调用 `wuli_card`，用卡片里的核心方程、适用条件和标准步骤来解；
   - **推导求解**：先字母推导再代数计算，带单位、标方向，并用极限/量纲/数量级检验，挑出对应的模型易错点。
4. 然后调用 `wuli_solution`，把解题过程生成为交互式解题网页：写入 `<项目>/.opencode/wuli-solutions/<时间>-<hash>.html` 并自动在默认浏览器打开；聊天里只给 2~4 行导读 + 网页链接（或文件路径）。**题目带图（截图里的图，或题干里的「如图 / 装置图 / 电路图 / 图像」）时必须用 `figures` 带图**：把截图路径传进 `figures[].path`（或按图重画内联 SVG），图片会被内联进网页，不会只留一段「如图所示」的文字描述。

**交互式解题网页里有什么**

- **分步解锁**：3~8 个台阶（读题建模 → 受力/过程分析 → 列方程 → 代入求解 → 检验），点「开始解题 / 下一步」逐级推进，进度条常驻顶部。
- **先想后看**：每步可先点「💡 先给点提示」看方向提示；想出来后点「我算出来了，查看这一步」展开推导和「核心方程」。
- **题图**：题目涉及图示时，题图（可多张，带图注）显示在题干下方，图片已内联进 HTML，离线也能看。
- **内嵌自测**：关键步骤放 1 道单选题，选完立即判对错并给解析。
- **最终答案**：完成全部步骤（或点「全部展开」）后解锁最终答案、检验、易错点和下一步建议。
- **模型卡片联动**：顶部模型标签可点击，直接打开本地离线网页里的对应模型卡片。
- **离线单文件**：HTML 内联 CSS/JS，不联网也能打开；解题进度与自测结果存在浏览器 `localStorage`（键 `wuli.solve.<页面 id>`），可随时「重新开始」，也支持打印。
- 同一道题重复生成不会覆盖旧页面（文件名带时间与 hash）；生成解题网页不会修改 AI 端掌握等级。

补充说明：

- 需要当前会话的模型**支持图片输入**（多模态）；如果教练说看不到图片，换一个支持视觉的模型再发一次即可。
- 也可以在 `wuli` 会话里直接粘贴截图提问（不必输入命令），教练同样会走这套流程。
- 没有附件时也能用：`/wuli-solve D:\pics\q3.png`（教练用 `read` 读图）或 `/wuli-solve 一个物块从 37° 斜面……`（直接贴文字题干）。
- 说「只给思路 / 先别给答案 / 只要提示」时进入**引导模式**：不生成完整解答网页，只在聊天里给结论和第一步提示；说「完整解一遍」再生成页面。要求「文字版」时仍会先生成网页，再在聊天里补充简要分步讲解。
- 截图尽量清晰、完整（题干 + 图 + 设问都在画面内）；解一道题不会自动修改掌握等级。

#### 出题与解题：解答一律是交互式解题网页

这是插件的全局规则：**只要需要给出解答或解析，就调用 `wuli_solution` 生成离线交互式解题网页**，聊天里只给 2~4 行导读 + 网页链接（或文件路径），不重复贴完整解答。

| 场景 | 教练怎么做 |
| --- | --- |
| `/wuli-solve` 题目截图 / 图片路径 / 文字题干 | 先解题，再调用 `wuli_solution` 生成网页，自动在浏览器打开 |
| 在 `wuli` 会话里直接发题（不发命令） | 同上 |
| `/wuli` 里出的**典型例题、变式题、随堂计算题** | 出题时只给题目（不泄露解析、答案和网页链接；涉及图示时先给带图题目卡，见下）；你作答、说不会或要求看解析后，先批改点评，再调用 `wuli_solution` 生成这道题的网页作为解答，把链接和导读发给你 |
| `/wuli-id` 模型识别题、概念判断类小 `quiz` | 只用 `quiz` 的 `explanation` 即时讲评，不生成网页（答错需要完整推导或你要求详细解答时会生成） |

- 每道需要完整解答的题都配一个网页：换数据、换设问的变式题会重新调用 `wuli_solution` 生成新页面，不覆盖旧页面。
- 网页里的「最终答案」留给学生自己逐步解锁：教练在聊天里不提前贴出，也不重复贴完整解答。
- 说「只给思路 / 先别给答案」时走引导模式：先不生成完整解答网页，只说题眼和第一步提示；说「完整解一遍 / 给答案」再生成。
- 说「文字版 / 直接在聊天里讲」时，仍会先生成交互式解题网页，再在聊天里补充简要的分步讲解（完整版以网页为准）。

##### 题目涉及图示必须带图

题干出现「如图 / 图中 / 图甲 / 图乙 / 装置图 / 电路图 / 受力图 / 轨迹图 / 示意图 / 图像」等，或题目离开图形就说不清时，**绝不能只在聊天或网页里写「如图所示」而不给图**：

| 阶段 | 教练怎么做 |
| --- | --- |
| 出题（典型例题 / 变式题 / 随堂计算题） | 先调用 `wuli_question` 生成离线**题目卡**网页（题干 + 题图 + 已知量 + 选项，**不含答案与解析**，自动在浏览器打开），聊天里给出题目文字 + 题目卡链接。带图的题**不用 `quiz` 弹窗**（弹窗显示不了图）。题目卡保存在 `.opencode/wuli-questions/` |
| 解答 | 调用 `wuli_solution` 生成交互式解题网页时，`figures` 传入**与出题时相同的那组题图**，解答页题干下方同样显示题图 |
| 学生发来的题 | 学生截图题把原图路径传进 `figures[].path`；文字题提到图示时按题干画出题图（内联 SVG 或 `svg-maker` 子代理生成 PNG） |

`figures` 每张图传三者之一，工具会读入并**内联为 data URI**（网页离线可用，不依赖本地路径）：

```jsonc
{
  "figures": [
    { "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 420 280\">…</svg>", "caption": "题图" },
    { "path": "C:\\pics\\q3-diagram.png", "caption": "图甲" },
    { "src": "data:image/png;base64,..." }
  ]
}
```

- `path`：本地图片（绝对路径或相对项目目录；支持 png / jpg / jpeg / webp / gif / svg，单张上限 6 MB）；`svg`：完整的 `<svg>…</svg>` 源码（白底、深色线、留边距，线宽 2~3、字号 ≥ 16，标全字母、角度与方向箭头）；`src`：现成的 `data:image/...` URI。最多 6 张。
- **校验强制**：题干提到图示而 `figures` 为空时，`wuli_question` / `wuli_solution` 会返回中文问题清单（不生成文件），教练补图后重试；文件不存在、格式不支持、SVG 不完整也会逐条提示。
- 自己画图不一定要调子代理：把 SVG 源码直接写进 `figures[].svg` 即可；要让子代理画，`svg-maker` 生成 PNG 后把返回的 `path` 填进 `figures[].path`。
- 无图示的纯文字题照常可以用 `quiz` 出题，`figures` 可省略。

#### 工具

| 工具 | 说明 |
| --- | --- |
| `wuli_catalog` | 按 `category` / `tag` / `query` 检索模型库（id、名称、难度、一句话本质） |
| `wuli_card` | 读取一个模型的完整卡片，`model` 可传 id、名称或别名，如 `incline` / `斜面` / `板块` |
| `wuli_identify` | 取一道识别题（教师版：含正确答案、题眼、解析，选项已打乱），由教练用 `quiz` 出题 |
| `wuli_question` | **涉及图示的题出题时必须用它带图**：把要学生作答的题目（题干、`figures` 题图、已知量、选项）生成为离线「题目卡」网页，只含题目不含答案与解析，写入 `.opencode/wuli-questions/` 并默认用浏览器打开；题干提到图示却没给 `figures` 时校验失败 |
| `wuli_solution` | **每次出题或解题的解答都调用它**：把结构化解答（题目、`figures` 题图、已知量、模型、3~8 个步骤、提示、自测题、最终答案、检验、易错点）生成为离线交互式解题网页，写入 `.opencode/wuli-solutions/` 并默认用浏览器打开；**题目涉及图示时必须用 `figures` 带图**（图片内联进网页），否则校验失败 |
| `wuli_progress` | `action=get` 查看；`mark` 记录掌握等级 L1/L2/L3；`recordIdentify` 记录识别对错；`reset` 清空 |

AI 端的学习进度保存在**当前项目**下的 `.opencode/wuli-progress.json`，每个项目独立；AI 教练生成的交互式解题网页保存在 `.opencode/wuli-solutions/`、带图题目卡保存在 `.opencode/wuli-questions/`（随 `.opencode/` 一起被 `.gitignore` 忽略，需要保留可自行复制）；网页端进度保存在浏览器 `localStorage`（键 `wuli.web.progress.v1`），两边互不影响。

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
│  │  ├─ commands.ts             # /wuli 系列命令定义与题目截图解题引导词
│  │  ├─ agent.ts                # wuli 教练的系统提示词（出题/解题统一生成交互式解题网页）
│  │  ├─ tools.ts                # wuli_catalog / card / identify / question / solution / progress
│  │  ├─ solution-page.ts        # 交互式解题网页模板（内联 CSS/JS，分步解锁、提示、自测、题图）
│  │  ├─ solutions.ts            # 解答数据与 figures 校验（图片内联）、写 .opencode/wuli-solutions/、打开浏览器
│  │  ├─ question-page.ts        # 带图题目卡网页（只有题目 + 题图，不含答案）、写 .opencode/wuli-questions/
│  │  ├─ catalog.ts              # 加载数据、查找与检索
│  │  ├─ format.ts               # 模型卡、进度、识别题的文本渲染
│  │  ├─ progress.ts             # .opencode/wuli-progress.json 读写
│  │  └─ types.ts                # 数据类型定义
│  ├─ data/
│  │  ├─ models/<id>.json        # 每个模型一个 JSON 文件（29 个）
│  │  └─ identify.json           # 识别训练题库（44 题）
│  └─ test/                      # bun test（数据完整性、检索、工具、命令、交互解题页）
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
bun run test        # 83 个测试：数据完整性、查找/检索、工具 run 逻辑、命令与附件转发、出题/解题流程提示词、题图内联与带图校验、解题页/题目卡渲染
bun run typecheck   # TypeScript 类型检查
bun run sync        # 校验模型库并同步到 web/data.js / web/data.json
```

直接用 OpenCode 打开本仓库文件夹即可加载本地插件（根目录 `opencode.json` 的 `plugins: ["./"]` 指向本包）。

插件运行时依赖 `@opencode/plugin`（`^2.6.6`），由 Bun 直接加载 `physics-models/src/server.ts`（无需编译）。

### 插件接口速览

- 入口 `physics-models/src/server.ts`：`Plugin.define({ id: "wuli-models", setup(ctx) })`
  - `ctx.agent.transform`：写入 `wuli` agent 的描述与系统提示词（含演示网页与进度文件路径）
  - `ctx.command.transform`：注册 `wuli`、`wuli-id`、`wuli-solve`、`wuli-progress` 四个服务端命令；命令执行时切换到 `wuli` agent，把命令后文字与随消息附带的文件（题目截图）一起通过 `session.prompt` 发给教练
  - 出题与解题解答：`agent.ts` 的 `SOLVE_PROTOCOL`（注入系统提示词）规定 **每次出题或解题的解答一律调用 `wuli_solution` 生成交互式解题网页**，聊天里只给简短导读和链接。学生发来的题（`/wuli-solve` 把 `prompt.files` 原样转发，`commands.ts` 的 `buildSolvePrompt` + `isGuideRequest` 按有无附件/文字/是否只要思路生成引导词）、`/wuli` 中出的典型例题/变式题/随堂计算题（先只给题目，学生作答或表示不会后再生成网页解答）都一样；模型识别题与概念判断小测只用 `quiz` 讲评，引导模式（只给思路）暂不生成网页
  - 带图规则：系统提示词铁律第 6 条要求「题目涉及图示必须带图」；题干或选项命中 `problemNeedsFigure`（如图 / 图中 / 图甲 / 装置图 / 电路图 / 示意图 / 图像……）时，`prepareSolution` / `prepareQuestion` 要求 `figures` 非空，否则抛 `SolutionValidationError` 并把中文问题清单返回给模型重试。`figures` 由 `solutions.ts` 的 `normalizeFigures` 统一解析：`{ svg }` 编码为 `data:image/svg+xml;base64,…`，`{ path }` 读本地图片（相对项目目录解析、上限 6 MB）转 data URI，`{ src: "data:image/…" }` 直接使用——全部内联，保证离线单文件
  - 出题带图（题目卡）：`wuli_question` → `question-page.ts` 的 `prepareQuestion` 校验（同样强制带图）→ `renderQuestionPage` 渲染只含题目 + 题图 + 已知量 + 选项的离线 HTML → 写入 `<项目>/.opencode/wuli-questions/<时间>-<hash>.html` → 默认浏览器打开（可传 `open:false` 关闭）
  - `ctx.tool.transform`：在命名空间 `wuli` 下注册 6 个工具，模型看到的名字是 `wuli_catalog` 等
  - 交互式解题网页：`wuli_solution` → `solutions.ts` 校验输入（`prepareSolution`，失败返回问题清单）→ `solution-page.ts` 的 `renderSolutionPage` 渲染单文件 HTML（题干下方渲染题图，`figures.single` / `figures.multi` 自适应布局）→ 写入 `<项目>/.opencode/wuli-solutions/<时间>-<hash>.html` → 默认浏览器打开（可传 `open:false` 关闭）
- 进度文件：`<项目>/.opencode/wuli-progress.json`，结构见 `physics-models/src/types.ts` 的 `Progress`
- 识别训练流程：`wuli_identify`（随机抽题、打乱选项、返回教师版）→ agent 用 `quiz` 出题（不泄露答案）→ 答后讲评并调用 `wuli_progress(action: "recordIdentify")`（识别题不生成解题网页）

---

## 五、说明

- 网页不依赖任何 CDN、字体或框架，断网可用；`data.js` 以 `<script>` 方式加载（`window.WULI_DATA`），因此 `file://` 直接打开即可。
- 网页图片/动画全部由 Canvas 2D 实时绘制，会随窗口大小自适应（考虑高分屏缩放）。
- 在线版（可选）：仓库自带的 Pages 工作流可以把 `web/` 发布到 `https://<用户名>.github.io/opencode-wuli-models/`——在仓库 Settings → Pages 把 Source 设为 **GitHub Actions**，并确保账号已启用 GitHub Actions，之后推送 `web/` 的改动就会自动部署。Actions 被禁用时不影响本地使用。
- 每次运行 `sync-web.mjs` 会更新 `web/data.js` 里的 `generatedAt` 时间戳，属正常现象。
- 题目与模型卡内容面向中国高中物理（新高考）整理，仅供学习参考；发现错误欢迎提 Issue 或 PR。

## 许可证

[MIT](./LICENSE)
