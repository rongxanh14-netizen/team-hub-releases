# Plane Hub Beta · Team Hub Web 1.6.7

Production https://team-hub-dashboard-phi.vercel.app/ follows the web directory on main. The desktop release pipeline is independent.

Each visitor connects with a personal Plane API key for the lifetime of the page or opts into encrypted storage in their browser profile. Anyone using that profile can open the dashboard. Disconnect to remove the stored key. The serverless function forwards authenticated read requests to the fixed MTG workspace without shared caching. TEAM_HUB_CONFIG supplies team names after authentication. No Jira variables are used. Open task links in Plane to edit.

Run npm ci and npm test with Node 22.
Remembered profiles cache encrypted tasks locally for up to one day after the last sync. For 15 minutes after validation, cached results appear while access is revalidated in the background. Otherwise the project list is revalidated before rendering and timestamp checks refresh changed projects. Disconnect clears both the key and cached tasks.
