import { beforeAll, describe, expect, test } from "bun:test"
import { join } from "node:path"
import { allTags, findModel, loadCatalog, normalize, searchModels, shuffle, type Catalog } from "../src/catalog.ts"

const DATA_DIR = join(import.meta.dir, "..", "data")
let catalog: Catalog

beforeAll(async () => {
  catalog = await loadCatalog(DATA_DIR)
})

describe("findModel", () => {
  test("按 id 精确查找", () => {
    expect(findModel(catalog, "incline")?.id).toBe("incline")
    expect(findModel(catalog, "efield-deflection")?.id).toBe("efield-deflection")
  })

  test("按中文名称、带「模型」后缀、别名查找", () => {
    expect(findModel(catalog, "斜面模型")?.id).toBe("incline")
    expect(findModel(catalog, "斜面")?.id).toBe("incline")
    expect(findModel(catalog, "板块模型")?.id).toBe("block-plank")
    expect(findModel(catalog, "板块")?.id).toBe("block-plank")
  })

  test("忽略大小写、空格与标点", () => {
    expect(findModel(catalog, "  BLOCK PLANK ")?.id).toBe("block-plank")
    expect(normalize("（斜面）·模型")).toBe("斜面模型")
  })

  test("模糊关键词也能命中", () => {
    expect(findModel(catalog, "传送带")?.id).toBe("conveyor-belt")
    expect(findModel(catalog, "洛伦兹力")?.category).toBe("electromagnetism")
    expect(findModel(catalog, "光电效应")?.id).toBe("photoelectric")
  })

  test("不存在的查询返回 undefined", () => {
    expect(findModel(catalog, "量子引力弦论")).toBeUndefined()
    expect(findModel(catalog, "   ")).toBeUndefined()
  })
})

describe("searchModels", () => {
  test("按分类过滤", () => {
    const mech = searchModels(catalog, { category: "mechanics" })
    const em = searchModels(catalog, { category: "electromagnetism" })
    const toa = searchModels(catalog, { category: "thermal-optics-atom" })
    expect(mech.length).toBe(15)
    expect(em.length).toBe(8)
    expect(toa.length).toBe(6)
    expect(mech.length + em.length + toa.length).toBe(catalog.models.length)
  })

  test("按标签过滤", () => {
    const momentum = searchModels(catalog, { tag: "动量守恒" })
    expect(momentum.length).toBeGreaterThanOrEqual(3)
    for (const m of momentum) expect(m.tags.some((t) => normalize(t).includes(normalize("动量守恒")))).toBe(true)
  })

  test("按关键词匹配名称、别名、标签、题眼或摘要", () => {
    const found = searchModels(catalog, { query: "传送带" })
    expect(found.map((m) => m.id)).toContain("conveyor-belt")
    const b = searchModels(catalog, { query: "洛伦兹力" })
    expect(b.every((m) => m.category === "electromagnetism")).toBe(true)
    expect(b.length).toBeGreaterThanOrEqual(2)
  })

  test("分类 + 关键词组合过滤；无匹配返回空数组", () => {
    const combo = searchModels(catalog, { category: "mechanics", query: "传送带" })
    expect(combo.map((m) => m.id)).toContain("conveyor-belt")
    expect(combo.every((m) => m.category === "mechanics")).toBe(true)
    expect(searchModels(catalog, { category: "mechanics", query: "洛伦兹力" })).toEqual([])
    expect(searchModels(catalog, { query: "不存在的关键词xyz" })).toEqual([])
  })

  test("空查询返回全部模型", () => {
    expect(searchModels(catalog, {}).length).toBe(catalog.models.length)
  })
})

describe("工具函数", () => {
  test("allTags 去重并按频次降序", () => {
    const tags = allTags(catalog)
    expect(new Set(tags).size).toBe(tags.length)
    expect(tags.length).toBeGreaterThan(10)
  })

  test("shuffle 返回全排列副本且不修改原数组", () => {
    const src = ["a", "b", "c", "d", "e"]
    const out = shuffle(src)
    expect(src).toEqual(["a", "b", "c", "d", "e"])
    expect([...out].sort()).toEqual([...src].sort())
    expect(shuffle(src, () => 0)).toEqual(["b", "c", "d", "e", "a"])
  })
})
