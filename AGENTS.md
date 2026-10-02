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
