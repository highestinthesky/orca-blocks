"""Adds the Orca Blocks guide to a ZCode session, but only inside Orca."""
import json, os, pathlib

guide = pathlib.Path.home() / '.local/share/orca-blocks/AGENTS.md'
inside = os.environ.get('ORCA_BLOCKS_AGENT') or os.environ.get('TERM_PROGRAM') == 'Orca'
if inside and guide.is_file():
    print(json.dumps({'hookSpecificOutput': {'hookEventName': 'SessionStart', 'additionalContext': guide.read_text()}}))
