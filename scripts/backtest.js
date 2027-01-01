import fs from 'fs';

const API_KEY = process.env.API_BASKETBALL_KEY;
if (!API_KEY) {
  console.error('❌ HATA: API_BASKETBALL_KEY ortam değişkeni tanımlı değil.');
  process.exit(1);
}

// Ayarlar
const LEAGUE_ID = Number(process.env.BT_LEAGUE_ID || 12);     // 12 = NBA, 120 = EuroLeague, 104 = BSL
const SEASON = process.env.BT_SEASON || '2025-2026';         // Geçmiş sezon
const MAX_GAMES = Number(process.env.BT_MAX_GAMES || 100);   // Kredi tasarrufu için üst sınır
const MIN_EV = Number(process.env.BT_MIN_EV || 0.03);        // %3.0 EV eşiği
const START_BANKROLL = 10000;

const LEAGUE_PROFILES = {
  12:  { name: 'NBA',        avgPace: 99.2, avgOrtg: 115.3, hca: 2.4, baseStd: 17.5, b2bDrop: 2.2 },
  120: { name: 'EUROLEAGUE', avgPace: 74.8, avgOrtg: 116.5, hca: 3.3, baseStd: 13.5, b2bDrop: 2.0 },
  104: { name: 'BSL',        avgPace: 74.5, avgOrtg: 112.5, hca: 3.2, baseStd: 14.5, b2bDrop: 1.8 },
  194: { name: 'EUROCUP',    avgPace: 75.5, avgOrtg: 112.7, hca: 3.1, baseStd: 14.0, b2bDrop: 1.9 }
};

const L = LEAGUE_PROFILES[LEAGUE_ID] || LEAGUE_PROFILES[12];
const LEAGUE_AVG_PPG = (L.avgPace / 100) * L.avgOrtg;
const sleep = ms => new Promise(r => setTimeout(r, ms));

const Phi = z => {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
};

function devigTwoWay(o1, o2) {
  const q1 = 1 / o1, q2 = 1 / o2;
  let lo = 1.0, hi = 2.0;
  for (let i = 0; i < 28; i++) {
    const k = (lo + hi) / 2;
    if (Math.pow(q1, k) + Math.pow(q2, k) > 1) lo = k;
    else hi = k;
  }
  const k = (lo + hi) / 2;
  const p1 = Math.pow(q1, k);
  return [p1, 1 - p1];
}

async function apiGet(path) {
  const res = await fetch(`https://v1.basketball.api-sports.io${path}`, {
    headers: { 'x-apisports-key': API_KEY }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} (${path})`);
  const json = await res.json();
  if (json.errors && Object.keys(json.errors).length > 0) {
    throw new Error(Object.values(json.errors)[0]);
  }
  return json.response || [];
}

function extractTotalOdds(oddsResp) {
  const bmList = oddsResp?.[0]?.bookmakers || [];
  if (!bmList.length) return null;

  const ordered = [
    ...bmList.filter(b => /pinnacle|bet365|unibet|1xbet/i.test(b.name)),
    ...bmList.filter(b => !/pinnacle|bet365|unibet|1xbet/i.test(b.name))
  ];

  for (const bm of ordered) {
    const bets = bm.bets || [];
    const totBet = bets.find(b => /over\/under|total|points/i.test(b.name) && !/home|away|team|1st|2nd|3rd|4th|quarter|half/i.test(b.name));
    if (!totBet?.values?.length) continue;

    const overV = totBet.values.find(v => /^over\s+/i.test(String(v.value)));
    if (!overV) continue;
    const lineMatch = String(overV.value).match(/[\d.]+/);
    const line = lineMatch ? Number(lineMatch[0]) : null;
    const underV = line ? totBet.values.find(v => String(v.value).toLowerCase() === `under ${line}`) : null;
    const oo = Number(overV?.odd), uu = Number(underV?.odd);

    if (line > 100 && oo > 1 && uu > 1) {
      return { book: bm.name, market: totBet.name, line, over: oo, under: uu };
    }
  }
  return null;
}

const avgField = (arr, k) => arr.reduce((s, x) => s + x[k], 0) / arr.length;

async function runBacktest() {
  console.log(`🚀 Gelişmiş Backtest Başlıyor: ${L.name} (${SEASON}) | Maks Maç: ${MAX_GAMES} | Min EV: %${(MIN_EV * 100).toFixed(1)}`);

  const allGames = await apiGet(`/games?league=${LEAGUE_ID}&season=${encodeURIComponent(SEASON)}`);
  const finished = allGames
    .filter(g => g.status?.short === 'FT' || g.status?.short === 'AOT')
    .filter(g => g.scores?.home?.total != null && g.scores?.away?.total != null)
    .sort((a, b) => a.timestamp - b.timestamp);

  console.log(`📦 Toplam bitmiş maç: ${finished.length}`);

  // Takım geçmişi: genel + ev/deplasman ayrı + son maç zamanı (B2B hesabı için)
  const teamHistory = new Map();
  const getTeamProfile = (teamId, isHome, currentTs) => {
    const hist = teamHistory.get(teamId) || [];
    if (hist.length < 3) {
      return { ppg: LEAGUE_AVG_PPG, oppg: LEAGUE_AVG_PPG, paceMult: 1.0, games: hist.length, isB2B: false, restDays: 3 };
    }

    // 1) Yumuşatılmış EWMA: 0.72 Sezon + 0.28 Son 8 Maç
    const recent8 = hist.slice(-8);
    const seasonPpg = avgField(hist, 'f');
    const seasonOppg = avgField(hist, 'a');
    let ewmaPpg = 0.72 * seasonPpg + 0.28 * avgField(recent8, 'f');
    let ewmaOppg = 0.72 * seasonOppg + 0.28 * avgField(recent8, 'a');

    // 2) Ev / Deplasman ayrımı (yeterli maç varsa %35 ağırlıkla karıştır)
    const split = hist.filter(x => x.isHome === isHome);
    if (split.length >= 4) {
      ewmaPpg = 0.65 * ewmaPpg + 0.35 * avgField(split, 'f');
      ewmaOppg = 0.65 * ewmaOppg + 0.35 * avgField(split, 'a');
    }

    // 3) Lig ortalamasına regresyon (aşırı sapmaları sönümle)
    const regPpg = LEAGUE_AVG_PPG + (ewmaPpg - LEAGUE_AVG_PPG) * 0.85;
    const regOppg = LEAGUE_AVG_PPG + (ewmaOppg - LEAGUE_AVG_PPG) * 0.85;

    // 4) Tempo çarpanı (takımın oynadığı maçların toplam skor yoğunluğu)
    const teamMatchAvgTotal = regPpg + regOppg;
    const paceMult = Math.max(0.88, Math.min(1.12, teamMatchAvgTotal / (LEAGUE_AVG_PPG * 2)));

    // 5) Back-to-Back (B2B) / Dinlenme günü hesabı
    const lastTs = hist[hist.length - 1].ts;
    const diffHours = (currentTs - lastTs) / 3600;
    const isB2B = diffHours > 0 && diffHours <= 30;
    const restDays = Math.max(0, Math.floor(diffHours / 24));

    return { ppg: regPpg, oppg: regOppg, paceMult, games: hist.length, isB2B, restDays };
  };

  let bankroll = START_BANKROLL;
  let peakBankroll = START_BANKROLL;
  let maxDrawdownPct = 0;

  let stats = {
    testedGames: 0,
    gamesWithOdds: 0,
    betsPlaced: 0,
    wins: 0,
    losses: 0,
    totalStaked: 0,
    totalReturn: 0,
    msCorrect: 0,
    totalAbsErr: 0,
    spreadAbsErr: 0,
    totalSqErr: 0,
    b2bGames: 0
  };

  const betLog = [];
  const startIndex = Math.max(0, finished.length - MAX_GAMES);
  let loggedSample = 0;

  for (let i = 0; i < finished.length; i++) {
    const g = finished[i];
    const hId = g.teams.home.id;
    const aId = g.teams.away.id;
    const hScore = Number(g.scores.home.total);
    const aScore = Number(g.scores.away.total);
    const actualTotal = hScore + aScore;
    const actualSpread = hScore - aScore;

    if (i >= startIndex) {
      const hP = getTeamProfile(hId, true, g.timestamp);
      const aP = getTeamProfile(aId, false, g.timestamp);

      if (hP.games >= 3 && aP.games >= 3) {
        stats.testedGames++;
        if (hP.isB2B || aP.isB2B) stats.b2bGames++;

        // Tempo (pace) tabanlı beklenen skor hesabı
        const combinedPace = (hP.paceMult * aP.paceMult);
        let expHome = ((hP.ppg + aP.oppg) / 2) * Math.sqrt(combinedPace) + (L.hca / 2);
        let expAway = ((aP.ppg + hP.oppg) / 2) * Math.sqrt(combinedPace) - (L.hca / 2);

        // B2B dinlenme günü cezası
        if (hP.isB2B) expHome -= L.b2bDrop;
        if (aP.isB2B) expAway -= L.b2bDrop;

        const estSpread = expHome - expAway;
        let estTotal = expHome + expAway;

        // Blowout (fark) sönümlemesi: fark >= 11 ise 4. periyot yedek etkisiyle toplam sayı düşer
        if (Math.abs(estSpread) >= 11) {
          estTotal -= Math.min(3.0, (Math.abs(estSpread) - 10) * 0.35);
        }

        const predHomeWin = estSpread > 0;
        const actualHomeWin = actualSpread > 0;
        if (predHomeWin === actualHomeWin) stats.msCorrect++;

        const tErr = Math.abs(estTotal - actualTotal);
        stats.totalAbsErr += tErr;
        stats.totalSqErr += tErr * tErr;
        stats.spreadAbsErr += Math.abs(estSpread - actualSpread);

        let bmOdds = null;
        try {
          const oddsResp = await apiGet(`/odds?game=${g.id}`);
          bmOdds = extractTotalOdds(oddsResp);
          if (!bmOdds && loggedSample < 2) {
            loggedSample++;
            const sampleBm = oddsResp?.[0]?.bookmakers?.[0];
            console.log(`🔎 [Teşhis Maç #${g.id}] oddsResp uzunluk: ${oddsResp?.length || 0} | İlk büro: ${sampleBm?.name || 'YOK'}`);
          }
          await sleep(120);
        } catch (e) {
          if (loggedSample < 2) {
            loggedSample++;
            console.log(`🔎 [Teşhis Hata Maç #${g.id}]: ${e.message}`);
          }
        }

        if (bmOdds) {
          stats.gamesWithOdds++;
          const marketWeight = 0.65;
          const blendedTotal = marketWeight * bmOdds.line + (1 - marketWeight) * estTotal;
          const pOver = Phi((blendedTotal - bmOdds.line) / L.baseStd);
          const pUnder = 1 - pOver;

          const evOver = pOver * bmOdds.over - 1;
          const evUnder = pUnder * bmOdds.under - 1;

          const pick = evOver >= evUnder
            ? { side: 'ÜST', p: pOver, odds: bmOdds.over, ev: evOver, win: actualTotal > bmOdds.line }
            : { side: 'ALT', p: pUnder, odds: bmOdds.under, ev: evUnder, win: actualTotal < bmOdds.line };

          if (pick.ev >= MIN_EV && bankroll > 50) {
            const kellyPct = Math.min(0.03, Math.max(0.005, (pick.ev / (pick.odds - 1)) * 0.25));
            const stake = Math.round(bankroll * kellyPct);
            const payout = pick.win ? stake * pick.odds : 0;

            bankroll = bankroll - stake + payout;
            if (bankroll > peakBankroll) peakBankroll = bankroll;
            const dd = ((peakBankroll - bankroll) / peakBankroll) * 100;
            if (dd > maxDrawdownPct) maxDrawdownPct = dd;

            stats.betsPlaced++;
            stats.totalStaked += stake;
            stats.totalReturn += payout;
            if (pick.win) stats.wins++; else stats.losses++;

            betLog.push({
              date: g.date?.slice(0, 10),
              match: `${g.teams.home.name} vs ${g.teams.away.name}`,
              book: bmOdds.book,
              score: `${hScore}-${aScore} (${actualTotal})`,
              pick: `${bmOdds.line} ${pick.side}`,
              odds: pick.odds,
              evPct: +(pick.ev * 100).toFixed(2),
              stake,
              result: pick.win ? 'WIN' : 'LOSS',
              bankrollAfter: Math.round(bankroll)
            });
          }
        }
      }
    }

    if (!teamHistory.has(hId)) teamHistory.set(hId, []);
    if (!teamHistory.has(aId)) teamHistory.set(aId, []);
    teamHistory.get(hId).push({ f: hScore, a: aScore, isHome: true, ts: g.timestamp });
    teamHistory.get(aId).push({ f: aScore, a: hScore, isHome: false, ts: g.timestamp });
  }

  const netProfit = bankroll - START_BANKROLL;
  const roi = stats.totalStaked > 0 ? (netProfit / stats.totalStaked) * 100 : 0;
  const hitRate = stats.betsPlaced > 0 ? (stats.wins / stats.betsPlaced) * 100 : 0;
  const n = Math.max(1, stats.testedGames);

  const summary = {
    league: L.name,
    season: SEASON,
    modelVersion: 'v2 (EWMA 72/28 + Home/Away + Pace + B2B + Blowout)',
    minEvPct: +(MIN_EV * 100).toFixed(1),
    testedGames: stats.testedGames,
    b2bGamesDetected: stats.b2bGames,
    gamesWithOdds: stats.gamesWithOdds,
    modelAccuracy: {
      msHitRatePct: +((stats.msCorrect / n) * 100).toFixed(2),
      totalMAE: +(stats.totalAbsErr / n).toFixed(2),
      totalRMSE: +(Math.sqrt(stats.totalSqErr / n)).toFixed(2),
      spreadMAE: +(stats.spreadAbsErr / n).toFixed(2)
    },
    betsPlaced: stats.betsPlaced,
    wins: stats.wins,
    losses: stats.losses,
    hitRatePct: +hitRate.toFixed(2),
    startBankroll: START_BANKROLL,
    endBankroll: Math.round(bankroll),
    netProfit: Math.round(netProfit),
    roiPct: +roi.toFixed(2),
    maxDrawdownPct: +maxDrawdownPct.toFixed(2)
  };

  console.log('\n================ BACKTEST RAPORU ================');
  console.log(JSON.stringify(summary, null, 2));
  console.log('=================================================\n');

  fs.writeFileSync('backtest-report.json', JSON.stringify({ summary, betLog }, null, 2));
}

runBacktest().catch(err => {
  console.error('❌ Backtest Hatası:', err.message);
  process.exit(1);
});
