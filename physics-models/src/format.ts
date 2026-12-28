import { CATEGORIES, categoryName, type Catalog } from "./catalog.ts"
import { LEVEL_LABEL } from "./progress.ts"
import type { IdentifyItem, ModelCard, Progress } from "./types.ts"

const stars = (n: number) => "⭐".repeat(n)

export function displayName(catalog: Catalog, id: string): string {
  return catalog.models.find((m) => m.id === id)?.name ?? id
}

export function renderCard(card: ModelCard, catalog: Catalog): string {
  const lines: string[] = []
  lines.push(`# ${card.name}（${card.id}）`)
  const meta = [
    `**分类**：${categoryName(card.category)}`,
    `**章节**：${card.chapter}`,
    `**难度**：${stars(card.difficulty)}`,
    card.tags.length ? `**标签**：${card.tags.join(" / ")}` : "",
    card.sim ? `**交互演示**：\`${card.sim}\`（web/index.html → 演示）` : "",
  ].filter(Boolean)
  lines.push(meta.join(" ｜ "))
  lines.push("")
  lines.push(`> **一句话本质**：${card.summary}`)
  lines.push("")
  lines.push("## 识别特征（题眼）")
  for (const r of card.recognize) lines.push(`- ${r}`)
  lines.push("")
  lines.push("## 物理本质")
  lines.push(card.essence)
  lines.push("")
  lines.push("## 核心规律")
  for (const l of card.laws) lines.push(`- ${l}`)
  lines.push("")
  lines.push("## 核心方程")
  card.equations.forEach((eq, i) => {
    lines.push(`${i + 1}. **${eq.label}**：\`${eq.formula}\`${eq.note ? ` —— ${eq.note}` : ""}`)
  })
  lines.push("")
  lines.push("## 标准解题步骤")
  card.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`))
  lines.push("")
  lines.push("## 常见变式")
  for (const v of card.variants) lines.push(`- **${v.name}**：${v.note}`)
  lines.push("")
  lines.push("## 易错点")
  for (const p of card.pitfalls) lines.push(`- ${p}`)
  lines.push("")
  lines.push("## 典型例题")
  lines.push(`**题目**：${card.example.question}`)
  lines.push("")
  lines.push(`**解析**：${card.example.solution}`)
  lines.push("")
  lines.push(`**答案**：${card.example.answer}`)
  lines.push("")
  if (card.related.length) {
    lines.push("## 关联模型")
    for (const id of card.related) lines.push(`- ${displayName(catalog, id)}（\`${id}\`）`)
  }
  return lines.join("\n")
}

export function renderCatalogList(models: ModelCard[], progress?: Progress): string {
  if (!models.length) return "没有匹配的物理模型。"
  const lines: string[] = []
  for (const c of CATEGORIES) {
    const own = models.filter((m) => m.category === c.id)
    if (!own.length) continue
    lines.push(`## ${c.icon} ${c.name}`)
    for (const m of own) {
      const level = progress?.learned[m.id]?.level
      const mark = level ? `（已学 L${level}）` : ""
      lines.push(`- **${m.name}** \`${m.id}\` ${stars(m.difficulty)}${mark} — ${m.summary}`)
    }
    lines.push("")
  }
  return lines.join("\n").trim()
}

export function renderIdentifyItem(item: IdentifyItem, catalog: Catalog, showAnswer: boolean): string {
  const lines: string[] = []
  lines.push(`### 模型识别题（${item.id}）`)
  lines.push("")
  lines.push(`**情境**：${item.scenario}`)
  lines.push("")
  lines.push("**选项**：")
  item.options.forEach((id, i) => lines.push(`${String.fromCharCode(65 + i)}. ${displayName(catalog, id)}`))
  if (showAnswer) {
    lines.push("")
    lines.push(`**正确答案**：${displayName(catalog, item.model)}（\`${item.model}\`）`)
    lines.push("")
    lines.push("**题眼**：")
    for (const cue of item.cues) lines.push(`- ${cue}`)
    lines.push("")
    lines.push(`**解析**：${item.explanation}`)
  }
  return lines.join("\n")
}

export function renderProgress(progress: Progress, catalog: Catalog): string {
  const learned = Object.entries(progress.learned)
  const lines: string[] = []
  lines.push("## 高中物理模型学习进度")
  lines.push(`- 已记录模型：${learned.length} / ${catalog.models.length}`)
  const rate = progress.identify.attempts ? Math.round((progress.identify.correct / progress.identify.attempts) * 100) : 0
  lines.push(`- 模型识别训练：${progress.identify.correct} / ${progress.identify.attempts} 正确（${rate}%）`)
  const weak = Object.entries(progress.identify.wrongModels).sort((a, b) => b[1] - a[1]).slice(0, 5)
  if (weak.length) {
    lines.push(`- 识别薄弱：${weak.map(([id, n]) => `${displayName(catalog, id)}×${n}`).join("、")}`)
  }
  lines.push("")
  if (!learned.length) {
    lines.push("还没有学习记录。用 `/wuli` 开始学第一个模型，或用 `/wuli-id` 做模型识别训练。")
    return lines.join("\n")
  }
  for (const c of CATEGORIES) {
    const own = learned.filter(([id]) => catalog.models.find((m) => m.id === id)?.category === c.id)
    if (!own.length) continue
    lines.push(`### ${c.icon} ${c.name}`)
    for (const [id, entry] of own.sort((a, b) => b[1].level - a[1].level)) {
      lines.push(`- **${displayName(catalog, id)}**：${LEVEL_LABEL[entry.level]}${entry.note ? ` —— ${entry.note}` : ""}`)
    }
    lines.push("")
  }
  return lines.join("\n").trim()
}
