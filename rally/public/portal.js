import {clock} from './data.js'
const byId=id=>document.getElementById(id)
const item=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text})
const labels={arcade:'Arcade',single:'Single Rally',championship:'Championship',trial:'Time Trial'}
export async function api(path,body){
  const res=await fetch('/api/'+path,{cache:'no-store',signal:AbortSignal.timeout(8500),
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
  if(!res.ok)throw Error(({
    400:'Check your alias and password.',409:'That alias is taken.',401:'Incorrect alias or password.',
    429:'Too many attempts. Try again in a minute.'
  })[res.status]||'Service unavailable. Try again.')
  return res.json()
}

function weekly(){
  function updateWeek(){
    const monday=new Date()
    monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7)
    const sunday=new Date(monday.getTime()+6*86400000)
    byId('dates').textContent=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'short'}).formatRange(monday,sunday)
  }
  const filter=byId('mode'), list=byId('times'), empty=byId('empty')
  let results=[]
  function render(){
    const rows=results.filter(r=>!filter.value||r.mode===filter.value)
    empty.hidden=rows.length>0
    list.replaceChildren()
    for(const r of rows){
      const line=item('li','')
      const driver=item('strong',r.alias)
      const stage=item('span',labels[r.mode]+'  ·  '+(r.mode==='arcade'?'L':'R')+r.level+' / SS'+r.ss+'  ·  C'+r.category)
      const label=item('div','')
      label.append(driver,stage)
      const conditions=r.conditions
      stage.textContent+=' · '+(conditions.direction?'Rev':'Fwd')+' · T'+conditions.tyre
      line.title=stage.textContent+' · '+(conditions.direction?'Reverse':'Forward')+' · Tyres '+conditions.tyre+' · Track '+conditions.track
      line.append(item('b',String(r.place).padStart(2,'0')),label,item('time',clock(r.timeMs)))
      list.append(line)
    }
  }
  async function refresh(){
    if(document.hidden||byId('launch').hidden)return
    try {
      results=await api('week')
      updateWeek()
      byId('empty-title').textContent='No times yet'
      byId('empty-text').textContent='Finish a stage to set a time this week.'
      render()
    }catch{
      byId('empty-title').textContent='Times unavailable'
      byId('empty-text').textContent='Reconnecting…'
      empty.hidden=false
      list.replaceChildren()
    }
  }
  filter.onchange=render
  refresh()
  const timer=setInterval(refresh,30000)
  window.addEventListener('focus',refresh)
  window.addEventListener('rally:boot',()=>{
    clearInterval(timer)
    window.removeEventListener('focus',refresh)
  },{once:true})
}

function countrySelector(out,note){
  const label=item('label','Country')
  const select=item('select','')
  select.id='country'
  select.add(new Option('Choose country','',true,true))
  select.options[0].disabled=true
  label.append(select)
  label.hidden=true
  out.before(label)

  let saved=''
  async function load(){
    select.disabled=true
    try{
      const codes=await api('countries')
      const names=new Intl.DisplayNames(['en'],{type:'region'})
      const options=codes.map(code=>new Option(names.of(code)+' ('+code+')',code))
      options.sort((a,b)=>a.text.localeCompare(b.text,'en'))
      select.append(...options)
      select.value=saved
      select.disabled=false
    }catch{note.textContent='Could not load countries. Refresh to try again.'}
  }
  select.onchange=async()=>{
    select.disabled=out.disabled=true
    note.textContent='Saving country…'
    try{
      const player=await api('me/country',{country:select.value})
      saved=player.country
      window.dispatchEvent(new CustomEvent('rally:profile',{detail:player}))
      note.textContent='Country saved.'
    }catch{
      select.value=saved
      note.textContent='Could not save country. Refresh and try again.'
    }finally{select.disabled=out.disabled=false}
  }
  return player=>{
    label.hidden=!player.registered
    saved=player.country??''
    select.value=saved
    if(player.registered && select.length===1 && !select.disabled)load()
  }
}

export function portal(installed){
  const form=byId('account'), dialog=byId('login'), submit=byId('submit')
  const msg=byId('feedback'), alias=byId('alias'), password=byId('password')
  const login=byId('signin'), register=byId('signup'), out=byId('logout')
  const note=byId('note')
  const showCountry=countrySelector(out,note)
  // Reserve the pre-account installation for its original browser driver.
  const old=localStorage.getItem('driver')
  const legacy='rally:original'
  if(old && !localStorage.getItem(legacy))localStorage.setItem(legacy,old)
  function display(player){
    if(player.id){
      localStorage.setItem('driver',player.id)
      if(!localStorage.getItem(legacy))localStorage.setItem(legacy,player.id)
      installed[0]=localStorage.getItem(legacy)===player.id?'home':'home-'+player.id
    }else localStorage.removeItem('driver')
    byId('pilot').textContent=player.registered?player.alias:''
    login.hidden=register.hidden=!!player.registered
    out.hidden=!player.registered
    showCountry(player)
    window.dispatchEvent(new CustomEvent('rally:identity',{detail:player.id}))
    window.dispatchEvent(new CustomEvent('rally:profile',{detail:player}))
    return player
  }
  let session=api('me').then(display).catch(()=>null)
  weekly()
  byId("close").onclick=()=>dialog.close()
  function open(action){
    const creating=action==='register'
    form.reset()
    form.dataset.action=action
    msg.textContent=''
    submit.textContent=byId('form-title').textContent=creating?'Create account':'Sign in'
    password.autocomplete=creating?'new-password':'current-password'
    dialog.showModal()
    alias.focus()
  }
  register.onclick=()=>open('register')
  login.onclick=()=>open('login')
  out.onclick=async()=>{
    try{
      await api('logout',{})
      display({})
      location.reload()
    }catch{note.textContent='Could not sign out. Please try again.'}
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    if(submit.disabled)return
    submit.disabled=true
    try{
      await session
      const account=await api(form.dataset.action,{alias:alias.value.trim(),password:password.value})
      display(account)
      dialog.close()
      location.reload()
    }catch(e){msg.textContent=e.message}
    finally{submit.disabled=false}
  }
  dialog.onclose=()=>form.reset()
  return async()=>{
    const initial=await session
    const player=await api('me')
    if(initial && initial.id!==player.id)throw Error('Driver changed. Refresh this page to continue.')
    display(player.id?player:await api('guest',{}))
  }
}
