import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { workspace } from './core/state'

workspace.seed()

export const useWorkspace = defineStore('workspace', () => {
  const state = shallowRef(workspace.state())
  workspace.subscribe(() => { state.value = workspace.state() })
  return { state }
})

export { workspace }
