import type { Item, Result } from '../core/types'

export type Advice = { title: string; tone: 'good' | 'warn' | 'neutral'; basis: string[] }

/** 班里约定：能连跳 8 次的孩子挑战十连跳，其余孩子练断点衔接。 */
export const CHALLENGE_THRESHOLD = 8
export const CHALLENGE_TARGET = 10

function longestStreak(result: Result | undefined) {
  const metric = result?.metrics.find(item => item.label === '最长连续段')
  const value = Number(metric?.value.replace(/[^\d.]/g, ''))
  return Number.isFinite(value) ? value : 0
}

function reviewGaps(result: Result | undefined) {
  return (result?.findings ?? [])
    .filter(finding => finding.tone === 'warn')
    .map(finding => ({ range: finding.title, value: finding.value, detail: finding.detail }))
}

/**
 * 下轮只够练一组时的带练建议。
 *
 * 判定只采用原片可确认的点（签发时冻结的原判）。补进来的侧机点看起来能把连续段抬到
 * 十连跳门槛附近，但两台相机未校时、墙角有遮挡，现场无法确认这一圈在原片里是否已经记过；
 * 一旦重复计入，就是把同一圈算了两遍。因此补点只做「试看」，不参与达标判定，也不能成为
 * 让还会绊绳的孩子跳过断点衔接的理由。
 */
export function trainingAdvice(original: Result | undefined, trial: Result | undefined, added: Item[], changed = false): Advice {
  const signed = longestStreak(original)
  const preview = trial ? longestStreak(trial) : signed
  const gaps = reviewGaps(original)
  const addedTimes = added
    .map(item => `${Number(item.values.second).toFixed(2)} s`)
    .sort((a, b) => Number(a.split(' ')[0]) - Number(b.split(' ')[0]))
  const basis: string[] = []
  const qualified = signed >= CHALLENGE_THRESHOLD

  basis.push(`原判（签发时冻结的原片记录）最长连续段 ${signed} 次，班里的十连跳门槛是 ${CHALLENGE_THRESHOLD} 次，${qualified ? '已达标' : '尚未达标'}。`)

  if (added.length) {
    basis.push(`试看为 ${preview} 次，比原判多 ${Math.max(0, preview - signed)} 次，来自补点 ${addedTimes.join('、')}。两台相机未校时、墙角有遮挡，换组前无法确认这一圈在原片里是否已经记过；计入就等于把同一圈算两遍，所以达标仍按原判 ${signed} 次。`)
  } else if (changed) {
    basis.push(`试看为 ${preview} 次，记录有改动但尚未核实，达标仍按原判 ${signed} 次。`)
  } else {
    basis.push(`当前记录与原片一致，试看仍是 ${preview} 次。`)
  }

  if (gaps.length) {
    basis.push(`原判仍有 ${gaps.length} 段需回看（${gaps.map(gap => gap.range).join('、')}），断点正是还会绊绳的孩子要练的衔接位置，不能因为试看的 ${preview} 次跳过。`)
  }

  if (qualified) {
    basis.push(`下轮只练一组：已达标的孩子趁热挑战${CHALLENGE_TARGET}连跳；补点按待核实处理，晚些与原片逐帧核对后再决定是否并入。`)
    return { title: `下轮：挑战${CHALLENGE_TARGET}连跳（补点不计入达标）`, tone: 'good', basis }
  }

  basis.push(`这份单上的 ${preview} 次不能把任何人新判为达标：只有原片里独立记满 ${CHALLENGE_THRESHOLD} 次的孩子才算已达标，可在本人记录上照常挑战${CHALLENGE_TARGET}连跳。`)
  const focus = gaps.length ? `，重点回看 ${gaps[0].range}` : ''
  basis.push(`下轮只练一组：安排断点衔接${focus}；补点 ${addedTimes.length ? addedTimes.join('、') + ' ' : ''}待与原片逐帧核对，不并入达标判定，也不让还会绊绳的孩子跳过衔接练习。`)
  return { title: '下轮：练断点衔接（暂不挑战十连跳）', tone: 'warn', basis }
}
