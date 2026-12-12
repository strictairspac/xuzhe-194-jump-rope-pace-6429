import type { Finding, Item, Mark, Parameters, Result } from '../core/types'

type Tap = { item: Item; at: number }

function median(timings: number[]) {
  const order = [...timings].sort((a, b) => a - b)
  const middle = Math.floor(order.length / 2)
  return order.length % 2 ? order[middle] : (order[middle - 1] + order[middle]) / 2
}

export function evaluate(items: Item[], parameters: Parameters): Result {
  const nominal = Number(parameters.nominal)
  const pauseRatio = Number(parameters.pauseRatio)
  const tolerance = Number(parameters.missTolerance) / 100
  const allowEstimate = parameters.allowEstimate === '加入推定'
  const groups = new Map<string, Tap[]>()
  for (const item of items) {
    const taps = groups.get(item.group) ?? []
    taps.push({ item, at: Number(item.values.second) })
    groups.set(item.group, taps)
  }
  let longest = 0
  let estimated = 0
  let reviewCount = 0
  let intervalCount = 0
  const findings: Finding[] = []
  const marks: Mark[] = []
  for (const [name, taps] of groups) {
    taps.sort((a, b) => a.at - b.at)
    const periods = taps.slice(1).map((tap, index) => tap.at - taps[index].at)
    let chain = 1
    let best = 1
    intervalCount += periods.length
    periods.forEach((elapsed, index) => {
      const neighbors = periods.slice(Math.max(0, index - 2), index).concat(periods.slice(index + 1, index + 3))
        .filter(value => value >= nominal * 0.45)
      const local = neighbors.length < 2 ? nominal : median(neighbors)
      const ratio = elapsed / local
      const cycles = Math.round(ratio)
      const long = ratio > pauseRatio
      const duplicate = ratio < 0.45
      const possibleMissing = long && cycles >= 2 && cycles <= 4 && Math.abs(ratio - cycles) <= cycles * tolerance
      const accepted = possibleMissing && allowEstimate
      if (duplicate || (long && !accepted)) {
        chain = 1
        reviewCount++
      } else {
        chain += accepted ? cycles : 1
        if (accepted) estimated += cycles - 1
      }
      best = Math.max(best, chain)
      const from = taps[index]
      const to = taps[index + 1]
      const interpretation = duplicate ? '间隔过短，疑似重复点' : accepted ? `纳入 ${cycles - 1} 个推定点`
        : possibleMissing ? '疑似漏点，暂按断点处理' : long ? '长空档，可能是中断' : '同一连续段'
      findings.push({ id: `${from.item.id}-${to.item.id}`, title: `${from.at.toFixed(2)}–${to.at.toFixed(2)} s`, value: interpretation,
        detail: `${name}，从${from.item.name}到${to.item.name}。局部基线 ${local.toFixed(2)} s。`, tone: duplicate || (long && !accepted) ? 'warn' : accepted ? 'neutral' : 'good' })
      marks.push({ label: to.item.name, value: elapsed, limit: pauseRatio * local, group: name })
    })
    longest = Math.max(longest, best)
    if (!periods.length) findings.push({ id: `group-${name}`, title: name, value: '等待第二个时刻', detail: '单点仅用于确认当回合的起始记录。', tone: 'neutral' })
  }
  return {
    headline: !intervalCount ? '过绳时间不足以判断节奏' : reviewCount ? '有过绳间隔需复看' : '连续过绳段已定位',
    summary: `共 ${groups.size} 个回合、${intervalCount} 个相邻间隔。同轮的推定点和原片点分别列在结果里。`,
    metrics: [
      { label: '最长连续段', value: `${longest} 次`, detail: '含当前方案采纳的推定过绳' },
      { label: '推定漏点', value: `${estimated} 次`, detail: '长空档匹配局部节奏倍数' },
      { label: '复看间隔', value: `${reviewCount} 段`, detail: '间隔过短或超出连续段' },
    ], findings,
    plot: { title: '相邻过绳点间隔及空档阈值', unit: 's', variant: 'line', marks },
  }
}
