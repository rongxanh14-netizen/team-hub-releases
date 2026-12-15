# Plane Hub Beta · Team Hub Web 1.6.8

Production https://team-hub-dashboard-phi.vercel.app/ follows web on main. The desktop release pipeline remains independent.

Public read-only dashboard for the MTG workspace. Anyone with access to the site can read task and team information. Only the production function uses PLANE_VIEW_KEY, stored as a Vercel secret. PLANE_VIEW_MODE must be public or requests fail closed. TEAM_HUB_CONFIG supplies the roster. Changing deployment variables requires a new deployment. The browser uses a separate encrypted cache of public tasks and sends no Plane credentials. Individual desktop keys are unaffected.

Run npm ci and npm test with Node 22.
