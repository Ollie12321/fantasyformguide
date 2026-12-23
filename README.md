# Fantasy Form Guide

Data-led fantasy football picks: fantasyformguide.com

- `build.py` pulls the public FPL data, runs the projection model and writes the static site to `site/`.
- GitHub Actions rebuilds and deploys to GitHub Pages twice a day and on every push.
- Repository variables: `GA_ID` (Google Analytics measurement ID), `GSC_TOKEN` (optional Search Console meta tag).

Local preview:

    python3 build.py && cd site && python3 -m http.server 8765
