import {engine} from './data.js';
const prefix='rally:pending:';
export function pending() {
  return Object.keys(localStorage).filter(k=>k.startsWith(prefix))
    .map(key=>JSON.parse(localStorage.getItem(key))).filter(r=>r.owner===localStorage.getItem('driver'));
}
export async function record(row) {
  if (row.source==='web') row.engine=engine;
  localStorage.setItem(prefix+row.id,JSON.stringify(row));
  window.dispatchEvent(new Event("rally:queued"));
  return flush();
}
let busy=false;
export async function flush() {
  if(busy)return;
  busy=true;
  try {
    for (const row of pending()) {
      const res=await fetch('/api/results',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(row),signal:AbortSignal.timeout(5000)});
      if(res.ok) {
        const ack=await res.json();
        if(ack.id!==row.id) throw Error('Confirmación incorrecta');
        localStorage.removeItem(prefix+row.id);
        window.dispatchEvent(new Event('rally:sent'));
      } else if(res.status===401||res.status===429||res.status>=500) break;
      else window.dispatchEvent(new CustomEvent('rally:blocked',{detail:res.status}));
    }
  }catch{
    // A closed server or tab leaves the same immutable result ready for retry.
  } finally {busy=false}
}
let delay=15000;
async function retry() {
  await flush();
  delay=pending().length?Math.min(delay*2,300000):15000;
  setTimeout(retry,delay+Math.floor(Math.random()*1500));
}
window.addEventListener('online',flush);
window.addEventListener('pageshow',flush);
setTimeout(retry,15000);
