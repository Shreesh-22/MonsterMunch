# Local research export

## Run locally

1. From `web3d`, run `npm install` and `npm run dev -- --host 127.0.0.1 --port 5174`.
2. Use the game on `http://127.0.0.1:5174/` with synthetic/test sessions while requirements are preliminary.
3. Open `http://127.0.0.1:5174/research.html` in the same browser profile.
4. Select a session by its ID and checkpoint. Nicknames are excluded by default.
5. Request JSON or CSV ZIP. Include nickname only if research approval and the export's purpose permit it.

The utility is development/localhost-only and is not emitted by the production Vite build. It has no password,
no hidden-parameter authentication and no claim of secure access. Anyone controlling that origin/profile can
read its local saves. Physical/browser-profile access must be controlled by the researcher.

**Origin limitation:** localhost cannot read `https://monster-munch-six.vercel.app` storage. Nothing has been
deployed. Exporting production-origin saves will require an explicitly authorized same-origin export release
or a controlled one-time manual recovery procedure, not a fabricated cross-origin connection. Do not paste
student data into chat. No central retrieval/dashboard is implemented.

## JSON

`monster-munch-session_<session-id>.json` contains schemaVersion, export time, session metadata, optional identity,
activities, training plan/responses, model encoder/examples/vectors, encounters, full prediction explanations,
optional feedback/retraining and actual results. Incomplete sessions are valid. Unknown versions/corrupt source
records yield an error without deleting or replacing source records. Numeric values are not rounded.

## CSV ZIP

The session-named ZIP contains twelve related CSV tables and a manifest:

- sessions.csv and session_identity.csv (identity table is header-only unless explicitly included)
- activity_events.csv, training_plans.csv, training_responses.csv
- encounters.csv, prediction_explanations.csv, prediction_neighbors.csv, knn_models.csv
- feedback.csv, retraining_events.csv, results.csv
- manifest.json: version, associations, missing-data convention, capabilities/status and table names

Neighbors have one row per neighbor with explanation/session IDs and ranks. Arbitrary nested feature/feedback/
model values remain lossless JSON in individual cells. Optional fields have `_status`, `_value` and `_reason`
columns; empty values are not conflated with zero or an empty string. Empty categories have column headers,
not fabricated rows. CSV uses CRLF and quoted escaped commas/quotes/newlines. Formula-like string cells are
prefixed with an apostrophe for spreadsheet safety; JSON retains the original string exactly. Numbers remain
numbers rendered without intentional rounding, including negative numeric values.

Both exports are runtime validated, session-scoped and duplicate checked. Download filenames never include
nicknames. A download-request event is included, but saving the file cannot be verified by the webpage.

Keep downloaded files in institution-approved storage. Downloads are not encrypted by this tool; identity
opt-in increases sensitivity. Retention, access and deletion procedures remain research-team decisions.
