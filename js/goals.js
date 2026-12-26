// Live goal alerts: the quizmaster page checks the live scores every 30 seconds and tells the TV when a followed team scores.
(function () {
  const TEAMS = [
    { key: 'gills', name: 'Gillingham', short: 'Gills', league: 'eng.4', match: /gillingham/i },
    { key: 'spurs', name: 'Tottenham Hotspur', short: 'Spurs', league: 'eng.1', match: /tottenham/i }
  ];
  const URL = (lg) => `https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard`;
  let timer = null, last = {}, first = true, cbs = null;
  const live = {};

  async function poll(onGoal, onStatus) {
    const leagues = [...new Set(TEAMS.map((t) => t.league))];
    let ok = 0;
    await Promise.all(leagues.map(async (lg) => {
      try {
        const r = await fetch(URL(lg), { cache: 'no-store' });
        if (!r.ok) throw new Error(r.status);
        const data = await r.json(); ok++;
        for (const t of TEAMS.filter((x) => x.league === lg)) {
          const ev = (data.events || []).find((e) => (e.competitions[0].competitors || []).some((c) => t.match.test(c.team.displayName)));
          if (!ev) { live[t.key] = null; continue; }
          const comp = ev.competitions[0];
          const us = comp.competitors.find((c) => t.match.test(c.team.displayName));
          const them = comp.competitors.find((c) => c !== us);
          const home = comp.competitors.find((c) => c.homeAway === 'home'), away = comp.competitors.find((c) => c.homeAway === 'away');
          const ours = +us.score || 0;
          const st = ev.status && ev.status.type ? ev.status.type : {};
          live[t.key] = { team: t, us: us.team.shortDisplayName || us.team.displayName, them: them.team.shortDisplayName || them.team.displayName, line: `${home.team.shortDisplayName} ${home.score}–${away.score} ${away.team.shortDisplayName}`, state: st.state, clock: st.shortDetail || '', ours };
          const prev = last[t.key];
          if (!first && prev != null && ours > prev) {
            const plays = (comp.details || []).filter((d) => d.scoringPlay && d.team && String(d.team.id) === String(us.team.id || us.id));
            const p = plays[plays.length - 1];
            const scorer = p && p.athletesInvolved && p.athletesInvolved[0] ? p.athletesInvolved[0].displayName : '';
            const min = p && p.clock ? p.clock.displayValue : '';
            onGoal({ id: `${ev.id}:${ours}`, team: t.name, short: t.short, line: live[t.key].line, scorer, min });
          }
          last[t.key] = ours;
        }
      } catch (e) { /* try again next time */ }
    }));
    first = false;
    onStatus(ok ? Object.values(live).filter(Boolean) : null);
  }

  function start(onGoal, onStatus) {
    if (timer) return;
    first = true; last = {}; cbs = [onGoal, onStatus];
    poll(onGoal, onStatus);
    timer = setInterval(() => poll(onGoal, onStatus), 30000);
  }
  function stop() { clearInterval(timer); timer = null; }
  window.GOALS = { start, stop, TEAMS, running: () => !!timer, now: () => cbs && poll(cbs[0], cbs[1]) };
})();
