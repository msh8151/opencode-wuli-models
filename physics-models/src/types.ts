export type CategoryId = "mechanics" | "electromagnetism" | "thermal-optics-atom"

export interface Equation {
  /** 这条方程的物理含义，如「沿斜面方向」 */
  label: string
  /** 人类可读的 Unicode 公式，离线也能显示 */
  formula: string
  /** 可选的补充说明（适用条件、符号意义） */
  note?: string
}

export interface Variant {
  name: string
  note: string
}

export interface Example {
  question: string
  solution: string
  answer: string
}

export interface ModelCard {
  id: string
  name: string
  en?: string
  aliases: string[]
  category: CategoryId
  chapter: string
  tags: string[]
  difficulty: 1 | 2 | 3
  /** 对应 web 交互式演示的 key（见 web/js/sims.js） */
  sim?: string
  summary: string
  recognize: string[]
  essence: string
  laws: string[]
  equations: Equation[]
  steps: string[]
  variants: Variant[]
  pitfalls: string[]
  example: Example
  related: string[]
}

export interface IdentifyItem {
  id: string
  /** 正确答案的模型 id */
  model: string
  /** 题干/情境片段 */
  scenario: string
  /** 四个选项（模型 id，含正确答案） */
  options: string[]
  /** 题眼：为什么是这个模型 */
  cues: string[]
  explanation: string
}

export interface Category {
  id: CategoryId
  name: string
  icon: string
}

export interface ProgressEntry {
  level: 1 | 2 | 3
  note?: string
  at: string
}

export interface Progress {
  learned: Record<string, ProgressEntry>
  identify: { attempts: number; correct: number; wrongModels: Record<string, number> }
  updatedAt: string
}
