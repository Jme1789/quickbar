// What 'all' shows: a workflow and one of its tool groups.
export type View = { flow: string; group: string }

declare module 'claude-code' {
  interface PluginState {
    'quickbar': {
      // The workflow this conversation follows from its next message on, and its level; '' for none.
      set: string
      level: string
      // What is open above the row: 'list' (the workflows), 'all' (every tool), 'tools:<group>', or '' for nothing.
      open: string
      view: View
      // Tools that ride on the next message, by what they run.
      picked: string[]
      // How far the sorting of found plugins has come, as '2/7', or '' when none runs.
      sorting: string
    }
  }
}
