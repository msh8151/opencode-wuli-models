import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loadCatalog, type Catalog } from "../src/catalog.ts"
import { progressFile, readProgress, writeProgress } from "../src/progress.ts"
import { createTools, type ToolSpec } from "../src/tools.ts"

const DATA_DIR = join(import.meta.dir, "..", "data")
let catalog: Catalog
let projectDir: string
let tools: Map<string, ToolSpec>

const call = (name: string, input: Record<string, unknown> = {}) => {
  const tool = tools.get(name)
  if (!tool) throw new Error(`未注册工具：${name}`)
  return tool.run(input, { sessionID: "ses_test" })
}

const openedFiles: string[] = []

const sampleSolution = (overrides: Record<string, unknown> = {}) => ({
  title: "斜面滑块：求底端速度",
  problem: "一质量 m = 1 kg 的物块从倾角 θ = 30°、长 L = 2 m 的光滑斜面顶端由静止滑下，求到达底端时的速度 v。取 g = 10 m/s²。",
  given: ["m = 1 kg", "θ = 30°", "L = 2 m", "g = 10 m/s²"],
  models: ["incline"],
  steps: [
    {
      title: "识别模型",
      body: "光滑斜面、只受重力和支持力 → 用**斜面模型**，沿斜面方向合力为 mg sinθ。",
      hint: "沿斜面方向有哪些力？",
      quiz: {
        question: "物块沿斜面下滑的加速度 a 等于？",
        options: ["g sinθ", "g cosθ", "g tanθ"],
        answer: "g sinθ",
        explanation: "沿斜面方向：ma = mg sinθ，所以 a = g sinθ。",
      },
    },
    {
      title: "用运动学求速度",
      body: "由 v² = 2aL 得 v = √(2gL sinθ) = √(2×10×2×0.5) = √20 ≈ 4.47 m/s。",
      formula: "v = √(2gL sinθ)",
    },
  ],
  answer: "v = √20 ≈ 4.47 m/s，方向沿斜面向下",
  verify: "量纲：√(m/s² · m) = m/s，正确。",
  pitfalls: ["沿斜面方向应分解重力为 mg sinθ，不要用成 mg cosθ"],
  next: "可以继续练习有摩擦的情形。",
  ...overrides,
})

beforeAll(async () => {
  catalog = await loadCatalog(DATA_DIR)
  projectDir = await mkdtemp(join(tmpdir(), "wuli-test-"))
  const webPath = join(projectDir, "web", "index.html")
  await mkdir(join(projectDir, "web"), { recursive: true })
  await writeFile(webPath, "<!doctype html><title>wuli web</title>", "utf8")
  tools = new Map(
    createTools({
      catalog,
      projectDir,
      now: () => new Date("2026-01-02T03:04:05.000Z"),
      webPath,
      openFile: async (file) => {
        openedFiles.push(file)
        return { opened: true }
      },
    }).map((t) => [t.name, t]),
  )
})

afterAll(async () => {
  await rm(projectDir, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(progressFile(projectDir), { force: true })
  await rm(join(projectDir, ".opencode", "wuli-solutions"), { recursive: true, force: true })
  await rm(join(projectDir, ".opencode", "wuli-questions"), { recursive: true, force: true })
  openedFiles.length = 0
})

describe("工具注册", () => {
  test("注册 catalog / card / identify / question / solution / progress 六个工具", () => {
    expect([...tools.keys()].sort()).toEqual(["card", "catalog", "identify", "progress", "question", "solution"])
    for (const t of tools.values()) {
      expect(t.description.length).toBeGreaterThan(10)
      expect(t.input.type).toBe("object")
    }
  })
})

describe("wuli_catalog", () => {
  test("无参数返回全部模型并按分类分组", async () => {
    const out = await call("catalog")
    expect(out).toContain(`共 ${catalog.models.length} 个模型，匹配 ${catalog.models.length} 个`)
    expect(out).toContain("## ⚙️ 力学")
    expect(out).toContain("## ⚡ 电磁学")
    expect(out).toContain("## 🌡️ 热学 · 光学 · 原子物理")
    expect(out).toContain("wuli_card")
  })

  test("按分类、标签、关键词检索", async () => {
    const em = await call("catalog", { category: "electromagnetism" })
    expect(em).toContain("匹配 8 个")
    const tag = await call("catalog", { tag: "动量守恒" })
    expect(tag).toContain("碰撞与动量守恒模型")
    const q = await call("catalog", { query: "传送带" })
    expect(q).toContain("conveyor-belt")
  })

  test("无匹配时给出提示", async () => {
    const none = await call("catalog", { query: "量子引力xyz" })
    expect(none).toContain("没有匹配的物理模型")
  })
})

describe("wuli_card", () => {
  test("按 id / 名称 / 别名返回完整卡片", async () => {
    const out = await call("card", { model: "斜面模型" })
    expect(out).toContain("# 斜面模型（incline）")
    for (const section of ["识别特征（题眼）", "物理本质", "核心规律", "核心方程", "标准解题步骤", "常见变式", "易错点", "典型例题", "关联模型"]) {
      expect(out).toContain(`## ${section}`)
    }
    expect(out).toContain("**答案**")
    expect(out).toContain("（`connected-bodies`）")
  })

  test("不存在的模型返回可用列表，不抛错", async () => {
    const out = await call("card", { model: "不存在的模型" })
    expect(out).toContain("没有找到模型「不存在的模型」")
    expect(out).toContain("斜面模型(incline)")
  })

  test("空参数返回提示", async () => {
    expect(await call("card", {})).toContain("请提供 model")
  })
})

describe("wuli_identify", () => {
  test("按模型取题：教师版含正确答案、题眼、解析，且选项被打乱但集合不变", async () => {
    const out = await call("identify", { model: "incline" })
    const source = catalog.identify.filter((q) => q.model === "incline")
    const matched = source.find((q) => out.includes(q.id))
    expect(matched).toBeDefined()
    expect(out).toContain("**正确答案**：斜面模型")
    expect(out).toContain("**题眼**")
    expect(out).toContain("**解析**")
    expect(out).toContain("用 quiz 出题")
    const optionLines = out.split("\n").filter((l) => /^[A-D]\. /.test(l))
    expect(optionLines.length).toBe(4)
    expect(new Set(optionLines).size).toBe(4)
    expect(optionLines.some((l) => l.endsWith("斜面模型"))).toBe(true)
  })

  test("按分类取题只返回该分类的模型", async () => {
    const cats = new Map(catalog.models.map((m) => [m.id, m.category]))
    for (let i = 0; i < 12; i++) {
      const out = await call("identify", { category: "thermal-optics-atom" })
      const m = out.match(/（`([a-z-]+)`）/)
      expect(m).not.toBeNull()
      expect(cats.get(m![1]!)).toBe("thermal-optics-atom")
    }
  })

  test("exclude 优先避开近期题目；全部排除后仍有题可出", async () => {
    const pool = catalog.identify.filter((q) => q.model === "collision").map((q) => q.id)
    if (pool.length >= 2) {
      const excluded = pool.slice(0, -1)
      for (let i = 0; i < 8; i++) {
        const out = await call("identify", { model: "collision", exclude: excluded })
        expect(out.includes(pool[pool.length - 1]!)).toBe(true)
      }
    }
    const all = catalog.identify.map((q) => q.id)
    const out = await call("identify", { exclude: all })
    expect(out).toContain("**正确答案**")
  })
})

describe("wuli_solution", () => {
  const solutionDir = () => join(projectDir, ".opencode", "wuli-solutions")

  test("工具描述与返回提示强调：每次出题或解题的解答都必须生成交互式网页", async () => {
    const desc = tools.get("solution")!.description
    expect(desc).toContain("每次出题或解题的解答都必须调用它生成交互式网页")
    expect(desc).toContain("典型例题/变式题/随堂计算题")
    const out = await call("solution", sampleSolution({ open: false }))
    expect(out).toContain("即使学生要求文字版，也先给出网页链接")
  })

  test("生成离线交互式解题网页：写文件、链接模型卡片、调用浏览器打开，并提示教练只做简短导读", async () => {
    const out = await call("solution", sampleSolution())
    expect(out).toContain("已生成交互式解题网页：**斜面滑块：求底端速度**")
    expect(out).toContain("2 个步骤、1 道内嵌自测题")
    expect(out).toContain("已自动用默认浏览器打开")
    expect(out).toContain("不要把完整解答全文再贴进聊天")
    expect(out).toContain("file:///")
    expect(out).not.toContain("不在模型库中")

    expect(openedFiles.length).toBe(1)
    const file = openedFiles[0]!
    expect(file.startsWith(solutionDir())).toBe(true)
    expect(file.endsWith(".html")).toBe(true)
    expect(out).toContain(`文件：\`${file}\``)

    const html = await readFile(file, "utf8")
    expect(html).toContain("data-page-id=")
    expect(html).toContain("斜面滑块：求底端速度")
    expect(html).toContain("<strong>斜面模型</strong>")
    expect(html).toContain('href="../../web/index.html#models/incline"')
    expect(html).toContain("v = √(2gL sinθ)")
    expect(html).toContain("v = √20 ≈ 4.47 m/s")
    expect(html).toContain('data-ok="1"')
    expect(html).toContain("量纲：√(m/s² · m) = m/s，正确。")
    // 单文件离线：不加载外部脚本、样式或图片
    expect(html).not.toContain("<script src=")
    expect(html).not.toContain("<link rel=")
    expect(html).not.toContain("http://")
    expect(html).not.toContain("https://")
  })

  test("open:false 不弹浏览器；同一秒内重复生成时另存新文件、不覆盖旧页面", async () => {
    const first = await call("solution", sampleSolution())
    const firstFile = openedFiles[0]!
    const second = await call("solution", sampleSolution({ open: false }))
    expect(second).toContain("未能自动打开")
    expect(second).not.toContain("已自动用默认浏览器打开")
    expect(openedFiles.length).toBe(1)
    const files = (await readdir(solutionDir())).filter((f) => f.endsWith(".html"))
    expect(files.length).toBe(2)
    expect(second).not.toContain(`文件：\`${firstFile}\``)
    expect(first).toContain(`文件：\`${firstFile}\``)
  })

  test("quiz.answer 可以写选项原文，也兼容字母或序号；未知模型保留为普通标签并给出提示", async () => {
    const out = await call(
      "solution",
      sampleSolution({
        models: ["斜面", "不存在的模型"],
        steps: [
          {
            title: "只有一步",
            body: "一行推导",
            quiz: { question: "选哪个？", options: ["甲", "乙", "丙"], answer: "B", explanation: "乙才对" },
          },
        ],
        open: false,
      }),
    )
    expect(out).toContain("1 个步骤、1 道内嵌自测题")
    expect(out).toContain("模型「不存在的模型」不在模型库中")
    const file = out.match(/文件：`([^`]+)`/)![1]!
    const html = await readFile(file, "utf8")
    // 「斜面」解析成斜面模型；未知模型只显示为普通 span 标签
    expect(html).toContain('href="../../web/index.html#models/incline"')
    expect(html).toContain('<span class="chip">📖 不存在的模型</span>')
    // 第二个选项（乙）标记为正确
    const opts = html.match(/class="opt"[^>]*data-ok="[01]"/g) ?? []
    expect(opts.length).toBe(3)
    expect(opts[1]).toContain('data-ok="1"')
    expect(opts[0]).toContain('data-ok="0"')
  })

  test("题目提到图示时必须用 figures 带图：支持内联 SVG 与本地图片路径，图片内联为 data URI", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><line x1="20" y1="100" x2="180" y2="100" stroke="#111" stroke-width="2"/><text x="90" y="112" font-size="16">θ</text></svg>'
    const noFigure = await call(
      "solution",
      sampleSolution({ problem: "如图所示，物块从倾角 θ = 30° 的光滑斜面顶端由静止滑下，求底端速度 v。", open: false }),
    )
    expect(noFigure).toContain("必须用 figures 提供题图")
    expect(openedFiles.length).toBe(0)

    const pngPath = join(projectDir, "diagram.png")
    // 1x1 透明 PNG
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64")
    await writeFile(pngPath, png)
    const out = await call(
      "solution",
      sampleSolution({
        problem: "如图所示，物块从倾角 θ = 30° 的光滑斜面顶端由静止滑下，求底端速度 v。",
        figures: [
          { svg, caption: "斜面示意图" },
          { path: "diagram.png", caption: "**图乙**" },
        ],
        open: false,
      }),
    )
    expect(out).toContain("2 张题图")
    const file = out.match(/文件：`([^`]+)`/)![1]!
    const html = await readFile(file, "utf8")
    expect(html).toContain('class="figures multi"')
    expect(html).toContain('src="data:image/svg+xml;base64,')
    expect(html).toContain('src="data:image/png;base64,')
    expect(html).toContain('<figcaption>斜面示意图</figcaption>')
    expect(html).toContain('<figcaption><strong>图乙</strong></figcaption>')
    expect(html).toContain('alt="斜面示意图"')
    // 离线单文件：图片已内联，不引用本地路径
    expect(html).not.toContain(pngPath)
    expect(html).not.toContain("diagram.png")
  })

  test("figures 不合法时逐条返回问题（文件不存在 / 格式不支持 / SVG 不完整）", async () => {
    await writeFile(join(projectDir, "note.txt"), "not an image", "utf8")
    const out = await call(
      "solution",
      sampleSolution({
        figures: [
          { path: "no-such-image.png" },
          { path: "note.txt" },
          { svg: "<div>不是 svg</div>" },
          { caption: "只有图注" },
        ],
        open: false,
      }),
    )
    expect(out).toContain("交互式解题网页未生成")
    expect(out).toContain("第 1 张图的图片文件不存在")
    expect(out).toContain("第 2 张图的图片格式不支持")
    expect(out).toContain("第 3 张图的 svg 必须是完整的 <svg …>…</svg> 源码")
    expect(out).toContain("第 4 张图缺少图片")
    expect(openedFiles.length).toBe(0)
  })

  test("校验失败时返回问题清单、不生成文件、不弹浏览器", async () => {
    const before = (await readdir(solutionDir()).catch(() => [])).length
    const out = await call(
      "solution",
      sampleSolution({
        title: "",
        answer: "",
        steps: [
          { title: "", body: "" },
          {
            title: "自测",
            body: "内容",
            quiz: { question: "Q?", options: ["只给一个选项"], answer: "不匹配", explanation: "" },
          },
        ],
      }),
    )
    expect(out).toContain("交互式解题网页未生成")
    expect(out).toContain("缺少 title")
    expect(out).toContain("缺少 answer")
    expect(out).toContain("第 1 步缺少 title")
    expect(out).toContain("第 2 步的自测题 options 需要 2~8 个非空选项")
    expect(out).toContain("与 options 中任何一项都不匹配")
    expect(out).toContain("请修正后重新调用 `wuli_solution`")
    expect(openedFiles.length).toBe(0)
    const after = (await readdir(solutionDir()).catch(() => [])).length
    expect(after).toBe(before)
  })
})

describe("wuli_question", () => {
  const questionDir = () => join(projectDir, ".opencode", "wuli-questions")
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><circle cx="100" cy="60" r="30" fill="none" stroke="#111" stroke-width="2"/></svg>'

  test("题目涉及图示时生成带图题目卡：写文件、内联题图、自动打开，且只有题目没有答案", async () => {
    expect(tools.get("question")!.description).toContain("涉及图示")
    expect(tools.get("question")!.description).toContain("题目卡")
    expect(tools.get("question")!.description).toContain("wuli-questions")
    const out = await call("question", {
      title: "平抛 + 斜面：求飞行时间",
      question: "如图所示，小球从倾角 θ = 37° 的斜面顶端 A 以 v₀ = 4 m/s 水平抛出，落在斜面上的 B 点。求飞行时间 t。",
      figures: [{ svg, caption: "题图" }],
      given: ["θ = 37°", "v₀ = 4 m/s"],
      options: ["0.6 s", "0.8 s", "1.0 s"],
    })
    expect(out).toContain("已生成题目卡网页：**平抛 + 斜面：求飞行时间**")
    expect(out).toContain("题图：1 张")
    expect(out).toContain("已自动用默认浏览器打开")
    expect(out).toContain("不要泄露解析、答案")
    expect(out).toContain("figures 传同一组题图")
    expect(out).not.toContain("最终答案：")
    expect(openedFiles.length).toBe(1)
    const file = openedFiles[0]!
    expect(file.startsWith(questionDir())).toBe(true)
    expect(out).toContain(`文件：\`${file}\``)

    const html = await readFile(file, "utf8")
    expect(html).toContain("data-page-id=")
    expect(html).toContain("平抛 + 斜面：求飞行时间")
    expect(html).toContain('src="data:image/svg+xml;base64,')
    expect(html).toContain('<figcaption>题图</figcaption>')
    expect(html).toContain("θ = 37°")
    expect(html).toContain("0.6 s")
    expect(html).toContain("题图")
    // 只有题目，不含答案与解析
    expect(html).not.toContain("最终答案")
    expect(html).not.toContain("答案：")
    // 单文件离线
    expect(html).not.toContain("<script")
    expect(html).not.toContain("<link rel=")
    expect(html).not.toContain("http://")
    expect(html).not.toContain("https://")
  })

  test("题干提到图示却没给 figures：返回问题清单、不生成文件、不打开浏览器", async () => {
    const out = await call("question", { question: "如图甲所示，物块静止在斜面上，求摩擦力大小。" })
    expect(out).toContain("题目卡网页未生成")
    expect(out).toContain("必须用 figures 提供题图")
    expect(out).toContain("请修正后重新调用 `wuli_question`")
    expect(openedFiles.length).toBe(0)
    const files = await readdir(questionDir()).catch(() => [] as string[])
    expect(files.length).toBe(0)
  })

  test("无图示的纯文字题可用题目卡；options 校验与 open:false 生效；同秒重复生成不覆盖", async () => {
    const first = await call("question", { question: "光滑水平面上质量 m = 2 kg 的物块受 F = 6 N 恒力，求加速度 a。", open: false })
    expect(first).toContain("题图：无（纯文字题）")
    expect(first).toContain("未能自动打开")
    expect(first).not.toContain("已自动用默认浏览器打开")
    expect(first).toContain("题目卡")
    const firstHtml = await readFile(first.match(/文件：`([^`]+)`/)![1]!, "utf8")
    expect(firstHtml).toContain("光滑水平面上质量")
    const bad = await call("question", { question: "选择题", options: ["甲", "甲"], open: false })
    expect(bad).toContain("options 不能有重复项")
    const single = await call("question", { question: "选择题", options: ["只有一项"], open: false })
    expect(single).toContain("options 至少需要 2 项")
    const second = await call("question", { question: "光滑水平面上质量 m = 2 kg 的物块受 F = 6 N 恒力，求加速度 a。", open: false })
    const files = (await readdir(questionDir())).filter((f) => f.endsWith(".html"))
    expect(files.length).toBe(2)
    expect(second).not.toContain(`文件：\`${first.match(/文件：`([^`]+)`/)![1]!}\``)
  })

  test("工具 schema 暴露 figures 参数，描述写明涉及图示必须带图", () => {
    for (const name of ["question", "solution"]) {
      const props = tools.get(name)!.input.properties as Record<string, any>
      expect(props.figures?.type).toBe("array")
      expect(Object.keys(props.figures.items.properties).sort()).toEqual(["alt", "caption", "path", "src", "svg"])
    }
    const desc = tools.get("solution")!.description
    expect(desc).toContain("题目涉及图示时必须用 figures 带图")
    expect(desc).toContain("校验会失败")
  })
})

describe("wuli_progress", () => {
  test("初始进度为空", async () => {
    const out = await call("progress", { action: "get" })
    expect(out).toContain(`已记录模型：0 / ${catalog.models.length}`)
    expect(out).toContain("还没有学习记录")
  })

  test("mark 记录掌握等级并持久化到 .opencode/wuli-progress.json", async () => {
    const out = await call("progress", { action: "mark", model: "传送带", level: 2, note: "共速判断易错" })
    expect(out).toContain("已记录：**传送带模型**")
    expect(out).toContain("会套用")
    expect(out).toContain("共速判断易错")
    const file = progressFile(projectDir)
    const saved = JSON.parse(await readFile(file, "utf8"))
    expect(saved.learned["conveyor-belt"].level).toBe(2)
    expect(saved.learned["conveyor-belt"].note).toBe("共速判断易错")
    expect(saved.updatedAt).toBe("2026-01-02T03:04:05.000Z")
    const again = await call("progress", { action: "get" })
    expect(again).toContain("已记录模型：1 /")
    expect(again).toContain("传送带模型")
  })

  test("mark 参数校验", async () => {
    expect(await call("progress", { action: "mark", level: 2 })).toContain("mark 需要提供 model")
    expect(await call("progress", { action: "mark", model: "不存在的模型", level: 2 })).toContain("没有找到模型")
    expect(await call("progress", { action: "mark", model: "incline", level: 5 })).toContain("需要提供 level")
    expect(await readProgress(projectDir)).toMatchObject({ learned: {} })
  })

  test("recordIdentify 统计正确率并记录薄弱模型", async () => {
    await call("progress", { action: "recordIdentify", model: "collision", correct: true })
    const out = await call("progress", { action: "recordIdentify", model: "collision", correct: false })
    expect(out).toContain("答错 ❌")
    expect(out).toContain("碰撞与动量守恒模型")
    expect(out).toContain("1/2（50%）")
    const p = await readProgress(projectDir)
    expect(p.identify).toEqual({ attempts: 2, correct: 1, wrongModels: { collision: 1 } })
    const view = await call("progress", { action: "get" })
    expect(view).toContain("识别薄弱：碰撞与动量守恒模型×1")
  })

  test("reset 清空进度", async () => {
    await call("progress", { action: "mark", model: "incline", level: 3 })
    expect(await call("progress", { action: "reset" })).toContain("已清空")
    const p = await readProgress(projectDir)
    expect(p.learned).toEqual({})
    expect(p.identify).toEqual({ attempts: 0, correct: 0, wrongModels: {} })
  })

  test("未知 action 给出提示", async () => {
    expect(await call("progress", { action: "unknown" })).toContain("未知 action")
  })

  test("读取损坏/缺失的进度文件时安全降级", async () => {
    await writeProgress(projectDir, { learned: {}, identify: { attempts: 0, correct: 0, wrongModels: {} }, updatedAt: "" })
    const p = await readProgress(projectDir)
    expect(p.identify.attempts).toBe(0)
    expect(await readProgress(join(projectDir, "no-such-dir"))).toMatchObject({ learned: {} })
  })
})
