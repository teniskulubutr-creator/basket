// scripts/fetch-basket-stats.js
const fs = require('fs');

const API_KEY = process.env.ODDS_API_KEY || '';
const BASKET_API_KEY = process.env.API_BASKETBALL_KEY || '';
const ENABLE_API_BASKETBALL = process.env.ENABLE_API_BASKETBALL !== 'false'; // Ücretli plan aktif: varsayılan açık
const OUT_FILE = 'stats.json';
const LIVE_FILE = 'live.json';
const NBA_AVG_PACE = 99.2;
const MAX_AB_ODDS_CALLS = Number(process.env.MAX_AB_ODDS_CALLS || 80);
const MAX_NBA_PROPS_CALLS = Number(process.env.MAX_NBA_PROPS_CALLS || 10);

const NCAA_DEFAULTS = {
  basketball_ncaab: { ortg: 104.5, drtg: 104.5, pace: 68.5, source: 'ncaa_default' },
  basketball_wncaab: { ortg: 96.0, drtg: 96.0, pace: 67.5, source: 'wncaa_default' }
};

const normName = s => String(s || '')
  .toLowerCase()
  .replace(/ı/g, 'i')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\bs\.?\s*e\.?\b/g, 'southeast')
  .replace(/\b(bc|kk|bk|sc|club|basketball|basket|basquet|jk|sk|nis|segafredo|pallacanestro)\b/g, ' ')
  .replace(/[^a-z0-9]/g, '');

const TEAM_ALIASES = {
  "losangelesclippers": "laclippers",
  "semelbournephoenix": "southeastmelbournephoenix",
  "southeastmelbourne": "southeastmelbournephoenix",
  "virtussegafredobologna": "virtusbologna",
  "fenerbahcesk": "fenerbahce",
  "fenerbahcebeko": "fenerbahce",
  "saskibaskonia": "baskonia",
  "kkpartizannis": "partizan",
  "zalgiris": "zalgiriskaunas",
  "fcbarcelonabasquet": "fcbarcelona",
  "asvellyonvilleurbanne": "asvel",
  "fcbayernmunchen": "bayernmunich",
  "bayernmunchen": "bayernmunich",
  "besiktasjk": "besiktas",
  "pallacanestroolimpiamilano": "olimpiamilano",
  "paris": "parisbasketball",
  "sanpabloburgos": "spburgos",
  "morabancandorra": "andorra",
  "lleida": "forcalleida",
  "valenciabasket": "valencia",
  "basquetgirona": "girona",
  "leymabasquet": "leymacoruna",
  "unicajamalaga": "unicaja",
  "dubaibasketball": "dubai",
  "venezia": "reyervenezia",
  "tortona": "derthona",
  "germani": "brescia",
  "jlbourg": "bourg",
  "skknights": "seoulskknights",
  "hyundaimobis": "ulsanhyundaimobis",
  "lgsakers": "changwonlgsakers",
  "ktsonicboom": "suwonktsonicboom",
  "kccegis": "busankcc",
  "dbpromy": "wonjudbpromy"
};

const canonicalKey = raw => {
  const n = normName(raw);
  return TEAM_ALIASES[n] || n;
};

const resolveLeague = (rawLeague, homeTeam, awayTeam) => {
  const h = canonicalKey(homeTeam);
  const a = canonicalKey(awayTeam);
  const rl = String(rawLeague || '');
  if ((h === 'besiktas' || a === 'besiktas') && rl.toLowerCase().includes('euroleague')) {
    return 'EuroCup';
  }
  return rl;
};

// İki ihtimalli (ML veya Alt/Üst) piyasa marjını hesaplar (%)
const calcTwoWayMargin = (o1, o2) => {
  if (!(o1 > 1 && o2 > 1)) return 999;
  return ((1 / o1) + (1 / o2) - 1) * 100;
};

// Öncelik sırasına göre büro sıralar (Pinnacle -> Betfair -> Unibet -> Bet365)
const rankBookmaker = (bm) => {
  const n = String(bm?.key || bm?.name || bm?.title || '');
  if (/pinnacle/i.test(n)) return 0;
  if (/betfair/i.test(n)) return 1;
  if (/unibet/i.test(n)) return 2;
  if (/bet365/i.test(n)) return 3;
  return 9;
};

const pickSharpBookmaker = (bookmakers = []) => {
  if (!Array.isArray(bookmakers) || !bookmakers.length) return null;
  const sorted = [...bookmakers].sort((a, b) => rankBookmaker(a) - rankBookmaker(b));
  return sorted[0];
};

const TEAM_STATS = {
  // --- NBL (Avustralya) — 2026-27 Gerçek Veriler (Pace: 82.9) ---
  "sydneykings": { ortg: 115.5, drtg: 105.9, pace: 82.9 },
  "melbourneunited": { ortg: 121.0, drtg: 112.7, pace: 82.9 },
  "tasmaniajackjumpers": { ortg: 112.7, drtg: 110.0, pace: 82.9 },
  "cairnstaipans": { ortg: 113.8, drtg: 117.4, pace: 82.9 },
  "perthwildcats": { ortg: 117.0, drtg: 118.5, pace: 82.9 },
  "adelaide36ers": { ortg: 110.5, drtg: 111.2, pace: 82.9 },
  "illawarrahawks": { ortg: 117.7, drtg: 122.7, pace: 82.9 },
  "brisbanebullets": { ortg: 113.9, drtg: 120.5, pace: 82.9 },
  "newzealandbreakers": { ortg: 110.1, drtg: 111.4, pace: 82.9 },
  "southeastmelbournephoenix": { ortg: 115.1, drtg: 116.7, pace: 82.9 },

  // --- EuroLeague ---
  "fenerbahce": { ortg: 115.0, drtg: 111.5, pace: 71.2 },
  "anadoluefes": { ortg: 114.5, drtg: 112.5, pace: 71.5 },
  "realmadrid": { ortg: 117.0, drtg: 110.5, pace: 72.0 },
  "fcbarcelona": { ortg: 115.5, drtg: 111.0, pace: 71.2 },
  "olympiacos": { ortg: 114.8, drtg: 109.8, pace: 70.5 },
  "panathinaikos": { ortg: 116.2, drtg: 110.2, pace: 71.8 },
  "monaco": { ortg: 115.2, drtg: 112.0, pace: 72.2 },
  "olimpiamilano": { ortg: 112.8, drtg: 112.0, pace: 70.0 },
  "baskonia": { ortg: 114.0, drtg: 114.8, pace: 72.8 },
  "maccabitelaviv": { ortg: 115.0, drtg: 115.5, pace: 72.5 },
  "zalgiriskaunas": { ortg: 112.5, drtg: 112.8, pace: 70.2 },
  "partizan": { ortg: 114.2, drtg: 113.5, pace: 71.4 },
  "crvenazvezda": { ortg: 113.5, drtg: 112.2, pace: 71.0 },
  "bayernmunich": { ortg: 112.8, drtg: 113.0, pace: 70.8 },
  "virtusbologna": { ortg: 112.0, drtg: 112.5, pace: 70.5 },
  "asvel": { ortg: 110.2, drtg: 115.5, pace: 71.0 },
  "parisbasketball": { ortg: 114.0, drtg: 113.2, pace: 73.5 },
  "albaberlin": { ortg: 109.5, drtg: 116.5, pace: 72.0 },
  "dubai": { ortg: 111.5, drtg: 112.0, pace: 72.5 },

  // --- EuroCup ---
  "besiktas": { ortg: 111.5, drtg: 109.0, pace: 72.5 },
  "bahcesehir": { ortg: 112.0, drtg: 108.5, pace: 72.0 },
  "turktelekom": { ortg: 110.5, drtg: 110.0, pace: 72.8 },
  "valencia": { ortg: 114.0, drtg: 107.5, pace: 73.2 },
  "grancanaria": { ortg: 112.5, drtg: 108.8, pace: 72.5 },
  "hapoeltelaviv": { ortg: 113.5, drtg: 109.2, pace: 73.5 },
  "hapoeljerusalem": { ortg: 111.8, drtg: 109.5, pace: 72.2 },
  "joventutbadalona": { ortg: 110.8, drtg: 110.2, pace: 72.6 },
  "cedevitaolimpija": { ortg: 110.2, drtg: 111.0, pace: 73.0 },
  "buducnost": { ortg: 111.0, drtg: 109.8, pace: 72.4 },
  "ulm": { ortg: 112.2, drtg: 110.5, pace: 74.0 },
  "bourg": { ortg: 111.5, drtg: 109.2, pace: 72.5 },

  // --- Türkiye BSL ---
  "galatasaray": { ortg: 112.0, drtg: 110.5, pace: 73.8 },
  "karsiyaka": { ortg: 113.0, drtg: 110.0, pace: 74.0 },
  "tofas": { ortg: 112.5, drtg: 111.2, pace: 74.2 },
  "darussafaka": { ortg: 109.8, drtg: 112.0, pace: 73.0 },
  "bursaspor": { ortg: 110.5, drtg: 111.8, pace: 73.5 },
  "petkimspor": { ortg: 111.0, drtg: 110.5, pace: 73.2 },
  "manisa": { ortg: 110.2, drtg: 112.5, pace: 73.8 },
  "mersin": { ortg: 109.5, drtg: 111.5, pace: 73.0 },
  "merkezefendi": { ortg: 108.8, drtg: 113.0, pace: 74.0 },
  "buyukcekmece": { ortg: 109.2, drtg: 112.8, pace: 73.5 },
  "yalovaspor": { ortg: 108.0, drtg: 114.0, pace: 73.0 },

  // --- İspanya ACB ---
  "unicaja": { ortg: 116.0, drtg: 109.0, pace: 74.8 },
  "tenerife": { ortg: 115.5, drtg: 110.5, pace: 72.5 },
  "ucammurcia": { ortg: 112.5, drtg: 109.8, pace: 73.8 },
  "manresa": { ortg: 112.0, drtg: 111.5, pace: 75.5 },
  "zaragoza": { ortg: 111.8, drtg: 113.0, pace: 74.5 },
  "bilbao": { ortg: 110.5, drtg: 112.2, pace: 73.5 },
  "breogan": { ortg: 109.0, drtg: 113.5, pace: 73.2 },
  "girona": { ortg: 109.5, drtg: 114.0, pace: 74.0 },
  "granada": { ortg: 108.8, drtg: 114.5, pace: 73.8 },
  "leymacoruna": { ortg: 108.5, drtg: 115.0, pace: 74.2 },
  "spburgos": { ortg: 110.5, drtg: 112.0, pace: 73.5 },
  "andorra": { ortg: 110.2, drtg: 112.8, pace: 73.8 },
  "forcalleida": { ortg: 108.8, drtg: 113.5, pace: 73.5 },
  "obradoiro": { ortg: 109.5, drtg: 112.5, pace: 72.8 },

  // --- Almanya BBL ---
  "ratiopharmulm": { ortg: 114.5, drtg: 109.8, pace: 75.0 },
  "telekombasketsbonn": { ortg: 113.0, drtg: 111.0, pace: 74.8 },
  "chemnitz": { ortg: 112.5, drtg: 110.5, pace: 73.8 },
  "ludwigsburg": { ortg: 111.5, drtg: 111.5, pace: 74.0 },
  "oldenburg": { ortg: 112.0, drtg: 112.5, pace: 74.5 },
  "vechta": { ortg: 111.2, drtg: 112.0, pace: 74.0 },
  "bamberg": { ortg: 110.5, drtg: 112.8, pace: 73.5 },
  "wurzburg": { ortg: 111.0, drtg: 111.8, pace: 73.2 },
  "braunschweig": { ortg: 110.2, drtg: 112.5, pace: 74.2 },
  "rostock": { ortg: 109.8, drtg: 113.0, pace: 74.8 },
  "heidelberg": { ortg: 109.5, drtg: 113.5, pace: 74.0 },
  "hamburgtowers": { ortg: 109.0, drtg: 114.0, pace: 75.2 },
  "frankfurt": { ortg: 108.5, drtg: 113.2, pace: 72.8 },
  "gottingen": { ortg: 108.0, drtg: 115.0, pace: 74.5 },

  // --- İtalya LBA ---
  "brescia": { ortg: 114.0, drtg: 109.0, pace: 72.8 },
  "trapani": { ortg: 115.0, drtg: 110.0, pace: 74.0 },
  "trento": { ortg: 113.2, drtg: 109.5, pace: 73.2 },
  "reyervenezia": { ortg: 112.0, drtg: 110.2, pace: 72.0 },
  "derthona": { ortg: 111.5, drtg: 110.5, pace: 72.2 },
  "reggiana": { ortg: 111.0, drtg: 111.0, pace: 72.5 },
  "trieste": { ortg: 112.5, drtg: 112.0, pace: 73.5 },
  "sassari": { ortg: 110.5, drtg: 112.5, pace: 73.0 },
  "treviso": { ortg: 110.0, drtg: 113.0, pace: 72.8 },
  "varese": { ortg: 111.2, drtg: 114.5, pace: 75.0 },
  "napoli": { ortg: 109.5, drtg: 113.8, pace: 73.0 },
  "cremona": { ortg: 108.8, drtg: 112.8, pace: 71.8 },
  "scafati": { ortg: 109.0, drtg: 113.5, pace: 72.5 },
  "pistoia": { ortg: 108.5, drtg: 114.0, pace: 72.2 },

  // --- Fransa LNB Pro A ---
  "cholet": { ortg: 112.8, drtg: 108.5, pace: 73.5 },
  "strasbourg": { ortg: 110.8, drtg: 110.5, pace: 72.8 },
  "nanterre": { ortg: 111.5, drtg: 111.2, pace: 74.0 },
  "dijon": { ortg: 110.5, drtg: 110.8, pace: 72.2 },
  "saintquentin": { ortg: 109.8, drtg: 109.5, pace: 71.8 },
  "gravelines": { ortg: 109.0, drtg: 111.5, pace: 72.5 },
  "lemans": { ortg: 111.2, drtg: 111.8, pace: 73.5 },
  "nancy": { ortg: 110.0, drtg: 112.0, pace: 73.2 },
  "limoges": { ortg: 109.5, drtg: 112.2, pace: 72.8 },
  "chalon": { ortg: 109.2, drtg: 112.8, pace: 73.0 },
  "leportel": { ortg: 108.5, drtg: 113.0, pace: 72.0 },
  "larochelle": { ortg: 107.5, drtg: 113.5, pace: 71.5 },

  // --- Güney Kore KBL ---
  "seoulskknights": { ortg: 112.5, drtg: 106.0, pace: 77.0 },
  "ulsanhyundaimobis": { ortg: 111.5, drtg: 107.5, pace: 76.8 },
  "changwonlgsakers": { ortg: 110.8, drtg: 107.8, pace: 76.0 },
  "suwonktsonicboom": { ortg: 110.0, drtg: 108.5, pace: 76.2 },
  "busankcc": { ortg: 110.5, drtg: 109.5, pace: 77.2 },
  "daegukogas": { ortg: 109.8, drtg: 108.8, pace: 75.8 },
  "wonjudbpromy": { ortg: 110.2, drtg: 109.0, pace: 76.5 },
  "anyangjungkwanjang": { ortg: 108.5, drtg: 110.5, pace: 76.0 },
  "goyangsono": { ortg: 108.0, drtg: 111.2, pace: 76.8 },
  "seoulsamsungthunders": { ortg: 107.2, drtg: 112.0, pace: 76.0 },

  // --- Çin CBA ---
  "liaoning": { ortg: 114.0, drtg: 105.0, pace: 91.5 },
  "guangdong": { ortg: 113.5, drtg: 107.5, pace: 93.0 },
  "zhejiang": { ortg: 113.0, drtg: 106.8, pace: 92.5 },
  "xinjiang": { ortg: 112.5, drtg: 106.2, pace: 92.0 },
  "beijing": { ortg: 110.5, drtg: 108.0, pace: 91.0 },
  "shanghai": { ortg: 111.5, drtg: 109.5, pace: 93.5 },

  // --- EuroLeague Kadınlar ---
  "fenerbahcewomen": { ortg: 111.0, drtg: 95.5, pace: 72.0 },
  "cbkmesin": { ortg: 105.5, drtg: 98.5, pace: 70.5 },
  "zvvzuskprague": { ortg: 106.0, drtg: 97.5, pace: 71.0 },
  "bourges": { ortg: 101.5, drtg: 100.5, pace: 70.0 },
  "berettaschio": { ortg: 102.5, drtg: 99.5, pace: 70.2 }
};

const API_BASKETBALL_LEAGUES = [
  { id: 120, name: 'EuroLeague', pace: 71.2 },
  { id: 194, name: 'EuroCup', pace: 73.0 },
  { id: 104, name: 'Turkey BSL', pace: 73.8 },
  { id: 117, name: 'Spain ACB', pace: 74.5 },
  { id: 40, name: 'Germany BBL', pace: 74.0 },
  { id: 52, name: 'Italy LBA', pace: 72.5 },
  { id: 2, name: 'France LNB', pace: 73.2 },
  { id: 1, name: 'Australia NBL', pace: 82.9 },
  { id: 23, name: 'Korea KBL', pace: 76.5 },
  { id: 19, name: 'China CBA', pace: 92.5 }
];

function getDateStr(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

async function fetchApiBasketballStandings() {
  const map = {};
  if (!BASKET_API_KEY || !ENABLE_API_BASKETBALL) {
    console.log('API-Basketball atlandi (statik TEAM_STATS + ESPN NBA kullaniliyor).');
    return map;
  }

  const candidateSeasons = ['2026-2027', '2026'];
  console.log('API-Basketball standings cekiliyor (2026-2027 / 2026 fallback)...');

  for (const lg of API_BASKETBALL_LEAGUES) {
    let count = 0;
    let usedSeason = '';

    for (const season of candidateSeasons) {
      try {
        const url = `https://v1.basketball.api-sports.io/standings?league=${lg.id}&season=${season}`;
        const res = await fetch(url, {
          headers: { 'x-apisports-key': BASKET_API_KEY }
        });
        if (!res.ok) {
          console.warn(`API-Basketball ${lg.name} (${season}) HTTP ${res.status}`);
          continue;
        }
        const data = await res.json();
        if (data.errors && Object.keys(data.errors).length > 0) {
          console.warn(`API-Basketball standings hata (${lg.name} ${season}):`, JSON.stringify(data.errors));
        }
        const groups = data.response || [];

        for (const grp of groups) {
          const rows = Array.isArray(grp) ? grp : [grp];
          for (const row of rows) {
            const teamName = row?.team?.name;
            const gp = Number(row?.games?.played || 0);
            const ptsFor = Number(row?.points?.for || 0);
            const ptsAg = Number(row?.points?.against || 0);
            if (!teamName || gp < 1 || ptsFor <= 0 || ptsAg <= 0) continue;

            const pFor = ptsFor / gp;
            const pAg = ptsAg / gp;
            const scale = 100 / lg.pace;
            map[canonicalKey(teamName)] = {
              name: teamName,
              ortg: Number((pFor * scale).toFixed(1)),
              drtg: Number((pAg * scale).toFixed(1)),
              pace: lg.pace,
              gp,
              source: 'api_basketball'
            };
            count++;
          }
        }

        if (count > 0) {
          usedSeason = season;
          break;
        }
      } catch (err) {
        console.error(`API-Basketball ${lg.name} (${season}) hatasi:`, err.message);
      }
    }
    console.log(`API-Basketball ${lg.name}: ${count} takim guncellendi${usedSeason ? ` (sezon: ${usedSeason})` : ''}.`);
  }
  return map;
}

async function fetchApiBasketballOddsForGame(gameId) {
  const empty = { refBook: null, ml1: null, ml2: null, spreadLine: null, spreadOdds1: null, spreadOdds2: null, totalLine: null, overOdds: null, underOdds: null };
  if (!BASKET_API_KEY || !ENABLE_API_BASKETBALL || !gameId) return empty;

  try {
    const url = `https://v1.basketball.api-sports.io/odds?game=${gameId}`;
    const res = await fetch(url, { headers: { 'x-apisports-key': BASKET_API_KEY } });
    if (!res.ok) return empty;

    const data = await res.json();
    const bmList = data.response?.[0]?.bookmakers || [];
    if (!bmList.length) return empty;

    const sorted = [...bmList].sort((a, b) => rankBookmaker(a) - rankBookmaker(b));

    for (const bm of sorted) {
      const out = { ...empty, refBook: bm.name || 'API-Basketball' };
      const bets = bm.bets || [];

      for (const bet of bets) {
        const bName = String(bet.name || '').toLowerCase();
        const vals = bet.values || [];

        // Maç Sonucu (ML) - %12 marj sınırı
        if ((bName.includes('home/away') || bName.includes('winner')) && !out.ml1) {
          const h = vals.find(v => String(v.value).toLowerCase() === 'home');
          const a = vals.find(v => String(v.value).toLowerCase() === 'away');
          const o1 = Number(h?.odd), o2 = Number(a?.odd);
          if (o1 > 1 && o2 > 1 && calcTwoWayMargin(o1, o2) <= 12) {
            out.ml1 = o1;
            out.ml2 = o2;
          }
        }

        // Handikap
        if ((bName.includes('asian handicap') || bName.includes('handicap')) && out.spreadLine === null) {
          const h = vals.find(v => String(v.value).toLowerCase().startsWith('home'));
          const a = vals.find(v => String(v.value).toLowerCase().startsWith('away'));
          if (h && Number(h.odd) > 1) {
            const m = String(h.value).match(/([+-]?\d+(?:\.\d+)?)/);
            if (m) {
              out.spreadLine = Number(m[1]);
              out.spreadOdds1 = Number(h.odd);
            }
          }
          if (a && Number(a.odd) > 1) out.spreadOdds2 = Number(a.odd);
        }

        // Toplam Sayı (Alt/Üst) - %12 marj sınırı
        if (bName.includes('over/under') && out.totalLine === null) {
          const ov = vals.find(v => String(v.value).toLowerCase().startsWith('over'));
          const un = vals.find(v => String(v.value).toLowerCase().startsWith('under'));
          const oo = Number(ov?.odd), uu = Number(un?.odd);
          if (ov && un && oo > 1 && uu > 1 && calcTwoWayMargin(oo, uu) <= 12) {
            const m = String(ov.value).match(/(\d+(?:\.\d+)?)/);
            if (m && Number(m[1]) > 100) {
              out.totalLine = Number(m[1]);
              out.overOdds = oo;
              out.underOdds = uu;
            }
          }
        }
      }

      if (out.ml1 || out.totalLine !== null) return out;
    }

    return empty;
  } catch (err) {
    console.warn(`API-Basketball odds hatasi (game ${gameId}):`, err.message);
    return empty;
  }
}

function findTeamStats(rawName, standingsMap = {}, apiBasketMap = {}, leagueKey = '') {
  const n = canonicalKey(rawName);
  if (!n) return null;

  if (leagueKey === 'basketball_nba') {
    if (standingsMap[n]) return { ...standingsMap[n], pace: NBA_AVG_PACE, source: 'espn_nba' };
    for (const [k, v] of Object.entries(standingsMap)) {
      if (Math.min(n.length, k.length) >= 5 && (n.includes(k) || k.includes(n))) {
        return { ...v, pace: NBA_AVG_PACE, source: 'espn_nba_fuzzy' };
      }
    }
    return null;
  }

  if (apiBasketMap[n]) return { ...apiBasketMap[n], source: 'api_basketball' };
  for (const [k, v] of Object.entries(apiBasketMap)) {
    if (Math.min(n.length, k.length) >= 5 && (n.includes(k) || k.includes(n))) {
      return { ...v, source: 'api_basketball_fuzzy' };
    }
  }

  if (TEAM_STATS[n]) return { ...TEAM_STATS[n], source: 'static' };
  for (const [k, v] of Object.entries(TEAM_STATS)) {
    if (Math.min(n.length, k.length) >= 5 && (n.includes(k) || k.includes(n))) {
      return { ...v, source: 'static_fuzzy' };
    }
  }

  if (NCAA_DEFAULTS[leagueKey]) {
    return { ...NCAA_DEFAULTS[leagueKey] };
  }

  return null;
}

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
          map[canonicalKey(name)] = {
            ortg: Number((pFor * scale).toFixed(1)),
            drtg: Number((pAg * scale).toFixed(1)),
            gp
          };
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

async function fetchEspnLive(standingsMap) {
  try {
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?_=${Date.now()}`);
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
      const hs = standingsMap[canonicalKey(homeTeam)];
      const as = standingsMap[canonicalKey(awayTeam)];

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

async function fetchPlayerProps(sportKey, eventId) {
  if (!API_KEY || sportKey !== 'basketball_nba') return [];
  try {
    const markets = 'player_points,player_rebounds,player_assists';
    const url = `https://api.the-odds-api.com/v4/sports/${sportKey}/events/${eventId}/odds/?apiKey=${encodeURIComponent(API_KEY)}&regions=us&markets=${markets}&oddsFormat=decimal`;
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`Props HTTP ${res.status} (${sportKey} ${eventId})`);
      return [];
    }
    const data = await res.json();
    const bm = (data.bookmakers && data.bookmakers[0]) || null;
    if (!bm || !Array.isArray(bm.markets)) return [];

    const propsMap = {};
    for (const m of bm.markets) {
      for (const o of (m.outcomes || [])) {
        const player = o.description;
        if (!player) continue;
        if (!propsMap[player]) propsMap[player] = { player };
        if (String(o.name).toLowerCase() === 'over') {
          propsMap[player][`${m.key}_line`] = Number(o.point);
          propsMap[player][`${m.key}_over`] = Number(o.price);
        } else if (String(o.name).toLowerCase() === 'under') {
          propsMap[player][`${m.key}_under`] = Number(o.price);
        }
      }
    }
    return Object.values(propsMap);
  } catch (err) {
    console.warn(`Props hatasi (${eventId}):`, err.message);
    return [];
  }
}

async function fetchApiBasketballFixtures(apiBasketMap, standingsMap, existingPairs, unmatched) {
  const fixtures = [];
  if (!BASKET_API_KEY || !ENABLE_API_BASKETBALL) return fixtures;

  const dates = [getDateStr(0), getDateStr(1)];
  const candidateSeasons = ['2026-2027', '2026'];
  let oddsCalls = 0;

  for (const lg of API_BASKETBALL_LEAGUES) {
    for (const date of dates) {
      for (const season of candidateSeasons) {
        try {
          const url = `https://v1.basketball.api-sports.io/games?league=${lg.id}&season=${season}&date=${date}`;
          const res = await fetch(url, {
            headers: { 'x-apisports-key': BASKET_API_KEY }
          });
          if (!res.ok) {
            console.warn(`API-Basketball fikstur HTTP ${res.status} (${lg.name} ${season} ${date})`);
            continue;
          }
          const data = await res.json();
          if (data.errors && Object.keys(data.errors).length > 0) {
            console.warn(`API-Basketball fikstur hata (${lg.name} ${season} ${date}):`, JSON.stringify(data.errors));
          }
          const games = data.response || [];
          if (!games.length) continue;

          for (const g of games) {
            const homeName = g?.teams?.home?.name;
            const awayName = g?.teams?.away?.name;
            if (!homeName || !awayName) continue;

            const pairKey = `${canonicalKey(homeName)}-${canonicalKey(awayName)}`;
            if (existingPairs.has(pairKey)) continue;

            const hs = findTeamStats(homeName, standingsMap, apiBasketMap, lg.name);
            const as = findTeamStats(awayName, standingsMap, apiBasketMap, lg.name);
            if (!(hs && as)) {
              if (!hs) unmatched.add(`ab-${lg.name}: ${homeName}`);
              if (!as) unmatched.add(`ab-${lg.name}: ${awayName}`);
              continue;
            }

            let abOdds = { refBook: null, ml1: null, ml2: null, spreadLine: null, spreadOdds1: null, spreadOdds2: null, totalLine: null, overOdds: null, underOdds: null };
            if (oddsCalls < MAX_AB_ODDS_CALLS && g?.id) {
              abOdds = await fetchApiBasketballOddsForGame(g.id);
              oddsCalls++;
            }

            fixtures.push({
              id: `ab-${g.id}`,
              league: resolveLeague(lg.name, homeName, awayName),
              homeTeam: homeName,
              awayTeam: awayName,
              commenceTime: g.date,
              homeScore: g?.scores?.home?.total ?? null,
              awayScore: g?.scores?.away?.total ?? null,
              ...abOdds,
              homeOrtg: hs.ortg,
              homeDrtg: hs.drtg,
              homePace: hs.pace ?? lg.pace,
              awayOrtg: as.ortg,
              awayDrtg: as.drtg,
              awayPace: as.pace ?? lg.pace,
              hasStats: true,
              isSynthetic: false,
              props: []
            });
            existingPairs.add(pairKey);
          }
          break;
        } catch (err) {
          console.warn(`API-Basketball fixture hatasi (${lg.name} ${season} ${date}):`, err.message);
        }
      }
    }
  }
  console.log(`API-Basketball fikstur: ${fixtures.length} ek mac bulundu (${oddsCalls} oran sorgusu yapildi).`);
  return fixtures;
}

async function fetchOdds(standingsMap, apiBasketMap) {
  const teams = {};
  for (const [k, v] of Object.entries(TEAM_STATS)) {
    const ck = canonicalKey(k);
    teams[ck] = { name: ck, ortg: v.ortg, drtg: v.drtg, pace: v.pace, source: 'static' };
  }
  for (const [k, v] of Object.entries(apiBasketMap)) {
    const ck = canonicalKey(k);
    teams[ck] = { name: v.name || ck, ortg: v.ortg, drtg: v.drtg, pace: v.pace, gp: v.gp || 1, source: 'api_basketball' };
  }
  for (const [k, v] of Object.entries(standingsMap)) {
    const ck = canonicalKey(k);
    teams[ck] = { name: ck, ortg: v.ortg, drtg: v.drtg, pace: NBA_AVG_PACE, gp: v.gp || 1, source: 'espn_nba' };
  }

  let matches = [];
  const unmatched = new Set();

  if (API_KEY) {
    console.log('Aktif basketbol ligleri aliniyor...');
    const spRes = await fetch(`https://api.the-odds-api.com/v4/sports/?apiKey=${encodeURIComponent(API_KEY)}`);
    if (spRes.ok) {
      const allSports = await spRes.json();
      const basketSports = allSports.filter(s => String(s.group || '').toLowerCase() === 'basketball' && s.active && !s.has_outrights);

      const keywords = [
        'nba', 'euroleague', 'eurocup', 'nbl', 'ncaab',
        'turkey', 'bsl', 'spain', 'acb', 'endesa', 'leb',
        'italy', 'lba', 'lega', 'serie', 'germany', 'bbl', 'prob',
        'france', 'lnb', 'korea', 'kbl', 'china', 'cba', 'aba',
        'greece', 'heba', 'poland', 'plk', 'denmark', 'basketligaen',
        'czech', 'sweden', 'britain', 'slb', 'slovakia', 'extraliga',
        'estonia', 'latvia', 'bnxt', 'russia'
      ];
      const selected = basketSports.filter(s => {
        const hay = `${s.key} ${s.title}`.toLowerCase();
        if (hay.includes('championship') || hay.includes('winner')) return false;
        return keywords.some(kw => hay.includes(kw));
      });
      const toFetch = (selected.length ? selected : basketSports).slice(0, 25);

      let nbaPropsCalls = 0;

      for (const sp of toFetch) {
        const url = `https://api.the-odds-api.com/v4/sports/${sp.key}/odds/?apiKey=${encodeURIComponent(API_KEY)}&regions=eu,uk&markets=h2h,spreads,totals&oddsFormat=decimal`;
        const res = await fetch(url);
        if (!res.ok) {
          console.warn(`The Odds API ${sp.key} HTTP ${res.status}`);
          continue;
        }
        const events = await res.json();

        for (const ev of events.slice(0, 15)) {
          const hs = findTeamStats(ev.home_team, standingsMap, apiBasketMap, sp.key);
          const as = findTeamStats(ev.away_team, standingsMap, apiBasketMap, sp.key);
          if (!(hs && as)) {
            if (!hs) unmatched.add(`${sp.key}: ${ev.home_team}`);
            if (!as) unmatched.add(`${sp.key}: ${ev.away_team}`);
            continue;
          }

          const sortedBms = [...(ev.bookmakers || [])].sort((a, b) => rankBookmaker(a) - rankBookmaker(b));
          let refBook = null;
          let ml1 = null, ml2 = null;
          let spreadLine = null, spreadOdds1 = null, spreadOdds2 = null;
          let totalLine = null, overOdds = null, underOdds = null;

          for (const bm of sortedBms) {
            if (!bm || !Array.isArray(bm.markets)) continue;
            const candRef = bm.title || bm.key || null;

            if (!ml1) {
              const h2h = bm.markets.find(m => m.key === 'h2h');
              if (h2h?.outcomes) {
                const o1 = h2h.outcomes.find(o => o.name === ev.home_team);
                const o2 = h2h.outcomes.find(o => o.name === ev.away_team);
                const p1 = Number(o1?.price), p2 = Number(o2?.price);
                if (p1 > 1 && p2 > 1 && calcTwoWayMargin(p1, p2) <= 12) {
                  ml1 = p1; ml2 = p2;
                  if (!refBook) refBook = candRef;
                }
              }
            }

            if (spreadLine === null) {
              const spM = bm.markets.find(m => m.key === 'spreads');
              if (spM?.outcomes) {
                const s1 = spM.outcomes.find(o => o.name === ev.home_team);
                const s2 = spM.outcomes.find(o => o.name === ev.away_team);
                if (s1 && s2 && Number(s1.price) > 1 && Number(s2.price) > 1) {
                  spreadLine = Number(s1.point);
                  spreadOdds1 = Number(s1.price);
                  spreadOdds2 = Number(s2.price);
                  if (!refBook) refBook = candRef;
                }
              }
            }

            if (totalLine === null) {
              const totM = bm.markets.find(m => m.key === 'totals');
              if (totM?.outcomes) {
                const ov = totM.outcomes.find(o => String(o.name).toLowerCase() === 'over');
                const un = totM.outcomes.find(o => String(o.name).toLowerCase() === 'under');
                const oo = Number(ov?.price), uu = Number(un?.price);
                if (ov && un && Number(ov.point) > 100 && oo > 1 && uu > 1 && calcTwoWayMargin(oo, uu) <= 12) {
                  totalLine = Number(ov.point);
                  overOdds = oo;
                  underOdds = uu;
                  if (!refBook) refBook = candRef;
                }
              }
            }

            if (ml1 && totalLine !== null) break;
          }

          const isNcaaDefault = hs.source === 'ncaa_default' || hs.source === 'wncaa_default';
          const fixedLeague = resolveLeague(sp.title, ev.home_team, ev.away_team);

          if (!isNcaaDefault) {
            teams[canonicalKey(ev.home_team)] = { name: ev.home_team, league: fixedLeague, ...hs };
            teams[canonicalKey(ev.away_team)] = { name: ev.away_team, league: fixedLeague, ...as };
          }

          const props = (sp.key === 'basketball_nba' && nbaPropsCalls < MAX_NBA_PROPS_CALLS)
            ? (nbaPropsCalls++, await fetchPlayerProps(sp.key, ev.id))
            : [];

          matches.push({
            id: `auto-${ev.id}`,
            league: fixedLeague,
            refBook,
            homeTeam: ev.home_team,
            awayTeam: ev.away_team,
            commenceTime: ev.commence_time,
            ml1,
            ml2,
            spreadLine,
            spreadOdds1,
            spreadOdds2,
            totalLine,
            overOdds,
            underOdds,
            homeOrtg: hs.ortg,
            homeDrtg: hs.drtg,
            homePace: hs.pace,
            awayOrtg: as.ortg,
            awayDrtg: as.drtg,
            awayPace: as.pace,
            hasStats: !isNcaaDefault,
            isSynthetic: isNcaaDefault,
            props
          });
        }
      }
    } else {
      console.warn(`The Odds API sports HTTP ${spRes.status}`);
    }
  } else {
    console.log('ODDS_API_KEY tanimli degil.');
  }

  const existingPairs = new Set(matches.map(m => `${canonicalKey(m.homeTeam)}-${canonicalKey(m.awayTeam)}`));
  const abFixtures = await fetchApiBasketballFixtures(apiBasketMap, standingsMap, existingPairs, unmatched);
  matches.push(...abFixtures);

  matches.sort((a, b) => new Date(a.commenceTime || 0) - new Date(b.commenceTime || 0));

  const matchedCount = matches.filter(m => m.hasStats).length;
  const oddsMatchedCount = matches.filter(m => m.ml1 || (m.totalLine !== null && m.totalLine > 100)).length;
  const unmatchedList = Array.from(unmatched).sort();

  if (unmatchedList.length) {
    console.log(`Eslesmeyen takimlar (${unmatchedList.length}):`, unmatchedList.slice(0, 20).join(' | '));
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify({
    updatedAt: new Date().toISOString(),
    count: matches.length,
    matchedCount,
    oddsMatchedCount,
    unmatchedCount: unmatchedList.length,
    unmatched: unmatchedList,
    teams,
    matches
  }, null, 2));
  console.log(`Toplam ${matches.length} mac (${matchedCount} ist. eslesen, ${oddsMatchedCount} oranli, ${unmatchedList.length} eslesmeyen) ${OUT_FILE} dosyasina yazildi.`);
}

async function main() {
  const [standingsMap, apiBasketMap] = await Promise.all([
    fetchEspnNbaStandings(),
    fetchApiBasketballStandings()
  ]);
  await Promise.all([
    fetchEspnLive(standingsMap),
    fetchOdds(standingsMap, apiBasketMap)
  ]);
}

main().catch(err => { console.error(err); process.exit(1); });
