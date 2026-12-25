// scripts/fetch-basket-stats.js
const fs = require('fs');

const API_KEY = process.env.ODDS_API_KEY || '';
const OUT_FILE = 'stats.json';
const LIVE_FILE = 'live.json';
const NBA_AVG_PACE = 99.2;

const normName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ==================== TÜM LİGLER İÇİN TEAM_STATS ====================
// NBL: 2026-27 gerçek puan durumundan hesaplandı.
// Diğer ligler (EuroLeague, EuroCup, BSL, ACB, BBL, LBA, LNB, KBL, CBA, EL_WOMEN):
// Referans/başlangıç lig ortalamalarıyla tanımlandı; gerçek veriyi buldukça buradan güncelleyebilirsin.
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

  // --- EuroLeague (Başlangıç Referans: Pace 71.2, Avg ORtg/DRtg 113.5) ---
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

  // --- EuroCup (Başlangıç Referans: Pace 73.0, Avg ORtg/DRtg 110.2) ---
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

  // --- Türkiye BSL (Başlangıç Referans: Pace 73.8, Avg ORtg/DRtg 111.0) ---
  "fenerbahcebeko": { ortg: 116.0, drtg: 107.5, pace: 73.2 },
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

  // --- İspanya ACB (Başlangıç Referans: Pace 74.5, Avg ORtg/DRtg 112.4) ---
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

  // --- Almanya BBL (Başlangıç Referans: Pace 74.0, Avg ORtg/DRtg 111.5) ---
  "bayernmunchen": { ortg: 116.0, drtg: 108.0, pace: 72.5 },
  "ratiopharmulm": { ortg: 114.5, drtg: 109.8, pace: 75.0 },
  "telekombasketsbonn": { ortg: 113.0, drtg: 111.0, pace: 74.8 },
  "chemnitz": { ortg: 112.5, drtg: 110.5, pace: 73.8 },
  "mhpriesen": { ortg: 111.8, drtg: 111.2, pace: 74.2 },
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

  // --- İtalya LBA (Başlangıç Referans: Pace 72.5, Avg ORtg/DRtg 111.0) ---
  "germani": { ortg: 114.0, drtg: 109.0, pace: 72.8 },
  "brescia": { ortg: 114.0, drtg: 109.0, pace: 72.8 },
  "trapani": { ortg: 115.0, drtg: 110.0, pace: 74.0 },
  "trento": { ortg: 113.2, drtg: 109.5, pace: 73.2 },
  "reyervenezia": { ortg: 112.0, drtg: 110.2, pace: 72.0 },
  "venezia": { ortg: 112.0, drtg: 110.2, pace: 72.0 },
  "derthona": { ortg: 111.5, drtg: 110.5, pace: 72.2 },
  "tortona": { ortg: 111.5, drtg: 110.5, pace: 72.2 },
  "reggiana": { ortg: 111.0, drtg: 111.0, pace: 72.5 },
  "trieste": { ortg: 112.5, drtg: 112.0, pace: 73.5 },
  "sassari": { ortg: 110.5, drtg: 112.5, pace: 73.0 },
  "treviso": { ortg: 110.0, drtg: 113.0, pace: 72.8 },
  "varese": { ortg: 111.2, drtg: 114.5, pace: 75.0 },
  "napoli": { ortg: 109.5, drtg: 113.8, pace: 73.0 },
  "cremona": { ortg: 108.8, drtg: 112.8, pace: 71.8 },
  "scafati": { ortg: 109.0, drtg: 113.5, pace: 72.5 },
  "pistoia": { ortg: 108.5, drtg: 114.0, pace: 72.2 },

  // --- Fransa LNB Pro A (Başlangıç Referans: Pace 73.2, Avg ORtg/DRtg 110.5) ---
  "cholet": { ortg: 112.8, drtg: 108.5, pace: 73.5 },
  "jlbourg": { ortg: 112.5, drtg: 109.0, pace: 73.0 },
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

  // --- Güney Kore KBL (Başlangıç Referans: Pace 76.5, Avg ORtg/DRtg 109.0) ---
  "seoulskknights": { ortg: 112.5, drtg: 106.0, pace: 77.0 },
  "skknights": { ortg: 112.5, drtg: 106.0, pace: 77.0 },
  "ulsanhyundaimobis": { ortg: 111.5, drtg: 107.5, pace: 76.8 },
  "hyundaimobis": { ortg: 111.5, drtg: 107.5, pace: 76.8 },
  "changwonlgsakers": { ortg: 110.8, drtg: 107.8, pace: 76.0 },
  "lgsakers": { ortg: 110.8, drtg: 107.8, pace: 76.0 },
  "suwonktsonicboom": { ortg: 110.0, drtg: 108.5, pace: 76.2 },
  "ktsonicboom": { ortg: 110.0, drtg: 108.5, pace: 76.2 },
  "busankcc": { ortg: 110.5, drtg: 109.5, pace: 77.2 },
  "kccegis": { ortg: 110.5, drtg: 109.5, pace: 77.2 },
  "daegukogas": { ortg: 109.8, drtg: 108.8, pace: 75.8 },
  "wonjudbpromy": { ortg: 110.2, drtg: 109.0, pace: 76.5 },
  "dbpromy": { ortg: 110.2, drtg: 109.0, pace: 76.5 },
  "anyangjungkwanjang": { ortg: 108.5, drtg: 110.5, pace: 76.0 },
  "goyangsono": { ortg: 108.0, drtg: 111.2, pace: 76.8 },
  "seoulsamsungthunders": { ortg: 107.2, drtg: 112.0, pace: 76.0 },

  // --- Çin CBA (Başlangıç Referans: Pace 92.5, Avg ORtg/DRtg 109.5) ---
  "liaoning": { ortg: 114.0, drtg: 105.0, pace: 91.5 },
  "guangdong": { ortg: 113.5, drtg: 107.5, pace: 93.0 },
  "zhejiang": { ortg: 113.0, drtg: 106.8, pace: 92.5 },
  "xinjiang": { ortg: 112.5, drtg: 106.2, pace: 92.0 },
  "beijing": { ortg: 110.5, drtg: 108.0, pace: 91.0 },
  "shanghai": { ortg: 111.5, drtg: 109.5, pace: 93.5 },

  // --- EuroLeague Kadınlar (Başlangıç Referans: Pace 70.5, Avg ORtg/DRtg 101.5) ---
  "fenerbahcewomen": { ortg: 111.0, drtg: 95.5, pace: 72.0 },
  "cbkmesin": { ortg: 105.5, drtg: 98.5, pace: 70.5 },
  "zvvzuskprague": { ortg: 106.0, drtg: 97.5, pace: 71.0 },
  "bourges": { ortg: 101.5, drtg: 100.5, pace: 70.0 },
  "berettaschio": { ortg: 1
