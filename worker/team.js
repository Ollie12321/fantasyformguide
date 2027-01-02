// Cloudflare Worker: GET /team/<FPL id> -> {name, gw, bank, picks}. Needed because the FPL API blocks browsers (no CORS).
// Nothing is stored or logged. Setup: see README.md, "Load my team".
const SITE = 'https://fantasyformguide.com';
const API = 'https://fantasy.premierleague.com/api/';
const reply = (body, status, age) => new Response(JSON.stringify(body), { status, headers: {
  'content-type': 'application/json', 'access-control-allow-origin': SITE, vary: 'Origin', 'cache-control': age ? `public, max-age=${age}` : 'no-store' } });
const fpl = (path) => fetch(API + path, { headers: { 'user-agent': 'Mozilla/5.0 (fantasyformguide.com team loader)' }, cf: { cacheTtl: 300, cacheEverything: true } });

export default {
  async fetch(req) {
    const m = new URL(req.url).pathname.match(/^\/team\/([1-9][0-9]{0,8})$/);
    if (req.method !== 'GET' || !m) return reply({ error: 'not found' }, 404);
    try {
      const e = await fpl(`entry/${m[1]}/`);
      if (e.status === 404) return reply({ error: 'no such team' }, 404);
      if (!e.ok) return reply({ error: 'fpl unavailable' }, 502);
      const entry = await e.json();
      let gw = entry.current_event;
      if (!gw) return reply({ error: 'no squad yet' }, 404);
      let r = await fpl(`entry/${m[1]}/event/${gw}/picks/`);
      if (!r.ok) return reply({ error: 'fpl unavailable' }, r.status === 404 ? 404 : 502);
      let d = await r.json();
      // a Free Hit squad disappears after its gameweek: use the one before
      if (d.active_chip === 'freehit' && gw > 1) {
        r = await fpl(`entry/${m[1]}/event/${gw - 1}/picks/`);
        if (!r.ok) return reply({ error: 'fpl unavailable' }, 502);
        d = await r.json(); gw -= 1;
      }
      return reply({ name: entry.name, gw, bank: d.entry_history.bank, picks: d.picks.map((p) => p.element) }, 200, 300);
    } catch (x) { return reply({ error: 'fpl unavailable' }, 502); }
  },
};
