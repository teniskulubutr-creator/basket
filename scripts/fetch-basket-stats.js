// scripts/fetch-basket-stats.js
const fs = require('fs');

const API_KEY = process.env.ODDS_API_KEY || '';
const BASKET_API_KEY = process.env.API_BASKETBALL_KEY || '';
const ENABLE_API_BASKETBALL = process.env.ENABLE_API_BASKETBALL !== 'false'; // Ücretli plan aktif: varsayılan açık
const OUT_FILE = 'stats.json';
const LIVE_FILE = 'live.json';
const NBA_AVG_PACE = 99.2;
const MAX_AB_ODDS_CALLS = Number(process.env.MAX_AB_ODDS_CALLS || 80); // Ücretli plan için artırıldı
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
  if ((h === 'besiktas' || a === 'besiktas') && String(rawLeague).toLowerCase().includes('euroleague')) {
    return 'Basketball EuroCup';
  }
  return rawLeague;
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
  "scafati": { ortg: 109.0, drtg: 113.
