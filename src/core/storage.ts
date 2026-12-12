import { meta } from './workspace'
import type { Handoff, Item, Role, SignedVerdict, Snapshot } from './types'

/**
 * 站点隔离存储。
 *
 * 早期版本把 items / runs / handoffs 和当前身份塞进同一个 JSON 键，整份覆盖写入。
 * 两个标签页同时操作时，后保存的一方会用自己打开页面时的旧副本覆盖另一方的结果：
 * 录入员补点会冲掉刚签发的交接，复核员重试签发又会把补点冲掉，重开复盘单于是回到「待签发」。
 *
 * 现在记录、演算、交接、签发原判各占一个键，每次改动都重新读取最新值、只合并自己负责的
 * 集合，再同步写入。身份改为按标签页保存（sessionStorage）：同一个人可以在两个标签页分别
 * 以录入员和复核员身份工作，互不顶替。读取带内存缓存，写入只序列化发生变化的集合，
 * 1200 份演算时单次保存仍在毫秒级。旧版整份键在首次读取时迁移，不丢已签发的复盘单。
 */

const itemsKey = meta.slug + ':items:v2'
const runsKey = meta.slug + ':runs:v2'
const handoffsKey = meta.slug + ':handoffs:v2'
const verdictsKey = meta.slug + ':verdicts:v2'
const roleKey = meta.slug + ':role:v2'
const legacyKey = meta.slug + ':workspace:v1'

const store = () => { try { return window.localStorage } catch { return undefined } }
const session = () => { try { return window.sessionStorage } catch { return undefined } }

const roles: Role[] = ['operator', 'reviewer', 'reader']
const cache = new Map<string, unknown>()
let legacyCache: Legacy | undefined

function parse<T>(raw: string | null): T | undefined {
  if (!raw) return undefined
  try { return JSON.parse(raw) as T } catch { return undefined }
}

function load<T>(key: string, fresh = false): T | undefined {
  if (!fresh && cache.has(key)) return cache.get(key) as T
  const data = parse<T>(store()?.getItem(key) ?? null)
  if (data !== undefined) cache.set(key, data)
  return data
}

type Legacy = { items?: Item[]; runs?: Snapshot[]; handoffs?: Handoff[]; role?: Role }

/** 从旧的整份工作区里取出版块，供首次升级时迁移；只解析一次。 */
function legacy(): Legacy {
  if (!legacyCache) {
    const data = parse<Legacy>(store()?.getItem(legacyKey) ?? null)
    legacyCache = data && typeof data === 'object' ? data : {}
  }
  return legacyCache
}

export function readItems(fresh = false): Item[] | undefined {
  const items = load<Item[]>(itemsKey, fresh) ?? legacy().items
  return Array.isArray(items) ? items : undefined
}

export function readRuns(fresh = false): Snapshot[] | undefined {
  const runs = load<Snapshot[]>(runsKey, fresh) ?? legacy().runs
  return Array.isArray(runs) ? runs : undefined
}

export function readHandoffs(fresh = false): Handoff[] | undefined {
  const handoffs = load<Handoff[]>(handoffsKey, fresh) ?? legacy().handoffs
  return Array.isArray(handoffs) ? handoffs : undefined
}

export function readVerdicts(fresh = false): Record<string, SignedVerdict> {
  const verdicts = load<Record<string, SignedVerdict>>(verdictsKey, fresh)
  return verdicts && typeof verdicts === 'object' ? verdicts : {}
}

export function readRole(): Role {
  const role = session()?.getItem(roleKey) as Role | null
  if (role && roles.includes(role)) return role
  const fallback = legacyRole()
  return roles.includes(fallback) ? fallback : 'operator'
}

function legacyRole(): Role {
  const role = legacy().role
  return roles.includes(role as Role) ? role as Role : 'operator'
}

function write(key: string, value: unknown): string {
  const disk = store()
  if (!disk) return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  try {
    const raw = JSON.stringify(value)
    disk.setItem(key, raw)
    cache.set(key, value)
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}

export function writeItems(items: Item[]) { return write(itemsKey, items) }
export function writeRuns(runs: Snapshot[]) { return write(runsKey, runs) }
export function writeHandoffs(handoffs: Handoff[]) { return write(handoffsKey, handoffs) }

export function writeVerdicts(verdicts: Record<string, SignedVerdict>) { return write(verdictsKey, verdicts) }

export function writeRole(role: Role): string {
  try {
    session()?.setItem(roleKey, role)
    return ''
  } catch {
    return '浏览器无法保存本次身份切换，请检查是否允许本地存储。'
  }
}

/** 其他标签页写入后清掉缓存，下一次读取才会拿到最新数据。 */
export function invalidate(key: string) {
  cache.delete(key)
}

export const keys = { items: itemsKey, runs: runsKey, handoffs: handoffsKey, verdicts: verdictsKey, legacy: legacyKey }
