import { describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { loadCatalog } from "../src/catalog.ts"
import { renderSolutionPage, type SolutionData } from "../src/solution-page.ts"
import { SolutionValidationError, prepareSolution } from "../src/solutions.ts"

const DATA_DIR = join(import.meta.dir, "..", "data")

const baseData = (overrides: Partial<SolutionData> = {}): SolutionData => ({
  title: "光滑斜面：求底端速度",
  problem: "物块从倾角 θ = 30°、长 L = 2 m 的光滑斜面顶端由静止滑下，求底端速度 v。",
  figures: [],
  given: ["θ = 30°", "L = 2 m", "g = 10 m/s²"],
  models: [{ name: "斜面模型", href: "../../web/index.html#models/incline" }],
  steps: [
    {
      title: "识别模型",
      body: "只有重力和支持力 → **斜面模型**。",
      formula: "a = g sinθ",
      hint: "沿斜面方向的合力是什么？",
      quiz: { question: "加速度 a =？", options: ["g sinθ", "g cosθ"], answer: "g sinθ", explanation: "牛顿第二定律。" },
    },
    { title: "求速度", body: "v² = 2aL，代入得 v ≈ 4.47 m/s。", formula: "v = √(2gL sinθ)" },
  ],
  answer: "v ≈ 4.47 m/s，方向沿斜面向下",
  verify: "量纲正确。",
  pitfalls: ["别把 mg sinθ 和 mg cosθ 弄反。"],
  next: "再做一道有摩擦的变式。",
  ...overrides,
})

describe("renderSolutionPage", () => {
  test("单文件离线页面：内联样式与脚本，无外部资源", () => {
    const html = renderSolutionPage(baseData(), { pageId: "20260102-030405-abcdef", generatedAt: "2026-01-02 03:04" })
    expect(html.startsWith("<!doctype html>")).toBe(true)
    expect(html).toContain('<html lang="zh-CN" data-page-id="20260102-030405-abcdef">')
    expect(html).toContain("<style>")
    expect(html).toContain("<script>")
    expect(html).not.toContain("<script src=")
    expect(html).not.toContain("<link ")
    expect(html).not.toContain("http://")
    expect(html).not.toContain("https://")
    expect(html).toContain("生成时间：2026-01-02 03:04")
    expect(html).toContain("wuli.solve.")
    expect(html).toContain("localStorage")
  })

  test("题干/标题/选项等内容先转义再渲染，不执行注入的 HTML", () => {
    const html = renderSolutionPage(
      baseData({
        title: "题 <img src=x onerror=alert(1)> & **重点**",
        problem: "<script>alert('x')</script>\n第二行 `code`",
        models: [{ name: "<b>模型</b>" }],
        steps: [
          {
            title: "步骤 <i>1</i>",
            body: "推导 **粗体** 与 `x < y`",
            hint: "<svg onload=alert(2)>",
            quiz: {
              question: "<u>Q</u>",
              options: ["<script>bad()</script>", "正常选项"],
              answer: "正常选项",
              explanation: "<img src=y onerror=alert(3)>",
            },
          },
        ],
        answer: "<iframe src=javascript:alert(4)>",
        verify: "<em>检验</em>",
        pitfalls: ["<script>pitfall()</script>"],
        next: "<a href='javascript:x'>下一步</a>",
      }),
      { pageId: "p1" },
    )
    expect(html).not.toContain("<script>alert('x')</script>")
    expect(html).not.toContain("<img src=x onerror=alert(1)>")
    expect(html).not.toContain("<svg onload=alert(2)>")
    expect(html).not.toContain("<script>bad()</script>")
    expect(html).not.toContain("<img src=y onerror=alert(3)>")
    expect(html).not.toContain("<iframe src=javascript:alert(4)>")
    expect(html).not.toContain("<script>pitfall()</script>")
    expect(html).not.toContain("<a href='javascript:x'>")
    expect(html).not.toContain("<b>模型</b>")
    // 合法标记仍然生效
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; &amp; <strong>重点</strong>")
    expect(html).toContain("<strong>粗体</strong>")
    expect(html).toContain("<code>x &lt; y</code>")
    expect(html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;<br>第二行 <code>code</code>")
  })

  test("题图内联渲染：单张/多张布局、图注与替代文字先转义；没有题图时不渲染图区", () => {
    const svgUri = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4="
    const pngUri = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
    const none = renderSolutionPage(baseData(), { pageId: "p0" })
    expect(none).not.toContain('class="figures')
    expect(none).not.toContain("<figure")

    const single = renderSolutionPage(
      baseData({ figures: [{ src: svgUri, caption: "斜面示意图 **重点**", alt: '图 "甲"' }] }),
      { pageId: "p1" },
    )
    expect(single).toContain('class="figures single"')
    expect(single).toContain(`<img src="${svgUri}" alt="图 &quot;甲&quot;" loading="eager">`)
    expect(single).toContain("<figcaption>斜面示意图 <strong>重点</strong></figcaption>")

    const multi = renderSolutionPage(
      baseData({
        figures: [
          { src: svgUri, caption: "图甲" },
          { src: pngUri },
        ],
      }),
      { pageId: "p2" },
    )
    expect(multi).toContain('class="figures multi"')
    expect(multi).toContain(`<img src="${pngUri}" alt="题图" loading="eager">`)
    // 图在后，题在前
    expect(multi.indexOf('class="problem-text"')).toBeLessThan(multi.indexOf('class="figures multi"'))
    expect(multi.indexOf('class="figures multi"')).toBeLessThan(multi.indexOf('class="given"'))
  })

  test("步骤锁定、提示、自测题与最终答案的结构完整；可选区块为空时省略", () => {
    const html = renderSolutionPage(baseData({ given: [], verify: undefined, pitfalls: [], next: undefined }), { pageId: "p2" })
    expect(html).toContain('id="progress-text">0 / 2 步')
    expect(html.match(/class="step card locked"/g)?.length).toBe(2)
    expect(html).toContain('data-reveal="0"')
    expect(html).toContain('data-reveal="1"')
    expect(html).toContain("💡 先给点提示")
    expect(html).toContain('class="hint" hidden')
    expect(html).toContain('class="quiz" data-quiz="0"')
    expect(html).toContain('data-ok="1"')
    expect(html).toContain("核心方程")
    expect(html).toContain('id="final"')
    expect(html).toContain("完成上面全部 2 个步骤后解锁最终答案")
    expect(html).toContain('href="../../web/index.html#models/incline"')
    expect(html).not.toContain('class="given"')
    expect(html).not.toContain("🔍 检验")
    expect(html).not.toContain("⚠️ 易错点")
    expect(html).not.toContain("🚀 下一步")
    // 第 2 步没有 formula / hint / quiz
    expect(html).not.toContain('data-quiz="1"')
  })
})

describe("prepareSolution", () => {
  test("模型按 id/别名规范化并去重；可选字段可省略", async () => {
    const catalog = await loadCatalog(DATA_DIR)
    const { data, warnings } = prepareSolution(
      {
        title: "  T  ",
        problem: "P\r\n换行",
        models: ["斜面", "incline", "传送带", "传送带模型"],
        steps: [{ title: " S ", body: " B " }],
        answer: " A ",
      },
      catalog,
      (id) => `#models/${id}`,
    )
    expect(warnings).toEqual([])
    expect(data.title).toBe("T")
    expect(data.problem).toBe("P\n换行")
    expect(data.models).toEqual([
      { name: "斜面模型", href: "#models/incline" },
      { name: "传送带模型", href: "#models/conveyor-belt" },
    ])
    expect(data.steps).toEqual([{ title: "S", body: "B" }])
    expect(data.given).toEqual([])
    expect(data.pitfalls).toEqual([])
    expect(data.verify).toBeUndefined()
    expect(data.next).toBeUndefined()
  })

  test("问题一次列全；重复选项与无法匹配的 answer 都有明确提示", async () => {
    const catalog = await loadCatalog(DATA_DIR)
    let caught: unknown
    try {
      prepareSolution(
        {
          title: "T",
          problem: "P",
          steps: [
            {
              title: "S",
              body: "B",
              quiz: { question: "Q", options: ["甲", "甲"], answer: "乙" },
            },
          ],
          answer: "A",
        },
        catalog,
      )
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(SolutionValidationError)
    const err = caught as SolutionValidationError
    expect(err.issues).toContain("第 1 步的自测题 options 不能有重复项。")
    expect(err.issues.some((i) => i.includes("第 1 步的自测题 answer「乙」与 options 中任何一项都不匹配"))).toBe(true)
  })

  test("题干提到图示（如图/图甲/装置图/图像）时必须提供 figures；纯文字题可以不带图", async () => {
    const catalog = await loadCatalog(DATA_DIR)
    for (const problem of ["如图所示，物块沿斜面下滑", "图甲中弹簧的劲度系数是多少？", "根据装置图求加速度", "v-t 图像如图所示，求位移"]) {
      let caught: unknown
      try {
        prepareSolution({ title: "T", problem, steps: [{ title: "S", body: "B" }], answer: "A" }, catalog)
      } catch (error) {
        caught = error
      }
      expect(caught).toBeInstanceOf(SolutionValidationError)
      expect((caught as SolutionValidationError).issues.some((i) => i.includes("必须用 figures 提供题图"))).toBe(true)
    }
    const plain = prepareSolution(
      { title: "T", problem: "光滑水平面上物块受恒力求加速度", steps: [{ title: "S", body: "B" }], answer: "A" },
      catalog,
    )
    expect(plain.data.figures).toEqual([])
  })

  test("figures 规范化：内联 SVG、data URI、相对/绝对图片路径都能内联；字符串简写与图注可用", async () => {
    const catalog = await loadCatalog(DATA_DIR)
    const dir = await mkdtemp(join(tmpdir(), "wuli-fig-"))
    try {
      const svgFile = join(dir, "pic.svg")
      await writeFile(svgFile, '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>', "utf8")
      const pngBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64")
      await writeFile(join(dir, "pic.png"), pngBytes)
      const inlineSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><line x1="0" y1="0" x2="10" y2="10"/></svg>'
      const dataUri = "data:image/png;base64," + pngBytes.toString("base64")

      const { data } = prepareSolution(
        {
          title: "T",
          problem: "如图所示，求 θ",
          figures: [
            { svg: inlineSvg, caption: "图甲" },
            { path: "pic.png", alt: "本地 PNG" },
            { path: svgFile },
            { src: dataUri, caption: "data URI" },
            "pic.png",
            "data:image/svg+xml;base64,PHN2Zy8+",
          ],
          steps: [{ title: "S", body: "B" }],
          answer: "A",
        },
        catalog,
        undefined,
        dir,
      )
      expect(data.figures.length).toBe(6)
      expect(data.figures[0]!).toEqual({
        src: `data:image/svg+xml;base64,${Buffer.from(inlineSvg, "utf8").toString("base64")}`,
        caption: "图甲",
      })
      expect(data.figures[1]!.src).toBe(`data:image/png;base64,${pngBytes.toString("base64")}`)
      expect(data.figures[1]!.alt).toBe("本地 PNG")
      expect(data.figures[2]!.src.startsWith("data:image/svg+xml;base64,")).toBe(true)
      expect(data.figures[3]!.src).toBe(dataUri)
      expect(data.figures[4]!.src).toBe(dataUri)
      expect(data.figures[5]!.src).toBe("data:image/svg+xml;base64,PHN2Zy8+")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test("figures 的问题一次列全：超过 6 张、相对路径无项目目录、文件不存在、格式不支持、缺图、SVG 不完整", async () => {
    const catalog = await loadCatalog(DATA_DIR)
    let caught: unknown
    try {
      prepareSolution(
        {
          title: "T",
          problem: "如图所示",
          figures: [
            "rel.png",
            "C:\\definitely\\no-such-file-xyz.png",
            { svg: "not svg" },
            { caption: "空" },
            ...[1, 2, 3, 4, 5].map(() => ({ svg: "<svg></svg>" })),
          ],
          steps: [{ title: "S", body: "B" }],
          answer: "A",
        },
        catalog,
      )
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(SolutionValidationError)
    const issues = (caught as SolutionValidationError).issues
    expect(issues.some((i) => i.startsWith("figures 最多 6 张图"))).toBe(true)
    expect(issues.some((i) => i.includes("相对路径「rel.png」"))).toBe(true)
    expect(issues.some((i) => i.includes("图片文件不存在"))).toBe(true)
    expect(issues.some((i) => i.includes("svg 必须是完整的"))).toBe(true)
    expect(issues.some((i) => i.includes("缺少图片"))).toBe(true)
  })
})
