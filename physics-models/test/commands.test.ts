import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { AGENT_DESCRIPTION, AGENT_ID, AGENT_SYSTEM_PROMPT, SOLVE_PROTOCOL } from "../src/agent.ts"
import { COMMANDS, SOLVE_COMMAND, buildSolvePrompt, commandArgs, isGuideRequest } from "../src/commands.ts"
import plugin from "../src/server.ts"

describe("commandArgs", () => {
  test("拆出命令后面的参数；无参数返回空串", () => {
    expect(commandArgs("wuli", "/wuli 斜面模型")).toBe("斜面模型")
    expect(commandArgs("wuli", "/wuli")).toBe("")
    expect(commandArgs("wuli", "  /wuli   板块  ")).toBe("板块")
  })

  test("wuli-solve 的路径、带空格参数与多行文字都原样保留", () => {
    expect(commandArgs("wuli-solve", "/wuli-solve")).toBe("")
    expect(commandArgs("wuli-solve", "/wuli-solve 只给思路")).toBe("只给思路")
    expect(commandArgs("wuli-solve", "/wuli-solve C:\\Users\\me\\my shot.png")).toBe("C:\\Users\\me\\my shot.png")
    expect(commandArgs("wuli-solve", "/wuli-solve 第一行\n第二行")).toBe("第一行\n第二行")
  })

  test("前缀不匹配时原样返回（去首尾空白）", () => {
    expect(commandArgs("wuli", "/wuli-id 力学")).toBe("/wuli-id 力学")
    expect(commandArgs("wuli-id", "/wuli-id 力学")).toBe("力学")
  })
})

describe("buildSolvePrompt", () => {
  test("有截图：带上附件名，要求按流程转录题干、识别模型、读 wuli_card、调用 wuli_solution 生成交互式解题网页", () => {
    const out = buildSolvePrompt("", ["problem.png"])
    expect(out).toContain("我上传了题目截图（problem.png）")
    expect(out).toContain("题目截图解题")
    expect(out).toContain("转录题干")
    expect(out).toContain("wuli_card")
    expect(out).toContain("wuli_solution")
    expect(out).toContain("交互式解题网页")
    expect(out).toContain("分步解锁")
    expect(out).toContain("检验")
    expect(out).toContain("易错点")
    expect(out).not.toContain("补充要求")
  })

  test("有截图 + 补充要求：附加「补充要求」并保留原文", () => {
    const out = buildSolvePrompt("只看第 2 问，保留 3 位有效数字", ["q3-1.png", "q3-2.png"])
    expect(out).toContain("q3-1.png、q3-2.png")
    expect(out).toContain("补充要求：只看第 2 问，保留 3 位有效数字")
    expect(out).toContain("wuli_solution")
  })

  test("引导模式（只给思路 / 先别给答案）：明确不要生成完整解答网页或直接给答案", () => {
    expect(isGuideRequest("只给思路")).toBe(true)
    expect(isGuideRequest("先别给答案，谢谢")).toBe(true)
    expect(isGuideRequest("只看第 2 问")).toBe(false)

    const withShot = buildSolvePrompt("只给思路，先别给答案", ["q3.png"])
    expect(withShot).toContain("q3.png")
    expect(withShot).toContain("引导模式")
    expect(withShot).toContain("不要生成完整解答网页")
    expect(withShot).toContain("补充要求：只给思路，先别给答案")
    expect(withShot).not.toContain("把解题过程生成为交互式解题网页")

    const textOnly = buildSolvePrompt("只给思路：一个物块从斜面滑下", [])
    expect(textOnly).toContain("引导模式")
    expect(textOnly).toContain("不要生成完整解答网页")
    expect(textOnly).toContain("一个物块从斜面滑下")
  })

  test("多张截图或空白附件名会被规范化", () => {
    const out = buildSolvePrompt("", ["  a.png ", "", "b.png"])
    expect(out).toContain("（a.png、b.png）")
  })

  test("没有附件但给了文字/路径：按题目内容或图片路径处理，要求生成网页并提示用 read 读取路径", () => {
    const out = buildSolvePrompt("C:\\pics\\q3.png", [])
    expect(out).toContain("题目截图解题")
    expect(out).toContain("wuli_solution")
    expect(out).toContain("交互式解题网页")
    expect(out).toContain("C:\\pics\\q3.png")
    expect(out).toContain("read")
    expect(out).toContain("图片路径")
    expect(out).not.toContain("我上传了题目截图")
    // 只有要求、没有题目时让教练先要题目
    expect(out).toContain("先向我要题目截图或题干")
  })

  test("既没有截图也没有文字：明确要求说明如何发图，不凭空解题", () => {
    const out = buildSolvePrompt("   ", [])
    expect(out).toContain("没有附上图片")
    expect(out).toContain("粘贴或拖入题目截图")
    expect(out).toContain("不要凭空猜题或解题")
  })
})

describe("COMMANDS 注册表", () => {
  test("包含 wuli / wuli-id / wuli-solve / wuli-progress，描述非空", () => {
    const names = COMMANDS.map((c) => c.name)
    expect(names).toEqual(["wuli", "wuli-id", SOLVE_COMMAND, "wuli-progress"])
    for (const c of COMMANDS) {
      expect(c.description.length).toBeGreaterThan(6)
      expect(typeof c.build("", [])).toBe("string")
      expect(c.build("", []).length).toBeGreaterThan(10)
    }
  })

  test("wuli-id 识别分类；wuli / wuli-progress 带出关键工具名", () => {
    const id = COMMANDS.find((c) => c.name === "wuli-id")!
    expect(id.build("电磁学", [])).toContain("（分类：电磁学）")
    expect(id.build("", [])).not.toContain("（分类：")
    expect(id.build("", [])).toContain("不用生成解题网页")
    expect(id.build("", [])).not.toContain("wuli_solution")
    const learn = COMMANDS.find((c) => c.name === "wuli")!
    expect(learn.build("", [])).toContain("wuli_progress")
    expect(learn.build("斜面", [])).toContain("斜面")
    expect(learn.build("", [])).toContain("wuli_solution")
    expect(learn.build("", [])).toContain("交互式解题网页")
    expect(learn.build("斜面", [])).toContain("典型例题")
    expect(learn.build("斜面", [])).toContain("变式题")
    const progress = COMMANDS.find((c) => c.name === "wuli-progress")!
    expect(progress.build("", [])).toContain("wuli_progress")
  })
})

describe("教练系统提示词：解题与出题解答统一生成交互式解题网页", () => {
  test("系统提示词包含完整流程与关键约束", () => {
    expect(AGENT_SYSTEM_PROMPT).toContain(SOLVE_PROTOCOL)
    expect(AGENT_SYSTEM_PROMPT).toContain("解题与出题解答：一律生成交互式解题网页")
    expect(AGENT_DESCRIPTION).toContain("每次出题或解题")
    expect(AGENT_DESCRIPTION).toContain("交互式解题网页")
    for (const kw of [
      "读题转录",
      "识别模型",
      "wuli_catalog",
      "wuli_card",
      "推导求解",
      "wuli_solution",
      "交互式解题网页",
      "分步解锁",
      "检验",
      "易错点",
      "绝不臆造",
      "引导模式",
      "read",
      "不自动修改掌握等级",
      "不要用 LaTeX",
      "Unicode",
      // 每次出题/解题的解答都以交互式网页呈现
      "每次出题或解题",
      "一律",
      "典型例题",
      "变式题",
      "随堂计算题",
      "出题阶段只呈现题目",
      "不泄露解析、答案和网页链接",
      "解答阶段必须生成网页",
      "仍先调用 `wuli_solution` 生成交互式解题网页",
      "不用生成解题网页",
      // 题目涉及图示必须带图
      "题目涉及图示必须带图",
      "wuli_question",
      "figures",
      "不能只写「如图所示」",
      "必须调用 `wuli_question` 生成带图的「题目卡」网页",
      "不要用 `quiz` 弹窗出带图的题",
      "带上与出题时相同的那组题图",
    ]) {
      expect(AGENT_SYSTEM_PROMPT).toContain(kw)
    }
  })

  test("铁律与教学步骤都落实：出题/解题的解答一律用 wuli_solution 生成网页", () => {
    expect(AGENT_SYSTEM_PROMPT).toContain("每次出题或解题，解答一律是交互式解题网页")
    expect(SOLVE_PROTOCOL).toContain("学生发来的题")
    expect(SOLVE_PROTOCOL).toContain("你出的题")
    expect(SOLVE_PROTOCOL).toContain("典型例题、变式题、随堂计算题")
    expect(SOLVE_PROTOCOL).toContain("每一道需要完整解答的题都配一个网页")
    expect(SOLVE_PROTOCOL).toContain("仅模型识别题")
    expect(AGENT_SYSTEM_PROMPT).toContain("**典型例题（出题 → 作答 → 网页解答）**")
    expect(AGENT_SYSTEM_PROMPT).toContain("让学生做的变式题同样")
    expect(AGENT_SYSTEM_PROMPT).toContain("计算题的讲评同样用 `wuli_solution` 生成交互式解题网页")
  })

  test("带图规则写进铁律、流程与工具清单：涉及图示的题出题用 wuli_question、解答用 figures", () => {
    expect(AGENT_SYSTEM_PROMPT).toContain("**题目涉及图示必须带图**")
    expect(SOLVE_PROTOCOL).toContain("题目涉及图示时必须带图")
    expect(SOLVE_PROTOCOL).toContain("不允许只在题干里写「如图所示」而不给图")
    expect(SOLVE_PROTOCOL).toContain("必须带上与出题时相同的那组题图")
    expect(SOLVE_PROTOCOL).toContain("wuli_question")
    expect(AGENT_SYSTEM_PROMPT).toContain("涉及图示时先用 `wuli_question` 生成带图的题目卡")
    expect(AGENT_SYSTEM_PROMPT).toContain("`wuli_question`：把一道要学生作答的题目生成为离线「题目卡」网页")
    expect(AGENT_SYSTEM_PROMPT).toContain("题目涉及图示时必须用 `figures` 带图")
    const shotPrompt = buildSolvePrompt("", ["problem.png"])
    expect(shotPrompt).toContain("figures[].path")
    expect(shotPrompt).toContain("不能只写文字描述")
    const textPrompt = buildSolvePrompt("如图所示，斜面倾角 30°，求加速度", [])
    expect(textPrompt).toContain("必须用 figures 带上题图")
    const learn = COMMANDS.find((c) => c.name === "wuli")!
    expect(learn.build("", [])).toContain("wuli_question")
    expect(learn.build("", [])).toContain("必须带图")
    expect(learn.build("斜面", [])).toContain("同一组题图")
  })

  test("流程放在「其他工具」之前，仍是单独可引用的一节", () => {
    expect(SOLVE_PROTOCOL.startsWith("# 解题与出题解答")).toBe(true)
    expect(AGENT_SYSTEM_PROMPT.indexOf(SOLVE_PROTOCOL)).toBeLessThan(AGENT_SYSTEM_PROMPT.indexOf("# 其他工具"))
  })
})

// ---------------------------------------------------------------------------
// 用假的插件上下文跑一遍 setup，确认注册与「附件转发」逻辑
// ---------------------------------------------------------------------------
interface FakeCommand {
  name: string
  description?: string
  execute: (input: { sessionID: string; prompt: { text?: string; files?: { uri: string; name?: string }[] }; delivery: "steer" | "queue" }) => Promise<void>
}
interface FakeTool {
  name: string
  execute: (input: unknown, context: { sessionID: string }) => Promise<{ content: string }>
}

describe("插件 setup（假上下文）", () => {
  let projectDir: string
  const commands = new Map<string, FakeCommand>()
  const tools = new Map<string, FakeTool>()
  const prompts: { sessionID: string; text: string; delivery: string; files?: { uri: string; name?: string }[] }[] = []
  const switched: { sessionID: string; agent: string }[] = []
  let agentSystem = ""
  let agentDescription = ""
  let agentMode = ""
  let namespace = ""

  beforeAll(async () => {
    projectDir = await mkdtemp(join(tmpdir(), "wuli-plugin-"))
    const ctx = {
      location: { directory: projectDir },
      agent: {
        transform: async (cb: (editor: { update: (id: string, fn: (agent: Record<string, string>) => void) => void }) => void) => {
          cb({
            update: (id, fn) => {
              if (id !== AGENT_ID) return
              const agent: Record<string, string> = {}
              fn(agent)
              agentDescription = agent.description ?? ""
              agentMode = agent.mode ?? ""
              agentSystem = agent.system ?? ""
            },
          })
        },
      },
      command: {
        transform: async (cb: (editor: { add: (def: FakeCommand) => void }) => void) => {
          cb({ add: (def) => void commands.set(def.name, def) })
        },
      },
      tool: {
        transform: async (cb: (editor: { namespace: (ns: { name: string; description: string }) => void; add: (tool: FakeTool) => void }) => void) => {
          cb({
            namespace: (ns) => void (namespace = ns.name),
            add: (tool) => void tools.set(tool.name, tool),
          })
        },
      },
      session: {
        switchAgent: async (input: { sessionID: string; agent: string }) => void switched.push(input),
        prompt: async (input: { sessionID: string; text: string; delivery: string; files?: { uri: string; name?: string }[] }) => void prompts.push(input),
      },
    }
    // 只需要上面用到的接口，其余字段插件不会访问
    await plugin.setup(ctx as unknown as Parameters<typeof plugin.setup>[0])
  })

  afterAll(async () => {
    await rm(projectDir, { recursive: true, force: true })
  })

  test("注册了 wuli agent（带本机路径与解题流程）", () => {
    expect(agentMode).toBe("primary")
    expect(agentDescription).toContain("物理模型教练")
    expect(agentSystem).toContain(SOLVE_PROTOCOL)
    expect(agentSystem).toContain(join(projectDir, ".opencode", "wuli-progress.json"))
    expect(agentSystem).toContain("web")
  })

  test("注册了 4 个命令与 wuli 命名空间下的 6 个工具（含带图出题的 wuli_question）", () => {
    expect([...commands.keys()].sort()).toEqual(["wuli", "wuli-id", "wuli-progress", "wuli-solve"])
    expect(namespace).toBe("wuli")
    expect([...tools.keys()].sort()).toEqual(["card", "catalog", "identify", "progress", "question", "solution"])
  })

  test("wuli_question 工具 execute 在项目目录生成带图题目卡网页（open:false 不弹浏览器）", async () => {
    const res = await tools.get("question")!.execute(
      {
        question: "如图所示，倾角 θ = 30° 的斜面上有一物块，求它下滑的加速度。",
        figures: [{ svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><polygon points="10,70 90,70 90,10" fill="none" stroke="#111"/></svg>', caption: "题图" }],
        open: false,
      },
      { sessionID: "ses_question" },
    )
    expect(res.content).toContain("已生成题目卡网页")
    expect(res.content).toContain("题图：1 张")
    expect(res.content).toContain("未能自动打开")
    expect(res.content).toContain(join(projectDir, ".opencode", "wuli-questions"))
  })

  test("/wuli-solve 带截图：切到 wuli agent，附件原样转发，引导词要求生成交互式解题网页", async () => {
    prompts.length = 0
    switched.length = 0
    const files = [{ uri: "file:///tmp/shot.png", name: "shot.png" }]
    await commands.get("wuli-solve")!.execute({
      sessionID: "ses_solve",
      prompt: { text: "/wuli-solve 只看第 2 问", files },
      delivery: "steer",
    })
    expect(switched).toEqual([{ sessionID: "ses_solve", agent: "wuli" }])
    expect(prompts.length).toBe(1)
    const sent = prompts[0]!
    expect(sent.sessionID).toBe("ses_solve")
    expect(sent.delivery).toBe("steer")
    expect(sent.files).toEqual(files)
    expect(sent.text).toContain("shot.png")
    expect(sent.text).toContain("题目截图解题")
    expect(sent.text).toContain("wuli_solution")
    expect(sent.text).toContain("交互式解题网页")
    expect(sent.text).toContain("只看第 2 问")
  })

  test("/wuli-solve 只给思路：走引导模式，不要求生成完整解答网页", async () => {
    prompts.length = 0
    const files = [{ uri: "file:///tmp/shot.png", name: "shot.png" }]
    await commands.get("wuli-solve")!.execute({
      sessionID: "ses_guide",
      prompt: { text: "/wuli-solve 只给思路", files },
      delivery: "steer",
    })
    const sent = prompts[0]!
    expect(sent.files).toEqual(files)
    expect(sent.text).toContain("引导模式")
    expect(sent.text).toContain("不要生成完整解答网页")
    expect(sent.text).toContain("只给思路")
    expect(sent.text).not.toContain("把解题过程生成为交互式解题网页")
  })

  test("/wuli 与 /wuli-id 引导词：前者要求例题/变式以交互式网页解答，后者声明识别题不用生成网页", async () => {
    prompts.length = 0
    await commands.get("wuli")!.execute({ sessionID: "ses_learn", prompt: { text: "/wuli 斜面" }, delivery: "queue" })
    expect(prompts[0]!.text).toContain("斜面")
    expect(prompts[0]!.text).toContain("wuli_solution")
    expect(prompts[0]!.text).toContain("交互式解题网页")
    expect(prompts[0]!.text).toContain("典型例题")
    await commands.get("wuli-id")!.execute({ sessionID: "ses_id", prompt: { text: "/wuli-id" }, delivery: "queue" })
    expect(prompts[1]!.text).toContain("不用生成解题网页")
    expect(prompts[1]!.text).not.toContain("wuli_solution")
  })

  test("/wuli-solve 没带截图：不传 files，并提示先发题目", async () => {
    prompts.length = 0
    await commands.get("wuli-solve")!.execute({ sessionID: "ses_solve", prompt: { text: "/wuli-solve" }, delivery: "queue" })
    const sent = prompts[0]!
    expect(sent.files).toBeUndefined()
    expect(sent.delivery).toBe("queue")
    expect(sent.text).toContain("没有附上图片")
  })

  test("附件没有 name 时用 uri 兜底；其它命令照常工作", async () => {
    prompts.length = 0
    await commands.get("wuli-solve")!.execute({
      sessionID: "ses_x",
      prompt: { text: "/wuli-solve", files: [{ uri: "file:///tmp/a.png" }] },
      delivery: "steer",
    })
    expect(prompts[0]!.text).toContain("file:///tmp/a.png")
    await commands.get("wuli-id")!.execute({ sessionID: "ses_y", prompt: { text: "/wuli-id 力学" }, delivery: "steer" })
    expect(prompts.length).toBe(2)
    expect(prompts[1]!.text).toContain("（分类：力学）")
    expect(prompts[1]!.files).toBeUndefined()
  })

  test("工具 execute 返回 content 文本", async () => {
    const res = await tools.get("card")!.execute({ model: "incline" }, { sessionID: "ses_z" })
    expect(res.content).toContain("# 斜面模型（incline）")
  })

  test("wuli_solution 工具 execute 在项目目录生成交互式解题网页（open:false 不弹浏览器）", async () => {
    const res = await tools.get("solution")!.execute(
      {
        title: "斜面滑块：求底端速度",
        problem: "一个物块从光滑斜面顶端由静止滑下，求底端速度。",
        models: ["incline"],
        steps: [
          { title: "识别模型", body: "用**斜面模型**。", hint: "沿斜面方向有哪些力？" },
          { title: "求速度", body: "v = √(2gL sinθ)。", formula: "v = √(2gL sinθ)" },
        ],
        answer: "v = √(2gL sinθ)",
        open: false,
      },
      { sessionID: "ses_solution" },
    )
    expect(res.content).toContain("已生成交互式解题网页：**斜面滑块：求底端速度**")
    expect(res.content).toContain("2 个步骤、0 道内嵌自测题")
    expect(res.content).toContain("未能自动打开")
    expect(res.content).toContain(join(projectDir, ".opencode", "wuli-solutions"))
  })
})
