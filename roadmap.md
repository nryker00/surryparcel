# Requested changes
- [x] Professional CAMA sketch dimensioning, subarea tints and export title block.
- [x] S25-first canvas and bottom controls with accessible area sheet.
- [x] Chained voice commands, corrections and live recognition feedback.
- [x] S Pen palette, snap feedback and diagonal measurements.
- [x] Verify sketch saving and mobile/desktop interactions; 32 tests pass, signed-in sketch export persists after reload, browser voice batches and pen diagonals verified. Physical S25 microphone quality and haptic feel remain untested.
- [x] Replace road buckets with a connected driver-side two-pass sweep; 18 tests passed and a signed-in live 01100 neighborhood planned 9 stops over 1.2 miles, advanced to the next stop, and reopened its saved order. Phone/desktop layouts checked. County centerline coverage can prevent planning; legal turns, physical GPS and globally shortest tours are not verified.
- [x] Set daily digest timing to 7 AM Eastern year-round; keep original files for three days and emailed copies through three-day link expiry. Eleven tests passed; signed-in settings and unauthorized-send rejection verified. Publish to activate the revised scheduled handler; no real email was sent during testing.
- [x] Import neighborhood code and name, ignoring Tax Year and preserving leading zeros; verified a signed-in CSV upload and restored the original shared test list.
- [x] Omit parcels without positive building value from new Reval sweeps; concrete filtering tests passed.
- [x] Plan connected neighborhood routes with side-road detours; 12 tests passed and a live county sweep opened successfully. Routes are walking-order heuristics, not guaranteed shortest driving tours.
- [x] Add screen-awake toggle, Android home-screen shortcuts, and field-action haptics; tests and signed-in shortcut checks passed (physical S25 behavior remains untested).
- [x] Add S Pen hover magnification and parcel air inspection without changing selection.
- [x] Finish and verify S Pen sketching and full-screen controls.
- [x] Add S Pen sketch input, palm rejection, and a full-screen drawing workspace.
- [x] Verify sketch interactions and full-screen layout.
- [x] Bypass the landing page and verify direct map entry with sign-in preserved.
- [x] Buffer Google Drive PDF attachments and retry failed uploads from the offline queue.
- [x] Verify PDF upload and queue behavior with tests and a signed-in attachment flow.
- [x] Handle plain numeric parcel links without crashing and verify the reported URL.
- [x] Remove the click-focus outline from under-construction parcels.
- [x] Edit saved notes from the parcel and notes list.
- [x] Start new sketch subareas at the active open end.
- [x] Verify the changes with tests and signed-in interactions.
- [x] Save new notes, photos, and PDFs locally before background upload.
- [x] Verify local PDF saving and background retry with a signed-in flow and passing tests.

Deferred scope: offline map packs were not implemented in this limited-credit change.
