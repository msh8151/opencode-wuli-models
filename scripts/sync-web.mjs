// 把 physics-models/data 里的模型库同步为网页可直接 <script> 加载的 web/data.js
// 用法：bun scripts/sync-web.mjs（或 node scripts/sync-web.mjs）
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const dataDir = join(root, "physics-models", "data")
const webDir = join(root, "web")
mkdirSync(webDir, { recursive: true })

const categories = [
  { id: "mechanics", name: "力学", icon: "⚙️" },
  { id: "electromagnetism", name: "电磁学", icon: "⚡" },
  { id: "thermal-optics-atom", name: "热学 · 光学 · 原子物理", icon: "🌡️" },
]

// 网页列表与 AI 教练推荐的学习顺序：先力学，再电磁学，再热光原；未列出的新模型按字母序排在后面
const MODEL_ORDER = [
  "incline",
  "connected-bodies",
  "conveyor-belt",
  "block-plank",
  "spring-model",
  "rope-rod-velocity",
  "projectile",
  "horizontal-circle",
  "vertical-circle",
  "celestial",
  "locomotive-start",
  "collision",
  "chase-meet",
  "shm",
  "work-energy",
  "efield-deflection",
  "bfield-circle",
  "composite-fields",
  "capacitor-dynamic",
  "rail-single",
  "rail-double",
  "loop-magnetic",
  "transformer",
  "gas-liquid-piston",
  "refraction-tir",
  "interference-diffraction",
  "energy-levels",
  "photoelectric",
  "nuclear",
]
const orderIndex = new Map(MODEL_ORDER.map((id, i) => [id, i]))

const modelsDir = join(dataDir, "models")
const files = readdirSync(modelsDir).filter((f) => f.endsWith(".json")).sort()
const models = files
  .map((f) => JSON.parse(readFileSync(join(modelsDir, f), "utf8")))
  .sort((a, b) => (orderIndex.get(a.id) ?? 9999) - (orderIndex.get(b.id) ?? 9999) || a.id.localeCompare(b.id))
const identify = JSON.parse(readFileSync(join(dataDir, "identify.json"), "utf8"))

// ---- 校验 ----
const errors = []
const ids = new Set()
for (const m of models) {
  if (ids.has(m.id)) errors.push(`重复的模型 id：${m.id}`)
  ids.add(m.id)
  if (!categories.some((c) => c.id === m.category)) errors.push(`${m.id}: 未知分类 ${m.category}`)
  for (const key of ["name", "summary", "essence", "recognize", "laws", "equations", "steps", "variants", "pitfalls", "example"]) {
    if (m[key] === undefined) errors.push(`${m.id}: 缺少字段 ${key}`)
  }
}
for (const m of models) {
  for (const r of m.related ?? []) if (!ids.has(r)) errors.push(`${m.id}: related 指向不存在的模型 ${r}`)
  if (m.sim && !["incline", "projectile", "turntable", "vertical-circle", "collision", "conveyor", "block-plank", "efield", "bfield", "rail"].includes(m.sim)) {
    errors.push(`${m.id}: 未知 sim key ${m.sim}`)
  }
}
const qids = new Set()
for (const q of identify) {
  if (qids.has(q.id)) errors.push(`重复的识别题 id：${q.id}`)
  qids.add(q.id)
  if (!ids.has(q.model)) errors.push(`识别题 ${q.id}: 正确答案模型不存在 ${q.model}`)
  if (!q.options.includes(q.model)) errors.push(`识别题 ${q.id}: 选项里没有正确答案`)
  if (q.options.length !== 4) errors.push(`识别题 ${q.id}: 选项数量应为 4`)
  if (new Set(q.options).size !== q.options.length) errors.push(`识别题 ${q.id}: 选项重复`)
  for (const o of q.options) if (!ids.has(o)) errors.push(`识别题 ${q.id}: 选项模型不存在 ${o}`)
}
const covered = new Set(identify.map((q) => q.model))
for (const m of models) if (!covered.has(m.id)) errors.push(`${m.id}: 没有对应的识别训练题`)

if (errors.length) {
  console.error("同步失败：")
  for (const e of errors) console.error("  - " + e)
  process.exit(1)
}

const payload = {
  generatedAt: new Date().toISOString(),
  categories,
  models,
  identify,
}
writeFileSync(join(webDir, "data.json"), JSON.stringify(payload, null, 2) + "\n", "utf8")
const js = `/* 自动生成，请勿手改：修改 physics-models/data 后运行 bun scripts/sync-web.mjs */\nwindow.WULI_DATA = ${JSON.stringify(payload)};\n`
writeFileSync(join(webDir, "data.js"), js, "utf8")
console.log(`已同步 ${models.length} 个模型、${identify.length} 道识别题 → web/data.js（${(js.length / 1024).toFixed(1)} KB）`)
