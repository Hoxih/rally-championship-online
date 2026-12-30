import { clock, engine } from './data.js'

import { showPicture } from './loading.js'
const byId=id=>document.getElementById(id);
const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
const get=async url=>{
  const response=await fetch(url,{signal:AbortSignal.timeout(3500)});
  if(!response.ok)throw Error('Offline');
  return response.json();
};
let player=null;
const hud=byId('stage-times');
const cover=byId('prestart');

async function splash(){
  try{
    const weekly=await get('/api/week');
    const info=byId('weekly');
    if(!weekly.length)return;
    info.append(node('b','WEEKLY TIMES · PROVISIONAL'));
    for (const r of weekly.filter(r=>r.place===1).slice(0,3))info.append(node('span',r.mode.toUpperCase()+' · SS'+r.ss+' · C'+r.category+' · '+r.alias+'   '+clock(r.timeMs)));
  }catch{ /* The local launch is independent of the board. */ }
}
let loadingStarted=0;
window.rallyLoading=(dir)=>{
  loadingStarted=performance.now();
  const original=byId('art');
  if(original && !original.hidden){
    const image=byId('cover');
    image.width=original.width;
    image.height=original.height;
    image.getContext('2d').drawImage(original,0,0);
    image.hidden=false;
  } else showPicture(byId('cover'),dir).catch(()=>{});
  setTimeout(hide,40000);
  cover.hidden=false;
  splash();
};
function hide(){
  setTimeout(()=>{cover.hidden=true},Math.max(0,1800-(performance.now()-loadingStarted)))
}
window.rallyLoaded=hide;
window.addEventListener('rally:boot',e=>window.rallyLoading(e.detail),{once:true});
if(window.installPath)window.rallyLoading(window.installPath);
window.addEventListener('rally:firstscreen',hide,{once:true});
window.addEventListener('error',hide);
window.addEventListener('rally:profile',event=>{player=event.detail});
let timer,visibleId;
async function show(row){
  clearTimeout(timer);
  visibleId=row.id;
  const title=node('header',(row.mode||'arcade').toUpperCase()+'   /   SS'+row.ss);
  title.append(node('b',player?.alias||'LOCAL TIME'));
  const stats=node('div','');
  const label=node('small',row.owner?'Time queued':'Saved in game');
  hud.replaceChildren(title,node('strong',clock(row.timeMs)),stats,label);
  hud.hidden=false;
  timer=setTimeout(()=>{hud.hidden=true},18000);
  const args=new URLSearchParams({course:row.course,mode:row.mode||'arcade',source:'web',category:row.category});
  try {
    const rows=await get('/api/board?'+args);
    if(visibleId!==row.id)return;
    const group=rows.filter(r=>r.engine===engine && r.mode===(row.mode||"arcade") && r.ss===row.ss &&
      ['tyre','direction','track'].every(k=>r.conditions[k]===row[k]));
    const lead=group[0];
    if(lead){
      const gap=row.timeMs-lead.timeMs;
      stats.replaceChildren(node('p',gap>0?'+'+clock(gap)+' behind the leader':gap===0?'Provisional best':'New provisional best'));
      for (const r of group.slice(0,3)){
        const line=node('p',r.place+'.  '+r.alias);
        line.className='pace';line.append(node('b',clock(r.timeMs)));stats.append(line);
      }
      const best=group.find(r=>r.owner===row.owner);
      if(best)stats.append(node('p','Personal best  '+clock(best.timeMs)));
    }else stats.textContent='First time under these conditions';
    label.textContent=(row.owner?'Provisional standings':'Local reference');
  } catch {label.textContent=row.owner?'Offline · time queued':'Local only'}
}
window.addEventListener('rally:arrival',e=>show(e.detail).catch(()=>{}));
window.addEventListener('rally:sent',()=>{if(!hud.hidden)hud.querySelector('small').textContent='Time received · provisional'});
window.addEventListener('rally:blocked',()=>{if(!hud.hidden)hud.querySelector('small').textContent='Check submission · copy stored locally'});
