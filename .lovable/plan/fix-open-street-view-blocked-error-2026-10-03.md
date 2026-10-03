# Fix "Open Street View" blocked error

## Problem
The Street View button uses `window.open(url, "_blank", "noopener")` in a click handler. Google Maps sends `Cross-Origin-Opener-Policy` / `X-Frame-Options` headers, and Chrome blocks this scripted cross-origin window open with "blocked by response" (ERR_BLOCKED_BY_RESPONSE). A plain link click is not blocked.

## Fix
In `src/components/ParcelPanel.tsx`, replace the `window.open` button with a real anchor link:

- Render the Button as a link (`asChild` + `<a href target="_blank" rel="noopener noreferrer">`).
- Compute the URL the same way as today:
  - If the parcel center is known: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=lat,lng`
  - Otherwise fall back to a Maps search for the address + "Surry County NC".
- A normal link navigation opens Street View in a new tab without the cross-origin block.

## Verification
- Typecheck/build passes.
- Click the button in the preview and confirm a new tab opens Google Street View without the error.
