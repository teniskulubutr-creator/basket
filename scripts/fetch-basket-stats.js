// scripts/fetch-basket-stats.js
const fs = require('fs');

const API_KEY = process.env.ODDS_API_KEY || '';
const OUT_FILE = 'stats.json';
const LIVE_FILE = 'live.json';
const NBA_AVG_PACE = 99.2;

const normName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function fetchEspnNbaStandings() {
  const map = {};
  try {
    const res = await fetch(`https://site.api.espn.com/apis/v2/sports/basketball/nba/standings?_=${Date.now()}`);
    if (!res.ok) throw new Error(`Standings HTTP ${res.status}`);
    const data = await res.json();

    const parseEntries = (entries = []) => {
      for (const ent of entries) {
        const name = ent.team?.displayName || ent.team?.name;
        if (!name) continue;
        const stats = ent.stats || [];
        const getStat = (n) => {
          const f = stats.find(x => x.name === n);
          return f ? Number(f.value) : null;
        };
        const ppg = getStat('avgPointsFor') ?? getStat('pointsFor');
        const oppg = getStat('avgPointsAgainst') ?? getStat('pointsAgainst');
        const gp = getStat('gamesPlayed') || 1;
        if (ppg != null && oppg != null) {
          const pFor = ppg > 150 ? ppg / gp : ppg;
          const pAg = oppg > 150 ? oppg / gp : oppg;
          const scale = 100 / NBA_AVG_PACE;
          const obj = {
            ortg: Number((pFor * scale).toFixed(1)),
            drtg: Number((pAg * scale).toFixed(1))
          };
          map[normName(name)] = obj;
          if (ent.team?.shortDisplayName) map[normName(ent.team.shortDisplayName)] = obj;
        }
      }
    };

    for (const grp of (data.children || [])) {
      if (grp.standings?.entries) parseEntries(grp.standings.entries);
      for (const sub of (grp.children || [])) {
        if (sub.standings?.entries) parseEntries(sub.standings.entries);
      }
    }
    console.log(`ESPN Standings: ${Object.keys(map).length} takim anahtari yuklendi.`);
  } catch (err) {
    console.error('ESPN Standings hatasi:', err.message);
  }
  return map;
}

async function fetchEspnLive() {
  try {
    const [res, standingsMap] = await Promise.all([
      fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?_=${Date.now()}`),
      fetchEspnNbaStandings()
    ]);
    if (!res.ok) throw new Error(`ESPN HTTP ${res.status}`);
    const data = await res.json();
    const events = (data.events || []).map(ev => {
      const comp = ev.competitions && ev.competitions[0];
      const home = comp?.competitors?.find(c => c.homeAway === 'home') || {};
      const away = comp?.competitors?.find(c => c.homeAway === 'away') || {};
      const st = ev.status || {};
      const oddsTot = comp?.odds?.[0]?.overUnder || 0;
      const period = Number(st.period || 1);
      const clockStr = String(st.displayClock || '12:00');
      let remMin = 12;
      if (clockStr.includes(':')) {
        const [mm, ss] = clockStr.split(':').map(Number);
        remMin = Number(((mm || 0) + (ss || 0) / 60).toFixed(1));
      }
      const homeTeam = home.team?.displayName || 'Ev Sahibi';
      const awayTeam = away.team?.displayName || 'Deplasman';
      const hs = standingsMap[normName(homeTeam)];
      const as = standingsMap[normName(awayTeam)];

      return {
        id: ev.id,
        league: 'NBA',
        state: st.type?.state || 'pre',
        detail: st.type?.shortDetail || '',
        homeTeam,
        awayTeam,
        homeOrtg: hs?.ortg ?? null,
        homeDrtg: hs?.drtg ?? null,
        awayOrtg: as?.ortg ?? null,
        awayDrtg: as?.drtg ?? null,
        scoreH: Number(home.score || 0),
        scoreA: Number(away.score || 0),
        period: Math.min(4, Math.max(1, period)),
        remMin: Math.min(12, Math.max(0, remMin)),
        totalLine: Number(oddsTot || 224.5)
      };
    });
    fs.writeFileSync(LIVE_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), events }, null, 2));
    console.log(`ESPN'den ${events.length} NBA maci ${LIVE_FILE} dosyasina yazildi.`);
  } catch (err) {
    console.error('ESPN hatasi:', err.message);
  }
}

async function fetchOdds() {
  if (!API_KEY) {
    console.log('ODDS_API_KEY tanimli degil, mevcut stats.json korunuyor.');
    if (!fs.existsSync(OUT_FILE)) {
      fs.writeFileSync(OUT_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), matches: [] }, null, 2));
    }
    return;
  }

  console.log('Aktif basketbol ligleri aliniyor...');
  const spRes = await fetch(`https://api.the-odds-api.com/v4/sports/?apiKey=${encodeURIComponent(API_KEY)}`);
  if (!spRes.ok) throw new Error(`Sports HTTP ${spRes.status}`);
  const allSports = await spRes.json();
  const basketSports = allSports.filter(s => String(s.group || '').toLowerCase() === 'basketball' && s.active);

  const targetKeys = ['basketball_nba', 'basketball_euroleague', 'basketball_eurocup', 'basketball_nbl', 'basketball_ncaab'];
  const selected = basketSports.filter(s => targetKeys.includes(s.key) || s.title.toLowerCase().includes('turkey') || s.title.toLowerCase().includes('spain') || s.title.toLowerCase().includes('italy'));
  const toFetch = (selected.length ? selected : basketSports).slice(0, 8);

  const matches = [];
  for (const sp of toFetch) {
    const url = `https://api.the-odds-api.com/v4/sports/${sp.key}/odds/?apiKey=${encodeURIComponent(API_KEY)}&regions=eu&markets=h2h,spreads,totals&oddsFormat=decimal`;
    const res = await fetch(url);
    if (!res.ok) continue;
    const events = await res.json();

    for (const ev of events.slice(0, 15)) {
      const bm = (ev.bookmakers && ev.bookmakers[0]) || null;
      let ml1 = 0, ml2 = 0, spreadLine, spreadOdds1 = 1.88, spreadOdds2 = 1.88, totalLine = 0, overOdds = 1.88, underOdds = 1.88;
      if (bm && Array.isArray(bm.markets)) {
        const h2h = bm.markets.find(m => m.key === 'h2h');
        if (h2h?.outcomes) {
          const o1 = h2h.outcomes.find(o => o.name === ev.home_team);
          const o2 = h2h.outcomes.find(o => o.name === ev.away_team);
          if (o1) ml1 = Number(o1.price);
          if (o2) ml2 = Number(o2.price);
        }
        const spM = bm.markets.find(m => m.key === 'spreads');
        if (spM?.outcomes) {
          const s1 = spM.outcomes.find(o => o.name === ev.home_team);
          const s2 = spM.outcomes.find(o => o.name === ev.away_team);
          if (s1) { spreadLine = Number(s1.point); spreadOdds1 = Number(s1.price); }
          if (s2) { spreadOdds2 = Number(s2.price); }
        }
        const totM = bm.markets.find(m => m.key === 'totals');
        if (totM?.outcomes) {
          const ov = totM.outcomes.find(o => String(o.name).toLowerCase() === 'over');
          const un = totM.outcomes.find(o => String(o.name).toLowerCase() === 'under');
          if (ov) { totalLine = Number(ov.point); overOdds = Number(ov.price); }
          if (un) { underOdds = Number(un.price); }
        }
      }
      matches.push({
        id: `auto-${ev.id}`, league: sp.title, homeTeam: ev.home_team, awayTeam: ev.away_team,
        commenceTime: ev.commence_time, ml1, ml2, spreadLine, spreadOdds1, spreadOdds2,
        totalLine, overOdds, underOdds, isSynthetic: true
      });
    }
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), count: matches.length, matches }, null, 2));
  console.log(`Toplam ${matches.length} mac ${OUT_FILE} dosyasina yazildi.`);
}

async function main() {
  await fetchEspnLive();
  await fetchOdds();
}

main().catch(err => { console.error(err); process.exit(1); });
