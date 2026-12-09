<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Parcel geometry and tax attributes are fetched client-side from Surry County's public ArcGIS REST service (src/lib/parcels.ts); only user notes/photos are stored in the backend — county data stays authoritative and current.
- The public index redirects to `/map` with history replacement; the existing protected map gate owns sign-in so launch behavior cannot bypass authentication.
- Notes and photos are per-user private (RLS on user_id, storage paths prefixed with user id) — team members never see each other's data.
- County PDFs/data that browsers may block are relayed through `/api/public/*` routes and the record card renders in-app via pdf.js (v4 for browser compatibility) — desktop browsers/extensions block the county site and sandboxed PDF tabs.
- `.leaflet-container` uses `isolation: isolate` and dialogs use z-[1100] — Leaflet panes (z 400–1000) otherwise cover overlays.
- Under-construction parcels come from a team-uploaded CSV that replaces the shared `uc_scan` list (any signed-in user may write) — the per-minute card scanner was removed to save backend usage.
- Saved-note editing uses one shared dialog in both note views and updates the existing row through the user-scoped client, preserving creation time and retention.
- Sketch subarea anchors use a browser-safe active-end helper, so reversing point order changes the next subarea start consistently.
- Sketch S Pen hover previews an angle-snapped (30/45/60/90° multiples), whole-foot segment and a pen tap commits it; pointer-owned drags reject touch in pen mode, and full-screen uses the browser API with a full-window fallback to preserve the same draft.
- S Pen Air inspection uses a noninteractive Leaflet lens and debounced, stale-response-guarded county lookups; hovering never changes parcel selection or history.
- Sketch dropdowns portal inside the workspace in full-screen mode so native fullscreen does not hide the code picker.
- Map search validation normalizes numeric and string parcel query values and ignores unsupported types, because the router JSON-parses unquoted numeric links.
- New notes, photos, sketches, and buffered PDFs commit to the device queue before background upload; owner-bound stable IDs and retained failures prevent cross-account retries, duplicates, and lost saves. Legacy unowned queue entries are never uploaded automatically.
- App emails use the managed server-only template helper; delivery and suppression stay platform-managed with no email queues or email tables in the app.
- The notification recipient preference lives in the signed-in user's auth metadata, separate from the login email; it is never used for permissions and creates no email tables.
- Automatic exports use two UTC schedule candidates with an America/New_York time guard for DST; confirmed sends delete notes and mark files exported to prevent repeat inclusion. Private expiry-named storage copies protect emailed downloads independently of original file retention.
- Phone enhancements use browser-only optional APIs: screen wake lock is explicitly toggled and released on hiding/unmount; haptics run after confirmed actions; manifest shortcuts preserve only allowlisted intents across sign-in, without service workers.
- Neighborhood reval sweeps come from a team-uploaded parcel→neighborhood CSV that replaces the shared neighborhood_parcels list (any signed-in user may write); addresses are pulled live from county GIS when a sweep starts — county data stays authoritative.
- Reval routing builds one settled single-source county-centerline shortest-path tree, indexes junction candidates spatially, retains zero-stop connectors, deduplicates inspection PINs, and traverses it left-first in both directions, using parcel geometry for driver-side stop order; persist the route mode and uncertain-side PINs so legacy orders and ambiguous centroids cannot masquerade as verified vehicle routes. This heuristic does not enforce turn restrictions or guarantee optimal tours or legal turnarounds.

- Sketch voice batches apply through a browser-safe transactional draft helper; final recognition results execute once, invalid batches leave the draft unchanged, and voice saving requires a separate confirmation to prevent accidental export. Architectural preview/export share semantic color roles; north remains unset until explicitly selected to avoid fabricated orientation.
