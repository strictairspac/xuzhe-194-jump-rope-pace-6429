<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportHandoff } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import { scenarios } from '../domain/controls'
import { trainingAdvice } from '../domain/advice'
import { addedItems, trialResult } from '../domain/trial'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const selected = ref('')
const note = ref('')
const error = ref('')
const notice = ref('')
const busy = ref(false)
const adviceError = ref('')
const adviceSaved = ref(false)

/** 站点可能积压上千份演算，历史列表只列最近 50 份，避免一次渲染过多。 */
const recentRuns = computed(() => app.state.runs.slice(0, 50))
const run = computed(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs[0])
const signed = computed(() => run.value ? app.state.handoffs.find(item => item.runId === run.value?.id) : undefined)
const verdict = computed(() => run.value ? app.state.verdicts[run.value.id] : undefined)

/** 演算快照里记录过的点；旧版签发没有冻结原判时靠它把原片点认回来。 */
const runItemIds = computed(() => new Set(run.value?.inputIds ?? (run.value?.inputs ?? []).map(entry => entry.slice(entry.lastIndexOf(' · ') + 3))))

/** 原判：签发时冻结的原片记录与结论；未签发或旧版凭证退回演算快照。 */
const original = computed(() => verdict.value ? verdict.value.result : run.value?.result)
const originalItems = computed(() => verdict.value
  ? verdict.value.items
  : app.state.items.filter(item => runItemIds.value.has(item.id)))
const originalParams = computed(() => verdict.value ? verdict.value.parameters : run.value?.parameters ?? scenarios[1].values)
const originalGroups = computed(() => [...new Set(originalItems.value.map(item => item.group))])

/** 试看：同回合此刻的最新记录按同一方案重算，补点保存后这里无需刷新就会出现。 */
const trialItems = computed(() => {
  if (!signed.value) return []
  return app.state.items.filter(item => originalGroups.value.includes(item.group))
})
const trial = computed(() => signed.value && originalItems.value.length
  ? trialResult(originalParams.value, app.state.items, originalGroups.value)
  : undefined)
const added = computed(() => signed.value ? addedItems(originalItems.value, trialItems.value) : [])
/** 原片之后有记录被改过（不只是新增），同样不能直接拿来判定达标。 */
const changed = computed(() => {
  if (!signed.value) return false
  const before = new Map(originalItems.value.map(item => [item.id, item.values.second]))
  return trialItems.value.some(item => before.has(item.id) && before.get(item.id) !== item.values.second)
})

const recommendation = computed(() => trainingAdvice(original.value, trial.value, added.value, changed.value))

const signedLongest = computed(() => original.value?.metrics.find(metric => metric.label === '最长连续段')?.value ?? '—')
const trialLongest = computed(() => trial.value?.metrics.find(metric => metric.label === '最长连续段')?.value)

function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
  adviceError.value = ''
  adviceSaved.value = false
  notice.value = ''
}

function sign() {
  if (!run.value || busy.value) return
  const runId = run.value.id
  const before = app.state.handoffs.filter(item => item.runId === runId).length
  busy.value = true
  const result = workspace.sign(runId, note.value)
  busy.value = false
  error.value = result
  notice.value = ''
  if (!error.value) {
    note.value = ''
    notice.value = before ? '这份演算已经签发，这次重试没有重复签发。' : '已签发，原判已冻结在这份单上。'
  }
}

/** 把这条带练建议写进复盘单的交接记录，下一位老师重开这份单就能看到依据。 */
function recordAdvice() {
  if (!run.value) return
  adviceError.value = workspace.advise(run.value.id, recommendation.value.title, recommendation.value.basis)
  adviceSaved.value = !adviceError.value
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="检查输入快照和演算结论，签发并导出交接凭证。" />
    <div v-if="run" class="work-grid">
      <div class="result-stack">
        <section class="panel"><h2>演算历史</h2><div class="run-list">
          <button v-for="row in recentRuns" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
            <strong>{{ row.scenario }}</strong><small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
          </button>
          <small v-if="app.state.runs.length > recentRuns.length">仅列最近 {{ recentRuns.length }} 份，共 {{ app.state.runs.length }} 份。</small>
        </div></section>

        <section class="panel" data-testid="handoff-status">
          <div class="actions"><h2>交接凭证</h2><StatusPill :tone="signed ? 'good' : 'neutral'">{{ signed ? '已签发' : '待签发' }}</StatusPill></div>
          <p v-if="signed" class="signed-note">{{ signed.note }}<br /><small>{{ rowTime(signed.at) }} · 签发方案：{{ verdict?.scenario ?? run.scenario }}</small></p>
          <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>
          <div class="actions action-row">
            <AppButton v-if="!signed" primary :disabled="app.state.role !== 'reviewer'" @click="sign">{{ meta.handoff }}</AppButton>
            <AppButton :disabled="!signed || app.state.role === 'reader'" @click="exportHandoff(run, signed, verdict)">导出凭证</AppButton>
          </div>
          <p v-if="error" class="feedback" role="alert">{{ error }}</p>
          <p v-if="notice" class="notice" role="status">{{ notice }}</p>
          <p v-if="!signed && app.state.role !== 'reviewer'">请切换到复核员签发。</p>
        </section>

        <section class="panel" data-testid="signed-verdict">
          <h2>原判与试看</h2>
          <dl class="metrics">
            <div class="metric"><dt>签发时最长连续段</dt><dd><strong data-testid="signed-longest">{{ signedLongest }}</strong><small>签发方案：{{ verdict?.scenario ?? run.scenario }} · 原片记录 {{ originalItems.length }} 条</small></dd></div>
            <div class="metric"><dt>补点后试看最长连续段</dt><dd><strong data-testid="trial-longest">{{ trialLongest ?? '—' }}</strong><small>{{ trial ? `同回合 ${trialItems.length} 条，含补点 ${added.length} 条` : '尚无补点，试看与原判一致' }}</small></dd></div>
          </dl>
          <p v-if="added.length" class="muted" data-testid="added-points">补入：<span v-for="item in added" :key="item.id">{{ item.name }}（{{ Number(item.values.second).toFixed(2) }} s） </span></p>
          <p class="muted">原判在签发时冻结，补点或换方案都不会改写它；试看仅用于对照。</p>
        </section>

        <section class="panel" data-testid="training-advice">
          <div class="actions"><h2>下轮带练建议</h2><StatusPill :tone="recommendation.tone">{{ recommendation.title }}</StatusPill></div>
          <ul class="advice-basis"><li v-for="(line, index) in recommendation.basis" :key="index">{{ line }}</li></ul>
          <div class="actions action-row">
            <AppButton :disabled="!signed || app.state.role === 'reader'" @click="recordAdvice">把建议写进交接记录</AppButton>
          </div>
          <p v-if="adviceError" class="feedback" role="alert">{{ adviceError }}</p>
          <p v-else-if="adviceSaved" class="notice" role="status">建议已写入这份复盘单，重开仍会保留。</p>
          <p v-if="verdict?.advice" class="signed-note" data-testid="advice-note">{{ verdict.advice.title }}<br /><small v-for="(line, index) in verdict.advice.basis" :key="index">· {{ line }}<br /></small><small>{{ rowTime(verdict.advice.at) }}</small></p>
        </section>
      </div>

      <div class="result-stack">
        <section class="panel" data-testid="signed-panel">
          <div class="actions"><h2>两项结果</h2><StatusPill tone="neutral">{{ signed ? '原判已冻结' : '待签发' }}</StatusPill></div>
          <p class="muted">方案：{{ verdict?.scenario ?? run.scenario }} · 交接说明：{{ signed?.note ?? '待签发' }} · 原判 {{ signedLongest }}，试看 {{ trialLongest ?? '—' }}</p>
        </section>
        <section v-if="original" class="result-section" data-testid="original-result">
          <h2>原判 · 签发时的结果</h2>
          <ResultPanel :result="original" />
        </section>
        <section v-if="trial && added.length" class="result-section" data-testid="trial-result">
          <h2>试看 · 补点后的结果（不回写原判）</h2>
          <ResultPanel :result="trial" />
        </section>
      </div>
    </div>
    <section v-else class="empty">暂无结果。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></section>
  </main>
</template>
