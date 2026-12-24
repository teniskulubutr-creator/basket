import sys

src = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(src, encoding='utf-8').read()
missing = []

def R(a, b, c=1):
    global s
    if a not in s:
        missing.append(a[:70])
    s = s.replace(a, b, c)

def span(a, b, new):
    global s
    if a in s and b in s:
        i = s.index(a)
        j = s.index(b, i)
        s = s[:i] + new + s[j:]
    else:
        print(f"Atlandı (bulunamadı): {a[:40]}")

R(', maximum-scale=1.0, user-scalable=no', '')
R('lucide@latest', 'lucide@0.469.0')

# model
span("const cKey", "const cfg = getLeagueCfg(m.league);", "")
R("if (modelCache.has(cKey)) return modelCache.get(cKey);\n", "") if "if (modelCache.has(cKey))" in s else None
R("modelCache.set(cKey, res);", "")
R("      const hasRealOdds =", """      const hasStats = !m.isSynthetic;
      if (Math.abs(expH - expA) <= 6.5) { expH += 0.9; expA += 0.9; }
      const hasRealOdds =""")
R("Number(m.totalLine) > 100 ? Number(m.totalLine) : baseTotal;", "Number(m.totalLine) > 100 ? Number(m.totalLine) : expH + expA;")
R("(baseTotal * 0.55 + mktTotal * 0.45)", "((expH + expA) * 0.55 + mktTotal * 0.45)")
R("const total = expH + expA + foulBonus;", "const total = expH + expA;")
R("Number.isFinite(Number(m.spreadLine)) ?", "m.spreadLine != null && Number.isFinite(Number(m.spreadLine)) ?")
R("const p = pk.prob / 100, b", "const real = hasStats && Number(({ml1:m.ml1,ml2:m.ml2,sp1:m.spreadOdds1,sp2:m.spreadOdds2,over:m.overOdds,under:m.underOdds})[pk.key]) > 1.01;\n        const p = pk.prob / 100, b")
R("ev: (p * pk.bookOdds - 1) * 100, kelly:", "real, ev: real ? (p * pk.bookOdds - 1) * 100 : null, kelly: !real ? 0 :")
R("sort((a, b) => (hasRealOdds ? b.ev - a.ev : b.prob - a.prob))[0];", "sort((a, b) => (b.ev ?? -999) - (a.ev ?? -999) || b.prob - a.prob)[0];")
R("expH * w + bon/2, pa = expA * w + bon/2", "expH * w, pa = expA * w")

# demo + storage
R("return [\n        { id:'b1'", "return [\n        { id:'b1'")
R("matches: getDemoMatches(),", "matches: getDemoMatches().map(m => ({ ...m, isDemo:true })),")
R("JSON.parse(localStorage.getItem('bb_journal_v1') || '[]')", "load('bb_journal_v1', [])")
R("""JSON.parse(localStorage.getItem('bb_settings_v1') || '{"apiKey":"","bankroll":1000,"kelly":0.25}')""", "load('bb_settings_v1', { apiKey:'', bankroll:1000, kelly:0.25 })")
R("const state = {", "const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };\n    const state = {")

# list
R("'• <strong class=\"text-emerald-300\">Canlı Oran</strong>' : ''}", "'• <strong class=\"text-emerald-300\">Oran var</strong>' : ''}${m.isDemo ? ' • <strong class=\"text-rose-300\">DEMO (kurgu veri)</strong>' : ''}${m.isSynthetic ? ' • takım istatistiği yok' : ''}")
R("${mod.hasRealOdds ? `<span class=\"${mod.best.ev>=0", "${mod.best.ev != null ? `<span class=\"${mod.best.ev>=0")
R("EV ${mod.best.ev>=0?'+':''}${mod.best.ev.toFixed(1)}%</span>", "EV ${mod.best.ev>=0?'+':''}${mod.best.ev.toFixed(1)}%</span>${mod.best.kelly > 0 ? `<span class=\"text-sky-300\">Öneri: ${(state.settings.bankroll * mod.best.kelly / 100).toFixed(0)} TL</span>` : '<span class=\"text-slate-400\">Oynama</span>'}")
R("odds:Number(mod.best.bookOdds.toFixed(2)), status", "odds:mod.best.real ? Number(mod.best.bookOdds.toFixed(2)) : null, status")

# journal money only with real odds
R("s + (j.status==='won'?j.odds-1:-1), 0)", "s + (j.odds ? (j.status==='won'?j.odds-1:-1) : 0), 0)")
R("g[k].net+=w?j.odds-1:-1;", "g[k].net+=j.odds?(w?j.odds-1:-1):0;")
R("Oran ${Number(j.odds).toFixed(2)}", "Oran ${j.odds ? Number(j.odds).toFixed(2) : '—'}")
R('`"${r.match}"`', '`"${String(r.match).replace(/"/g, \'""\')}"`')

# inplay
R('<option value="4">4. Çeyrek</option>\n', '<option value="4">4. Çeyrek</option>\n              <option value="5">Uzatma</option>\n')
R('<div id="ip-output"', '<label class="block text-[10px]">Canlı Üst/Alt oranı (büronuzdan)<input id="ip-odds" type="number" step="0.01" placeholder="örn. 1.85" class="mt-0.5 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-bold" /></label>\n        <div id="ip-output"')
R("const remMin = (4 - period) * qLen + remPerMin;", "const ot = period === 5;\n      const remMin = ot ? Math.min(5, remPerMin) : (4 - period) * qLen + remPerMin;")
R("Math.max(1, totalGameMin - remMin)", "Math.max(1, ot ? totalGameMin + 5 - remMin : totalGameMin - remMin)")
s = s.replace("(0.65 + 0.35 * Math.min(1.25, Math.max(0.75, tempoRatio)))", "(1 + (Math.min(1.25, Math.max(0.75, tempoRatio)) - 1) * 0.7 * Math.min(1, Math.max(0, totalGameMin - remMin) / totalGameMin))")
R("fA >= 4 ? 1.2 : 0", "fA >= 4 ? 1.2 * Math.min(1, remPerMin / qLen) : 0")
R("fH >= 4 ? 1.2 : 0", "fH >= 4 ? 1.2 * Math.min(1, remPerMin / qLen) : 0")
R("(period >= 4 && Math.abs(curDiff) <= 6)", "(period === 4 && remPerMin > 0 && remPerMin <= 3 && Math.abs(curDiff) <= 6)")
R("'Faul bonusu +1.2 '", "'Faul bonusu '")
R("odds: Number(((100 / Math.max(10, recProb)) * 0.95).toFixed(2)) };", "odds: recPick.includes(String(liveTotLine)) ? (Number(document.getElementById('ip-odds').value) || null) : null };")
R("'ip-period','ip-rem-min','ip-live-tot'].forEach", "'ip-period','ip-rem-min','ip-live-tot','ip-odds'].forEach")
R("if (!state.lastInplayPick) return;", "if (!state.lastInplayPick || state.lastInplayPick.pick === 'Bekle / Pas') { showToast('Şu an öneri yok (Pas).'); return; }")
R("addEventListener('change', syncInplayFromMatch);", """addEventListener('change', () => {
      stopAuto();
      ['ip-score-h','ip-score-a','ip-foul-h','ip-foul-a','ip-odds'].forEach(i => document.getElementById(i).value = i === 'ip-odds' ? '' : 0);
      document.getElementById('ip-period').value = '1';
      syncInplayFromMatch();
      document.getElementById('ip-rem-min').value = document.getElementById('ip-rem-min').max;
      updateInplay();
    });""")

# keep manual live line
R("if (prev && state.matches.some(m => m.id === prev)) sel.value = prev;\n      syncInplayFromMatch();", """if (prev && state.matches.some(m => m.id === prev)) sel.value = prev;
      if (sel.value !== lastIp) syncInplayFromMatch(); else updateInplay();""")
R("function syncInplayFromMatch() {", "let lastIp = null;\n    function syncInplayFromMatch() {\n      lastIp = document.getElementById('ip-match-sel').value;")
R("document.getElementById('ip-live-tot').value = ev.totalLine;", "if (lastIp !== `espn-${ev.id}`) document.getElementById('ip-live-tot').value = ev.totalLine;\n      lastIp = `espn-${ev.id}`;")
R("period: Math.min(4, Math.max(1, Number(status.period) || 1)),", "period: Math.min(5, Math.max(1, type.state === 'post' ? 4 : Number(status.period) || 1)),")
R("remMin: Number(((mm || 0) + (ss || 0) / 60).toFixed(1)),", "remMin: type.state === 'pre' ? 12 : type.state === 'post' ? 0 : Number(((mm || 0) + (ss || 0) / 60).toFixed(1)),")
R("Hiçbir kaynaktan canlı veri alınamadı. İnternet bağlantısını kontrol et.", "Canlı veri yok: bugün maç olmayabilir ya da kaynaklara ulaşılamadı.")
R("document.getElementById('btn-espn-live').addEventListener", """function stopAuto() {
      clearInterval(espnTimer); espnTimer = null;
      document.getElementById('ip-auto-refresh').checked = false;
    }
    document.getElementById('btn-espn-live').addEventListener""")

# stats.json must not be overwritten by defaults
R("return { ...m, adjOH: cfg.eff, adjDH: cfg.eff, adjOA: cfg.eff, adjDA: cfg.eff, paceH: cfg.pace, paceA: cfg.pace };", "return { id: `s-${m.homeTeam}-${m.awayTeam}`, adjOH: cfg.eff, adjDH: cfg.eff, adjOA: cfg.eff, adjDA: cfg.eff, paceH: cfg.pace, paceA: cfg.pace, isSynthetic: !(m.adjOH && m.adjOA), ...m };")

# bulk
R("t = (p[0]||'').split(/\\s+[-–vs]+\\s+/i)", "t = (p[0]||'').split(/\\s+(?:-|–|vs\\.?)\\s+/i), num = x => Number(String(x||'').replace(',', '.')) || 0")
R("ml1:Number(p[2])||0, ml2:Number(p[3])||0, totalLine:Number(p[4])||0", "ml1:num(p[2]), ml2:num(p[3]), totalLine:num(p[4])")

# sim coefficient
R("(comp * 1.6)", "(comp * 4)")

# Buton HTML hatası düzeltildi (açılış etiketiyle birlikte değiştirilir)
R('<button type="button" id="btn-fetch-fix"', '<button type="button" id="btn-fetch-odds" class="shrink-0 px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-[11px] font-bold">Oranları Çek (kredi harcar)</button>\n          <button type="button" id="btn-fetch-fix"')

# odds fetch + ESPN NBA takım verileri + isim eşleştirme
R("// ---------- EVENTS ----------", """const normName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    async function fetchEspnNbaStats() {
      const map = {};
      try {
        const res = await fetch('https://site.api.espn.com/apis/v2/sports/basketball/nba/standings');
        if (!res.ok) throw new Error(`ESPN HTTP ${res.status}`);
        const data = await res.json();
        const cfg = getLeagueCfg('NBA');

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
              const scale = 100 / cfg.pace;
              const obj = {
                adjO: Number((pFor * scale).toFixed(1)),
                adjD: Number((pAg * scale).toFixed(1)),
                pace: cfg.pace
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
      } catch (e) {
        console.warn('ESPN NBA takım verileri çekilemedi:', e);
      }
      return map;
    }

    async function fetchOdds() {
      const st = document.getElementById('fix-status'), key = (state.settings.apiKey || '').trim();
      st.classList.remove('hidden');
      if (!key) { st.textContent = 'Önce Ayar sekmesinden API anahtarını kaydet.'; return; }
      st.textContent = 'Oranlar ve ESPN NBA takım verileri çekiliyor...';
      const nbaStats = await fetchEspnNbaStats();
      let n = 0, statsMatched = 0, left = null; const errors = [];
      for (const [sport, league] of [['basketball_nba','NBA'], ['basketball_euroleague','EuroLeague']]) {
        try {
          const res = await fetch(`https://api.the-odds-api.com/v4/sports/${sport}/odds/?apiKey=${encodeURIComponent(key)}&regions=eu&markets=h2h,spreads,totals`);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          left = res.headers.get('x-requests-remaining') ?? left;
          const cfg = getLeagueCfg(league);
          for (const ev of await res.json()) {
            const bk = ev.bookmakers?.[0]; if (!bk) continue;
            const get = (k, name) => bk.markets.find(x => x.key === k)?.outcomes.find(o => o.name === name);
            const h = get('h2h', ev.home_team), a = get('h2h', ev.away_team), sh = get('spreads', ev.home_team), sa = get('spreads', ev.away_team), o = get('totals', 'Over'), u = get('totals', 'Under');
            const id = `ev-${ev.id}`;
            const old = state.matches.find(m => m.id === id || (normName(m.homeTeam) === normName(ev.home_team) && normName(m.awayTeam) === normName(ev.away_team)));
            const m = old || { id, league, homeTeam: ev.home_team, awayTeam: ev.away_team, adjOH: cfg.eff, adjDH: cfg.eff, adjOA: cfg.eff, adjDA: cfg.eff, paceH: cfg.pace, paceA: cfg.pace, isSynthetic: true };
            if (league === 'NBA') {
              const hs = nbaStats[normName(ev.home_team)];
              const as = nbaStats[normName(ev.away_team)];
              if (hs && as) {
                m.adjOH = hs.adjO; m.adjDH = hs.adjD; m.paceH = hs.pace;
                m.adjOA = as.adjO; m.adjDA = as.adjD; m.paceA = as.pace;
                m.isSynthetic = false;
                statsMatched++;
              }
            }
            Object.assign(m, { commenceTime: ev.commence_time, ml1: h?.price, ml2: a?.price, spreadLine: sh?.point, spreadOdds1: sh?.price, spreadOdds2: sa?.price, totalLine: o?.point, overOdds: o?.price, underOdds: u?.price });
            if (!old) state.matches.unshift(m);
            n++;
          }
        } catch (e) { errors.push(`${league}: ${e.message}`); }
      }
      if (n) state.matches = state.matches.filter(m => !m.isDemo);
      renderLive();
      st.textContent = `${n} maç güncellendi (${statsMatched} NBA maçı ESPN verisiyle eşleşti).${left != null ? ` Kalan kredi: ${left}.` : ''} ${errors.join(' • ')}`;
    }
    document.getElementById('btn-fetch-odds').addEventListener('click', fetchOdds);

    // ---------- EVENTS ----------""")

if missing:
    print('Dosya yazılmadı. Bulunamayan parçalar:')
    print('\n'.join(missing))
    sys.exit(1)

open('basketbol-botu-v2.html', 'w', encoding='utf-8').write(s)
print('Hazır: basketbol-botu-v2.html')
