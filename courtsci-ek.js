// CourtSci eki: </body> etiketinden hemen önce <script src="courtsci-ek.js"></script>
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const num = v => Number(String(v ?? '').replace(',', '.')) || 0;
  const Phi = z => {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const p = 0.3989423 * Math.exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  };
  const inv = p => {
    let a = -6, b = 6;
    for (let i = 0; i < 50; i++) {
      const m = (a + b) / 2;
      Phi(m) < p ? a = m : b = m;
    }
    return a;
  };

  // ---- Gerçek fikstür (25 Aralık 2026'da derlendi, saatler TSİ) ----
  const team = (name, L) => {
    const l = LEAGUES[L] || LEAGUES.NBA;
    return {
      name,
      seasonPace: l.avgPace, recentPace: l.avgPace,
      seasonOrtg: l.avgOrtg, recentOrtg: l.avgOrtg,
      seasonDrtg: l.avgOrtg, recentDrtg: l.avgOrtg,
      rest: 3, g4: 1, tz: 0, alt: 0, injuries: []
    };
  };

  const FIX = [
    ['ABA', '12-25T20:00', 'Dubai', 'Bosna'],
    ['ABA', '12-27T18:00', 'Vienna', 'Perspektiva Ilirija'],
    ['KBL', '12-26T08:00', 'Wonju DB Promy', 'Anyang Jungkwanjang'],
    ['KBL', '12-26T10:30', 'Suwon KT Sonicboom', 'Busan KCC Egis'],
    ['KBL', '12-27T08:00', 'Seoul SK Knights', 'Ulsan Mobis Phoebus'],
    ['KBL', '12-27T08:00', 'Daegu KOGAS Pegasus', 'Seoul Samsung Thunders'],
    ['KBL', '12-27T10:30', 'Changwon LG Sakers', 'Goyang Sono'],
    ['CBA', '12-26T14:35', 'Beijing Ducks', 'Guangdong Southern Tigers'],
    ['CBA', '12-26T14:35', 'Shanxi Loongs', 'Qingdao Eagles'],
    ['CBA', '12-26T14:35', 'Jilin Northeast Tigers', 'Beijing Royal Fighters'],
    ['CBA', '12-27T14:35', 'Shanghai Sharks', 'Xinjiang Flying Tigers']
  ];

  state.matches = FIX.map(([L, t, h, a], i) => {
    const ts = Date.parse(`2026-${t}:00+03:00`);
    return {
      id: 'fx' + i, league: L, ts, isSynthetic: true, markets: [],
      home: team(h, L), away: team(a, L),
      time: new Date(ts).toLocaleString('tr-TR', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul'
      }) + ' TSİ'
    };
  });
  state.customInjuries = [];
  state.activeLeague = 'KBL';

  // ---- Tutarlı (rastgelesiz) olasılık motoru ----
  predictMatchOutcome = (code, home, away, markets = [], synthetic = false) => {
    const l = LEAGUES[code] || LEAGUES.NBA;
    const side = (t, isAway) => {
      const i = calcInjuryDelta(t.injuries || [], l);
      const f = calcFatigueDelta(t, isAway, l);
      return {
        o: ewma(t.seasonOrtg, t.recentOrtg) + i.ortg + f.ortg,
        d: ewma(t.seasonDrtg, t.recentDrtg) + i.drtg + f.drtg,
        p: ewma(t.seasonPace, t.recentPace) + f.pace,
        notes: [...i.notes, ...f.notes].map(n => `${t.name}: ${n}`)
      };
    };

    const h = side(home, false), a = side(away, true);
    const pace = h.p * a.p / l.avgPace;
    let spread = pace / 100 * ((h.o + a.d) - (a.o + h.d)) + l.hca;
    let total = pace / 100 * (h.o + a.d + a.o + h.d - 2 * l.avgOrtg);
    const sigM = l.baseStd * 0.75, sigT = l.baseStd;
    const notes = [...h.notes, ...a.notes];

    const ml = markets.find(m => m.type === 'ML' && m.home > 1 && m.away > 1);
    const full = markets.find(m => m.type === 'FULL_TOTAL');
    const w = synthetic ? 1 : 0.65;

    if (ml) {
      const pm = (1 / ml.home) / (1 / ml.home + 1 / ml.away);
      notes.push(`Piyasa (marjsız) ev %${(pm * 100).toFixed(1)}; model tek başına %${(Phi(spread / sigM) * 100).toFixed(1)}`);
      spread = w * inv(pm) * sigM + (1 - w) * spread;
    }
    if (full?.real) total = w * full.line + (1 - w) * total;
    if (synthetic && !ml) notes.push('Takım verisi ve oran yok: sonuç yalnızca lig ortalaması ve saha avantajıdır, güvenme.');

    const share = { FULL_TOTAL: [1, 1], '1H_TOTAL': [0.495, 0.7] };
    l.periodWeights.forEach((x, i) => share[`Q${i + 1}_TOTAL`] = [x, l.numPeriods === 4 ? 0.52 : 0.72]);
    const periodsExp = {};
    Object.entries(share).forEach(([k, [s]]) => periodsExp[k] = total * s);

    const recs = [];
    const minEv = num($('inMinEv')?.value) || 0.03;
    const add = (market, pick, line, odds, p, imp) => {
      const ev = p * odds - 1;
      if (ev >= minEv) {
        recs.push({
          market, pick, line, odds,
          modelProb: p * 100, impProb: imp * 100, edge: (p - imp) * 100, ev: ev * 100,
          stakePct: Math.min(3, Math.max(0, ev / (odds - 1)) * 25)
        });
      }
    };

    if (!synthetic || ml || full?.real) {
      const pH = Phi(spread / sigM);
      if (ml) {
        add('ML', 'MS 1', '', ml.home, pH, 1 / ml.home);
        add('ML', 'MS 2', '', ml.away, 1 - pH, 1 / ml.away);
      }
      for (const m of markets) {
        if (!share[m.type] || !(m.over > 1 && m.under > 1) || m.real === false) continue;
        const [s, k] = share[m.type];
        const p = Phi((total * s - m.line) / (sigT * k));
        add(m.type, 'ÜST', m.line, m.over, p, 1 / m.over);
        add(m.type, 'ALT', m.line, m.under, 1 - p, 1 / m.under);
      }
    }

    const pH = Phi(spread / sigM) * 100;
    return {
      league: l, homeName: home.name, awayName: away.name,
      isSynthetic: synthetic && !ml && !full?.real,
      homeWinProb: pH, awayWinProb: 100 - pH, spread, expPace: pace,
      expH: (total + spread) / 2, expA: (total - spread) / 2, expTotal: total,
      otProb: l.otBaseProb * Math.exp(-0.5 * (spread / 9.5) ** 2) * 100,
      periodsExp, notes, recs: recs.sort((x, y) => y.ev - x.ev),
      simFull: Array.from({ length: 1000 }, (_, i) => total + sigT * inv((i + 0.5) / 1000)),
      fullLine: full?.line || Math.round(total * 2) / 2
    };
  };

  // ---- Maç kartına "Büro oranlarını gir" ----
  const baseRender = renderMatchList;
  renderMatchList = () => {
    baseRender();
    document.querySelectorAll('.btn-analyze-match').forEach(btn => {
      if (btn.nextElementSibling?.dataset?.ekOddsBtn) return;
      const b = document.createElement('button');
      b.dataset.ekOddsBtn = '1';
      b.className = 'w-full py-2 rounded-xl border border-emerald-500/40 text-emerald-300 text-xs font-bold';
      b.textContent = 'Büro oranlarını gir';
      b.onclick = () => {
        const v = prompt('Sırayla, boşlukla: MS1 MS2 ToplamBarem ÜstOranı AltOranı\nÖrnek: 1.60 2.30 165.5 1.85 1.85');
        if (!v) return;
        const [h, a, line, over, under] = v.trim().split(/\s+/).map(num);
        if (!(h > 1 && a > 1)) return showToast('Oranlar okunamadı.');
        const m = state.matches.find(x => x.id === btn.dataset.matchId);
        if (!m) return showToast('Maç bulunamadı.');
        m.markets = [{ type: 'ML', home: h, away: a }];
        if (line > 0 && over > 1 && under > 1) {
          m.markets.push({ type: 'FULL_TOTAL', line, over, under, real: true });
        }
        renderMatchList();
        renderAnalysisResult(predictMatchOutcome(m.league, m.home, m.away, m.markets, m.isSynthetic));
      };
      btn.after(b);
    });
  };

  // ESPN'den gelen uydurma 1.90 oranları gerçek sayılmasın
  const baseFetch = fetchLiveEspnScoreboard;
  fetchLiveEspnScoreboard = async () => {
    await baseFetch();
    state.matches.filter(m => m.id.startsWith('live-') || m.id.startsWith('stat-')).forEach(m => {
      m.markets.forEach(x => { x.real = false; x.over = x.under = null; });
    });
    renderMatchList();
  };

  // ---- Gerçek oranlar (The Odds API: 3 kredi / lig) ----
  const KEYS = {
    NBA: 'basketball_nba', EUROLEAGUE: 'basketball_euroleague',
    NBL: 'basketball_nbl', WNBA: 'basketball_wnba', NCAA_M: 'basketball_ncaab'
  };

  async function fetchOdds() {
    const L = state.activeLeague;
    const key = $('ekKey')?.value.trim();
    if (!KEYS[L]) return showToast('Bu lig için otomatik oran yok; karttan elle gir.');
    if (!key) return showToast('API anahtarını gir.');
    try {
      localStorage.setItem('ek_key', key);
      const r = await fetch(`https://api.the-odds-api.com/v4/sports/${KEYS[L]}/odds/?apiKey=${encodeURIComponent(key)}&regions=eu&markets=h2h,spreads,totals`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      const list = data.filter(e => e.bookmakers?.length).map(e => {
        const bm = e.bookmakers[0];
        const get = (k, n) => bm.markets?.find(x => x.key === k)?.outcomes?.find(o => o.name === n);
        const h2hH = get('h2h', e.home_team)?.price;
        const h2hA = get('h2h', e.away_team)?.price;
        const o = get('totals', 'Over');
        const u = get('totals', 'Under');
        const markets = [];
        if (h2hH > 1 && h2hA > 1) markets.push({ type: 'ML', home: h2hH, away: h2hA });
        if (o && u && o.price > 1 && u.price > 1) {
          markets.push({ type: 'FULL_TOTAL', line: o.point, over: o.price, under: u.price, real: true });
        }
        const ts = Date.parse(e.commence_time);
        return {
          id: 'od' + e.id, league: L, ts, isSynthetic: true, markets,
          home: team(e.home_team, L), away: team(e.away_team, L),
          time: new Date(ts).toLocaleString('tr-TR', {
            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul'
          }) + ' TSİ'
        };
      });
      state.matches = [...list, ...state.matches.filter(m => m.league !== L)];
      renderMatchList();
      showToast(`${list.length} maçın oranı geldi.`);
    } catch (e) {
      showToast('Oran çekilemedi: ' + e.message);
    }
  }

  // ---- Canlı istatistik ve olasılık ----
  const SLUG = {
    NBA: 'nba', WNBA: 'wnba',
    NCAA_M: 'mens-college-basketball', NCAA_W: 'womens-college-basketball'
  };
  let events = [];

  function liveCalc() {
    const l = LEAGUES[state.activeLeague] || LEAGUES.NBA;
    const T = l.numPeriods * l.periodMinutes;
    const h = num($('ekH')?.value), a = num($('ekA')?.value);
    const rem = Math.max(0, Math.min(T, num($('ekRem')?.value)));
    const f = rem / T;
    const pre = num($('ekLine')?.value) || Math.round(l.avgPace / 100 * l.avgOrtg * 2);
    const edge = $('ekSpr')?.value === '' ? l.hca : num($('ekSpr')?.value);
    const diff = h - a + edge * f;
    const played = T - rem;
    const perMin = (1 - 0.5 * (1 - f)) * pre / T + 0.5 * (1 - f) * (played ? (h + a) / played : pre / T);
    const total = h + a + perMin * rem;
    const p = f ? Phi(diff / (l.baseStd * 0.75 * Math.sqrt(f))) : (diff > 0 ? 1 : diff < 0 ? 0 : 0.5);
    const o = f ? Phi((total - pre) / (l.baseStd * Math.sqrt(f))) : +(total > pre);
    if ($('ekOut')) {
      $('ekOut').innerHTML = `Ev <b>%${(p * 100).toFixed(1)}</b> • Dep <b>%${(100 - p * 100).toFixed(1)}</b><br>Tahmini toplam <b>${total.toFixed(1)}</b> • ${pre} Üst <b>%${(o * 100).toFixed(1)}</b>`;
    }
  }

  async function liveList() {
    const slug = SLUG[state.activeLeague];
    if (!slug) return showToast('Bu ligde canlı veri kaynağı yok; skoru elle gir.');
    try {
      events = (await fetchJsonWithFallback(`https://site.api.espn.com/apis/site/v2/sports/basketball/${slug}/scoreboard`)).events || [];
      $('ekSel').innerHTML = '<option value="">Maç seç</option>' + events.map(e =>
        `<option value="${esc(e.id)}">${esc(e.shortName)} • ${esc(e.status.type.shortDetail)}</option>`
      ).join('');
    } catch (e) {
      showToast('ESPN verisi alınamadı.');
    }
  }

  async function livePick() {
    const e = events.find(x => x.id === $('ekSel')?.value);
    if (!e) return;
    const l = LEAGUES[state.activeLeague] || LEAGUES.NBA;
    const c = e.competitions?.[0]?.competitors || [];
    const s = e.status;
    const [m, sec] = String(s.displayClock || '0').split(':').map(Number);
    $('ekH').value = c.find(x => x.homeAway === 'home')?.score ?? 0;
    $('ekA').value = c.find(x => x.homeAway === 'away')?.score ?? 0;
    const T = l.numPeriods * l.periodMinutes;
    const clock = sec === undefined ? (m || 0) / 60 : (m || 0) + sec / 60;
    $('ekRem').value = (
      s.type.state === 'pre' ? T :
      s.type.state === 'post' ? 0 :
      Math.max(0, l.numPeriods - s.period) * l.periodMinutes + clock
    ).toFixed(1);
    liveCalc();
    $('ekStats').textContent = '';
    try {
      const d = await fetchJsonWithFallback(`https://site.api.espn.com/apis/site/v2/sports/basketball/${SLUG[state.activeLeague]}/summary?event=${e.id}`);
      $('ekStats').innerHTML = (d.boxscore?.teams || []).map(t =>
        `<div><b>${esc(t.team.abbreviation)}</b>: ${(t.statistics || [])
          .filter(x => /^(FG|3PT|Rebounds|Assists|Turnovers|Fouls)/.test(x.label))
          .map(x => `${esc(x.label)} ${esc(x.displayValue)}`).join(' • ')}</div>`
      ).join('');
    } catch (err) {}
  }

  function init() {
    if (!$('matchList') || $('ekKey')) return;
    const c = 'bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-white w-full';
    const inp = (id, t) => `<label>${t}<input id="${id}" inputmode="decimal" class="${c}"></label>`;
    $('matchList').insertAdjacentHTML('beforebegin', `<details class="rounded-2xl bg-slate-900 border border-slate-800 p-3 text-xs space-y-2">
      <summary class="font-bold text-emerald-300">Canlı olasılık &amp; gerçek oran</summary>
      <input id="ekKey" placeholder="The Odds API anahtarı" class="${c}">
      <button id="ekOdds" class="${c}">Bu ligin oranlarını çek</button>
      <button id="ekList" class="${c}">ESPN canlı maçları getir</button>
      <select id="ekSel" class="${c}"></select>
      <div class="grid grid-cols-3 gap-2">${inp('ekH', 'Ev skor')}${inp('ekA', 'Dep skor')}${inp('ekRem', 'Kalan dk')}${inp('ekLine', 'Maç öncesi barem')}${inp('ekSpr', 'Ev beklenen fark')}</div>
      <div id="ekOut" class="text-sm"></div>
      <div id="ekStats" class="text-slate-400"></div>
    </details>`);
    try { $('ekKey').value = localStorage.getItem('ek_key') || ''; } catch (e) {}
    $('ekOdds').onclick = fetchOdds;
    $('ekList').onclick = liveList;
    $('ekSel').onchange = livePick;
    ['ekH', 'ekA', 'ekRem', 'ekLine', 'ekSpr'].forEach(i => $(i).oninput = liveCalc);
  }

  if (document.readyState === 'loading') {
    addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
