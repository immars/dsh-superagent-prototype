import { describe, expect, it } from 'vitest'
import type { ExecutionTarget, Ticket } from '../src/core/index.ts'
import { chooseWorkspace, relevantWorkspace, reusableWorkspace, workspaces } from '../src/executor/workspaces.ts'

const ROOT = '/state/work'
const GITHUB: ExecutionTarget = { source: 'github', repository: 'acme/widgets' }
const OTHER: ExecutionTarget = { source: 'github', repository: 'acme/infra' }
const at = (day: number): string => `2026-09-${String(day).padStart(2, '0')}T00:00:00.000Z`

function ticket(id: string, directory: string, createdAt: string,
  fields: { target?: ExecutionTarget; ended?: boolean; title?: string; name?: string } = {}): Ticket {
  return { id, createdAt, title: fields.title ?? id, ...fields.ended === false ? {} : { ended: { at: createdAt, by: 'executor', outcome: 'completed' } },
    ...fields.target ? { target: fields.target } : {}, execution: { name: fields.name ?? id, directory, assignment: '' } } as unknown as Ticket
}

describe('the workspace pool', () => {
  it('describes the ticket directories under the root, their latest target and use, and whether an open ticket holds one', () => {
    const tickets = [ticket('a', `${ROOT}/one`, at(1), { target: GITHUB }),
      ticket('b', `${ROOT}/two`, at(2), { target: OTHER }),
      ticket('c', `${ROOT}/two`, at(3), { target: GITHUB, ended: false }),
      ticket('d', '/elsewhere/three', at(4), { target: GITHUB })]
    expect(workspaces(ROOT, tickets).sort((a, b) => a.directory.localeCompare(b.directory))).toEqual([
      { directory: `${ROOT}/one`, target: 'github\nacme/widgets', lastUsed: at(1), busy: false },
      { directory: `${ROOT}/two`, target: 'github\nacme/widgets', lastUsed: at(3), busy: true },
    ])
  })
  it('picks a free workspace of the ticket\'s target, the least recently used first', () => {
    const tickets = [ticket('a', `${ROOT}/one`, at(1), { target: GITHUB }),
      ticket('b', `${ROOT}/two`, at(2), { target: GITHUB }),
      ticket('c', `${ROOT}/busy`, at(3), { target: GITHUB, ended: false }),
      ticket('d', `${ROOT}/other`, at(4), { target: OTHER })]
    expect(reusableWorkspace(ROOT, 'github\nacme/widgets', tickets)?.directory).toBe(`${ROOT}/one`)
    expect(reusableWorkspace(ROOT, '', tickets)).toBeUndefined()
  })
  it('creates a directory named after the ticket\'s short name, without its id, when no workspace is free', () => {
    const busy = ticket('a', `${ROOT}/fix-bug`, at(1), { target: GITHUB, ended: false })
    expect(chooseWorkspace(ROOT, 'github\nacme/widgets', [busy], 'fix-bug')).toBe(`${ROOT}/fix-bug-2`)
    expect(chooseWorkspace(ROOT, 'github\nacme/widgets', [busy], 'plan-color')).toBe(`${ROOT}/plan-color`)
  })
  it('reuses a free directory of the same target and only then makes a new name', () => {
    const ended = ticket('a', `${ROOT}/fix-bug`, at(1), { target: GITHUB })
    expect(chooseWorkspace(ROOT, 'github\nacme/widgets', [ended], 'plan-color')).toBe(`${ROOT}/fix-bug`)
    // A local-only ticket does not reuse a repository workspace.
    expect(chooseWorkspace(ROOT, '', [ended], 'report')).toBe(`${ROOT}/report`)
  })
})

describe('local workspace positioning', () => {
  it('reuses a noun workspace for any operation on the same object, and only for that object', () => {
    const tickets = [ticket('qwen', `${ROOT}/qwen2.5`, at(1), { title: 'Qwen2.5 推理速度研究', name: 'qwen2-5-study-0123456789ab' })]
    // The directory's name is a noun: any new work on Qwen2.5 may reuse it, whatever the operation.
    expect(chooseWorkspace(ROOT, '', tickets, 'qwen2.5-analysis', { title: '分析 Qwen2.5 推理速度' })).toBe(`${ROOT}/qwen2.5`)
    expect(chooseWorkspace(ROOT, '', tickets, 'qwen25-visualization', { title: '画出 Qwen2.5 延迟' })).toBe(`${ROOT}/qwen2.5`)
    expect(chooseWorkspace(ROOT, '', tickets, 'qwen-speed', { title: 'Qwen2.5 加速' })).toBe(`${ROOT}/qwen2.5`)
    expect(chooseWorkspace(ROOT, '', tickets, 'qwen-speed', { title: 'qwen 推理加速' })).toBe(`${ROOT}/qwen2.5`)
    // Another model or another version is another object, so a new workspace is created.
    expect(chooseWorkspace(ROOT, '', tickets, 'qwen-analysis', { title: '分析 Qwen3 推理速度' })).toBe(`${ROOT}/qwen-analysis`)
    expect(chooseWorkspace(ROOT, '', tickets, 'qwen-analysis', { title: '分析 qwen2 推理速度' })).toBe(`${ROOT}/qwen-analysis`)
    expect(chooseWorkspace(ROOT, '', tickets, 'llama-analysis', { title: '分析 Llama 推理速度' })).toBe(`${ROOT}/llama-analysis`)
  })
  it('reuses a verb-object workspace only for the same object and the same kind of operation', () => {
    const tickets = [ticket('roof', `${ROOT}/roofline-analysis`, at(1),
      { title: '分析 J6P prefill/decode 的 DDR 带宽与算力利用率', name: 'roofline-analysis-0123456789ab' })]
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-analysis', { title: '分析 J6P roofline 带宽' })).toBe(`${ROOT}/roofline-analysis`)
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-survey', { title: '调研 roofline 带宽' })).toBe(`${ROOT}/roofline-analysis`)
    // Same object, different operation: a new workspace.
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-visualization', { title: '画出 roofline 带宽' })).toBe(`${ROOT}/roofline-visualization`)
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-report', { title: '汇总 roofline 带宽' })).toBe(`${ROOT}/roofline-report`)
    // Same operation, different object: a new workspace.
    expect(chooseWorkspace(ROOT, '', tickets, 'bandwidth-analysis', { title: '分析 DDR 带宽' })).toBe(`${ROOT}/bandwidth-analysis`)
  })
  it('uses the title or request to determine the operation when the short name has no operation word', () => {
    const tickets = [ticket('roof', `${ROOT}/roofline-analysis`, at(1), { name: 'roofline-analysis-0123456789ab' })]
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-bandwidth', { title: '分析 roofline 带宽' })).toBe(`${ROOT}/roofline-analysis`)
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-bandwidth', { title: '可视化 roofline 带宽' })).toBe(`${ROOT}/roofline-bandwidth`)
  })
  it('positions a workspace by its directory name, not by earlier tickets or files left there', () => {
    const tickets = [
      ticket('loss', `${ROOT}/quant-loss-study-738f66c25457`, at(1),
        { title: '研究 NVFP4 转 MXINT8 的信息损失', name: 'quant-loss-study-0123456789ab' }),
      ticket('disk', `${ROOT}/quant-loss-study-738f66c25457`, at(2),
        { title: '排查本机 SSD 空间占用', name: 'disk-space-audit-0123456789ab' }),
      ticket('scratch', `${ROOT}/scratch-notes`, at(3),
        { title: 'NVFP4 量化损失研究', name: 'analysis-one-0123456789ab' }),
    ]
    // The old tickets mention disks and quantization loss, but neither directory name positions it for this work.
    expect(chooseWorkspace(ROOT, '', tickets, 'disk-audit-2', { title: '再来一轮本机 SSD 占用分析与优化' })).toBe(`${ROOT}/disk-audit-2`)
    expect(chooseWorkspace(ROOT, '', tickets, 'quant-loss-visualization', { title: '把量化损失画成图' }))
      .toBe(`${ROOT}/quant-loss-visualization`)
    // The legacy directory carried the ticket id; its base name still positions it as the study of quant loss.
    expect(chooseWorkspace(ROOT, '', tickets, 'quant-loss-study', { title: '研究量化损失' })).toBe(`${ROOT}/quant-loss-study-738f66c25457`)
  })
  it('does not reuse a busy workspace or a workspace positioned for another operation', () => {
    const tickets = [ticket('loss', `${ROOT}/quant-loss-study`, at(1),
      { title: '量化损失研究', name: 'quant-loss-study-0123456789ab', ended: false })]
    expect(chooseWorkspace(ROOT, '', tickets, 'quant-loss-study', { title: '继续研究量化损失' })).toBe(`${ROOT}/quant-loss-study-2`)
    expect(chooseWorkspace(ROOT, '', tickets, 'quant-loss-visualization', { title: '把量化损失画成图' }))
      .toBe(`${ROOT}/quant-loss-visualization`)
  })
  it('prefers an exact name and then the least recently used matching free workspace', () => {
    const tickets = [
      ticket('noun', `${ROOT}/qwen2.5`, at(1), { name: 'qwen2-5-notes-0123456789ab' }),
      ticket('analysis', `${ROOT}/qwen2.5-analysis`, at(2), { name: 'qwen2-5-analysis-0123456789ab' }),
      ticket('first', `${ROOT}/roofline-analysis`, at(3), { name: 'roofline-analysis-0123456789ab' }),
      ticket('second', `${ROOT}/roofline-analysis-2`, at(4), { name: 'roofline-analysis-0123456789ac' }),
    ]
    // The exact name wins over the noun workspace that would also accept any Qwen2.5 work.
    expect(chooseWorkspace(ROOT, '', tickets, 'qwen2.5-analysis', { title: '分析 Qwen2.5' })).toBe(`${ROOT}/qwen2.5-analysis`)
    // Two matching directories: the least recently used one is taken first.
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-analysis', { title: '分析 roofline' })).toBe(`${ROOT}/roofline-analysis`)
  })
  it('matches an exact short name even when all its words are common, and treats another operation as new work', () => {
    const tickets = [ticket('a', `${ROOT}/fix-regression`, at(1), { title: 'Fix tr-1', name: 'fix-regression-0123456789ab' }),
      ticket('b', `${ROOT}/fix-regression-2`, at(2), { title: 'Fix tr-2', name: 'fix-regression-0123456789ac' })]
    expect(chooseWorkspace(ROOT, '', tickets, 'fix-regression', { title: 'Fix tr-3' })).toBe(`${ROOT}/fix-regression`)
    // `fix-regression` is a verb-object name: analyzing the regression is a different operation.
    expect(chooseWorkspace(ROOT, '', tickets, 'regression-analysis', { title: '分析回归' })).toBe(`${ROOT}/regression-analysis`)
  })
  it('matches a multi-word object only when all its terms are present, and ignores trailing counters', () => {
    const tickets = [
      ticket('moe', `${ROOT}/moe-router-robust`, at(1), { title: 'MoE TopK router 鲁棒性', name: 'moe-router-robust-0123456789ab' }),
      ticket('yield', `${ROOT}/yinchuan-pv-yield`, at(2), { title: '银川光伏发电量', name: 'yinchuan-pv-yield-0123456789ab' }),
    ]
    expect(chooseWorkspace(ROOT, '', tickets, 'moe-router-robust', { title: 'MoE router 鲁棒性改进' })).toBe(`${ROOT}/moe-router-robust`)
    expect(chooseWorkspace(ROOT, '', tickets, 'moe-expert-shapes', { title: 'MoE experts 结构' })).toBe(`${ROOT}/moe-expert-shapes`)
    expect(chooseWorkspace(ROOT, '', tickets, 'yinchuan-pv-yield-report', { title: '银川光伏发电量报告' })).toBe(`${ROOT}/yinchuan-pv-yield`)
    expect(chooseWorkspace(ROOT, '', tickets, 'yinchuan-pv-report', { title: '银川光伏报告' })).toBe(`${ROOT}/yinchuan-pv-report`)
  })
  it('exposes the same choice through relevantWorkspace', () => {
    const tickets = [ticket('roof', `${ROOT}/roofline-analysis`, at(1), { name: 'roofline-analysis-0123456789ab' })]
    expect(relevantWorkspace(ROOT, tickets, { name: 'roofline-analysis', title: '分析 roofline' })?.directory)
      .toBe(`${ROOT}/roofline-analysis`)
    expect(relevantWorkspace(ROOT, tickets, { name: 'roofline-visualization', title: '画出 roofline' })).toBeUndefined()
  })
})
