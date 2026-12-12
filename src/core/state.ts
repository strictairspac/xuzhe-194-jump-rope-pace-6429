import { fields, seedRecords } from '../domain/records'
import { controls } from '../domain/controls'
import { evaluate } from '../domain/analysis'
import { validateFields } from './validation'
import {
  invalidate, keys, readHandoffs, readItems, readRole, readRuns, readVerdicts,
  writeHandoffs, writeItems, writeRole, writeRuns, writeVerdicts,
} from './storage'
import type { Handoff, Item, Parameters, Role, SignedVerdict, Snapshot, State } from './types'

/** 每个本地键对应工作区里的哪个集合，跨标签页同步时用来判断该重读什么。 */
const keyMap: Record<string, 'items' | 'runs' | 'handoffs' | 'verdicts'> = {
  [keys.items]: 'items',
  [keys.runs]: 'runs',
  [keys.handoffs]: 'handoffs',
  [keys.verdicts]: 'verdicts',
}

export function createWorkspace() {
  const items = readItems() ?? structuredClone(seedRecords)
  let current: State = {
    items,
    runs: readRuns() ?? [],
    handoffs: readHandoffs() ?? [],
    verdicts: readVerdicts(),
    role: readRole(),
  }
  const observers = new Set<() => void>()

  function publish(patch: Partial<State>) {
    current = { ...current, ...patch }
    for (const refresh of observers) refresh()
  }

  /** 只从磁盘重读被其他标签页改动的那一部分，未改动的不重新解析。 */
  function reload(key?: string) {
    if (key) invalidate(key)
    else for (const entry of Object.values(keys)) invalidate(entry)
    const collection = key ? keyMap[key] : undefined
    if (!collection || collection === 'items') {
      const next = readItems()
      if (next) current.items = next
    }
    if (!collection || collection === 'runs') {
      const next = readRuns()
      if (next) current.runs = next
    }
    if (!collection || collection === 'handoffs') {
      const next = readHandoffs()
      if (next) current.handoffs = next
    }
    if (!collection || collection === 'verdicts') {
      current.verdicts = readVerdicts()
    }
    current = { ...current }
    for (const refresh of observers) refresh()
  }

  /** 首次打开：把样例记录写进本站点，之后刷新沿用本地的记录、演算与签发。 */
  function seed() {
    if (readItems(true) !== undefined) return
    writeItems(current.items)
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
      if (!event.key) { reload() ; return }
      if (keyMap[event.key]) reload(event.key)
    })
  }

  return {
    state: () => current,
    seed,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: Role) {
      const error = writeRole(role)
      if (!error) publish({ role })
      return error
    },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      // 每次写入前都取磁盘上的最新记录，避免用本页打开时的旧数组覆盖另一页刚补的点。
      const latest = readItems(true) ?? current.items
      const next = !item.id
        ? [...latest, { ...item, id: crypto.randomUUID() }]
        : latest.some(existing => existing.id === item.id)
          ? latest.map(existing => existing.id === item.id ? item : existing)
          : [...latest, item]
      const writeError = writeItems(next)
      if (!writeError) publish({ items: next })
      return writeError
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const latest = readItems(true) ?? current.items
      const next = latest.filter(item => item.id !== id)
      const writeError = writeItems(next)
      if (!writeError) publish({ items: next })
      return writeError
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const error = validateFields(controls, parameters)
      if (error) return error
      if (!selected.length) return '请至少选择一条记录。'
      try {
        const build = (items: Item[]): Snapshot => ({
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario,
          parameters: { ...parameters },
          inputs: items.map(item => item.name + ' · ' + item.id),
          inputIds: items.map(item => item.id),
          result: evaluate(items, parameters),
        })
        const latestItems = readItems(true) ?? current.items
        const items = latestItems.filter(item => selected.includes(item.id))
        if (!items.length) return '请至少选择一条记录。'
        const run = build(items)
        // 只把新快照插到磁盘上最新的演算列表前面，不重写别人的历史。
        const latestRuns = readRuns(true) ?? current.runs
        const next = [run, ...latestRuns]
        const writeError = writeRuns(next)
        if (!writeError) publish({ runs: next })
        return writeError
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      // 以磁盘上的最新演算和交接为准：另一位复核员重试签发时既不重复，也不会把补点冲掉。
      const runs = readRuns(true) ?? current.runs
      const run = runs.find(row => row.id === runId)
      if (!run) return '这份演算记录已经不存在。'
      const handoffs = readHandoffs(true) ?? current.handoffs
      if (handoffs.some(handoff => handoff.runId === runId)) {
        publish({ runs, handoffs })
        return ''
      }
      const verdicts = readVerdicts(true)
      const ids = new Set(run.inputIds ?? run.inputs.map(entry => entry.slice(entry.lastIndexOf(' · ') + 3)))
      const latestItems = readItems(true) ?? current.items
      const signedItems = latestItems.filter(item => ids.has(item.id))
      const at = new Date().toISOString()
      const verdict: SignedVerdict = {
        handoffAt: at,
        scenario: run.scenario,
        parameters: { ...run.parameters },
        items: signedItems.map(item => ({ ...item, values: { ...item.values } })),
        result: run.result,
      }
      const nextVerdicts = { ...verdicts, [runId]: verdict }
      const verdictError = writeVerdicts(nextVerdicts)
      if (verdictError) return verdictError
      const handoff: Handoff = { runId, at, note: note.trim() }
      const nextHandoffs = [handoff, ...handoffs]
      const writeError = writeHandoffs(nextHandoffs)
      if (writeError) return writeError
      publish({ runs, handoffs: nextHandoffs, verdicts: nextVerdicts })
      return ''
    },
    /** 在已签发的复盘单上补一条带练建议；只追加到原判凭证，不动签发时间和交接说明。 */
    advise(runId: string, title: string, basis: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      if (!title.trim()) return '请先给出带练建议。'
      const handoffs = readHandoffs(true) ?? current.handoffs
      if (!handoffs.some(handoff => handoff.runId === runId)) return '请先签发这份复盘单，再把建议写入交接。'
      const verdicts = readVerdicts(true)
      const verdict = verdicts[runId]
      if (!verdict) return '这份复盘单缺少签发时的原判，请在原页面重新签发。'
      const nextVerdicts = {
        ...verdicts,
        [runId]: { ...verdict, advice: { at: new Date().toISOString(), title: title.trim(), basis: basis.map(line => line.trim()).filter(Boolean) } },
      }
      const writeError = writeVerdicts(nextVerdicts)
      if (!writeError) publish({ handoffs, verdicts: nextVerdicts })
      return writeError
    },
  }
}

export const workspace = createWorkspace()
