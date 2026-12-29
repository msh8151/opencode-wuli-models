import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, writeFile } from "node:fs/promises"
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { findModel, type Catalog } from "./catalog.ts"
import {
  renderSolutionPage,
  type SolutionData,
  type SolutionFigure,
  type SolutionModelLink,
  type SolutionQuiz,
  type SolutionStep,
} from "./solution-page.ts"

export interface OpenFileResult {
  opened: boolean
  error?: string
}

/** 用本机默认浏览器打开文件；测试里可注入假实现。 */
export type OpenFile = (file: string) => OpenFileResult | Promise<OpenFileResult>

/** 解答数据校验失败：issues 里是可以直接展示给模型 / 学生的中文问题清单。 */
export class SolutionValidationError extends Error {
  issues: string[]

  constructor(issues: string[]) {
    super(issues.join("\n"))
    this.name = "SolutionValidationError"
    this.issues = issues
  }
}

export interface PreparedSolution {
  data: SolutionData
  warnings: string[]
}

export interface WriteSolutionOptions {
  projectDir: string
  catalog: Catalog
  now: () => Date
  /** 离线网页入口 web/index.html；存在时在解题页的模型标签上生成相对链接 */
  webIndexPath?: string
  openFile?: OpenFile
  /** 默认 true：生成后自动用默认浏览器打开；测试 / 自动化里可传 false */
  open?: boolean
}

export interface WriteSolutionResult {
  file: string
  fileUrl: string
  title: string
  steps: number
  quizzes: number
  figures: number
  opened: boolean
  openError?: string
  warnings: string[]
}

/** 题干里出现这些说法，就说明题目依赖图示：必须提供题图，不能只写文字描述。 */
const FIGURE_HINT_RE =
  /如图|图中|图示|见图|图甲|图乙|图丙|图丁|装置图|电路图|受力图|光路图|轨迹图|示意图|图形|图像|下图|上图|右图|左图|题图|附图|图\s*[0-9０-９]/

/** 题干或选项是否提到图示（如图、图甲、装置图、电路图、v-t 图像……）。 */
export function problemNeedsFigure(text: string): boolean {
  return FIGURE_HINT_RE.test(text)
}

const MAX_FIGURE_COUNT = 6
const MAX_FIGURE_BYTES = 6 * 1024 * 1024
const IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
}

function svgDataUri(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`
}

function looksLikeSvg(text: string): boolean {
  return /<svg[\s>]/i.test(text) && /<\/svg>/i.test(text)
}

function imageFileToDataUri(file: string, label: string, issues: string[]): string | undefined {
  if (!existsSync(file)) {
    issues.push(`${label}的图片文件不存在：${file}（请检查路径；或改用 svg 直接传 SVG 源码）。`)
    return undefined
  }
  const ext = extname(file).toLowerCase()
  const mime = IMAGE_MIME[ext]
  if (!mime) {
    issues.push(`${label}的图片格式不支持：${ext || "无扩展名"}（支持 png / jpg / jpeg / webp / gif / svg）。`)
    return undefined
  }
  let buf: Buffer
  try {
    buf = readFileSync(file)
  } catch (error) {
    issues.push(`${label}读取失败：${file}（${error instanceof Error ? error.message : String(error)}）。`)
    return undefined
  }
  if (!buf.length) {
    issues.push(`${label}是空文件：${file}。`)
    return undefined
  }
  if (buf.length > MAX_FIGURE_BYTES) {
    issues.push(`${label}图片过大（${(buf.length / 1024 / 1024).toFixed(1)} MB，上限 6 MB）：请压缩后再传。`)
    return undefined
  }
  return `data:${mime};base64,${buf.toString("base64")}`
}

/**
 * 解析 figures：支持 `{ svg }`（内联 SVG 源码）、`{ path }` / `{ src: 路径 }`（本地图片，自动读成 data URI）、
 * `{ src: "data:image/..." }`（现成 data URI）；也兼容直接传字符串。所有图片都内联，保证离线可用。
 */
export function normalizeFigures(raw: unknown, projectDir: string | undefined, issues: string[]): SolutionFigure[] {
  const values = raw === undefined || raw === null || raw === "" ? [] : Array.isArray(raw) ? raw : [raw]
  if (values.length > MAX_FIGURE_COUNT) {
    issues.push(`figures 最多 ${MAX_FIGURE_COUNT} 张图，请只保留题目真正需要的图。`)
  }
  const figures: SolutionFigure[] = []
  values.slice(0, MAX_FIGURE_COUNT).forEach((item, idx) => {
    const label = `第 ${idx + 1} 张图`
    const rec = asRecord(item)
    const strItem = typeof item === "string" ? item.trim() : ""
    const obj =
      rec ??
      (strItem
        ? /^data:image\//i.test(strItem)
          ? { src: strItem }
          : looksLikeSvg(strItem)
            ? { svg: strItem }
            : { path: strItem }
        : undefined)
    if (!obj) {
      issues.push(`${label}格式不对：需要对象 { path | svg | src, caption?, alt? }。`)
      return
    }
    let src = ""
    const rawSvg = typeof obj.svg === "string" ? obj.svg.trim() : ""
    const rawSrc = cleanText(obj.src)
    const rawPath = cleanText(obj.path)
    if (rawSvg) {
      if (!looksLikeSvg(rawSvg)) {
        issues.push(`${label}的 svg 必须是完整的 <svg …>…</svg> 源码。`)
        return
      }
      src = svgDataUri(rawSvg)
    } else if (rawSrc) {
      if (/^data:image\//i.test(rawSrc)) {
        if (rawSrc.length < 32 || !rawSrc.includes(",")) {
          issues.push(`${label}的 data URI 不完整：需要 data:image/...;base64,... 形式。`)
          return
        }
        src = rawSrc
      } else if (looksLikeSvg(rawSrc)) {
        src = svgDataUri(rawSrc)
      } else {
        src = resolveImagePath(rawSrc, projectDir, label, issues) ?? ""
      }
    } else if (rawPath) {
      src = resolveImagePath(rawPath, projectDir, label, issues) ?? ""
    }
    if (!src) {
      if (!rawSvg && !rawSrc && !rawPath) {
        issues.push(`${label}缺少图片：请用 path 传本地图片路径、用 svg 传完整 SVG 源码，或用 src 传 data:image URI。`)
      }
      return
    }
    const caption = cleanText(obj.caption)
    const alt = cleanText(obj.alt)
    figures.push({
      src,
      ...(caption ? { caption } : {}),
      ...(alt ? { alt } : {}),
    })
  })
  return figures
}

function resolveImagePath(raw: string, projectDir: string | undefined, label: string, issues: string[]): string | undefined {
  let p = raw
  if (/^file:\/\//i.test(p)) {
    try {
      p = fileURLToPath(p)
    } catch {
      issues.push(`${label}的图片路径无法解析：${raw}。`)
      return undefined
    }
  }
  if (!isAbsolute(p)) {
    if (!projectDir) {
      issues.push(`${label}用了相对路径「${raw}」，但当前没有项目目录可解析；请改成绝对路径，或用 svg 传源码。`)
      return undefined
    }
    p = resolve(projectDir, p)
  }
  return imageFileToDataUri(p, label, issues)
}

/** 题目涉及图示却没给图时返回的提示（解题网页 / 题目卡共用）。 */
export const MISSING_FIGURE_ISSUE =
  "题干提到图示（如「如图」「图中」「图甲」「图像」等），必须用 figures 提供题图：可传图片文件路径（path，自动内联）、内联 SVG 源码（svg），或 data:image URI（src）；不能只把图写成文字描述，也不能省略题图。"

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

function normalizeModels(
  raw: unknown,
  catalog: Catalog,
  hrefFor: ((modelId: string) => string | undefined) | undefined,
  warnings: string[],
): SolutionModelLink[] {
  const values = Array.isArray(raw) ? raw : raw === undefined || raw === null || raw === "" ? [] : [raw]
  const tokens = values
    .flatMap((value) => cleanText(value).split(/[、,，]/))
    .map((token) => token.trim())
    .filter(Boolean)
  const models: SolutionModelLink[] = []
  const seen = new Set<string>()
  for (const token of tokens) {
    const card = findModel(catalog, token)
    if (card) {
      if (seen.has(card.id)) continue
      seen.add(card.id)
      const href = hrefFor?.(card.id)
      models.push(href ? { name: card.name, href } : { name: card.name })
      continue
    }
    if (seen.has(token)) continue
    seen.add(token)
    warnings.push(`模型「${token}」不在模型库中，页面里只显示为普通标签（可先用 wuli_catalog 核对名称或 id）。`)
    models.push({ name: token })
  }
  return models
}

function normalizeQuiz(raw: unknown, stepNo: number, issues: string[]): SolutionQuiz | undefined {
  const rec = asRecord(raw)
  if (!rec) {
    issues.push(`第 ${stepNo} 步的 quiz 必须是对象（包含 question、options、answer）。`)
    return undefined
  }
  const question = cleanText(rec.question)
  if (!question) issues.push(`第 ${stepNo} 步的自测题缺少 question。`)
  const options = (Array.isArray(rec.options) ? rec.options : []).map((o) => cleanText(o)).filter(Boolean)
  if (options.length < 2 || options.length > 8) issues.push(`第 ${stepNo} 步的自测题 options 需要 2~8 个非空选项。`)
  if (new Set(options).size !== options.length) issues.push(`第 ${stepNo} 步的自测题 options 不能有重复项。`)

  const rawAnswer = cleanText(rec.answer)
  let answer = ""
  if (!rawAnswer) {
    issues.push(`第 ${stepNo} 步的自测题缺少 answer（填正确选项的完整文字）。`)
  } else {
    if (options.includes(rawAnswer)) {
      answer = rawAnswer
    } else {
      const loose = rawAnswer.replace(/\s+/g, "")
      const matched = options.find((o) => o.replace(/\s+/g, "") === loose)
      if (matched) {
        answer = matched
      } else if (/^[A-Ha-h]$/.test(rawAnswer)) {
        const idx = rawAnswer.toUpperCase().charCodeAt(0) - 65
        if (idx < options.length) answer = options[idx]!
      } else if (/^\d+$/.test(rawAnswer)) {
        const idx = Number(rawAnswer) - 1
        if (idx >= 0 && idx < options.length) answer = options[idx]!
      }
    }
    if (!answer) issues.push(`第 ${stepNo} 步的自测题 answer「${rawAnswer}」与 options 中任何一项都不匹配（请直接填正确选项的完整文字）。`)
  }
  const explanation = cleanText(rec.explanation)
  if (!question || !answer) return undefined
  return { question, options, answer, ...(explanation ? { explanation } : {}) }
}

function normalizeSteps(raw: unknown, issues: string[]): SolutionStep[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    issues.push("steps 需要是一个非空数组（建议 3~8 步）。")
    return []
  }
  if (raw.length > 12) issues.push("steps 最多 12 步，请合并或精简。")
  const steps: SolutionStep[] = []
  raw.forEach((item, idx) => {
    const no = idx + 1
    const rec = asRecord(item)
    if (!rec) {
      issues.push(`第 ${no} 步必须是对象（包含 title 和 body）。`)
      return
    }
    const title = cleanText(rec.title)
    const body = cleanText(rec.body)
    if (!title) issues.push(`第 ${no} 步缺少 title。`)
    if (!body) issues.push(`第 ${no} 步缺少 body。`)
    const formula = cleanText(rec.formula)
    const hint = cleanText(rec.hint)
    const quiz = rec.quiz === undefined || rec.quiz === null ? undefined : normalizeQuiz(rec.quiz, no, issues)
    if (!title || !body) return
    steps.push({
      title,
      body,
      ...(formula ? { formula } : {}),
      ...(hint ? { hint } : {}),
      ...(quiz ? { quiz } : {}),
    })
  })
  return steps
}

/**
 * 校验并规范化 wuli_solution 的输入。
 * 不抛错以外的副作用：校验失败抛 SolutionValidationError（含全部问题清单）。
 */
export function prepareSolution(
  input: unknown,
  catalog: Catalog,
  hrefFor?: (modelId: string) => string | undefined,
  projectDir?: string,
): PreparedSolution {
  const rec = asRecord(input)
  if (!rec) throw new SolutionValidationError(["输入必须是一个对象。"])
  const issues: string[] = []
  const warnings: string[] = []

  const title = cleanText(rec.title)
  const problem = cleanText(rec.problem)
  const answer = cleanText(rec.answer)
  if (!title) issues.push("缺少 title（一句话题目名）。")
  if (!problem) issues.push("缺少 problem（逐字转录后的完整题干）。")
  if (!answer) issues.push("缺少 answer（最终答案，按设问逐条给出，带单位和方向）。")

  const steps = normalizeSteps(rec.steps, issues)
  const models = normalizeModels(rec.models, catalog, hrefFor, warnings)
  const figures = normalizeFigures(rec.figures, projectDir, issues)
  if (problem && problemNeedsFigure(problem) && figures.length === 0) issues.push(MISSING_FIGURE_ISSUE)
  const given = textList(rec.given)
  const pitfalls = textList(rec.pitfalls)
  const verify = cleanText(rec.verify)
  const next = cleanText(rec.next)

  if (issues.length) throw new SolutionValidationError(issues)
  return {
    data: {
      title,
      problem,
      figures,
      given,
      models,
      steps,
      answer,
      verify: verify || undefined,
      pitfalls,
      next: next || undefined,
    },
    warnings,
  }
}

/** 生成相对（跨盘符时绝对 file://）的模型卡片链接。 */
function modelHrefFactory(
  webIndexPath: string | undefined,
  solutionDir: string,
): ((modelId: string) => string | undefined) | undefined {
  if (!webIndexPath || !existsSync(webIndexPath)) return undefined
  const rel = relative(solutionDir, webIndexPath)
  let base: string
  if (!rel) {
    base = pathToFileURL(webIndexPath).href
  } else if (isAbsolute(rel)) {
    base = pathToFileURL(webIndexPath).href
  } else {
    base = rel
      .split(sep)
      .join("/")
      .split("/")
      .map((seg) => (seg === ".." || seg === "." ? seg : encodeURIComponent(seg)))
      .join("/")
  }
  return (modelId: string) => `${base}#models/${encodeURIComponent(modelId)}`
}

export function shortHash(...parts: string[]): string {
  return createHash("sha1").update(parts.join("\u0000")).digest("hex").slice(0, 6)
}

export function stampOf(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15)
}

export function formatLocalTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 用系统默认程序打开文件（Windows 走 cmd start，macOS 走 open，Linux 走 xdg-open）。 */
export function openInDefaultBrowser(file: string): OpenFileResult {
  try {
    let cmd: string
    let args: string[]
    if (process.platform === "win32") {
      cmd = "cmd.exe"
      args = ["/c", "start", "", file]
    } else if (process.platform === "darwin") {
      cmd = "open"
      args = [file]
    } else {
      cmd = "xdg-open"
      args = [file]
    }
    const child = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true })
    // spawn 找不到命令时错误是异步抛出的；这里吞掉，避免插件进程崩溃（调用方仍会拿到路径与链接）
    child.on("error", () => {})
    child.unref()
    return { opened: true }
  } catch (error) {
    return { opened: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * 生成离线交互式解题网页，写入 <projectDir>/.opencode/wuli-solutions/<时间>-<hash>.html。
 * 默认用本机浏览器打开；失败不影响文件生成（返回值里 opened=false）。
 */
export async function writeSolutionPage(input: unknown, opts: WriteSolutionOptions): Promise<WriteSolutionResult> {
  const dir = join(opts.projectDir, ".opencode", "wuli-solutions")
  const hrefFor = modelHrefFactory(opts.webIndexPath, dir)
  const { data, warnings } = prepareSolution(input, opts.catalog, hrefFor, opts.projectDir)
  const now = opts.now()
  const baseId = `${stampOf(now)}-${shortHash(data.title, data.problem)}`
  await mkdir(dir, { recursive: true })
  // 同一秒内重复生成同一道题时不覆盖旧页面（各页的 localStorage 进度也各自保留）
  let pageId = baseId
  let file = join(dir, `${pageId}.html`)
  for (let n = 2; existsSync(file); n += 1) {
    pageId = `${baseId}-${n}`
    file = join(dir, `${pageId}.html`)
  }
  const html = renderSolutionPage(data, { pageId, generatedAt: formatLocalTime(now) })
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
    steps: data.steps.length,
    quizzes: data.steps.filter((step) => step.quiz).length,
    figures: data.figures.length,
    opened,
    ...(openError ? { openError } : {}),
    warnings,
  }
}
