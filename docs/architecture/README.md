# Recovery boundary

```mermaid
flowchart LR
  DOM -->|trusted edits|Adapter
  Adapter -->|filtered values|Worker
  Worker -->|validated append|Dexie
  Popup -->|explicit preview request|Worker
  Worker -->|document bound plan|Adapter
  Adapter -->|read back|Worker
```

Treat every page as hostile. Only top-level HTTPS (HTTP only on localhost or 127.0.0.1) documents on approved origins. Key by exact origin and digest of path, query and fragment. Require a unique stable ID and matching control metadata. Support native text, textareas, checkboxes, named radios, single selects and explicitly marked plain-text controls. Skip uncertain matches. Preview in extension UI and recheck before writing. Never click, submit or synthesize events. Verify immediate DOM value only. Scripts can still read or replace it. No server rollback, controlled editor support, frame access or guaranteed final keystroke recovery. MV3 workers suspend and protected pages deny injection.
