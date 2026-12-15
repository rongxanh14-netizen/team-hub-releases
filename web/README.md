# Plane Hub Web 1.6.9

Production https://team-hub-dashboard-phi.vercel.app/ follows web on main. Anyone with the link can view MTG task information. Only Vercel Production holds PLANE_VIEW_KEY, PLANE_VIEW_MODE=public, TEAM_HUB_CONFIG and BLOB_READ_WRITE_TOKEN.

## Synchronization

The Plane sync workflow on main runs every five minutes starting at minute 03 UTC and can be run manually with GitHub Actions. A short-lived GitHub OIDC token authorizes the refresh. No Plane credentials or tasks are sent to the runner. The worker fetches project membership, checks task IDs and timestamps, and reloads changed projects. It also refreshes complete projects after 24 hours. A private compressed Blob stores completed projects and pagination checkpoints. Interrupted updates retain the last complete version of each project. Unchanged snapshots are written only after 75 minutes. The durable Blob is the fallback for runtime cache misses. The workflow retries incomplete passes and reports aggregate counts.

The browser loads /api/snapshot once at startup and polls revision metadata every 15 seconds while visible. Vercel uses a shared runtime cache and waitUntil for a background check approximately once per minute with active viewers. A new revision triggers a full snapshot fetch. The last check time can advance without changes to the task list. An encrypted browser copy is available during transient outages. Snapshots expire after one day. A new key uses a new snapshot namespace. After rotating the key, redeploy and run the sync workflow.

## Verification

Run npm ci and npm test with Node 22. For production checks, confirm that done equals total and at is recent. GitHub can delay scheduled runs or disable them in inactive public repositories. Monitor the Sync Plane dashboard workflow and Vercel Blob usage.