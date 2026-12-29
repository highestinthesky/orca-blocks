---
name: orca-handoff
description: >-
  Move a session from Orca into the Claude Code or Codex desktop app and open it
  there. Use when the user asks to hand off, transfer, continue or open this
  session in Claude Code, Claude, Codex or ChatGPT, or when the task needs a tool
  only that app has (such as Codex's built-in browser).
---

# Hand off an Orca session

Run one command. With no session ID it hands off the session you are in.

```bash
orca-handoff codex     # or: orca-handoff claude
```

To hand off a different session, find its ID with `orca-handoff list` (sessions for the current folder's terminals, and all Orca chats), then add it: `orca-handoff claude <id>`.

- Same model (Claude to Claude Code, Codex to Codex): the full session opens in the app.
- Different model: the conversation is passed as text. On a Mac, Claude Code opens with it already read. Codex, and Claude Code on Windows, open a new chat with a draft message, and the user has to press send.

The app opens a copy. The Orca session stays as it was, and work done in one doesn't show up in the other.

Before you run it:

- Finish or save your current file edits, because both sessions use the same folder.
- If you are handing off because you need a tool, tell the user which one and get their OK first, unless they already asked for the handoff.

Afterwards, tell the user which app it opened in, then stop. Don't keep working on the same task here.

If it fails, show the user the exact error. Don't copy session files yourself or change sign-ins.
