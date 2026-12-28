import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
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

beforeAll(async () => {
  catalog = await loadCatalog(DATA_DIR)
  projectDir = await mkdtemp(join(tmpdir(), "wuli-test-"))
  tools = new Map(
    createTools({ catalog, projectDir, now: () => new Date("2026-01-02T03:04:05.000Z") }).map((t) => [t.name, t]),
  )
})

afterAll(async () => {
  await rm(projectDir, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(progressFile(projectDir), { force: true })
})

describe("工具注册", () => {
  test("注册 catalog / card / identify / progress 四个工具", () => {
    expect([...tools.keys()].sort()).toEqual(["card", "catalog", "identify", "progress"])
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
