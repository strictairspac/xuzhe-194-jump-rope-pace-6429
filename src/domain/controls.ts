import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  { key: 'nominal', label: '短记录基准间隔', type: 'number', unit: 's', min: 0.1, max: 3, step: 0.01 },
  { key: 'pauseRatio', label: '空档识别倍率', type: 'number', min: 1.1, max: 4, step: 0.05 },
  { key: 'missTolerance', label: '漏记匹配误差', type: 'number', unit: '%', min: 0, max: 25, step: 1 },
  { key: 'allowEstimate', label: '疑似漏记处理', type: 'select', options: ['加入推定', '保留实录'] },
]

export const scenarios: Scenario[] = [
  { name: '常规课堂', description: '遮挡帧可用相邻过绳节奏补点估计。', values: { nominal: 0.59, pauseRatio: 1.65, missTolerance: 12, allowEstimate: '加入推定' } },
  { name: '保留实录', description: '先按视频可确认的点数复盘，疑似漏记标出待看。', values: { nominal: 0.59, pauseRatio: 1.65, missTolerance: 12, allowEstimate: '保留实录' } },
  { name: '逐帧严校', description: '只接纳和局部基线非常接近的倍数。', values: { nominal: 0.59, pauseRatio: 1.5, missTolerance: 1, allowEstimate: '加入推定' } },
]
