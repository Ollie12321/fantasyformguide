# Fantasy Form Guide

Data-led fantasy football picks: fantasyformguide.com

- `build.py` pulls the public FPL data, runs the projection model and writes the static site to `site/`.
- GitHub Actions rebuilds and deploys to GitHub Pages several times a day and on every push.
- Repository variables: `GA_ID` (Google Analytics measurement ID), `GSC_TOKEN` (optional Search Console meta tag).

Local preview:

    python3 build.py && cd site && python3 -m http.server 8765

## Switches (GitHub repo variables)
- `TEAM_API`: address of the Cloudflare Worker in `worker/team.js`. Turns on "Load my team" in the transfer planner.
- `SIGNUP_URL`: the email provider's form address (it must accept a field called `email`). Turns on the picks email box.
Both are hidden while empty.

## Load my team
Cloudflare dashboard > Workers & Pages > Create Worker, paste in `worker/team.js`, deploy, then set `TEAM_API` to its address (no slash at the end).
