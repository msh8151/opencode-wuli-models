import { Plugin } from "@opencode/plugin"
import { existsSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { AGENT_DESCRIPTION, AGENT_ID, AGENT_SYSTEM_PROMPT } from "./agent.ts"
import { loadCatalog } from "./catalog.ts"
import { COMMANDS, commandArgs } from "./commands.ts"
import { NAMESPACE, createTools } from "./tools.ts"

const HERE = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = join(HERE, "..", "data")

export default Plugin.define({
  id: "wuli-models",
  async setup(ctx) {
    const catalog = await loadCatalog(DATA_DIR)
    const projectDir = ctx.location?.directory ?? process.cwd()
    // 演示网页：项目里有 web/index.html 就用项目的，否则用插件包自带的 web/
    const projectWeb = join(projectDir, "web", "index.html")
    const webPath = existsSync(projectWeb) ? projectWeb : join(HERE, "..", "..", "web", "index.html")
    const rt = { catalog, projectDir, now: () => new Date(), webPath }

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
            // 题目截图等附件由 OpenCode 解析后随 prompt.files 传入，原样转交给教练
            const fileNames = (prompt.files ?? []).map((file) => file.name || file.uri)
            await ctx.session.switchAgent({ sessionID, agent: AGENT_ID })
            await ctx.session.prompt({
              sessionID,
              text: command.build(args, fileNames),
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
        description: "高中物理模型库：检索模型、读取模型卡片、出模型识别题、带图出题（题目卡）、记录学习进度、生成交互式解题网页（每次出题或解题的解答统一用它；题目涉及图示必须带图）。",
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
