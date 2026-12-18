/**
 * Workspace pool: the directories under an execution root, the target each last served, and the choice of a free
 * existing one for a new ticket before a new directory is created.
 *
 * Repository tickets reuse a free workspace of the same execution target. Local-only tickets have no repository to
 * match, so their workspace's directory name defines its position: a noun names an object, and any new work on that
 * object may reuse it; a verb-object name names an operation on an object, and only work on the same object with the
 * same kind of operation may reuse it. When no free local workspace matches, the ticket creates a new directory named
 * after the work's short English name.
 */
import { basename, join, sep } from 'node:path'
import type { ExecutionTarget, Ticket } from '../core/index.ts'
import { WorktreeNameSchema } from '../app/assessment.ts'

/** A workspace's target identity: its Source instance and repository, or `''` for a local-only workspace. */
export const workspaceTarget = (target?: ExecutionTarget): string => target ? `${target.source}\n${target.repository}` : ''

/** One directory under an execution root, as the tickets recorded for it describe it. */
export interface Workspace {
  /** The absolute directory, where an Executor Session works. */
  directory: string
  /** Target of the ticket that last used the workspace, matching `workspaceTarget`. */
  target: string
  /** Creation time of the ticket that last used the workspace. */
  lastUsed: string
  /** Whether an open ticket holds the workspace. */
  busy: boolean
}

/**
 * Groups the recorded ticket directories under `root` and describes each one: its target and latest use come from the
 * most recently created ticket recorded for it, and it is busy while any ticket recorded for it is open.
 */
export function workspaces(root: string, tickets: readonly Ticket[]): Workspace[] {
  const found = new Map<string, Workspace>()
  for (const ticket of tickets) {
    const directory = ticket.execution?.directory
    if (!directory || directory !== root && !directory.startsWith(`${root}${sep}`)) continue
    const existing = found.get(directory)
    if (!existing) { found.set(directory, { directory, target: workspaceTarget(ticket.target), lastUsed: ticket.createdAt, busy: !ticket.ended }); continue }
    if (ticket.createdAt > existing.lastUsed) { existing.target = workspaceTarget(ticket.target); existing.lastUsed = ticket.createdAt }
    existing.busy ||= !ticket.ended
  }
  return [...found.values()]
}

/** A free workspace under `root` prepared for `target`, least recently used first, or `undefined`. */
export function reusableWorkspace(root: string, target: string, tickets: readonly Ticket[]): Workspace | undefined {
  return workspaces(root, tickets).filter(workspace => !workspace.busy && workspace.target === target)
    .sort((a, b) => a.lastUsed.localeCompare(b.lastUsed) || a.directory.localeCompare(b.directory))[0]
}

/** Words that join a name without changing its object or operation. */
const STOPWORDS = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'for', 'to', 'in', 'on', 'at', 'by', 'with', 'from', 'as',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'it', 'its', 'this', 'that', 'these', 'those', 'into', 'onto', 'over',
  'under', 'after', 'before', 'when', 'where', 'what', 'which', 'while', 'then', 'than', 'also', 'such', 'same', 'other',
  'each', 'some', 'any', 'all', 'not', 'but', 'can', 'could', 'should', 'must', 'may', 'might', 'will', 'would', 'do',
  'does', 'did', 'done', 'make', 'makes', 'made', 'making', 'use', 'uses', 'used', 'using', 'new', 'existing', 'current',
  'local', 'only', 'more', 'less', 'best', 'better', 'good', 'main', 'about', 'via', 'per'])

/**
 * Operation words and the kind of operation they express. Words in one family are the same kind of operation in
 * different forms or close synonyms, such as `analysis`, `study` and `survey`; distinct families such as `analysis`
 * and `visualization` are different operations.
 */
const OPERATIONS: Record<string, string> = {
  analysis: 'analyze', analyses: 'analyze', analyze: 'analyze', analyzes: 'analyze', analyzed: 'analyze', analyzing: 'analyze',
  analytic: 'analyze', analytical: 'analyze', study: 'analyze', studies: 'analyze', studied: 'analyze', studying: 'analyze',
  research: 'analyze', researches: 'analyze', researched: 'analyze', researching: 'analyze',
  survey: 'analyze', surveys: 'analyze', surveyed: 'analyze', surveying: 'analyze',
  investigate: 'analyze', investigates: 'analyze', investigated: 'analyze', investigating: 'analyze',
  investigation: 'analyze', investigations: 'analyze', diagnose: 'analyze', diagnoses: 'analyze', diagnosed: 'analyze',
  diagnosing: 'analyze', diagnosis: 'analyze', diagnostic: 'analyze', diagnostics: 'analyze', diag: 'analyze',
  audit: 'analyze', audits: 'analyze', audited: 'analyze', auditing: 'analyze',
  visualization: 'visualize', visualizations: 'visualize', visualisation: 'visualize', visualize: 'visualize',
  visualizes: 'visualize', visualized: 'visualize', visualizing: 'visualize', visualise: 'visualize', visualises: 'visualize',
  visualised: 'visualize', visualising: 'visualize', plot: 'visualize', plots: 'visualize', plotted: 'visualize',
  plotting: 'visualize', chart: 'visualize', charts: 'visualize', charting: 'visualize', graph: 'visualize',
  graphs: 'visualize', graphing: 'visualize', render: 'visualize', renders: 'visualize', rendered: 'visualize',
  rendering: 'visualize', figure: 'visualize', figures: 'visualize', draw: 'visualize', draws: 'visualize',
  optimization: 'optimize', optimizations: 'optimize', optimisation: 'optimize', optimize: 'optimize', optimizes: 'optimize',
  optimized: 'optimize', optimizing: 'optimize', optimise: 'optimize', optimises: 'optimize', optimised: 'optimize',
  optimising: 'optimize', tune: 'optimize', tunes: 'optimize', tuned: 'optimize', tuning: 'optimize', speedup: 'optimize',
  speedups: 'optimize', accelerate: 'optimize', accelerates: 'optimize', accelerated: 'optimize', accelerating: 'optimize',
  acceleration: 'optimize',
  report: 'report', reports: 'report', reported: 'report', reporting: 'report', summary: 'report', summaries: 'report',
  summarize: 'report', summarizes: 'report', summarized: 'report', summarizing: 'report', summarise: 'report',
  summarises: 'report', summarised: 'report', summarising: 'report', digest: 'report', digests: 'report',
  briefing: 'report', briefings: 'report', stats: 'report', statistics: 'report',
  review: 'review', reviews: 'review', reviewed: 'review', reviewing: 'review', inspect: 'review', inspects: 'review',
  inspected: 'review', inspecting: 'review', inspection: 'review', inspections: 'review', check: 'review', checks: 'review',
  checked: 'review', checking: 'review',
  compare: 'compare', compares: 'compare', compared: 'compare', comparing: 'compare', comparison: 'compare',
  comparisons: 'compare', contrast: 'compare', contrasts: 'compare', contrasted: 'compare', contrasting: 'compare',
  benchmark: 'benchmark', benchmarks: 'benchmark', benchmarked: 'benchmark', benchmarking: 'benchmark',
  evaluate: 'benchmark', evaluates: 'benchmark', evaluated: 'benchmark', evaluating: 'benchmark', evaluation: 'benchmark',
  evaluations: 'benchmark', assess: 'benchmark', assesses: 'benchmark', assessed: 'benchmark', assessing: 'benchmark',
  assessment: 'benchmark', assessments: 'benchmark', measure: 'benchmark', measures: 'benchmark', measured: 'benchmark',
  measuring: 'benchmark', measurement: 'benchmark', measurements: 'benchmark', profile: 'benchmark', profiles: 'benchmark',
  profiled: 'benchmark', profiling: 'benchmark', perf: 'benchmark', performance: 'benchmark',
  implement: 'implement', implements: 'implement', implemented: 'implement', implementing: 'implement',
  implementation: 'implement', implementations: 'implement', develop: 'implement', develops: 'implement',
  developed: 'implement', developing: 'implement', development: 'implement', build: 'implement', builds: 'implement',
  built: 'implement', building: 'implement', code: 'implement', codes: 'implement', coded: 'implement', coding: 'implement',
  create: 'implement', creates: 'implement', created: 'implement', creating: 'implement', creation: 'implement',
  construct: 'implement', constructs: 'implement', constructed: 'implement', constructing: 'implement',
  construction: 'implement',
  fix: 'fix', fixes: 'fix', fixed: 'fix', fixing: 'fix', bugfix: 'fix', bugfixes: 'fix', repair: 'fix', repairs: 'fix',
  repaired: 'fix', repairing: 'fix', resolve: 'fix', resolves: 'fix', resolved: 'fix', resolving: 'fix',
  test: 'test', tests: 'test', tested: 'test', testing: 'test', verify: 'test', verifies: 'test', verified: 'test',
  verifying: 'test', verification: 'test', validate: 'test', validates: 'test', validated: 'test', validating: 'test',
  validation: 'test',
  design: 'design', designs: 'design', designed: 'design', designing: 'design', architecture: 'design', arch: 'design',
  plan: 'design', plans: 'design', planned: 'design', planning: 'design', proposal: 'design', proposals: 'design',
  scheme: 'design', schemes: 'design',
  doc: 'document', docs: 'document', document: 'document', documents: 'document', documented: 'document',
  documenting: 'document', documentation: 'document', write: 'document', writes: 'document', wrote: 'document',
  writing: 'document', draft: 'document', drafts: 'document', drafting: 'document',
  install: 'install', installs: 'install', installed: 'install', installing: 'install', installation: 'install',
  setup: 'install', configure: 'install', configures: 'install', configured: 'install', configuring: 'install',
  configuration: 'install', config: 'install', deploy: 'install', deploys: 'install', deployed: 'install',
  deploying: 'install', deployment: 'install', migrate: 'install', migrates: 'install', migrated: 'install',
  migrating: 'install', migration: 'install', migrations: 'install', upgrade: 'install', upgrades: 'install',
  upgraded: 'install', upgrading: 'install',
  download: 'download', downloads: 'download', downloaded: 'download', downloading: 'download', fetch: 'download',
  fetches: 'download', fetched: 'download', fetching: 'download', clone: 'download', clones: 'download', cloned: 'download',
  cloning: 'download', collect: 'download', collects: 'download', collected: 'download', collecting: 'download',
  collection: 'download', collections: 'download', scrape: 'download', scrapes: 'download', scraped: 'download',
  scraping: 'download',
  search: 'search', searches: 'search', searched: 'search', searching: 'search', find: 'search', finds: 'search',
  found: 'search', finding: 'search', lookup: 'search', locate: 'search', locates: 'search', located: 'search',
  locating: 'search',
  generate: 'generate', generates: 'generate', generated: 'generate', generating: 'generate', generation: 'generate',
  produce: 'generate', produces: 'generate', produced: 'generate', producing: 'generate',
  refactor: 'refactor', refactors: 'refactor', refactored: 'refactor', refactoring: 'refactor', restructure: 'refactor',
  restructures: 'refactor', restructured: 'refactor', restructuring: 'refactor', rewrite: 'refactor', rewrites: 'refactor',
  rewritten: 'refactor', rewriting: 'refactor',
  cleanup: 'clean', clean: 'clean', cleans: 'clean', cleaned: 'clean', cleaning: 'clean', remove: 'clean', removes: 'clean',
  removed: 'clean', removing: 'clean', delete: 'clean', deletes: 'clean', deleted: 'clean', deleting: 'clean', prune: 'clean',
  prunes: 'clean', pruned: 'clean', pruning: 'clean',
  publish: 'publish', publishes: 'publish', published: 'publish', publishing: 'publish', upload: 'publish',
  uploads: 'publish', uploaded: 'publish', uploading: 'publish', release: 'publish', releases: 'publish',
  released: 'publish', releasing: 'publish',
  translate: 'translate', translates: 'translate', translated: 'translate', translating: 'translate',
  translation: 'translate', translations: 'translate',
  reproduce: 'reproduce', reproduces: 'reproduce', reproduced: 'reproduce', reproducing: 'reproduce',
  reproduction: 'reproduce', repro: 'reproduce', replicate: 'reproduce', replicates: 'reproduce', replicated: 'reproduce',
  replicating: 'reproduce', replication: 'reproduce',
  factor: 'factor', factors: 'factor', factored: 'factor', factoring: 'factor', factorize: 'factor', factorizes: 'factor',
  factorized: 'factor', factorizing: 'factor', factorization: 'factor', factorisation: 'factor', decompose: 'factor',
  decomposes: 'factor', decomposed: 'factor', decomposing: 'factor', decomposition: 'factor', decompositions: 'factor',
  update: 'update', updates: 'update', updated: 'update', updating: 'update', change: 'update', changes: 'update',
  changed: 'update', changing: 'update', modify: 'update', modifies: 'update', modified: 'update', modifying: 'update',
  revise: 'update', revises: 'update', revised: 'update', revising: 'update',
  convert: 'convert', converts: 'convert', converted: 'convert', converting: 'convert', conversion: 'convert',
  conversions: 'convert',
  monitor: 'monitor', monitors: 'monitor', monitored: 'monitor', monitoring: 'monitor', track: 'monitor',
  tracks: 'monitor', tracked: 'monitor', tracking: 'monitor',
  answer: 'answer', answers: 'answer', answered: 'answer', answering: 'answer', respond: 'answer', responds: 'answer',
  responded: 'answer', responding: 'answer', reply: 'answer', replies: 'answer', replied: 'answer', replying: 'answer',
  fill: 'answer', fills: 'answer', filled: 'answer', filling: 'answer',
}

/** Chinese operation words, mapped to the same operation families as English ones. */
const CJK_OPERATIONS: readonly (readonly [string, string])[] = [
  ['分析', 'analyze'], ['研究', 'analyze'], ['调研', 'analyze'], ['调查', 'analyze'], ['诊断', 'analyze'], ['审计', 'analyze'],
  ['可视化', 'visualize'], ['画图', 'visualize'], ['绘图', 'visualize'], ['作图', 'visualize'], ['渲染', 'visualize'],
  ['优化', 'optimize'], ['调优', 'optimize'], ['加速', 'optimize'], ['报告', 'report'], ['汇总', 'report'],
  ['总结', 'report'], ['统计', 'report'], ['简报', 'report'], ['复核', 'review'], ['审查', 'review'], ['评审', 'review'],
  ['检查', 'review'], ['对比', 'compare'], ['比较', 'compare'], ['评测', 'benchmark'], ['评估', 'benchmark'],
  ['测评', 'benchmark'], ['实现', 'implement'], ['开发', 'implement'], ['编写', 'implement'], ['构建', 'implement'],
  ['创建', 'implement'], ['新建', 'implement'], ['修复', 'fix'], ['修正', 'fix'], ['测试', 'test'], ['验证', 'test'],
  ['校验', 'test'], ['设计', 'design'], ['规划', 'design'], ['文档', 'document'], ['安装', 'install'], ['配置', 'install'],
  ['部署', 'install'], ['迁移', 'install'], ['升级', 'install'], ['下载', 'download'], ['抓取', 'download'],
  ['采集', 'download'], ['克隆', 'download'], ['查找', 'search'], ['检索', 'search'], ['生成', 'generate'],
  ['重构', 'refactor'], ['重写', 'refactor'], ['清理', 'clean'], ['删除', 'clean'], ['释放', 'clean'], ['发布', 'publish'],
  ['上传', 'publish'], ['翻译', 'translate'], ['复现', 'reproduce'], ['分解', 'factor'], ['更新', 'update'],
  ['修改', 'update'], ['改进', 'update'], ['转换', 'convert'], ['监控', 'monitor'], ['监测', 'monitor'], ['填写', 'answer'],
]

/** Chinese bigrams that describe any work, so sharing one does not establish a subject. */
const COMMON_CJK = new Set(['工作', '任务', '工单', '报告', '研究', '分析', '汇总', '总结', '文件', '代码', '项目', '需求', '实现', '修改', '支持',
  '新增', '更新', '继续', '已有', '当前', '相关', '内容', '数据', '结果', '问题', '使用', '进行', '一个', '这个', '这些', '那些', '需要', '可以',
  '以及', '或者', '如果', '没有', '我们', '你们', '他们', '一下', '那个', '什么', '怎么', '如何', '是否', '并且', '但是', '因为', '所以', '然后',
  '现在', '已经', '还是', '只是', '就是', '不是', '可能', '应该', '里面', '之间', '之后', '之前', '通过', '关于', '对于', '由于', '根据', '按照',
  '比如', '例如'])

/** Common model-family prefixes whose hyphenated version number belongs to the name, unlike a trailing counter. */
const MODEL_FAMILIES = new Set(['gpt', 'llama', 'qwen', 'claude', 'gemini', 'mistral', 'gemma', 'phi', 'deepseek', 'glm', 'kimi', 'minimax', 'vit', 'dino'])

/**
 * Lower-case alphanumeric tokens of `text`. A version number joins a preceding model name, as in `qwen2.5` or
 * `gpt-4`, while a trailing `-2` counter after a noun is dropped, so `fix-regression` and `fix-regression-2` share a
 * name.
 */
function nameTokens(text: string): string[] {
  const tokens: string[] = []
  for (const raw of text.toLowerCase().match(/[a-z0-9]+(?:\.[a-z0-9]+)*/g) ?? []) {
    if (/^\d+(?:\.\d+)*$/.test(raw)) {
      const previous = tokens[tokens.length - 1]
      const joins = previous && !STOPWORDS.has(previous) && !OPERATIONS[previous]
        && (/\d$/.test(previous) || raw.includes('.') || previous.length <= 3 || MODEL_FAMILIES.has(previous))
      if (joins) tokens[tokens.length - 1] = `${previous}${raw.replace(/\./g, '')}`
      continue
    }
    const token = raw.replace(/\./g, '')
    if (token && !STOPWORDS.has(token)) tokens.push(token)
  }
  return tokens
}

/** A simple singular form, so `experts` and `expert` name the same object. */
function stem(token: string): string {
  if (!/^[a-z]+$/.test(token) || token.length <= 3) return token
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`
  if (token.endsWith('s') && !/(?:ss|us|is)$/.test(token)) return token.slice(0, -1)
  return token
}

/** The subject terms of a text, for Chinese directory names; English terms come from `nameTokens`. */
function cjkTerms(text: string): string[] {
  const terms: string[] = []
  for (const run of text.toLowerCase().match(/[\u3400-\u9fff]+/g) ?? []) {
    if (run.length === 2 && !COMMON_CJK.has(run)) terms.push(run)
    for (let index = 0; index + 1 < run.length; index++) {
      const pair = run.slice(index, index + 2)
      if (!COMMON_CJK.has(pair)) terms.push(pair)
    }
  }
  return terms
}

/** A workspace name parsed into its position: its object terms, and its operation terms when it is verb-object. */
interface WorkspacePosition {
  /** Normalized full name, so an identical name matches even when all its words are common. */
  key: string
  objects: Set<string>
  operations: Set<string>
}

/**
 * The directory name minus a legacy `<name>-<ticket id>` suffix. Workspace directories currently carry the short name
 * alone; older directories carry the ticket id the first version appended.
 */
function workspaceLabel(directory: string): string {
  return basename(directory).toLowerCase().replace(/-[0-9a-f]{12}$/, '')
}

/** Parses a workspace directory name into its object and, for a verb-object name, its operation. */
function positionOf(directory: string): WorkspacePosition {
  const label = workspaceLabel(directory)
  const tokens = nameTokens(label)
  const operations = new Set<string>()
  for (const token of tokens) {
    const operation = OPERATIONS[token]
    if (operation) operations.add(operation)
  }
  const nonOperation = tokens.filter(token => !OPERATIONS[token])
  // A name with an operation word and another word is verb-object; an operation word alone is the object itself.
  const verbObject = operations.size > 0 && nonOperation.length > 0
  const objects = new Set((verbObject ? nonOperation : tokens).map(stem))
  for (const term of cjkTerms(label)) objects.add(term)
  return { key: tokens.join('-'), objects, operations: verbObject ? operations : new Set() }
}

/** What an incoming ticket says about its work, beyond the short name that also names a new workspace. */
export interface WorkspaceQuery { name: string; title?: string; scope?: string; request?: string }

/** An incoming ticket parsed into the object and the kind of operation it concerns. */
interface QueryPosition {
  key: string
  objects: Set<string>
  operations: Set<string>
}

/** Parses an incoming ticket's short name and context into the object and operation it concerns. */
function queryPosition(query: WorkspaceQuery): QueryPosition {
  const name = nameTokens(query.name.toLowerCase().replace(/-[0-9a-f]{12}$/, ''))
  const fields = [query.title ?? '', query.scope ?? '', (query.request ?? '').slice(0, 4000)]
  const operations = new Set<string>()
  for (const token of name) {
    const operation = OPERATIONS[token]
    if (operation) operations.add(operation)
  }
  // The short name describes the work itself; other fields only determine the operation when the name does not.
  if (operations.size === 0) {
    for (const field of fields) {
      for (const token of nameTokens(field)) {
        const operation = OPERATIONS[token]
        if (operation) operations.add(operation)
      }
      for (const [word, operation] of CJK_OPERATIONS) if (field.includes(word)) operations.add(operation)
    }
  }
  const objects = new Set<string>()
  const add = (text: string): void => {
    for (const token of nameTokens(text)) if (!OPERATIONS[token]) objects.add(stem(token))
    for (const term of cjkTerms(text)) objects.add(term)
  }
  add(query.name)
  for (const field of fields) add(field)
  return { key: name.join('-'), objects, operations }
}

/**
 * Whether one workspace object term names the same object as something in the query. An exact term matches; a versioned
 * model name such as `qwen2.5` (`qwen25`) also matches a bare family name such as `qwen`, unless the query names another
 * version of that family.
 */
function objectTermMatches(term: string, query: QueryPosition): boolean {
  if (query.objects.has(term)) return true
  const model = /^([a-z]+)(\d+)$/.exec(term)
  if (!model || !query.objects.has(model[1]!)) return false
  for (const other of query.objects) {
    const versioned = /^([a-z]+)(\d+)$/.exec(other)
    if (versioned && versioned[1] === model[1] && versioned[2] !== model[2]) return false
  }
  return true
}

/**
 * Whether the workspace and the query concern the same object. Every object term of the workspace's name must appear
 * in the query, so a query may be more specific about the same object but two objects sharing only a word do not match.
 */
function sameObject(workspace: WorkspacePosition, query: QueryPosition): boolean {
  if (workspace.objects.size === 0 || query.objects.size === 0) return false
  for (const term of workspace.objects) if (!objectTermMatches(term, query)) return false
  return true
}

/** Scores a free local workspace against the query, or returns `undefined` when its position does not match. */
function matchScore(workspace: WorkspacePosition, query: QueryPosition): number | undefined {
  const sameName = workspace.key !== '' && workspace.key === query.key
  const objectMatch = sameObject(workspace, query)
  // A noun workspace accepts any operation on its object; a verb-object workspace needs the same kind of operation.
  const operationMatch = workspace.operations.size === 0
    || [...workspace.operations].some(operation => query.operations.has(operation))
  if (!sameName && !(objectMatch && operationMatch)) return undefined
  return (sameName ? 100 : 0) + (objectMatch ? workspace.objects.size : 0)
    + (workspace.operations.size > 0 && operationMatch ? 10 : 0)
}

/** The free local-only workspace whose name positions it for `query`, or `undefined` when none matches. */
export function relevantWorkspace(root: string, tickets: readonly Ticket[], query: WorkspaceQuery): Workspace | undefined {
  const incoming = queryPosition(query)
  return workspaces(root, tickets).filter(workspace => !workspace.busy && workspace.target === '')
    .map(workspace => ({ workspace, score: matchScore(positionOf(workspace.directory), incoming) }))
    .filter((candidate): candidate is { workspace: Workspace; score: number } => candidate.score !== undefined)
    .sort((a, b) => b.score - a.score || a.workspace.lastUsed.localeCompare(b.workspace.lastUsed)
      || a.workspace.directory.localeCompare(b.workspace.directory))[0]?.workspace
}

/**
 * The directory a new ticket works in. A repository ticket takes a free workspace prepared for its target; a local-only
 * ticket takes the free local workspace whose name positions it for the same object and operation. A new directory is
 * named after the ticket's short English name, which describes the work, with a counter when that name is already a
 * ticket directory.
 */
export function chooseWorkspace(root: string, target: string, tickets: readonly Ticket[], name: string,
  query: Omit<WorkspaceQuery, 'name'> = {}): string {
  const reusable = target === '' ? relevantWorkspace(root, tickets, { name, ...query }) : reusableWorkspace(root, target, tickets)
  if (reusable) return reusable.directory
  const base = WorktreeNameSchema.parse(name)
  const taken = new Set(tickets.flatMap(ticket => ticket.execution?.directory ? [basename(ticket.execution.directory)] : []))
  let directory = base
  for (let counter = 2; taken.has(directory); counter++) directory = `${base}-${counter}`
  return join(root, directory)
}
