# V1 only · 1.0.0-beta.1

Verified means the listed behavior passed within the [test matrix](TEST_RESULTS.md). It does not imply universal compatibility.

| ID  | Feature                    | Status      | Boundary                                                                      |
| --- | -------------------------- | ----------- | ----------------------------------------------------------------------------- |
| F01 | Universal Undo             | Verified    | Captured edit pairs, explicit confirmation                                    |
| F02 | Universal Redo             | Verified    | Invalidated by intervening edits                                              |
| F03 | Draft recovery             | Verified    | Automatic capture and badge, manual restoration                               |
| F04 | Refresh and crash recovery | In progress | Reload, worker stop and clean restart passed. Hard crash untested             |
| F05 | Manual checkpoints         | Verified    | Named sets of captured values                                                 |
| F06 | Automatic checkpoints      | Verified    | Text removal boundary. No configurable frequency                              |
| F07 | Timeline                   | Verified    | Search in popup                                                               |
| F08 | Visual differences         | Implemented | Preview before confirmation, visual accessibility review pending              |
| F09 | Selective restore          | Verified    | One supported field preserved a second field                                  |
| F10 | Command Center             | Verified    | Fuzzy search and Enter in popup                                               |
| F11 | Keyboard shortcuts         | Implemented | Browser managed. OS conflicts untested                                        |
| F12 | Per-site controls          | In progress | Activation with test grant, pause and deletion passed. Native prompts pending |
| F13 | Sensitive exclusions       | Verified    | Tested fixtures only. Heuristic filters can miss secrets                      |
| F14 | Local encryption           | Verified    | Profile-managed keys. No passphrase vault                                     |
| F15 | Storage management         | Verified    | Retention selection, limits and deletion                                      |

The V1 workspace isolates apps/extension, packages/core and apps/playground. Browser-specific manifests, registration repair, storage and popup changes are covered by tests/v1.spec.ts, tests/history.test.ts, tests/firefox.py and the recovery and adapter suites. See [decision 003](docs/decisions/003-v1.md). Next address the manual checks in TEST_RESULTS.md before expanding supported sites.
