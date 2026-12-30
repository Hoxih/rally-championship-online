// No fetches on the simulation worker. This callback runs on the page.
const ready = import("/outbox.js");
const raceSession = crypto.randomUUID();
let driverAtStart = localStorage.getItem('driver');
// The same browser profile owns the local installation and the pending rows.
window.addEventListener('rally:identity',e=>{driverAtStart=e.detail});
window.rallyLine = text => {
  const m = /^RALLY2 (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+)$/.exec(text)
    || /^RALLY1 (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+)$/.exec(text);
  if (!m) {
    if (text.includes('screen mode 0x')||text.includes('game ended')) window.dispatchEvent(new Event('rally:firstscreen'));
    return console.warn(text);
  }

  const fields=m.slice(1).map(Number);
  const [kind,level,ss,course,car,category,timeMs,direction,tyre,track]=fields.length===8?[2,1,...fields]:fields;
  const mode=['single','championship','arcade','trial'][kind];
  if(!mode)return;
  const row={mode,level,ss,course,car,category,timeMs,direction,tyre,track,
    id:crypto.randomUUID(), owner:driverAtStart, drivenAt:new Date().toISOString(),
    session:raceSession,source:'web',outcome:'finished'};
  window.dispatchEvent(new CustomEvent("rally:arrival",{detail:row}));
  if (!driverAtStart) return;
  ready.then(m=>m.record(row)).catch(e=>console.error('Rally: no se pudo encolar',e));
};
