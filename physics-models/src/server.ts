import { Plugin } from "@opencode/plugin"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { AGENT_DESCRIPTION, AGENT_ID, AGENT_SYSTEM_PROMPT } from "./agent.ts"
import { loadCatalog } from "./catalog.ts"
import { CATEGORIES } from "./catalog.ts"
import { NAMESPACE, createTools } from "./tools.ts"

const HERE = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(HERE, "..", "data")

/** 把 `/wuli 斜面模型` 之类的命令文本拆出参数部分。 */
function commandArgs(name: string, text: string): string {
  const trimmed = text.trim()
  const prefix = `/${name}`
  if (trimmed === prefix) return ""
  if (trimmed.startsWith(prefix + " ")) return trimmed.slice(prefix.length).trim()
  return trimmed
}

const COMMANDS: { name: string; description: string; build: (args: string) => string }[] = [
  {
    name: "wuli",
    description: "学习高中物理模型（AI 教练：先探测水平，再逐个模型讲解）[/wuli 斜面模型]",
    build: (args) =>
      args
        ? `我想学高中物理模型：${args}。请先用 wuli_progress 看我的历史进度，再用 quiz 探测我的水平，然后开始教。`
        : `我想学高中物理模型。请先用 wuli_progress 看我的历史进度，列出模型库让我选一个起点（或说说我想学哪一类），再用 quiz 探测我的水平后开始教。`,
  },
  {
    name: "wuli-id",
    description: "模型识别训练：给题干判断该用哪个物理模型 [/wuli-id 或 /wuli-id 电磁学]",
    build: (args) => {
      const category = CATEGORIES.find((c) => args && (c.name.includes(args) || args.includes(c.name) || c.id === args))
      const scope = category ? `（分类：${category.name}）` : ""
      return `我想做高中物理「模型识别训练」${scope}。请调用 wuli_identify 取题，用 quiz 一次出一道，我答完后给我讲评题眼，并调用 wuli_progress 的 recordIdentify 记录结果。共出 5 题。`
    },
  },
  {
    name: "wuli-progress",
    description: "查看高中物理模型的学习进度",
    build: () => "请调用 wuli_progress（action: get），用表格或列表告诉我：哪些模型已经学过、掌握等级如何、识别训练的薄弱模型有哪些，并建议下一步学什么。",
  },
]

export default Plugin.define({
  id: "wuli-models",
  async setup(ctx) {
    const catalog = await loadCatalog(DATA_DIR)
    const projectDir = ctx.location?.directory ?? process.cwd()
    const rt = { catalog, projectDir, now: () => new Date() }
    // 演示网页：项目里有 web/index.html 就用项目的，否则用插件包自带的 web/
    const projectWeb = join(projectDir, "web", "index.html")
    const webPath = existsSync(projectWeb) ? projectWeb : join(HERE, "..", "..", "web", "index.html")

    // 专属教练 agent
    await ctx.agent.transform((editor) => {
      editor.update(AGENT_ID, (agent) => {
        agent.description = AGENT_DESCRIPTION
        agent.mode = "primary"
        agent.system = `${AGENT_SYSTEM_PROMPT}\n# 本机路径\n- 交互式演示网页：${webPath}\n- 学习进度文件：${join(projectDir, ".opencode", "wuli-progress.json")}\n`
      })
    })

    // /wuli 系列命令（服务端命令，Desktop 与 TUI 的斜杠菜单都会读取）
    await ctx.command.transform((editor) => {
      for (const command of COMMANDS) {
        editor.add({
          name: command.name,
          description: command.description,
          execute: async ({ sessionID, prompt, delivery }) => {
            const args = commandArgs(command.name, prompt.text ?? "")
            await ctx.session.switchAgent({ sessionID, agent: AGENT_ID })
            await ctx.session.prompt({
              sessionID,
              text: command.build(args),
              delivery,
              ...(prompt.files ? { files: prompt.files } : {}),
            })
          },
        })
      }
    })

    // wuli_* 工具
    const tools = createTools(rt)
    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: NAMESPACE,
        description: "高中物理模型库：检索模型、读取模型卡片、出模型识别题、记录学习进度。",
      })
      for (const spec of tools) {
        editor.add({
          name: spec.name,
          description: spec.description,
          input: spec.input,
          options: { namespace: NAMESPACE, codemode: false },
          execute: async (input, context) => ({
            content: await spec.run((input ?? {}) as Record<string, unknown>, { sessionID: context.sessionID }),
          }),
        })
      }
    })

    return () => {}
  },
})
