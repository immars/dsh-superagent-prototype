import { describe, expect, it } from 'vitest'
import type { ExecutionTarget, Ticket } from '../src/core/index.ts'
import { chooseWorkspace, localWorkspaceNames, reusableWorkspace, workspaces } from '../src/executor/workspaces.ts'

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
    // A local-only ticket does not reuse a repository workspace by itself.
    expect(chooseWorkspace(ROOT, '', [ended], 'report')).toBe(`${ROOT}/report`)
  })
  it('lists only free local-only workspace names for the Session to choose from', () => {
    const tickets = [ticket('a', `${ROOT}/qwen2.5`, at(1)),
      ticket('b', `${ROOT}/roofline-analysis`, at(2)),
      ticket('c', `${ROOT}/busy-work`, at(3), { ended: false }),
      ticket('d', `${ROOT}/repo-work`, at(4), { target: GITHUB })]
    expect(localWorkspaceNames(ROOT, tickets)).toEqual(['qwen2.5', 'roofline-analysis'])
  })
  it('reuses the free local workspace named by the Session, or creates a new one named after the ticket', () => {
    const tickets = [ticket('a', `${ROOT}/qwen2.5`, at(1)),
      ticket('b', `${ROOT}/roofline-analysis`, at(2)),
      ticket('c', `${ROOT}/busy-work`, at(3), { ended: false }),
      ticket('d', `${ROOT}/repo-work`, at(4), { target: GITHUB })]
    // The Session judged that roofline-analysis is the position for the new work.
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-visualization', 'roofline-analysis')).toBe(`${ROOT}/roofline-analysis`)
    expect(chooseWorkspace(ROOT, '', tickets, 'new-qwen-study', 'qwen2.5')).toBe(`${ROOT}/qwen2.5`)
    // An unknown, busy, or repository workspace is not reused; a new directory carries the short work name.
    expect(chooseWorkspace(ROOT, '', tickets, 'new-work', 'missing')).toBe(`${ROOT}/new-work`)
    expect(chooseWorkspace(ROOT, '', tickets, 'busy-work', 'busy-work')).toBe(`${ROOT}/busy-work-2`)
    expect(chooseWorkspace(ROOT, '', tickets, 'repo-work', 'repo-work')).toBe(`${ROOT}/repo-work-2`)
    // Without a chosen workspace, a new directory is created even when a similar name exists.
    expect(chooseWorkspace(ROOT, '', tickets, 'roofline-analysis')).toBe(`${ROOT}/roofline-analysis-2`)
    // A repository ticket still chooses by target, ignoring a local workspace name.
    expect(chooseWorkspace(ROOT, 'github\nacme/widgets', tickets, 'plan-color', 'qwen2.5')).toBe(`${ROOT}/repo-work`)
    // A new workspace may use a dotted model-version name.
    expect(chooseWorkspace(ROOT, '', [], 'qwen2.5')).toBe(`${ROOT}/qwen2.5`)
  })
})
