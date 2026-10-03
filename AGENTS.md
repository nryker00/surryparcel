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
- Notes and photos are per-user private (RLS on user_id, storage paths prefixed with user id) — team members never see each other's data.
- County PDFs/data that browsers may block are relayed through `/api/public/*` routes and the record card renders in-app via pdf.js (v4 for browser compatibility) — desktop browsers/extensions block the county site and sandboxed PDF tabs.
- `.leaflet-container` uses `isolation: isolate` and dialogs use z-[1100] — Leaflet panes (z 400–1000) otherwise cover overlays.
- Under-construction status is scanned server-side by `/api/public/hooks/uc-scan` (cron each minute, cards paced 10s apart) into shared `uc_scan`, authenticated by a DB-stored token in `uc_scan_meta` — county cards can't be bulk-queried client-side.
