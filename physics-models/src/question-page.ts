// 把一道「要学生作答的题目」渲染成离线题目卡网页：只有题干 + 题图 + 已知量 + 选项，不含答案与解析。
// 题目涉及图示（如图、图甲、装置图、电路图、图像……）时出题必须带图：由 wuli_question 把图片内联进页面。

import { existsSync } from "node:fs"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import type { SolutionFigure } from "./solution-page.ts"
import {
  MISSING_FIGURE_ISSUE,
  SolutionValidationError,
  formatLocalTime,
  normalizeFigures,
  openInDefaultBrowser,
  problemNeedsFigure,
  shortHash,
  stampOf,
  type OpenFile,
} from "./solutions.ts"

export interface QuestionData {
  title: string
  question: string
  /** 题图（已内联为 data URI） */
  figures: SolutionFigure[]
  given: string[]
  /** 选择题选项（只写选项文字，不标答案） */
  options: string[]
}

export interface QuestionPageOptions {
  pageId: string
  generatedAt?: string
}

export interface WriteQuestionOptions {
  projectDir: string
  now: () => Date
  openFile?: OpenFile
  /** 默认 true：生成后自动用默认浏览器打开 */
  open?: boolean
}

export interface WriteQuestionResult {
  file: string
  fileUrl: string
  title: string
  figures: number
  opened: boolean
  openError?: string
}

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/** 极简行内标记：**粗体**、`代码`、换行；先转义再替换，安全。 */
function rich(text: string): string {
  return escHtml(text)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\r?\n/g, "<br>")
}

function figureHtml(fig: SolutionFigure): string {
  const alt = fig.alt || fig.caption || "题图"
  const caption = fig.caption ? `<figcaption>${rich(fig.caption)}</figcaption>` : ""
  return `<figure class="problem-figure"><img src="${escHtml(fig.src)}" alt="${escHtml(alt)}" loading="eager">${caption}</figure>`
}

const LETTERS = "ABCDEFGH"

const QUESTION_CSS = `
:root{--ink:#18213a;--muted:#64708c;--line:#dfe6f3;--bg:#f2f5fb;--card:#fff;--brand:#2557d6;--teal:#0e9384}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.75 "Segoe UI","PingFang SC","Microsoft YaHei",system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:900px;margin:0 auto;padding:0 18px}
.top{background:#fff;border-bottom:1px solid var(--line)}
.top-inner{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0}
.brand{display:flex;align-items:center;gap:10px}
.logo{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;color:#fff;font-weight:800;font-size:19px;background:linear-gradient(135deg,#2557d6,#0e9384);box-shadow:0 6px 14px rgba(37,87,214,.25)}
.brand b{display:block;font-size:16px;line-height:1.25}
.brand small{display:block;color:var(--muted);font-size:11.5px;letter-spacing:.03em}
.top-meta{color:var(--muted);font-size:12.5px;background:#f2f5fb;border:1px solid var(--line);padding:5px 11px;border-radius:999px;white-space:nowrap}
main{padding:24px 18px 34px}
.hero{margin-bottom:16px}
.kicker{display:inline-flex;align-items:center;gap:6px;color:#0b6b61;background:#e5f6f3;border:1px solid #c6ebe4;border-radius:999px;padding:4px 12px;font-size:12.5px;font-weight:700}
h1{font-size:clamp(22px,3.2vw,30px);line-height:1.3;margin:10px 0 8px;letter-spacing:-.01em;overflow-wrap:anywhere}
.sub{color:var(--muted);font-size:14px;margin:0}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px rgba(24,33,58,.05);padding:20px 22px;margin-bottom:16px}
.card h2{font-size:16.5px;margin:0 0 10px;display:flex;align-items:center;gap:6px}
.problem-text{font-size:15.5px;line-height:1.9;overflow-wrap:anywhere}
.figures{display:grid;gap:12px;margin-top:14px}
.figures.multi{grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.problem-figure{margin:0;padding:10px;border:1px solid var(--line);border-radius:13px;background:#fbfcff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px}
.problem-figure img{display:block;max-width:100%;height:auto;max-height:440px;border-radius:8px;background:#fff}
.figures.single .problem-figure img{max-height:480px}
.problem-figure figcaption{font-size:13px;font-weight:700;color:var(--muted);text-align:center;line-height:1.6;overflow-wrap:anywhere}
.given{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;padding-top:13px;border-top:1px dashed var(--line)}
.given-chip{font-size:13px;font-weight:700;color:#0b3b8c;background:#eef3ff;border:1px solid #d6e1fb;border-radius:9px;padding:3px 10px}
.opts{list-style:none;margin:16px 0 0;padding:0;display:grid;gap:8px}
.opts li{display:flex;align-items:flex-start;gap:9px;border:1.5px solid #dfe6f3;background:#fbfcff;border-radius:11px;padding:9px 12px;font-size:14.5px;font-weight:600;line-height:1.7;overflow-wrap:anywhere}
.opt-letter{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:7px;background:#eef3ff;color:var(--brand);font-size:12.5px;font-weight:800;margin-top:1px}
.howto{padding:14px 18px;border-radius:13px;background:linear-gradient(135deg,#eafaf4,#eef8ff);border:1px solid #bfe8da;font-size:14px;line-height:1.85;color:#0c4a3d;overflow-wrap:anywhere}
.page-foot{color:var(--muted);font-size:12.5px;text-align:center;padding:6px 0 0;line-height:1.9}
@media (max-width:640px){
  .card{padding:16px 15px;border-radius:14px}
  .top-meta{display:none}
  .figures.multi{grid-template-columns:1fr}
  .problem-figure img,.figures.single .problem-figure img{max-height:320px}
}
@media print{
  body{background:#fff}
  .top,.howto{display:none!important}
  .card{box-shadow:none;break-inside:avoid}
  .problem-figure{break-inside:avoid}
}
`

/** 生成离线题目卡 HTML（只有题目与题图，不含答案、解析或解题步骤）。 */
export function renderQuestionPage(data: QuestionData, options: QuestionPageOptions): string {
  const figures = data.figures ?? []
  const figuresHtml = figures.length
    ? `\n      <div class="figures${figures.length === 1 ? " single" : " multi"}">${figures.map(figureHtml).join("")}</div>`
    : ""
  const given = data.given.length
    ? `\n      <div class="given">${data.given.map((g) => `<span class="given-chip">${escHtml(g)}</span>`).join("")}</div>`
    : ""
  const optionsHtml = data.options.length
    ? `\n      <ol class="opts">${data.options
        .map((o, i) => `\n        <li><span class="opt-letter">${LETTERS[i] ?? i + 1}</span><span>${rich(o)}</span></li>`)
        .join("")}\n      </ol>`
    : ""
  const stamp = options.generatedAt ? `生成时间：${escHtml(options.generatedAt)} · ` : ""
  return `<!doctype html>
<html lang="zh-CN" data-page-id="${escHtml(options.pageId)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(data.title)} · 题目卡 · 物理模型教练</title>
<style>${QUESTION_CSS}</style>
</head>
<body>
<header class="top">
  <div class="wrap top-inner">
    <div class="brand"><span class="logo">物</span><div><b>物理模型教练</b><small>题目卡 · WULI</small></div></div>
    <div class="top-meta">先自己想 · 再作答 · 最后看网页讲解</div>
  </div>
</header>
<main class="wrap">
  <section class="hero">
    <span class="kicker">📝 随堂练习</span>
    <h1>${rich(data.title)}</h1>
    <p class="sub">先自己读题、画图分析、动笔算一算，再回到对话里把你的答案或思路告诉教练。</p>
  </section>

  <section class="card problem">
    <h2>📋 题目</h2>
    <div class="problem-text">${rich(data.question)}</div>${figuresHtml}${given}${optionsHtml}
  </section>

  <section class="howto">✍️ 回到对话里作答（答案 / 思路 / 哪一步卡住了都可以）。教练批改点评后，会用「交互式解题网页」分步讲解这道题。本页只呈现题目与题图，不含答案与解析。</section>

  <div class="page-foot">${stamp}由「物理模型教练」根据题目生成 · 本页离线可用</div>
</main>
</body>
</html>
`
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined
}

function cleanText(value: unknown): string {
  if (typeof value === "string") return value.replace(/\r\n?/g, "\n").trim()
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return ""
}

function textList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => cleanText(item)).filter(Boolean)
  const one = cleanText(value)
  return one ? [one] : []
}

function defaultTitle(question: string): string {
  const first = question.split("\n")[0]!.replace(/\*\*/g, "").replace(/`/g, "").trim()
  if (!first) return "随堂练习"
  return first.length > 26 ? first.slice(0, 26) + "…" : first
}

/** 校验并规范化 wuli_question 的输入；不合法抛 SolutionValidationError。 */
export function prepareQuestion(input: unknown, projectDir?: string): { data: QuestionData } {
  const rec = asRecord(input)
  if (!rec) throw new SolutionValidationError(["输入必须是一个对象。"])
  const issues: string[] = []
  const question = cleanText(rec.question)
  if (!question) issues.push("缺少 question（题目正文 / 题干，逐字转录，含设问）。")
  const options = textList(rec.options)
  if (options.length === 1) issues.push("options 至少需要 2 项（纯问答题不要传 options）。")
  if (options.length > 8) issues.push("options 最多 8 项，请精简。")
  if (new Set(options).size !== options.length) issues.push("options 不能有重复项。")
  const given = textList(rec.given)
  const figures = normalizeFigures(rec.figures, projectDir, issues)
  if (question && problemNeedsFigure([question, ...options, ...given].join("\n")) && figures.length === 0) {
    issues.push(MISSING_FIGURE_ISSUE)
  }
  const title = cleanText(rec.title) || defaultTitle(question)
  if (issues.length) throw new SolutionValidationError(issues)
  return { data: { title, question, figures, given, options } }
}

/**
 * 生成离线题目卡网页，写入 <projectDir>/.opencode/wuli-questions/<时间>-<hash>.html。
 * 默认用本机浏览器打开；失败不影响文件生成（返回值里 opened=false）。
 */
export async function writeQuestionPage(input: unknown, opts: WriteQuestionOptions): Promise<WriteQuestionResult> {
  const dir = join(opts.projectDir, ".opencode", "wuli-questions")
  const { data } = prepareQuestion(input, opts.projectDir)
  const now = opts.now()
  const baseId = `${stampOf(now)}-${shortHash(data.title, data.question, ...data.figures.map((f) => f.src.slice(0, 64)))}`
  await mkdir(dir, { recursive: true })
  let pageId = baseId
  let file = join(dir, `${pageId}.html`)
  for (let n = 2; existsSync(file); n += 1) {
    pageId = `${baseId}-${n}`
    file = join(dir, `${pageId}.html`)
  }
  const html = renderQuestionPage(data, { pageId, generatedAt: formatLocalTime(now) })
  await writeFile(file, html, "utf8")

  let opened = false
  let openError: string | undefined
  if (opts.open !== false) {
    const openFile = opts.openFile ?? openInDefaultBrowser
    try {
      const result = await openFile(file)
      opened = result.opened
      openError = result.error
    } catch (error) {
      openError = error instanceof Error ? error.message : String(error)
    }
  }
  return {
    file,
    fileUrl: pathToFileURL(file).href,
    title: data.title,
    figures: data.figures.length,
    opened,
    ...(openError ? { openError } : {}),
  }
}
