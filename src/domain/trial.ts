import { evaluate } from './analysis'
import type { Item, Parameters, Result } from '../core/types'

/**
 * 计算「补点后的试看」：沿用签发方案的参数，把同回合的最新记录全部重算一遍。
 * 只作为对照展示，不回写原判，也不进入已签发凭证。
 */
export function trialResult(parameters: Parameters, items: Item[], groups: string[]): Result | undefined {
  const scoped = groups.length ? items.filter(item => groups.includes(item.group)) : items
  if (!scoped.length) return undefined
  return evaluate(scoped, parameters)
}

/** 找出试看里相对原判新出现的过绳点（按记录 id）。 */
export function addedItems(original: Item[], current: Item[]) {
  const known = new Set(original.map(item => item.id))
  return current.filter(item => !known.has(item.id))
}
