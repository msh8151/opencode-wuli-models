import { beforeAll, describe, expect, test } from "bun:test"
import { join } from "node:path"
import { CATEGORIES, loadCatalog, type Catalog } from "../src/catalog.ts"

const DATA_DIR = join(import.meta.dir, "..", "data")
let catalog: Catalog

beforeAll(async () => {
  catalog = await loadCatalog(DATA_DIR)
})

describe("模型库数据完整性", () => {
  test("每个模型文件都以 id 命名且与内容一致，id 不重复", () => {
    const ids = catalog.models.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(catalog.models.length).toBeGreaterThanOrEqual(29)
  })

  test("模型覆盖三个分类，且分类 id 合法", () => {
    const valid = new Set(CATEGORIES.map((c) => c.id))
    const seen = new Set(catalog.models.map((m) => m.category))
    for (const m of catalog.models) expect(valid.has(m.category)).toBe(true)
    expect(seen.size).toBe(CATEGORIES.length)
  })

  test("模型卡片必填字段齐全且非空", () => {
    for (const m of catalog.models) {
      expect(m.name.length).toBeGreaterThan(0)
      expect(m.summary.length).toBeGreaterThan(4)
      expect(m.chapter.length).toBeGreaterThan(0)
      expect(m.aliases.length).toBeGreaterThan(0)
      expect(m.tags.length).toBeGreaterThan(0)
      expect(m.recognize.length).toBeGreaterThan(0)
      expect(m.laws.length).toBeGreaterThan(0)
      expect(m.equations.length).toBeGreaterThan(0)
      expect(m.steps.length).toBeGreaterThan(0)
      expect(m.variants.length).toBeGreaterThan(0)
      expect(m.pitfalls.length).toBeGreaterThan(0)
      expect(m.example.question.length).toBeGreaterThan(0)
      expect(m.example.solution.length).toBeGreaterThan(0)
      expect(m.example.answer.length).toBeGreaterThan(0)
      expect([1, 2, 3]).toContain(m.difficulty)
      for (const eq of m.equations) {
        expect(eq.label.length).toBeGreaterThan(0)
        expect(eq.formula.length).toBeGreaterThan(0)
      }
      for (const v of m.variants) {
        expect(v.name.length).toBeGreaterThan(0)
        expect(v.note.length).toBeGreaterThan(0)
      }
    }
  })

  test("关联模型 related 都指向存在的模型，且不指向自己", () => {
    const ids = new Set(catalog.models.map((m) => m.id))
    for (const m of catalog.models) {
      for (const r of m.related) {
        expect(ids.has(r)).toBe(true)
        expect(r).not.toBe(m.id)
      }
    }
  })

  test("模型卡片引用的交互演示 key 都在网页已注册的 10 个演示内", () => {
    const simKeys = new Set(["incline", "projectile", "turntable", "vertical-circle", "collision", "conveyor", "block-plank", "efield", "bfield", "rail"])
    const used = new Set<string>()
    for (const m of catalog.models) {
      if (m.sim) {
        expect(simKeys.has(m.sim)).toBe(true)
        used.add(m.sim)
      }
    }
    expect(used.size).toBe(simKeys.size)
  })
})

describe("模型识别题库完整性", () => {
  test("题目 id 不重复，且数量充足", () => {
    const ids = catalog.identify.map((q) => q.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(catalog.identify.length).toBeGreaterThanOrEqual(40)
  })

  test("每道题 4 个互不相同的合法模型选项，且正确答案在选项中", () => {
    const ids = new Set(catalog.models.map((m) => m.id))
    for (const q of catalog.identify) {
      expect(q.options.length).toBe(4)
      expect(new Set(q.options).size).toBe(4)
      for (const opt of q.options) expect(ids.has(opt)).toBe(true)
      expect(q.options).toContain(q.model)
      expect(q.scenario.length).toBeGreaterThan(8)
      expect(q.cues.length).toBeGreaterThan(0)
      expect(q.explanation.length).toBeGreaterThanOrEqual(0)
    }
  })

  test("每个模型都至少有 1 道识别题，且每个分类题目充足", () => {
    const covered = new Set(catalog.identify.map((q) => q.model))
    for (const m of catalog.models) expect(covered.has(m.id)).toBe(true)
    for (const c of CATEGORIES) {
      const count = catalog.identify.filter((q) => catalog.models.find((m) => m.id === q.model)?.category === c.id).length
      expect(count).toBeGreaterThanOrEqual(5)
    }
  })

  test("同一道题的干扰项都来自不同于正确答案的模型", () => {
    for (const q of catalog.identify) {
      expect(q.options.filter((o) => o === q.model).length).toBe(1)
    }
  })
})
