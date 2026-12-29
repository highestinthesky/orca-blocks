import { atom, Button, Callout, Card, EmptyState, Heading, IconButton, plugin, read, Row, set, Spinner, Stack, Text, type HandoffSession } from 'orca'

const NAMES: Record<string, string> = { claude: 'Claude', codex: 'Codex', zcode: 'ZCode' }
const sessions = atom<HandoffSession[] | null>(null)
const sending = atom<string | null>(null)
const notice = atom<{ text: string; failed: boolean } | null>(null)

const reason = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.')

async function load(): Promise<void> {
  try {
    set(sessions, (await plugin.request('sessions.list', undefined, { timeoutMs: 25_000 })).sessions)
  } catch (error) {
    set(sessions, [])
    set(notice, { text: `Couldn't list sessions. ${reason(error)}`, failed: true })
  }
}

async function send(id: string, app: 'claude' | 'codex'): Promise<void> {
  if (read(sending)) return
  set(sending, id)
  set(notice, null)
  try {
    set(notice, { text: (await plugin.request('session.send', { id, app }, { timeoutMs: 120_000 })).message, failed: false })
  } catch (error) {
    set(notice, { text: `Couldn't hand it off. ${reason(error)}`, failed: true })
  } finally {
    set(sending, null)
  }
}

export function setup(): void {
  void load()
}

export default function Panel() {
  const all = read(sessions)
  const busy = read(sending)
  const note = read(notice)
  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Heading>Hand off</Heading>
        <IconButton icon="refresh" label="Refresh sessions" variant="ghost" onPress={load} />
      </Row>
      <Text muted size="xs">Opens a copy in the app you pick. The original stays here.</Text>
      {note ? <Callout tone={note.failed ? 'danger' : 'success'}>{note.text}</Callout> : null}
      {all === null ? <Spinner label="Loading sessions" /> : null}
      {all?.length === 0 ? (
        <EmptyState title="No sessions here yet" description="Start a chat in this workspace, then refresh." />
      ) : null}
      {all?.map((s) => (
        <Card key={s.id}>
          <Stack gap="sm">
            <Text truncate weight="medium">{s.title}</Text>
            <Text muted size="xs">Started with {NAMES[s.agent] ?? s.agent}</Text>
            {busy === s.id ? (
              <Spinner label="Opening" />
            ) : (
              <Row gap="xs" wrap>
                <Button size="sm" variant={s.agent === 'codex' ? 'outline' : 'solid'} disabled={busy !== null} onPress={() => send(s.id, 'claude')}>
                  Claude Code
                </Button>
                <Button size="sm" variant={s.agent === 'codex' ? 'solid' : 'outline'} disabled={busy !== null} onPress={() => send(s.id, 'codex')}>
                  Codex
                </Button>
              </Row>
            )}
          </Stack>
        </Card>
      ))}
    </Stack>
  )
}
