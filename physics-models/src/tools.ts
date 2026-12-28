import { CATEGORIES, findModel, searchModels, shuffle, type Catalog, type SearchQuery } from "./catalog.ts"
import { displayName, renderCard, renderCatalogList, renderIdentifyItem, renderProgress } from "./format.ts"
import { LEVEL_LABEL, readProgress, writeProgress } from "./progress.ts"
import type { CategoryId, IdentifyItem } from "./types.ts"

export const NAMESPACE = "wuli"

export interface ToolRuntime {
  catalog: Catalog
  /** 学生工作目录（.opencode/wuli-progress.json 所在目录） */
  projectDir: string
  now: () => Date
}

export interface ToolSpec {
  /** 不带命名空间的工具名，模型看到的是 wuli_<name> */
  name: string
  description: string
  input: Record<string, unknown>
  run: (input: Record<string, unknown>, call: { sessionID: string }) => Promise<string>
}

const str = (description: string) => ({ type: "string", description })
const optionalStr = (description: string) => ({ type: "string", description })

const CATEGORY_IDS = CATEGORIES.map((c) => c.id) as [CategoryId, ...CategoryId[]]

function optionalText(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key]
  if (value === undefined || value === null) return undefined
  const text = String(value).trim()
  return text || undefined
}

function pickIdentify(catalog: Catalog, input: Record<string, unknown>): IdentifyItem {
  const modelId = optionalText(input, "model")
  const category = optionalText(input, "category") as CategoryId | undefined
  const exclude = Array.isArray(input.exclude) ? (input.exclude as unknown[]).map(String) : []
  let pool = catalog.identify.filter((item) => {
    if (exclude.includes(item.id)) return false
    if (modelId && item.model !== modelId) return false
    if (category && catalog.models.find((m) => m.id === item.model)?.category !== category) return false
    return true
  })
  if (!pool.length && exclude.length) pool = catalog.identify.filter((item) => !modelId || item.model === modelId)
  if (!pool.length) pool = catalog.identify
  if (!pool.length) throw new Error("识别题库为空：请在 data/identify.json 中添加题目。")
  return pool[Math.floor(Math.random() * pool.length)]!
}

/** 把选项顺序打乱，但保持正确答案可被读出（renderIdentifyItem 会按顺序重排字母）。 */
function shuffledItem(item: IdentifyItem): IdentifyItem {
  const order = shuffle(item.options.map((_, i) => i))
  const options = order.map((i) => item.options[i]!)
  // renderIdentifyItem 按 options 顺序显示，答案用 model 名匹配，所以不用改 model
  return { ...item, options }
}

export function createTools(rt: ToolRuntime): ToolSpec[] {
  const { catalog, projectDir, now } = rt

  const catalogTool: ToolSpec = {
    name: "catalog",
    description:
      "检索高中物理模型库。可按分类(category)、标签(tag)、关键词(query)过滤，返回模型 id、名称、难度和一句话本质。讲任何模型前先用它或 wuli_card 定位。",
    input: {
      type: "object",
      properties: {
        category: { type: "string", enum: [...CATEGORY_IDS], description: "分类：mechanics 力学 / electromagnetism 电磁学 / thermal-optics-atom 热学·光学·原子物理" },
        tag: optionalStr("按标签过滤，如 牛顿第二定律、动量守恒、洛伦兹力"),
        query: optionalStr("关键词，如 斜面、传送带、带电粒子、导轨"),
      },
      additionalProperties: false,
    },
    run: async (input) => {
      const query: SearchQuery = {}
      const category = optionalText(input, "category") as CategoryId | undefined
      if (category) query.category = category
      const tag = optionalText(input, "tag")
      if (tag) query.tag = tag
      const q = optionalText(input, "query")
      if (q) query.query = q
      const found = searchModels(catalog, query)
      const progress = await readProgress(projectDir)
      const header = `共 ${catalog.models.length} 个模型，匹配 ${found.length} 个：`
      return `${header}\n\n${renderCatalogList(found, progress)}\n\n用 \`wuli_card(model="<id>")\` 读取完整模型卡片。`
    },
  }

  const cardTool: ToolSpec = {
    name: "card",
    description:
      "读取一个高中物理模型的完整卡片：识别特征、物理本质、核心规律、核心方程、标准步骤、变式、易错点、典型例题、关联模型。model 可传 id、模型名或别名（如 incline / 斜面 / 板块）。",
    input: {
      type: "object",
      properties: { model: str("模型 id、名称或别名") },
      required: ["model"],
      additionalProperties: false,
    },
    run: async (input) => {
      const q = String(input.model ?? "").trim()
      if (!q) return "请提供 model（模型 id、名称或别名）。"
      const card = findModel(catalog, q)
      if (!card) {
        const names = catalog.models.map((m) => `${m.name}(${m.id})`).join("、")
        return `没有找到模型「${q}」。可用模型：${names}。可以先调用 wuli_catalog 检索。`
      }
      return renderCard(card, catalog)
    },
  }

  const identifyTool: ToolSpec = {
    name: "identify",
    description:
      "取一道「模型识别」训练题：给出情境与 4 个模型选项，并附上正确答案、题眼和解析（仅供你批改用，出题时不要泄露）。可选参数 model / category / exclude。请用 quiz 工具把它出给学生。",
    input: {
      type: "object",
      properties: {
        model: optionalStr("只出指向某个模型的识别题（模型 id）"),
        category: optionalStr("只出某个分类的识别题"),
        exclude: { type: "array", items: { type: "string" }, description: "最近出过的题目 id，避免重复" },
      },
      additionalProperties: false,
    },
    run: async (input) => {
      const raw = pickIdentify(catalog, input)
      const item = shuffledItem(raw)
      const body = renderIdentifyItem(item, catalog, true)
      const options = item.options.map((id) => displayName(catalog, id))
      return [
        "下面是给**你**的教师版题目（含答案）。用 quiz 出题时：",
        `- question 用「情境」原文（可以加一句「这主要是什么模型？」）`,
        `- options 依次为：${options.map((o) => `「${o}」`).join("、")}`,
        `- correctAnswer 填「${displayName(catalog, item.model)}」`,
        "- explanation 用题眼 + 解析（学生在 quiz 里提交后才看得到）",
        "",
        body,
      ].join("\n")
    },
  }

  const progressTool: ToolSpec = {
    name: "progress",
    description:
      "查询或记录学习进度。action=get 查看；action=mark 记录/更新某个模型的掌握等级 level（1 认得出来 / 2 会套用 / 3 能讲清），可带 note；action=recordIdentify 记录一次识别训练结果（model 为正确答案模型 id，correct 为是否答对）。",
    input: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["get", "mark", "recordIdentify", "reset"], description: "操作类型：get 查看 / mark 记录模型掌握等级 / recordIdentify 记录一次识别训练 / reset 清空" },
        model: optionalStr("模型 id（mark / recordIdentify 必填）"),
        level: { type: "number", enum: [1, 2, 3], description: "掌握等级：1/2/3" },
        note: optionalStr("备注：薄弱点、错因等"),
        correct: { type: "boolean", description: "recordIdentify：是否答对" },
      },
      required: ["action"],
      additionalProperties: false,
    },
    run: async (input) => {
      const action = String(input.action ?? "get")
      const progress = await readProgress(projectDir)
      if (action === "get") return renderProgress(progress, catalog)
      const modelQuery = optionalText(input, "model")
      if (action === "reset") {
        const fresh = { learned: {}, identify: { attempts: 0, correct: 0, wrongModels: {} }, updatedAt: now().toISOString() }
        await writeProgress(projectDir, fresh)
        return "已清空学习进度。"
      }
      if (action === "mark") {
        if (!modelQuery) return "mark 需要提供 model（模型 id）。"
        const card = findModel(catalog, modelQuery)
        if (!card) return `没有找到模型「${modelQuery}」，请先用 wuli_catalog 查 id。`
        const level = Number(input.level)
        if (![1, 2, 3].includes(level)) return "mark 需要提供 level：1、2 或 3。"
        const note = optionalText(input, "note")
        progress.learned[card.id] = { level: level as 1 | 2 | 3, ...(note ? { note } : {}), at: now().toISOString() }
        progress.updatedAt = now().toISOString()
        await writeProgress(projectDir, progress)
        return `已记录：**${card.name}** → ${LEVEL_LABEL[level]}${note ? `（${note}）` : ""}\n\n${renderProgress(progress, catalog)}`
      }
      if (action === "recordIdentify") {
        if (!modelQuery) return "recordIdentify 需要提供 model（正确答案的模型 id）。"
        const card = findModel(catalog, modelQuery)
        const correct = input.correct !== false
        progress.identify.attempts += 1
        if (correct) progress.identify.correct += 1
        else if (card) progress.identify.wrongModels[card.id] = (progress.identify.wrongModels[card.id] ?? 0) + 1
        progress.updatedAt = now().toISOString()
        await writeProgress(projectDir, progress)
        const rate = Math.round((progress.identify.correct / progress.identify.attempts) * 100)
        return `已记录识别训练：${correct ? "答对 ✅" : `答错 ❌（正确答案：${card?.name ?? modelQuery}）`}。累计 ${progress.identify.correct}/${progress.identify.attempts}（${rate}%）。`
      }
      return `未知 action：${action}。可用：get、mark、recordIdentify。`
    },
  }

  return [catalogTool, cardTool, identifyTool, progressTool]
}
