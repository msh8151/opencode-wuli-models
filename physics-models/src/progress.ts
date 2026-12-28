import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import type { Progress } from "./types.ts"

export const LEVEL_LABEL: Record<number, string> = {
  1: "⭐ 认得出来（能说出模型名和核心思路）",
  2: "⭐⭐ 会套用（能独立按步骤解标准题）",
  3: "⭐⭐⭐ 能讲清（能推导方程并处理变式）",
}

export function emptyProgress(): Progress {
  return { learned: {}, identify: { attempts: 0, correct: 0, wrongModels: {} }, updatedAt: new Date(0).toISOString() }
}

export function progressFile(projectDir: string): string {
  return join(projectDir, ".opencode", "wuli-progress.json")
}

export async function readProgress(projectDir: string): Promise<Progress> {
  try {
    const raw = JSON.parse(await readFile(progressFile(projectDir), "utf8")) as Partial<Progress>
    return {
      learned: raw.learned ?? {},
      identify: {
        attempts: raw.identify?.attempts ?? 0,
        correct: raw.identify?.correct ?? 0,
        wrongModels: raw.identify?.wrongModels ?? {},
      },
      updatedAt: raw.updatedAt ?? new Date(0).toISOString(),
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    return emptyProgress()
  }
}

export async function writeProgress(projectDir: string, progress: Progress): Promise<void> {
  const file = progressFile(projectDir)
  await mkdir(dirname(file), { recursive: true })
  if (!progress.updatedAt) progress.updatedAt = new Date().toISOString()
  await writeFile(file, JSON.stringify(progress, null, 2) + "\n", "utf8")
}
