import type { Field, Item } from '../core/types'

export const fields: Field[] = [{ key: 'second', label: '同回合视频时刻', type: 'number', unit: 's', min: 0, max: 3600, step: 0.01 }]

export const seedRecords: Item[] = [
  { id: 'pass-1', name: '原片起跳', group: '一圈课回合 A', note: '第一次落绳经过鞋底', values: { second: 1.21 } },
  { id: 'pass-2', name: '原片落点二', group: '一圈课回合 A', note: '两脚同时观察', values: { second: 1.8 } },
  { id: 'pass-3', name: '原片落点三', group: '一圈课回合 A', note: '视线开阔', values: { second: 2.38 } },
  { id: 'pass-4', name: '墙角遮挡后', group: '一圈课回合 A', note: '此点前一帧段被遮', values: { second: 3.53 } },
  { id: 'pass-5', name: '恢复可见', group: '一圈课回合 A', note: '鞋下绳影明确', values: { second: 4.12 } },
  { id: 'pass-6', name: '原片落点六', group: '一圈课回合 A', note: '视频标记准确', values: { second: 4.72 } },
  { id: 'pass-7', name: '原片落点七', group: '一圈课回合 A', note: '落点渐稳', values: { second: 5.31 } },
  { id: 'pass-8', name: '原片收尾', group: '一圈课回合 A', note: '停止录像前最后一点', values: { second: 5.9 } },
]
