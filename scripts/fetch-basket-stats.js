// scripts/fetch-basket-stats.js
const fs = require('fs');

const API_KEY = process.env.ODDS_API_KEY || '';
const OUT_FILE = 'stats.json';

async function main() {
  if (!API_KEY) {
    console.log('ODDS_API_KEY tanimli degil, bos/mevcut stats.json korunuyor.');
    if (!fs.existsSync(OUT_FILE)) {
      fs.writeFileSync(OUT_FILE, JSON.stringify({ updatedAt: new Date().toISOString(), matches: [] }, null, 2));
    }
    return;
  }

  console.log('Aktif basketbol ligleri aliniyor (0 kredi)...');
  const spRes = await fetch(`https://api.the-odds-api.com/v4/sports/?apiKey=${encodeURIComponent(API_KEY)}`);
  if (!spRes.ok) throw new Error(`Sports HTTP ${spRes.status}`);
  const allSports = await spRes.json();
  const basketSports = allSports.filter(s => String(s.group || '').toLowerCase() === 'basketball' && s.active);

  const targetKeys = [
    'basketball_nba',
    'basketball_euroleague',
    'basketball_eurocup',
    'basketball_nbl',
    'basketball_ncaab'
  ];
  const selected = basketSports.filter(s => targetKeys.includes(s.key) || s.title.toLowerCase().includes('turkey') || s.title.toLowerCase().includes('spain') || s.title.toLowerCase().includes('italy'));
  const toFetch = (selected.length ? selected : basketSports).slice(0, 8);

  const matches = [];
  for (const sp of toFetch) {
    console.log(`Oran cekiliyor: ${sp.title} (${sp.key})`);
    const url = `https://api.the-odds-api.com/v4/sports/${sp.key}/odds/?apiKey=${encodeURIComponent(API_KEY)}&regions=eu&markets=h2h,spreads,totals&oddsFormat=decimal`;
    const res = await fetch(url);
    if (!res.ok) continue;
    const events = await res.json();

    for (const ev of events.slice(0, 15)) {
      const bm = (ev.bookmakers && ev.bookmakers[0]) || null;
      let ml1 = 0, ml2 = 0, spreadLine, spreadOdds1 = 1.88, spreadOdds2 = 1.88, totalLine = 0, overOdds = 1.88, underOdds = 1.88;

      if (bm && Array.isArray(bm.markets)) {
        const h2h = bm.markets.find(m => m.key === 'h2h');
        if (h2h && h2h.outcomes) {
          const o1 = h2h.outcomes.find(o => o.name === ev.home_team);
          const o2 = h2h.outcomes.find(o => o.name === ev.away_team);
          if (o1) ml1 = Number(o1.price);
          if (o2) ml2 = Number(o2.price);
        }
        const spM = bm.markets.find(m => m.key === 'spreads');
        if (spM && spM.outcomes) {
          const s1 = spM.outcomes.find(o => o.name === ev.home_team);
          const s2 = spM.outcomes.find(o => o.name === ev.away_team);
          if (s1) { spreadLine = Number(s1.point); spreadOdds1 = Number(s1.price); }
          if (s2) { spreadOdds2 = Number(s2.price); }
        }
        const totM = bm.markets.find(m => m.key === 'totals');
        if (totM && totM.outcomes) {
          const ov = totM.outcomes.find(o => String(o.name).toLowerCase() === 'over');
          const un = totM.outcomes.find(o => String(o.name).toLowerCase() === 'under');
          if (ov) { totalLine = Number(ov.point); overOdds = Number(ov.price); }
          if (un) { underOdds = Number(un.price); }
        }
      }

      matches.push({
        id: `auto-${ev.id}`,
        league: sp.title,
        homeTeam: ev.home_team,
        awayTeam: ev.away_team,
        commenceTime: ev.commence_time,
        ml1, ml2,
        spreadLine, spreadOdds1, spreadOdds2,
        totalLine, overOdds, underOdds,
        isSynthetic: true
      });
    }
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify({
    updatedAt: new Date().toISOString(),
    count: matches.length,
    matches
  }, null, 2));
  console.log(`Toplam ${matches.length} mac ${OUT_FILE} dosyasina yazildi.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
