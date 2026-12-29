import { CATEGORIES } from "./catalog.ts"

/** 把 `/wuli 斜面模型` 之类的命令文本拆出参数部分。 */
export function commandArgs(name: string, text: string): string {
  const trimmed = text.trim()
  const prefix = `/${name}`
  if (trimmed === prefix) return ""
  if (trimmed.startsWith(prefix + " ")) return trimmed.slice(prefix.length).trim()
  return trimmed
}

export const SOLVE_COMMAND = "wuli-solve"

export interface CommandDef {
  name: string
  description: string
  /**
   * args：命令后面的文字（如「只给思路」、图片路径或题干）；
   * fileNames：随命令一起提交的附件名列表（题目截图等，没有附件时为空数组）。
   */
  build: (args: string, fileNames: readonly string[]) => string
}

const GUIDE_RE = /只给思路|只给提示|先别给答案|先不要给答案|不要给答案|别给答案|只要提示|引导模式/

/** 学生是否要求「引导模式」（只要提示，不直接给完整解答）。 */
export function isGuideRequest(args: string): boolean {
  return GUIDE_RE.test(args)
}

/**
 * 构造「题目截图解题」的引导词。
 * 截图本身由 OpenCode 作为附件随 session.prompt 一起传给模型，这里只负责把要求说清楚：
 * 默认要求教练调用 wuli_solution 生成交互式解题网页；引导模式则只要提示。
 * 插件全局规则：凡是出题或解题的解答，一律用 wuli_solution 生成交互式解题网页（见 agent.ts 的 SOLVE_PROTOCOL）。
 */
export function buildSolvePrompt(args: string, fileNames: readonly string[] = []): string {
  const names = fileNames.map((n) => n.trim()).filter(Boolean)
  const extra = args.trim()

  if (!names.length && !extra) {
    return [
      "我想用题目截图解题，但这条消息没有附上图片。",
      "请先告诉我怎么把题目发给你（在输入框里粘贴或拖入题目截图、给出图片文件路径，或直接把题干打出来），不要凭空猜题或解题。",
    ].join("")
  }

  if (isGuideRequest(extra)) {
    if (names.length) {
      return [
        `我上传了题目截图（${names.join("、")}）。请按「题目截图解题」流程，用**引导模式**帮我：先逐字转录题干、识别模型并调用对应的 wuli_card，只给我模型名和第一步提示，不要生成完整解答网页，也不要直接给最终答案。`,
        `补充要求：${extra}`,
      ].join("\n\n")
    }
    return [
      `请按「题目截图解题」流程，用**引导模式**解这道题：先逐字转录题干、识别模型并调用对应的 wuli_card，只给我模型名和第一步提示，不要生成完整解答网页或直接给答案。题目内容或补充说明：${extra}`,
      "（如果我写的是图片路径，请先用 read 工具读取那张图片；如果这里只有要求、没有题目，请先向我要题目截图或题干。）",
    ].join("\n\n")
  }

  if (!names.length) {
    return [
      `请按「题目截图解题」流程解这道题，并用 wuli_solution 把解题过程生成为交互式解题网页（分步解锁 + 自测 + 最终答案/检验/易错点）；如果题目涉及图示（如图、图甲、装置图、电路图、图像等），必须用 figures 带上题图（原图路径或内联 SVG），不能只在题干里写「如图所示」。题目内容或补充说明：${extra}`,
      "（如果我写的是图片路径，请先用 read 工具读取那张图片，并把该路径作为 figures[].path；如果这里只有要求、没有题目，请先向我要题目截图或题干。）",
    ].join("\n\n")
  }

  const head = `我上传了题目截图（${names.join("、")}）。请按「题目截图解题」流程解这道题，并用 wuli_solution 把解题过程生成为交互式解题网页（分步解锁 + 自测 + 最终答案/检验/易错点）：先逐字转录题干、用 wuli_catalog 识别模型并调用对应的 wuli_card，算完后调用 wuli_solution 生成网页（题目带图时 figures 必须带上题图：把这张截图的路径传进 figures[].path，或按图重画内联 SVG，不能只写文字描述），再把网页链接（或文件路径）和简短导读发给我。`
  return extra ? `${head}\n\n补充要求：${extra}` : head
}

export const COMMANDS: CommandDef[] = [
  {
    name: "wuli",
    description: "学习高中物理模型（AI 教练：先探测水平，再逐个模型讲解）[/wuli 斜面模型]",
    build: (args) => {
      const figureRule =
        "出的题如果涉及图示（如图、图中、图甲、装置图、电路图、图像等），必须带图：先用 wuli_question 生成带图的题目卡（figures 传内联 SVG 或图片路径）再出题，不要用显示不了图的 quiz 弹窗；解答网页也要用 wuli_solution 的 figures 带同一组题图。"
      return args
        ? `我想学高中物理模型：${args}。请先用 wuli_progress 看我的历史进度，再用 quiz 探测我的水平，然后开始教；讲解中出的典型例题、变式题和随堂计算题，在我作答或表示不会后，请调用 wuli_solution 生成交互式解题网页作为解答。${figureRule}`
        : `我想学高中物理模型。请先用 wuli_progress 看我的历史进度，列出模型库让我选一个起点（或说说我想学哪一类），再用 quiz 探测我的水平后开始教；讲解中出的典型例题、变式题和随堂计算题，在我作答或表示不会后，请调用 wuli_solution 生成交互式解题网页作为解答。${figureRule}`
    },
  },
  {
    name: "wuli-id",
    description: "模型识别训练：给题干判断该用哪个物理模型 [/wuli-id 或 /wuli-id 电磁学]",
    build: (args) => {
      const category = CATEGORIES.find((c) => args && (c.name.includes(args) || args.includes(c.name) || c.id === args))
      const scope = category ? `（分类：${category.name}）` : ""
      return `我想做高中物理「模型识别训练」${scope}。请调用 wuli_identify 取题，用 quiz 一次出一道，我答完后给我讲评题眼，并调用 wuli_progress 的 recordIdentify 记录结果；识别题只需要讲评题眼，不用生成解题网页。共出 5 题。`
    },
  },
  {
    name: SOLVE_COMMAND,
    description: "题目截图解题：在输入框粘贴/拖入题目截图后发送，生成交互式解题网页（分步解锁 + 自测）[/wuli-solve 只给思路]",
    build: (args, fileNames) => buildSolvePrompt(args, fileNames),
  },
  {
    name: "wuli-progress",
    description: "查看高中物理模型的学习进度",
    build: () => "请调用 wuli_progress（action: get），用表格或列表告诉我：哪些模型已经学过、掌握等级如何、识别训练的薄弱模型有哪些，并建议下一步学什么。",
  },
]
