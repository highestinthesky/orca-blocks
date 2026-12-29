export {}

declare module 'orca' {
  type HandoffSession = { id: string; agent: string; title: string; updatedAt: number }
  interface PluginRequests {
    'sessions.list': { output: { sessions: HandoffSession[] } }
    'session.send': { input: { id: string; app: 'claude' | 'codex' }; output: { message: string } }
  }
}
