const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const app=$('#app'),dialog=$('#dialog')
const onlineURL='https://fontenelee.github.io/aquabrasil/'
const pages=location.origin==='https://fontenelee.github.io'
const backend=pages?'https://aqua-brasil.gradskycompany.chatgpt.site':''
const homeURL=pages?'/aquabrasil/':'/'
const fileTickets=new Map()
const privateURL=path=>pages?backend+path+'?ticket='+(fileTickets.get(path)||''):path
// A credencial privada fica no IndexedDB deste navegador. O acesso de rede é temporário.
let pageToken='',resuming=null,accessVersion=0,leaving=false
const toHex=buffer=>Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join('')
const deviceDB='aqua-brasil-login'
function deviceStore(op,value){
 return new Promise((resolve,reject)=>{
  const open=indexedDB.open(deviceDB,1)
  open.onupgradeneeded=()=>open.result.createObjectStore('keys')
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const db=open.result
   try{
    const tx=db.transaction('keys',op==='read'?'readonly':'readwrite')
    const store=tx.objectStore('keys')
    const request=op==='save'?store.put(value,'current'):op==='delete'?store.delete('current'):store.get('current')
    tx.oncomplete=()=>{db.close();resolve(request.result)}
    tx.onabort=()=>{db.close();reject(tx.error)}
   }catch(err){db.close();reject(err)}
  }
 })
}
function sessionHeaders(){
 return pages&&pageToken?{'X-Aqua-Session':pageToken}:{}
}
function notifyTabs(){
 try{localStorage.setItem('aquabrasil.authChanged',String(Date.now())+Math.random())}catch{}
}
async function rememberDevice(user){
 try{
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify'])
  const publicKey=toHex(await crypto.subtle.exportKey('raw',pair.publicKey))
  await deviceStore('save',{uid:user.id,privateKey:pair.privateKey,publicKey})
  await requestAPI('remember',{publicKey})
 }catch{
  await deviceStore('delete').catch(()=>{})
  toast('O acesso atual funciona, mas não foi possível salvar o login neste dispositivo.')
 }
}
async function restoreDevice(saved){
 if(resuming)return resuming
 resuming=(async()=>{
  const device=saved||await deviceStore('read').catch(()=>null)
  if(!device)return null
  if(me?.user&&me.user.id!==device.uid){location.replace(homeURL);return null}
  const {publicKey,privateKey}=device
  const {nonce,revoked}=await requestAPI('challenge',{publicKey})
  if(revoked){
   if((await deviceStore('read'))?.publicKey===publicKey)await deviceStore('delete')
   return null
  }
  const payload=new TextEncoder().encode('Aqua-Brasil/session/v1/'+nonce)
  const signature=toHex(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,payload))
  const data=await requestAPI('resume',{publicKey,nonce,signature})
  if(!data.user)return null
  return data
 })().finally(()=>{resuming=null})
 return resuming
}
async function openAccount(){
 const saved=await deviceStore('read').catch(()=>null)
 if(pages){
  // Migra as abas que ainda têm um login válido da versão anterior.
  try{
   if(!saved)pageToken=sessionStorage.getItem('aquabrasil.session')||''
   sessionStorage.removeItem('aquabrasil.session')
  }catch{}
  if(saved)return (await restoreDevice(saved))||{user:null}
  if(!pageToken)return {user:null}
 }
 const account=await requestAPI('me',{})
 if(account.user){
  if(!saved||saved.uid!==account.user.id)await rememberDevice(account.user)
  return account
 }
 return saved?(await restoreDevice())||account:account
}
async function signIn(method,values){
 const account=await requestAPI(method,values)
 await rememberDevice(account.user)
 notifyTabs()
 return account
}
async function signOut(){
 const admin=online&&!pages&&me?.admin
 leaving=true
 try{
  if(resuming)await resuming
  await api('logout')
 }catch(error){
  if(error.status!==401){leaving=false;throw Error('Não foi possível sair. Verifique a conexão e toque em Sair novamente.')}
 }
 clearInterval(timer)
 accessVersion++
 pageToken='';me=null;fileTickets.clear()
 dialog.close()
 app.replaceChildren()
 await deviceStore('delete').catch(()=>{})
 notifyTabs()
 location.replace(admin?'/signout-with-chatgpt?return_to=%2F':homeURL)
}

// Compartilha leituras em andamento somente na sessão atual. O feed continua ao vivo.
let library,studyFlight,studyUntil=0,studyGeneration=0
function invalidateStudy(){
 studyGeneration++
 studyFlight=null
 studyUntil=0
}
async function prepareStudy(){
 if(courses&&Date.now()<studyUntil)return
 if(studyFlight)return studyFlight
 const generation=studyGeneration
 studyFlight=(async()=>{
  const [data,base]=await Promise.all([
   api('catalog',{withLibrary:pages&&!library}),
   library||(!pages?import('/library.mjs'):null)
  ])
  const lib=base||data.library||await api('library')
  if(generation!==studyGeneration)return
  library=lib
  sources=lib.sources
  overrideStudy(lib,data)
  studyUntil=Date.now()+60000
 })().finally(()=>{if(generation===studyGeneration)studyFlight=null})
 return studyFlight
}

const online=location.protocol==='https:'
const paths={
 download:'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
 share:'M9 11L16 6M9 13L16 18M3 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M15 5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M15 19a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
 clip:'M3 4H21V20H3ZM3 9H21M6 4L9 9M12 4L15 9M10 12L15 14.5L10 17Z',
 menu:'M3 5h18M3 12h14M3 19h18',x:'M5 5l14 14M19 5L5 19',
 home:'M3 11L12 3L21 11V21H15V14H9V21H3Z',
 arrow:'M4 12h16m-6-6 6 6-6 6',back:'M20 12H4m6-6-6 6 6 6',
 heart:'M12 21C9 18 2 14 2 8.5A5.5 5.5 0 0 1 12 5.5A5.5 5.5 0 0 1 22 8.5C22 14 15 18 12 21Z',
 book:'M12 6Q8 3 2 4.5V19Q8 17.5 12 20Q16 17.5 22 19V4.5Q16 3 12 6V20',
 chat:'M4 18A10 9 0 1 1 10 21L3 22Z M7 10H17M7 14H13',
 users:'M15 8A4 4 0 1 1 7 8A4 4 0 1 1 15 8M3 21v-2q0-5 8-5t8 5v2M18 4q6 4 0 8M20 15q3 2 2 6',
 trophy:'M6 3H18V8Q18 15 12 15T6 8ZM6 5H2Q2 11 7 11M18 5H22Q22 11 17 11M12 15V20M7 21H17',
 fish:'M2 12Q10 1 17 10L22 6V18L17 14Q10 23 2 12ZM7 11h.3M12 7Q15 12 12 17',
 drop:'M12 2C9 7 5 10 5 15A7 7 0 1 0 19 15C19 10 15 7 12 2ZM9 15q0 3 3 3',
 person:'M16 8A4 4 0 1 1 8 8A4 4 0 1 1 16 8M4 21Q4 14 12 14T20 21',
 send:'M2 11L22 2 14 22 10 14ZM10 14L22 2',check:'M4 12l5 5 11-11',plus:'M5 12h14M12 5v14',
 photo:'M3 6H7L9 3H15L17 6H21V20H3ZM16 13A4 4 0 1 0 8 13A4 4 0 1 0 16 13',
 quit:'M11 3H4V21H11M9 12H22M17 7L22 12 17 17',trash:'M3 6H21M6 6L7 21H17L18 6M10 10V17M14 10V17M9 6V3H15V6',
 search:'M18 10A7 7 0 1 1 4 10A7 7 0 1 1 18 10M16 16L22 22',swap:'M3 8H21L16 3M21 16H3L8 21',gear:'M3 6H9M13 6H21M3 18H14M18 18H21M13 6A2 2 0 1 1 9 6A2 2 0 1 1 13 6M18 18A2 2 0 1 1 14 18A2 2 0 1 1 18 18',
 edit:'M4 15L16 3L21 8L9 20L3 21ZM14 5L19 10',lock:'M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10',eye:'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
 tank:'M2 4H22V20H2ZM2 9Q7 7 12 9T22 9M8 20Q8 14 5 14M8 20Q8 12 11 12'}
const ic=(k)=>k?'<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>':''
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;")
const btn=(a,label,i='',cls='ghost',attr='')=>`<button type="button" data-act="${esc(a)}" class="${cls}" ${attr}>${ic(i)}${label}</button>`
const icon=(a,label,i,cls='')=>btn(a,'',i,'round '+cls,`aria-label="${label}" title="${label}"`)
const link=(route,label,i='',cls='link')=>`<a class="${cls}" href="#${route}">${ic(i)}${label}</a>`
const options=(list,sel)=>list.map(x=>`<option ${x===sel?'selected':''}>${esc(x)}</option>`).join('')
const stamp=n=>new Date(n).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})
const pattern='<svg class="pattern" viewBox="0 0 154 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M0 10H22L30 4L38 10L30 16L22 10M38 10H48L57 2L66 10L57 18L48 10M66 10L77 1L88 10L77 19ZM88 10L97 2L106 10L97 18ZM106 10H116L124 4L132 10L124 16L116 10M132 10H154"/><path fill="currentColor" d="M73 10L77 7L81 10L77 13Z"/></svg>'
const defaultMark='<img class="mark" width="1000" height="206" src="./marca.svg?v=230" alt="Aqua-Brasil">',defaultMascot='<img class="mascot" width="144" height="144" decoding="async" src="./oscar-144.webp?v=230" alt="">'
const defaultLoginMascot='<img class="mascot" width="512" height="512" fetchpriority="high" src="./oscar-512.webp?v=230" srcset="./oscar-144.webp?v=230 144w, ./oscar-320.webp?v=230 320w, ./oscar-512.webp?v=230 512w, ./oscar-768.webp?v=230 768w" sizes="(max-width:800px) 106px, 240px" alt="">'
const levels=['Iniciante','Intermediário','Avançado','Profissional']
const topics=['Geral','Água doce','Marinho','Plantados','Jumbo'],sections=[
 ['inicio','Início','home'],['concursos','Concursos','trophy'],['comunidade','Comunidade','users'],['cursos','Cursos','book'],['especies','Espécies','fish'],['comparar','Compatibilidade','swap'],['chat','Conversas','chat'],['aquarios','Meus aquários','tank'],['salvos','Salvos','heart'],['perfil','Meu perfil','person']]
let me,fish,courses,sources,page,part,sub,renderId=0,timer,noticeTimer,contacts=[],postList=[],competition,monthly,signup=false,thread,historyRows=[],roomRequest=0
// Os elementos oficiais ficam separados do feed, dos perfis e das conversas.
let theme={},studyEdits={},courseOriginals=[],mark=defaultMark,mascot=defaultMascot,loginMascot=defaultLoginMascot
const defaults={
 entry:{tagline:'Do primeiro aquário ao manejo avançado.',title:'Boas-vindas!',intro:'Entre na sua comunidade de aquaristas.',register:'Crie sua conta',subtitle:'Escolha como aparecer na comunidade.',login:'Entrar',create:'Criar conta'},
 home:{title:'Oscar',latin:'Astronotus ocellatus',facts:'Água doce · Amazônia · Territorialista',cta:'Conhecer espécie'},
 contest:{title:'Aquário do mês',invite:'Mostre sua montagem e vote na sua favorita.',cta:'Ver concurso',open:'Envie uma foto autoral do seu aquário.',closed:'Votação encerrada.'},
 community:{title:'Comunidade',invite:'Ver publicações',headline:'Como é o seu aquário?',body:'Conte o que você cria, o volume da montagem e o que gostaria de aprender com a comunidade.',post:'Criar publicação',stories:'Fotos e vídeos de 24 horas de quem você segue.',search:'Buscar aquaristas por nome ou @usuário'},
 menu:Object.fromEntries(sections.map(([id,label])=>[id,label])),
 palette:{mint:'#92f3e3',ink:'#03282d',paper:'#f6fffe',glass:'#092f38',dim:'#c2d9d9',button:'#81e7d6',buttonText:'#002d34'}
}
const copy=(slot,key)=>esc(theme[slot]?.[key]||defaults[slot][key])
const illustration=(slot,item=theme[slot]||studyEdits[slot])=>{
 const k=item?.image?.key
 if(!/^[a-f0-9-]{36}$/.test(k))return ''
 return ['mascot','logo','background'].includes(slot)?backend+'/brand/'+k:privateURL('/media/'+k)
}
function customArt(slot){
 const url=illustration(slot)
 return url?' style="background-image:url('+esc(url)+');background-size:cover;background-position:center"':''
}
function applyTheme(config={}){
 theme=config
 const root=document.documentElement
 const palette=theme.palette||{}
 for(const name of Object.keys(defaults.palette)){
  const value=palette[name]
  if(/^#[a-f0-9]{6}$/i.test(value))root.style.setProperty('--'+name,value+(name==='glass'?'d9':''))
  else root.style.removeProperty('--'+name)
 }
 root.toggleAttribute('data-tinted',!!palette.glass)
 for(const [slot,name] of [['background','agua'],['home','feature'],['contest','competition']]){
  const src=illustration(slot)
  if(src)root.style.setProperty('--'+name,'url("'+src+'")')
  else root.style.removeProperty('--'+name)
 }
 const logo=illustration('logo'),oscar=illustration('mascot')
 mark=logo?'<img class="mark" width="1000" height="206" alt="Aqua-Brasil" src="'+esc(logo)+'">':defaultMark
 mascot=oscar?'<img class="mascot" width="144" height="144" alt="" src="'+esc(oscar)+'">':defaultMascot
 loginMascot=oscar?mascot:defaultLoginMascot
}
function showBrand(img){
 if(!img.matches?.('img.mascot,img.mark,img.sampleLogo,img.sampleIcon'))return
 img.classList.add('ready')
}
document.addEventListener('load',e=>showBrand(e.target),true)
document.addEventListener('error',e=>{
 const img=e.target
 if(img.matches?.('img.mascot,img.mark,img.sampleLogo,img.sampleIcon')&&img.src.includes('/brand/')){
  img.src=img.matches('.mark,.sampleLogo')?'./marca.svg?v=230':'./oscar-512.webp?v=230'
 }
},true)
async function refreshEntry(){
 const publicTheme=await requestAPI('appearance')
 if(me?.user||!$('.auth')||JSON.stringify(publicTheme)===JSON.stringify(theme))return
 applyTheme(publicTheme)
 const identity=$('.identity')
 if(identity)identity.innerHTML=loginMascot+mark+'<p>'+copy('entry','tagline')+'</p>'+pattern
 $('.authbox h1').textContent=theme.entry?.[signup?'register':'title']||defaults.entry[signup?'register':'title']
 $('.authbox p').textContent=theme.entry?.[signup?'subtitle':'intro']||defaults.entry[signup?'subtitle':'intro']
 $('#account .primary').innerHTML=copy('entry',signup?'create':'login')+ic('arrow')
 $('.switch button').textContent=theme.entry?.[signup?'login':'create']||defaults.entry[signup?'login':'create']
}
function overrideStudy(lib,extra){
 studyEdits=extra.edits||{}
 const safe=slot=>Object.fromEntries(Object.entries(studyEdits[slot]||{}).filter(([k])=>k!=='image').map(([k,v])=>[k,esc(v)]))
 fish=lib.fish.map(f=>({...f,...safe('fish.'+f.id)}))
 courseOriginals=extra.courses
 courses=mergeCatalog(lib.courses,extra)
 for(const c of courses){
  Object.assign(c,safe('course.'+c.id))
  c.lessons.forEach((l,i)=>{
   if(l.custom)return
   const raw=studyEdits['lesson.'+c.id+'-'+i]
   if(!raw)return
   const correct=l.options.indexOf(l.correct)
   const options=l.options.map((o,j)=>raw['a'+j]?esc(raw['a'+j]):o)
   Object.assign(l,safe('lesson.'+c.id+'-'+i),{options,correct:options[correct],body:raw.body||l.body})
  })
 }
}
async function visualEditor(start){
 if(!me?.admin)return
 const [module]=await Promise.all([import('./editor.js?v=231'),prepareStudy()])
 if(!me?.admin)return
 module.openEditor({start,defaults,theme,library,courses,courseOriginals,studyEdits,modal,dialog,esc,ic,illustration,processPhoto,
  async publish(slot,values,file,existing,progress){
   const key=file?await uploadBlob(file,progress):existing
   try{await api('visual',{slot,values,assets:key?[key]:[]})}
   catch(e){if(file)api('discard',{keys:[key]}).catch(()=>{});throw e}
   me=await api('me')
   invalidateStudy()
   await render(true)
   toast('Alteração publicada. Os aquaristas verão a atualização ao reabrir o app.')
  },
  lesson:(id,index)=>studioForm(index==='new'?(id?'append':'new'):courses.find(c=>c.id===id)?.lessons[index]?.custom?'update':'material',id,index)
 })
}

const pref=(k,v)=>me.prefs.find(p=>p.kind===k&&p.key===v)
const profileLabel=u=>`${photoFor(u)}<span class="userlabel">${esc(u.name)}<small>@${esc(u.handle)}</small></span>`
const author=u=>btn('usuario:'+(u.uid||u.id),profileLabel(u),'','author')
const source=keys=>'<div class="sources">Referências '+[...new Set(keys)].map(k=>`<a href="${sources[k][1]}" target="_blank" rel="noopener noreferrer">${sources[k][0]}</a>`).join('')+'</div>'
function toast(msg){
 const el=$('#notice');clearTimeout(noticeTimer);el.hidden=false;el.textContent=msg
 if(dialog.open)dialog.append(el);else document.body.append(el)
 noticeTimer=setTimeout(()=>el.hidden=true,3800)
}
function modal(html,cls=''){
 clearTimeout(viewerTimer)
 for(const video of dialog.querySelectorAll('video'))video.pause()
 $('#notice')&&document.body.append($('#notice'));$('#notice').hidden=true
 dialog.className=cls;dialog.innerHTML=icon('close','Fechar','x','dismiss')+html
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
dialog.onclose=()=>{
 if(dialog.open)return
 clearTimeout(viewerTimer);viewer=null
 for(const video of dialog.querySelectorAll('video'))video.pause()
 for(const k of ['social','avatar','aula'])release(k)
 if(dialog.contains($('#notice'))){document.body.append($('#notice'));$('#notice').hidden=true}
 dialog.innerHTML=''
}
dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}}
// Em Pages a mesma URL reaproveita a autorização CORS entre consultas.
const reads=new Set(['challenge','resume','catalog','feed','messages','unread','people','viewProfile','connections','library','tanks','contest','me'])
async function requestAPI(path,data={}){
 if(pages&&reads.has(path)){data={...data,op:path};path='query'}
 const res=await fetch(backend+'/api/'+path,{credentials:pages?'omit':'same-origin',method:'POST',headers:{...sessionHeaders(),'Content-Type':'application/json'},body:JSON.stringify(data)})
 let obj=await res.json()
 if(pages){
  const key=res.headers.get('X-Aqua-Session')
  if(key&&res.ok){pageToken=key;accessVersion++}
  if(res.ok){
   for(const [path,ticket] of Object.entries(obj.tickets||{}))fileTickets.set(path,ticket)
   obj=obj.data
  }
 }
 if(!res.ok)throw Object.assign(new Error(obj.error),{status:res.status})
 return obj
}
async function api(path,data={}){
 const version=accessVersion
 try{return await requestAPI(path,data)}
 catch(error){
  if(error.status!==401||leaving&&path!=='logout')throw error
  const account=version===accessVersion?await restoreDevice():me
  if(account?.user)return requestAPI(path,data)
  if(!leaving){
   pageToken='';me=null;fileTickets.clear();invalidateStudy();courses=null;library=null;contacts=[];unread=0;badgeAt=0
   dialog.close();signup=false;applyTheme();login();refreshEntry().catch(()=>{})
  }
  throw error
 }
}
function login(){
 clearInterval(timer);renderId++;document.title='Aqua-Brasil · '+(signup?'Cadastro':'Entrar')
 app.innerHTML=`<main class="auth"><div class="identity">${loginMascot}${mark}<p>${copy('entry','tagline')}</p>${pattern}</div>
 <section class="pane authbox"><h1>${copy('entry',signup?'register':'title')}</h1><p>${copy('entry',signup?'subtitle':'intro')}</p>
 <form id="account">${signup?'<label>Nome de exibição<input required name="name" maxlength="40" minlength="2" placeholder="Seu nome" autocomplete="name"></label>':''}
 <label>Usuário<input required name="handle" placeholder="seu_usuario" autocomplete="username" autocapitalize="none" pattern="[A-Za-z0-9_]{3,24}" title="Use 3 a 24 letras sem acentos, números ou sublinhados"></label>
 <label>Senha<span class="password"><input required name="password" type="password" minlength="8" maxlength="128" placeholder="${signup?'Pelo menos 8 caracteres':'Sua senha'}" autocomplete="${signup?'new-password':'current-password'}">${icon('show','Mostrar ou ocultar senha','eye')}</span></label>
 ${signup?'<label>Experiência<select name="level">'+options(levels)+'</select></label>':''}
 <button class="primary">${copy('entry',signup?'create':'login')}${ic('arrow')}</button></form>
 <div class="switch">${signup?'Já tem conta?':'Primeira vez aqui?'} ${btn('signup',copy('entry',signup?'login':'create'),'','link')}</div>
 <div class="authlinks">
 ${!signup&&!navigator.userAgent.includes('AquaBrasilAndroid/')?'<a class="downloadApk" href="https://github.com/Fontenelee/aquabrasil/releases/latest/download/Aqua-Brasil-Android.apk">'+ic('download')+'Baixar para Android</a>':''}
 ${online&&!signup?'<a class="ownerlink" href="https://aqua-brasil.gradskycompany.chatgpt.site/signin-with-chatgpt?return_to=%2F%3Fgestao%3D1" target="_top">Acesso do administrador</a>':''}</div></section></main>`
}
const heading=(title,extra='')=>`<div class="heading"><h1>${title}</h1>${extra}</div>`
const empty=(title,txt,action='')=>`<section class="pane empty"><h2>${title}</h2><p>${txt}</p>${action}</section>`
const tabs=()=>sections.map(([r,l,i])=>link(r,copy('menu',r),i,'tab '+(r===page?'on':''))).join('')
function menu(){modal(`<div class="row">${mascot}${mark}</div><nav>${me.admin?btn('visual','Editor visual','gear','tab adminLink'):''}${tabs()}</nav>${btn('share','Compartilhar app','share','tab')}${btn('logout','Sair da conta','quit','tab')}`,'drawer')}
function shell(){
 document.title='Aqua-Brasil · '+(sections.find(a=>a[0]===page)?.[1]||'Início')
 app.innerHTML=`<header><div class="top">${icon('menu','Abrir menu','menu','glass')}${link('inicio',mascot+mark,'','brand')}
 <nav>${sections.filter(s=>['cursos','especies','comunidade','concursos'].includes(s[0])).map(([r,l,i])=>link(r,copy('menu',r),i,page===r?'on':'')).join('')}</nav>
 <div class="row actions">${link('chat',ic('chat')+'<b class="unread" hidden></b><span class="sr">Conversas</span>','','round glass')}${link('perfil',photoFor(me.user)+'<span class="sr">Meu perfil</span>','','profile')}</div></div></header>
 <main id="view" aria-live="polite"></main>`
}
function adaptEffects(){
 const link=navigator.connection
 const lite=!!link?.saveData||['slow-2g','2g'].includes(link?.effectiveType)||navigator.deviceMemory<=4||navigator.hardwareConcurrency<=4||matchMedia('(prefers-reduced-motion: reduce)').matches
 document.documentElement.dataset.performance=lite?'leve':'normal'
}
adaptEffects()
navigator.connection?.addEventListener?.('change',adaptEffects)
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',adaptEffects)
function prefStyle(){
 const reduced=matchMedia('(prefers-reduced-transparency:reduce),(prefers-contrast:more)').matches
 let pref
 try{pref=localStorage.material}catch{}
 document.documentElement.dataset.material=pref||(reduced?'Sólido':'Cristal')
}
prefStyle()
function monthLabel(s){return new Date(s+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}
const favButton=f=>icon('fav:'+f.id,pref('fav',f.id)?'Remover dos salvos':'Salvar espécie','heart','glass fav '+(pref('fav',f.id)?'liked':''))
function learnCard(){
 const ongoing=courses.find(c=>c.lessons.some((_,i)=>pref('done',c.id+'-'+i))&&c.lessons.some((_,i)=>!pref('done',c.id+'-'+i)))||courses[0]
 return `<h3>${ic('book')} Cursos</h3><h2>${ongoing.title}</h2><p>${ongoing.lessons.length} aulas · ${ongoing.level}</p>${link('cursos/'+ongoing.id,'Abrir curso'+ic('arrow'),'','ghost')}`
}
function home(){
 return `<section class="hero"><div class="hero-image"></div>${favButton({id:'oscar'})}
 <div class="heroText"><h1>${copy('home','title')}</h1><p><i>${copy('home','latin')}</i></p>
 <div class="row facts">${ic('drop')}${copy('home','facts')}</div>
 ${link('especies/oscar',copy('home','cta')+ic('arrow'),'','primary')}</div></section>
 <div class="heading"><h2>${copy('menu','concursos')}</h2>${link('concursos',copy('contest','cta')+ic('arrow'))}</div>
 <a href="#concursos" class="banner mata"><div><span class="row">${ic('trophy')} ${monthLabel(me.month)}</span><h2>${copy('contest','title')}</h2><p>${copy('contest','invite')}</p></div><span class="round glass">${ic('arrow')}</span></a>
 <div class="heading"><h2>${copy('community','title')}</h2>${link('comunidade',copy('community','invite')+ic('arrow'))}</div>
 <div class="pair"><div id="latest"></div><section class="pane learn" id="continue">${courses?learnCard():link("cursos","Abrir cursos","book","link")}</section></div>`
}
function welcome(){return `<div class="pane"><div class="row">${mascot}<b>Aqua-Brasil</b></div><h3>${copy('community','headline')}</h3><p>${copy('community','body')}</p>${btn('newpost',copy('community','post'),'plus','ghost')}</div>`}
function art(n){
 const style=customArt('fish.'+fish[n].id)
 if(style)return '<div class="portrait"'+style+'></div>'
 if(!n)return '<div class="portrait oscar"></div>'
 return `<div class="portrait gridPic" style="--x:${(n-1)%3*50}%;--y:${[0,46.8,100][Math.floor((n-1)/3)]}%"></div>`
}
function gallery(list){
 return list.map(f=>`<article class="pane species">${link('especies/'+f.id,art(f.i)+'<div class="caption"><h3>'+f.name+'</h3><i>'+f.latin+'</i><p>'+f.mood+' · '+f.water+'</p></div>','','tile')}${favButton(f)}</article>`).join('')||empty('Nenhuma espécie','Tente outro filtro ou salve uma espécie pelo coração.',link('especies','Ver espécies'))
}
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replaceAll('₂','2')
function filterFish(){
 const term=normalize($('#search').value),water=$('#water').value
 $('#grid').innerHTML=gallery(fish.filter(f=>(water==='Todas as águas'||f.water===water)&&normalize([f.name,f.latin,f.mood,f.mix,f.space,f.about,f.water,f.id==='neon'||f.id==='guppy'?'dócil':''].join(' ')).includes(term)))
}
function guide(f){
 if(!f)return heading(copy('menu','especies'),link('comparar','Comparar','swap','ghost'))+`<div class="row filters"><input id="search" type="search" placeholder="Buscar por espécie ou comportamento" aria-label="Buscar espécie"><select id="water" aria-label="Tipo de água">${options(['Todas as águas','Doce','Salgada'])}</select></div><div class="grid" id="grid">${gallery(fish)}</div><p class="small">Imagens ilustrativas geradas para o Aqua-Brasil.</p>`
 return `${link('especies',copy('menu','especies'),'back','crumb')}<div class="pane detail"><aside class="species">${art(f.i)}${favButton(f)}<small>Imagem ilustrativa</small></aside><article>
 <h1>${f.name}</h1><i>${f.latin}</i><p>${f.mood} · Água ${f.water.toLowerCase()}</p>
 <div class="stats"><strong>pH ${f.ph}</strong><strong>${f.temp} °C</strong></div>
 <small>${f.extra?"Faixas de referência para a espécie.":"Faixas gerais do grupo na OATA."} Confirme as necessidades da espécie e a água de origem antes da compra.</small>
 <p>${f.about}</p><h3>Espaço e quantidade</h3><p>${f.space}</p><h3>Convivência</h3><p>${f.mix}</p>
 ${link('comparar/'+f.id,'Comparar espécies','swap','primary')} ${link("cursos/especies/"+f.i,"Estudar este peixe","book","ghost")}${source([f.source,...(f.extra||[])])}</article></div>`
}
function compare(){
 const a=fish[$('#one').value],b=fish[$('#two').value],pair=[a.id,b.id]
 const has=(...arr)=>arr.some(k=>pair.includes(k))
 let note='Não há dados suficientes para aprovar a mistura. Verifique exigências específicas de temperatura, dureza, salinidade, dieta, porte, número de indivíduos e área útil.',flag='Avalie antes de juntar'
 if(a.water!==b.water){note='Uma espécie é de água doce e a outra é marinha. Precisam de sistemas separados.';flag='Não misture'}
 else if(a===b){
  if(a.id==='betta'){flag='Separe os machos';note='Dois machos de betta podem lutar até sofrer ferimentos graves. Aumentar o volume não elimina esse risco.'}
  else if(['neon','disco','guppy','barbo'].includes(a.id)){flag='Planeje o grupo';note=a.space}
  else{flag='Atenção ao território';note='Acrescentar outro indivíduo pode exigir uma base maior e abrigos independentes. Não dobre a população por uma simples conta de litros. '+a.mix}
 }else if(has('oscar')||has('bandeira')&&has('neon','guppy')){
  flag='Evite a combinação';note=has('neon','betta','guppy','barbo')?'Há risco de predação ou lesões pela diferença de porte. Compare o tamanho adulto e a abertura da boca.':'Ciclídeos grandes podem competir por território ou comida. O Oscar pode intimidar o companheiro. Prefira sistemas separados.'
 }else if(has('barbo')&&has('betta','bandeira','guppy','disco')){
  flag='Evite a combinação';note='O barbo-sumatra pode perseguir o outro peixe e morder suas nadadeiras. Um cardume maior não é garantia de segurança.'
 }else if(has('disco'))note='O disco requer água mais quente, alimentação acompanhada e rotina estável. Priorize um grupo dedicado e confira a faixa específica de todas as espécies.'
 else if(has('betta'))note='O temperamento do betta varia. Prefira um aquário dedicado, especialmente com outros peixes coloridos ou de cauda longa.'
 else if(a.water==='Salgada')note='O casal de palhaços pode defender o abrigo. Garanta espaço adicional, tocas para o góbio e avaliação de compatibilidade com cada coral.'
 $('#result').innerHTML=`<section class="pane"><h2>${flag}</h2><p>${note}</p><small>Triagem educativa. Uma faixa de pH em comum não garante convivência.</small></section><div class="pair">${[a,b].map(f=>'<section class="pane"><h3>'+link('especies/'+f.id,f.name)+'</h3><p>'+f.space+'</p><p>'+f.mix+'</p>'+source([f.source,...(f.extra||[])])+'</section>').join('')}</div>`
}
function comparator(){return heading(copy('menu','comparar'))+'<p>Compare dois peixes ou selecione a mesma espécie para avaliar o grupo.</p><div class="pair">'+['one','two'].map((k,i)=>'<label>Peixe '+(i+1)+'<select id="'+k+'">'+fish.map(f=>'<option value="'+f.i+'" '+(f.id===(i?(part==='neon'?'oscar':'neon'):part||'oscar')?'selected':'')+'>'+f.name+'</option>').join('')+'</select></label>').join('')+'</div><div id="result"></div>'}
function courseTiles(search=''){
 return courses.map(c=>{
 const done=c.lessons.filter((_,i)=>pref('done',c.id+'-'+i)).length
 if(search&&!normalize(c.title+c.tag).includes(search)){
  return c.lessons.map((l,i)=>normalize(l.title+l.body+l.q).includes(search)?link('cursos/'+c.id+'/'+i,'<span><small>'+c.title+'</small>'+l.title+'</span>'+ic('arrow'),'','line pane'):'').join('')
 }
 return link('cursos/'+c.id,`<div class="courseArt ${c.art}"${customArt('course.'+c.id)}></div><div class="caption"><small>${c.level} · ${c.lessons.length} aulas</small><h3>${c.title}</h3><progress value="${done}" max="${c.lessons.length}"></progress><span>${done} de ${c.lessons.length} concluídas</span></div>`,'','course pane')
 }).join('')||'<p>Nenhuma aula encontrada. Tente “CO2”, “pH” ou “corais”.</p>'
}
function academy(){
 const c=courses.find(c=>c.id===part)
 if(!c)return heading(copy('menu','cursos'),me.admin?btn('studio:new','Criar curso','plus','primary'):link('especies','Guia de peixes','fish','ghost'))+`<p>${courses.length} cursos e ${courses.reduce((a,c)=>a+c.lessons.length,0)} aulas com atividades práticas. O progresso fica salvo na sua conta.</p>
 <div class="row tools">${btn('ph','Entender meu pH','drop','ghost')}${link('comparar','Compatibilidade','swap','ghost')}</div>
 <input type="search" id="courseSearch" aria-label="Buscar nas aulas" placeholder="Buscar por pH, plantas, CO₂, corais…">
 <div class="grid" id="courseGrid">${courseTiles()}</div>`
 const i=Number(sub),l=c.lessons[i]
 if(!l)return `${link('cursos',copy('menu','cursos'),'back','crumb')}<article class="pane reading"><div class="wide ${c.art}"${customArt('course.'+c.id)}></div><h1>${c.title}</h1><p>${c.level} · ${c.lessons.length} aulas</p>${me.admin?'<div class="row tools">'+btn('visual:course.'+c.id,'Editar curso','edit','ghost')+btn('studio:append','Adicionar aula','plus','primary')+'</div>':''}${c.lessons.map((l,j)=>link('cursos/'+c.id+'/'+j,'<span>'+ (j+1)+'. '+l.title+'</span>'+ic(pref('done',c.id+'-'+j)?'check':'arrow'),'','line')).join('')}</article>`
 const done=pref('done',c.id+'-'+i)
 if(l.custom)return customLesson(c,l,i,done)
 return `${link('cursos/'+c.id,c.title,'back','crumb')}<article class="pane reading"><small>Aula ${i+1} de ${c.lessons.length}${done?' · Concluída':''}</small><h1>${l.title}</h1>
 ${material(l)}${l.species?link("especies/"+l.species,"Consultar ficha","fish","crumb"):""}${paragraphs(l.body)}
 <form id="quiz"><h3>Na prática</h3><p>${l.task}</p>
 <label>Seu registro privado (opcional)<textarea name="note" maxlength="600" placeholder="Anote uma observação…">${esc(done?.val)}</textarea></label>
 <fieldset><legend>${l.q}</legend>${l.options.map((o,j)=>'<label class="choice"><input required type="radio" name="answer" value="'+j+'" '+(done&&o===l.correct?'checked':'')+'>'+o+'</label>').join('')}</fieldset>
 <button class="primary">${done?'Salvar registro':'Verificar resposta'}</button>
 <div role="status" class="feedback"></div></form>
 ${done?'<p>'+ic('check')+' Resposta correta. '+l.hint+'</p>'+(c.lessons[i+1]?link('cursos/'+c.id+'/'+(i+1),'Próxima aula'+ic('arrow'),'','ghost'):link('cursos/'+c.id,'Ver progresso','book','ghost')):''}
 ${source(l.links)}</article>`
}

function publication(p,short=false){
 const own=p.uid===me.user.id
 return `<article class="pane post" id="post-${p.id}"><div class="row spread">${author(p)}<small>${stamp(p.at)}</small>${own?icon('delpost:'+p.id,'Excluir publicação','trash'):icon('direct:'+p.uid,'Mensagem privada','send')}</div>
 <p class="body">${esc(p.body)}</p>${p.kind==='reel'&&!short?btn('watch:'+p.id,'Assistir em tela cheia','clip','link'):''}${attachments(p.assets)}${p.photo?'<img class="uploaded" src="'+privateURL('/photo/'+p.id)+'" loading="lazy" alt="Foto de aquário enviada por '+esc(p.name)+'">':''}
 <div class="row postbar">${p.contest?(p.contest===competition?.current&&!own?btn('vote:'+p.id,(p.voted?'Seu voto':'Votar')+' · '+p.votes,'trophy',p.voted?'primary':'ghost'):'<span>'+p.votes+' voto(s)</span>'):btn('like:'+p.id,p.likes,'heart',p.liked?'liked link':'link')}
 ${short?link('comunidade',p.comments.length+' comentários','chat'):btn('comments:'+p.id,p.comments.length+' comentários','chat','link')}<small>${esc(p.topic)}</small>${!own&&!short?btn('report:'+p.id,'Denunciar','','report'):''}</div>
 ${short?'':`<div class="comments" id="comments-${p.id}" hidden>${p.comments.map(c=>`<div><div class="row">${author(c)}${c.uid===me.user.id?icon('delcomment:'+c.id+':'+p.id,'Apagar comentário','trash'):''}</div><p class="body">${esc(c.body)}</p></div>`).join('')}<form class="row comment" data-id="${p.id}"><input name="body" required maxlength="450" placeholder="Comentar…" aria-label="Seu comentário"><button aria-label="Comentar" class="round primary">${ic('send')}</button></form></div>`}</article>`
}
function contest(){
 const c=competition,current=c.current===c.key,mine=c.posts.some(p=>p.uid===me.user.id)
 return heading(copy('menu','concursos'),`<select id="month" aria-label="Edição do concurso">${[...new Set([c.current,...c.months])].map(m=>'<option value="'+m+'" '+(m===c.key?'selected':'')+'>'+monthLabel(m)+'</option>').join('')}</select>`)+
 `<div class="banner mata"><div><h2>${copy('contest','title')}</h2><p>${copy('contest',current?'open':'closed')}</p></div>${current&&!mine?btn('enter','Participar','trophy','primary'):''}</div>
 <p>${current?'Uma foto e um voto por conta. Você pode mudar seu voto até o fim do mês, no horário de Brasília. Não vale votar na própria foto.':'Resultado por número de votos.'} Em caso de empate, as fotos dividem a posição.</p>
 <div class="heading"><h2>${current?'Participantes':'Classificação'} (${c.posts.length})</h2>${btn('reload','Atualizar','','link')}</div><div class="entries">${c.posts.map(p=>publication(p)).join('')||empty('Ainda não há fotos','Participe com uma imagem que mostre sua montagem.')}</div>`
}

function stream(){
 const topic=$('#topic')?.value
 const list=postList.filter(p=>!topic||topic==='Todos os temas'||p.topic===topic)
 const mine=page!=='perfil'||publicUser.id===me.user.id
 const noContent=topic&&topic!=='Todos os temas'?empty('Nada neste tema','Experimente outro filtro.'):socialTab==='reel'?empty('Vídeos curtos',mine?'Mostre em até 90 segundos uma cena do seu aquário.':'Este perfil ainda não publicou vídeos curtos.',mine?btn('publishAs:reel','Criar vídeo curto','clip','primary'):''):page==='perfil'?empty('Sem publicações',mine?'Publique sua primeira montagem.':'Este perfil ainda não tem publicações.'):empty('Seu feed de aquarismo','Busque outros aquaristas e siga os perfis que você quer acompanhar.',btn('lookup','Encontrar aquaristas','search','primary'))
 return (list.map(p=>publication(p)).join('')||noContent)+(postList.length&&postList.length%30===0?btn('more','Carregar anteriores','','ghost'):'')
}
function compose(isContest){
 modal(`<h2>${isContest?copy('contest','title'):'Criar publicação'}</h2><form id="publish">
 ${isContest?'':'<label>Tema<select name="topic">'+options(topics)+'</select></label>'}
 <label>${isContest?'Apresente seu aquário':'Compartilhe uma ideia ou dúvida'}<textarea name="body" required rows="5" maxlength="1400" placeholder="Conte sobre a montagem, os peixes ou a rotina…"></textarea></label>
 <label>Foto autoral ${isContest?'':'(opcional)'}<input type="file" name="pic" accept="image/png,image/jpeg,image/webp" ${isContest?'required':''}></label>
 <small>Somente fotos de aquarismo. Evite dados pessoais. Sua publicação fica visível à comunidade.</small>
 <button class="primary">${isContest?'Enviar inscrição':'Publicar'}</button></form>`)
}
async function processPhoto(file,kind){
 const url=new URL('./photo.js?v=230',import.meta.url)
 if(typeof Worker==='function'&&typeof OffscreenCanvas==='function'&&OffscreenCanvas.prototype.convertToBlob){
  let worker,timeout
  try{
   worker=new Worker(url,{type:'module'})
   const result=await new Promise(resolve=>{
    timeout=setTimeout(()=>resolve(null),30000)
    worker.onmessage=e=>resolve(e.data)
    worker.onerror=e=>{e.preventDefault();resolve(null)}
    worker.onmessageerror=()=>resolve(null)
    worker.postMessage({file,kind})
   })
   if(result)return result
  }catch{
   // Alguns WebViews oferecem apenas parte das APIs de processamento em segundo plano.
  }finally{clearTimeout(timeout);worker?.terminate()}
 }
 const {preparePhoto}=await import(url.href)
 return preparePhoto(file,kind)
}
async function upload(file){
 if(!file?.size)return null
 if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>14000000)throw Error('Escolha JPG, PNG ou WebP de até 14 MB.')
 const blob=await processPhoto(file,'contest')
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve(reader.result)
  reader.onerror=()=>reject(Error('Não foi possível ler a foto.'))
  reader.readAsDataURL(blob)
 })
}


const contactLinks=(search='')=>contacts.filter(u=>normalize(u.name+' '+u.handle).includes(normalize(search))).map(u=>link('chat/dm/'+u.id,profileLabel(u)+(u.unread?'<strong>'+u.unread+'</strong>':''),'','contact '+(u.id===thread?.peer?'active':''))).join('')||'<p class="small">Nenhum outro aquarista encontrado.</p>'
function chat(){
 const dm=part==='dm',u=contacts.find(t=>t.id===Number(sub)),room=topics[Number(sub)]||topics[0]
 if(dm&&!u)return empty('Contato indisponível','Confira a lista de aquaristas.',link('chat','Ir para as salas'))
 thread=dm?{peer:u.id}:{room};historyRows=[]
 return heading(copy('menu','chat'),btn('directory','Aquaristas','users','ghost'))+`<section class="pane chat"><aside class="directory"><h3>Salas públicas</h3>
 ${topics.map((r,i)=>link('chat/sala/'+i,r,'chat','room '+(thread.room===r?'active':''))).join('')}<h3>Privadas</h3><div id="contacts">${contactLinks()}</div></aside>
 <div class="conversation"><div class="row chathead">${dm?author(u):ic('chat')+'<b>'+room+'</b>'}<small>${dm?'Privada':'Sala pública'}</small></div>
 <div id="messages" role="log"></div>
 <form id="send">${picker("chat",4)}<input name="body" maxlength="1200" placeholder="${dm?'Mensagem privada…':'Mensagem para a sala…'}" aria-label="Mensagem" autocomplete="off"><button class="round primary" aria-label="Enviar mensagem">${ic('send')}</button></form></div></section>`
}
function bubble(m){
 return `<div class="bubble ${m.uid===me.user.id?'mine':''}">${!thread.peer&&m.uid!==me.user.id?btn('usuario:'+m.uid,esc(m.name),'','link'):''}${attachments(m.assets)}<div class="body">${esc(m.body)}</div><small>${stamp(m.at)}</small></div>`
}
async function refreshChat(older=false){
 const current=thread,req=older?roomRequest:++roomRequest
 if(!current||page!=='chat')return
 const cursor=older?{before:historyRows[0]?.id}:{after:historyRows.at(-1)?.id}
 const rows=await api('messages',{...current,...cursor})
 const box=$('#messages')
 if(current!==thread||!box||!older&&req!==roomRequest)return
 const first=!historyRows.length
 const prev=historyRows[0]?.id,last=historyRows.at(-1)?.id
 const added=first?rows:rows.filter(m=>older?m.id<prev:m.id>last)
 if(!older&&!added.length&&box.childElementCount)return
 const down=box.scrollTop+box.clientHeight>=box.scrollHeight-55,oldHeight=box.scrollHeight
 if(first)box.replaceChildren()
 if(older&&cursor.before!==prev)return
 if(older)box.querySelector('[data-act="earlier"]')?.remove()
 if(older)historyRows.unshift(...added)
 else historyRows.push(...added)
 const earlier=(first||older)&&rows.length===80?btn('earlier','Mensagens anteriores','','link'):''
 // Mantenha o vídeo em execução e os anexos já decodificados ao receber mensagens.
 box.insertAdjacentHTML(older?'afterbegin':'beforeend',earlier+added.map(bubble).join(''))
 if(!historyRows.length)box.innerHTML='<div class="quiet">'+ic(current.peer?'lock':'chat')+'<h3>'+(current.peer?'Conversa privada':'Abra a conversa')+'</h3><p>'+(current.peer?'Visível no app apenas para vocês dois.':'Envie a primeira mensagem para a sala '+current.room+'.')+'</p></div>'
 if(older)box.scrollTop+=box.scrollHeight-oldHeight
 else if(first||down||added.at(-1)?.uid===me.user.id)box.scrollTop=box.scrollHeight
 if(current.peer&&added.length&&!older){
  const contact=contacts.find(c=>c.id===current.peer)
  if(contact?.unread){unread=Math.max(0,unread-contact.unread);contact.unread=0;paintBadge();$('#contacts').innerHTML=contactLinks()}
 }
}

function directory(){modal('<h2>Conversas</h2><h3>Salas públicas</h3>'+topics.map((t,i)=>link('chat/sala/'+i,t,'chat','room')).join('')+'<h3>Privadas</h3><input id="filterUsers" type="search" placeholder="Nome ou usuário" aria-label="Buscar aquarista"><section id="userList">'+contactLinks()+'</section>')}
function profile(){return link('perfil',copy('menu','perfil'),'back','crumb')+heading('Editar perfil',btn('logout','Sair','quit'))+`<section class="pair"><div class="pane"><div class="row">${profileLabel(me.user)}${icon('avatar','Trocar foto do perfil','photo','glass')}</div><form id="edit">
 <label>Nome de exibição<input name="name" required minlength="2" maxlength="40" value="${esc(me.user.name)}"></label><label>Experiência<select name="level">${options(levels,me.user.level)}</select></label>
 <label>Sobre você<textarea name="bio" maxlength="300">${esc(me.user.bio)}</textarea></label><button class="primary">Salvar perfil</button></form></div>
 <aside class="pane"><h2>Preferências</h2><label>Acabamento<select id="style">${options(['Cristal','Fosco','Sólido'],document.documentElement.dataset.material)}</select></label>
 ${link('aquarios','Meus aquários','tank','line')}${link('salvos','Espécies salvas','heart','line')}${link('cursos',me.prefs.filter(p=>p.kind==='done').length+' de '+courses.reduce((n,c)=>n+c.lessons.length,0)+' aulas concluídas','book','line')}
 <h3>Contatos bloqueados</h3>${me.blocked.map(u=>btn('unblock:'+u.id,'Desbloquear @'+esc(u.handle),'','line')).join('')||'<small>Você não bloqueou ninguém.</small>'}</aside></section>`}
function tanks(list){
 return heading(copy('menu','aquarios'),btn('newtank','Cadastrar','plus','primary'))+'<p>'+ic('lock')+' Diário privado da sua conta</p>'+ (list.map(t=>`<section class="pane tank"><div class="row spread"><h2>${esc(t.title)}</h2>${icon('deltank:'+t.id,'Excluir aquário','trash')}</div><p>Água ${t.water.toLowerCase()} · ${t.liters} L</p>${btn('log:'+t.id,'Registrar medição','plus')}
 ${t.log.map(l=>'<div class="line log"><small>'+stamp(l.at)+'</small><b>pH '+l.ph+'</b><b>'+l.temp+' °C</b><span>'+esc(l.note)+'</span></div>').join('')}</section>`).join('')||empty('Comece pelo seu aquário','Cadastre o volume e o tipo de água. Depois, registre as mudanças ao longo do tempo.'))}
function tankModal(k){
 modal(k?`<h2>Registrar medição</h2><form id="reading"><input type="hidden" name="tank" value="${k}"><label>pH<input type="number" name="ph" min="0" max="14" step="0.01" required></label><label>Temperatura em °C<input name="temp" type="number" step="0.1" min="0" max="55" required></label><label>Observações<textarea name="note" maxlength="250"></textarea></label><button class="primary">Registrar</button></form>`:`<h2>Novo aquário</h2><form id="tank"><label>Nome<input name="title" maxlength="60" required></label><label>Água<select name="water">${options(['Doce','Salgada','Salobra'])}</select></label><label>Volume útil em litros<input name="liters" required type="number" min="1" step="0.1"></label><button class="primary">Cadastrar</button></form>`)
}
let unread=0,badgeAt=0,badgeFlight,peopleFlight
function paintBadge(){
 const badge=$('.unread')
 if(badge){badge.textContent=unread;badge.hidden=!unread}
}
async function refreshBadge(){
 if(Date.now()-badgeAt<15000)return
 if(badgeFlight)return badgeFlight
 const started=Date.now()
 badgeFlight=api('unread').then(row=>{
  if(started>=badgeAt&&me?.user){
   unread=row.unread
   badgeAt=Date.now()
   paintBadge()
  }
 }).finally(()=>{badgeFlight=null})
 return badgeFlight
}
async function refreshPeople(n){
 if(!peopleFlight)peopleFlight=api('people').finally(()=>{peopleFlight=null})
 const result=await peopleFlight
 if(n!==renderId)return
 const changed=JSON.stringify(contacts)!==JSON.stringify(result)
 contacts=result
 unread=result.reduce((a,u)=>a+u.unread,0)
 badgeAt=Date.now()
 paintBadge()
 if(changed&&$('#contacts'))$('#contacts').innerHTML=contactLinks()
}
function scheduleUpdates(n){
 // Não empilhar requisições em rede lenta, nem gastar bateria com a aba oculta.
 let nextPeople=Date.now()+15000
 let busy=false
 timer=setInterval(async()=>{
  if(n!==renderId||document.hidden||busy||leaving)return
  busy=true
  try{
   if(thread)await refreshChat()
   if(n!==renderId)return
   if(thread&&Date.now()>=nextPeople){
    nextPeople=Date.now()+15000
    await refreshPeople(n)
   }else if(!thread)await refreshBadge()
   if(n===renderId&&stories.length&&['comunidade','perfil'].includes(page)&&stories.some(s=>s.at+86400000<=Date.now())){
    const now=Date.now()
    stories=stories.filter(s=>s.at+86400000>now)
    if($('.storyrow'))$('.storyrow').outerHTML=storyList()
    if(viewer?.isStory&&viewer.list[viewer.index]?.at+86400000<=now)dialog.close()
   }
  }catch(err){
   if(n!==renderId)return
   if(thread){
    clearInterval(timer)
    $('#messages').innerHTML='<p>Conversa indisponível.</p>'+btn('reload','Reconectar')
    toast(err.message)
   }
  }finally{busy=false}
 },thread?2100:['comunidade','perfil'].includes(page)?3000:15000)
}
async function render(keep=false){
 const n=++renderId,top=keep?scrollY:0
 clearInterval(timer);thread=null;release('chat');dialog.close()
 if(!me?.user){applyTheme();login();refreshEntry().catch(()=>{});return}
 applyTheme(me.theme)
 ;[page,part,sub]=location.hash.slice(1).split('/')
 if(!sections.some(s=>s[0]===page))page='inicio'
 shell()
 if(!badgeAt&&Number.isInteger(me.unread)){unread=me.unread;badgeAt=Date.now()}
 paintBadge()
 const v=$('#view')
 if(!keep)window.scrollTo(0,0)
 const retry=err=>empty('Não foi possível carregar',esc(err.message),btn('reload','Tentar novamente'))
 try{
  const wantsStudy=['cursos','especies','salvos','comparar'].includes(page)||(page==='perfil'&&part==='editar')
  if(page==='inicio'){
   // A imagem principal e os atalhos já estão disponíveis enquanto chegam os dados.
   v.innerHTML=home()
   prepareStudy().then(()=>{
    if(n===renderId)$('#continue').innerHTML=learnCard()
   }).catch(()=>{})
   api('feed',{single:true}).then(([first])=>{
    if(n===renderId)$('#latest').innerHTML=first?publication(first,true):welcome()
   }).catch(err=>{if(n===renderId)$('#latest').innerHTML=retry(err)})
  }else{
   if(!wantsStudy||Date.now()>=studyUntil)v.innerHTML='<p class="loading" role="status">Carregando…</p>'
   if(wantsStudy){await prepareStudy();if(n!==renderId)return}
   if(page==='cursos')v.innerHTML=academy()
   else if(page==='especies')v.innerHTML=guide(fish.find(f=>f.id===part))
   else if(page==='salvos')v.innerHTML=heading(copy('menu','salvos'))+'<div class="grid">'+gallery(fish.filter(f=>pref('fav',f.id)))+'</div>'
   else if(page==='comparar'){v.innerHTML=comparator();compare()}
   else if(page==='perfil'&&part==='editar')v.innerHTML=profile()
   else if(page==='aquarios')v.innerHTML=tanks(await api('tanks'))
   else if(page==='comunidade'||page==='perfil')await readSocial(n,v)
   else if(page==='concursos'){const c=await api('contest',{key:part});if(n!==renderId)return;competition=c;v.innerHTML=contest()}
   else if(page==='chat'){
    if(part==='dm'){await refreshPeople(n);if(n!==renderId)return}
    v.innerHTML=chat()
    if(part!=='dm')refreshPeople(n).catch(err=>{if(n===renderId)toast(err.message)})
    await refreshChat()
   }
  }
  if(n!==renderId)return
  if(page!=='chat')refreshBadge().catch(()=>{})
  if(keep)window.scrollTo(0,top)
  scheduleUpdates(n)
 }catch(err){if(n===renderId)v.innerHTML=retry(err)}
}

function go(hash){dialog.close();if(location.hash==='#'+hash)render();else location.hash=hash}
window.addEventListener('storage',e=>{
 if(e.key==='aquabrasil.authChanged'||e.key===null){
  clearInterval(timer);app.replaceChildren();dialog.close()
  location.replace(homeURL)
 }
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
window.addEventListener('hashchange',()=>render().catch(e=>toast(e.message)))
function confirmAct(act,msg){modal('<h2>'+msg+'</h2><div class="row">'+btn('close','Cancelar')+btn('confirm:'+act,'Confirmar','','primary')+'</div>')}
async function interactions(el){
 const [a,k,key]=el.dataset.act.split(':'),i=Number(k)
 switch(a){
 case 'signup':signup=!signup;login();break
 case 'show':{const p=$('[name=password]');p.type=p.type==='password'?'text':'password';break}
 case 'menu':menu();break
 case 'share':{
  const url=onlineURL
  if(navigator.userAgent.includes('AquaBrasilAndroid/')){location.href='aquabrasil://compartilhar';break}
  if(navigator.share){
   try{await navigator.share({title:'Aqua-Brasil',text:'Venha conhecer a comunidade de aquaristas do Aqua-Brasil!',url});break}
   catch(err){if(err.name==='AbortError')break}
  }
  modal('<h2>Compartilhar app</h2><p>Envie este link para outros aquaristas. Cada pessoa cria a própria conta online.</p><label>Link do Aqua-Brasil<input id="shareUrl" readonly value="'+esc(url)+'"></label>'+btn('copyurl','Copiar link','share','primary'))
  break}
 case 'copyurl':{
  try{await navigator.clipboard.writeText(onlineURL);toast('Link copiado!')}
  catch{$('#shareUrl').select();toast('Link selecionado. Use a opção Copiar.')}
  break}
 case 'ph':modal('<h2>Entender meu pH</h2><form id="phForm"><label>Tipo de água<select name="water">'+options(['Doce','Salgada','Salobra'])+'</select></label><label>pH medido<input type="number" name="ph" placeholder="Ex. 7,2" required min="0" max="14" step="0.01"></label><button class="primary">Interpretar leitura</button></form><div id="explain" role="status"></div>');break
 case 'close':dialog.close();break
 case 'logout':await signOut();break
 case 'reload':await render(true);break
 case 'fav':{
  const on=!pref('fav',k);me=await api('save',{key:k,on})
  if(page==='salvos')await render(true);else el.outerHTML=favButton({id:k})
  toast(on?'Espécie salva':'Espécie removida dos salvos');break}
 case 'newtank':tankModal();break
 case 'log':tankModal(i);break
  case 'newpost':postComposer((page==='comunidade'||page==='perfil')&&socialTab==='reel'?'reel':'post');break
 case 'publishAs':postComposer(k);break
 case 'visual':await visualEditor(k);break
 case 'studio':studioForm(k);break
 case 'lookup':await refreshPeople(renderId);findPeople();break
 case 'follow':{
  const on=!publicUser.follows
  await api('follow',{id:i,on})
  await render(true)
  toast(on?'Você está seguindo este perfil.':'As publicações saíram do seu feed, stories e curtos.')
  break}
 case 'connections':{
  const people=await api('connections',{list:k,id:publicUser.id})
  modal('<h2>'+(k==='followers'?'Seguidores':'Seguindo')+'</h2>'+(people.map(u=>link('perfil/'+u.id,profileLabel(u),'','contact')).join('')||'<p>Lista vazia.</p>'));break}
 case 'unpick':{
  const s=staged.get(k),[a]=s.items.splice(+key,1)
  if(a?.url)URL.revokeObjectURL(a.url)
  paintFiles(k);break}
 case 'avatar':modal('<h2>Foto de perfil</h2><form id="avatarForm">'+picker('avatar',1,photoTypes)+'<button class="primary">Salvar foto</button></form>'+(me.user.avatar?btn('clearAvatar','Remover foto','trash','link'):''))
  break
 case 'clearAvatar':await api('avatar',{assets:[]});me=await api('me');await render(true);break
 case 'zoom':modal('<img class="fullpic" alt="Foto ampliada" src="'+privateURL('/media/'+esc(k))+'">','lightbox');break
 case 'watch':openViewer(i);break
 case 'step':showSlide(i);break
 case 'hold':if(el.textContent==='Pausar'){clearTimeout(viewerTimer);el.textContent='Continuar'}else{viewerTimer=setTimeout(()=>showSlide(1),6500);el.textContent='Pausar'}break
 case 'viewLike':{
  const p=viewer.list[viewer.index]
  await api('like',{post:i,on:!p.liked})
  p.liked=!p.liked;p.likes+=p.liked?1:-1
  el.classList.toggle('liked',p.liked);el.innerHTML=ic('heart')+p.likes
  const target=$('#post-'+i+' [data-act^="like:"]')
  if(target){target.classList.toggle('liked',p.liked);target.innerHTML=el.innerHTML}
  break}
 case 'viewComments':{
  dialog.close();const node=$('#comments-'+i)
  if(node){node.hidden=false;node.scrollIntoView({block:'center'});node.querySelector('input').focus()}
  break}
 case 'report':reportForm(i);break
 case 'reports':await reports();break
 case 'moderate':await api('moderate',{id:i});await reports();break
 case 'askRemove':modal('<h2>Excluir esta publicação?</h2><p>A ação também remove os anexos e comentários.</p>'+btn('takeDown:'+i,'Excluir publicação','trash','primary')+btn('reports','Voltar','','ghost'));break
 case 'takeDown':await api('moderate',{id:i,remove:true});await render(true);await reports();break
 case 'enter':compose(true);break
 case 'direct':go('chat/dm/'+i);break
 case 'directory':await refreshPeople(renderId);directory();break
 case 'usuario':go('perfil/'+i);break
 case 'block':confirmAct('block:'+i,'Bloquear contato e ocultar interações?');break
 case 'unblock':me=await api('unblock',{id:i});await render(true);break
 case 'deltank':confirmAct('removeTank:'+i,'Excluir este aquário e todas as medições?');break
 case 'delpost':confirmAct('removePost:'+i,'Excluir a publicação e as respostas?');break
 case 'delcomment':await api('removeComment',{id:i});await reloadPost(key);break
 case 'confirm':{
  const result=await api(k,{id:+key})
  if(k==='block'){me=result;go('comunidade')}else await render(true)
  break}
 case 'comments':{const node=$('#comments-'+i);node.hidden=!node.hidden;if(!node.hidden)node.querySelector('input').focus();break}
 case 'like':await api('like',{post:i,on:!el.classList.contains('liked')});if(page==='comunidade'||page==='perfil')await reloadPost(i,false);else await render(true);break
 case 'vote':await api('vote',{post:i,on:!el.classList.contains('primary')});await render(true);break
 case 'more':{
  const rows=await api('feed',{...srcBody(),before:postList.at(-1).id});postList.push(...rows)
  $('#stream').innerHTML=stream()
  if(!rows.length){$('[data-act=more]')?.remove();toast('Você chegou ao fim das publicações.')}break}
 case 'earlier':await refreshChat(true);break
 }
}
async function reloadPost(id,show=true){
 const p=(await api('feed',{...srcBody(),single:true,before:Number(id)+1})).find(p=>p.id===Number(id))
 if(!p||!['comunidade','perfil'].includes(page)){await render(true)}
 else{
  postList=postList.map(item=>item.id===p.id?p:item)
  $('#post-'+p.id).outerHTML=publication(p)
 }
 const node=$('#comments-'+Number(id));if(node)node.hidden=!show
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-act]')
 const target=e.target.closest('a[href^="#"]')
 if(target){
  dialog.close()
  if(page==='chat'&&target.hash!==location.hash&&$('#send'))$('#send').inert=true
 }
 if(!el||el.disabled)return
 el.disabled=true
 try{await interactions(el)}catch(err){toast(err.message)}finally{el.disabled=false}
})
document.addEventListener('change',e=>{
 const id=e.target.id
 if(e.target.matches('.picker input[type=file]'))pick(e.target).catch(err=>toast(err.message))
 if(id==='format')formatPicker()
 if(id==='style'){try{localStorage.material=e.target.value;prefStyle()}catch{document.documentElement.dataset.material=e.target.value}}
 if(id==='water')filterFish()
 if(id==='one'||id==='two')compare()
 if(id==='topic')$('#stream').innerHTML=stream()
 if(id==='month')go('concursos/'+e.target.value)
})
document.addEventListener('input',e=>{
 const id=e.target.id
 if(id==='search')filterFish()
 if(id==='courseSearch')$('#courseGrid').innerHTML=courseTiles(normalize(e.target.value.trim()))
 if(id==='peopleSearch')$('#results').innerHTML=peopleResults(e.target.value)
 if(id==='filterUsers')$('#userList').innerHTML=contactLinks(e.target.value)
})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const form=e.target,b=Object.fromEntries(new FormData(form)),submit=form.querySelector('button:not([type=button])')
 if(form.id==="visualForm"||submit?.disabled)return
 submit.disabled=true
 try{
  if(form.getAttribute('id')==='phForm'){
   const value=Number(b.ph),label=value===7?'neutra':value<7?'ácida':'básica'
   const group=fish.filter(f=>f.water===b.water)
   $('#explain').innerHTML='<h3>Leitura '+label+' a 25 °C</h3><p>O valor '+value.toLocaleString('pt-BR')+' precisa ser interpretado junto com os demais testes. Confirme o resultado e compare o histórico antes de intervir.</p><p>'+
   (b.water==='Doce'?'Confira a dureza geral (GH), a reserva de carbonatos (KH), a temperatura e a variação do dia para a noite.':b.water==='Salgada'?'Confira a salinidade com instrumento calibrado e verifique a alcalinidade. Corais podem ter requisitos diferentes dos peixes.':'A água salobra varia conforme a espécie e a fase de vida. Confira a salinidade apropriada e a origem dos animais. Não há fichas salobras neste guia inicial.')+'</p>'+
   (group.length?'<small>Faixas educativas por espécie ou grupo. Estar dentro da faixa não prova compatibilidade ou segurança.</small>'+group.map(f=>{
    const [lo,hi]=f.ph.replaceAll(",",".").split("–").map(Number)
    return link('especies/'+f.id,'<span>'+f.name+'<small>pH '+f.ph+'</small></span><small>'+(value<lo?'Abaixo':value>hi?'Acima':'Na faixa')+'</small>','','line')
   }).join(''):'')+link('cursos/quimica/0','Estudar pH','book','link')
   $('#explain').scrollIntoView({block:'nearest'})
  }
    if(form.getAttribute('id')==='socialPost'){
   const {kind,body,topic}=b
   if(!body.trim()&&!staged.get('social').items.length)throw Error('Escreva uma mensagem ou anexe uma mídia.')
   if(kind!=='post'&&!staged.get('social').items.length)throw Error('Escolha um arquivo para este formato.')
   await transfer('social',assets=>api('publish',{kind,body,topic,assets,aquatic:b.aquatic==='on'}))
   go((page==='perfil'?'perfil/'+me.user.id:'comunidade')+(kind==='reel'?'/curtos':''))
  }
  if(form.getAttribute('id')==='flag'){await api('report',b);modal('<h2>Denúncia enviada</h2><p>O conteúdo será avaliado pelo administrador da comunidade.</p>'+btn('close','Fechar','','primary'))}
  if(form.getAttribute('id')==='avatarForm'){
   if(!staged.get('avatar').items.length)throw Error('Escolha sua foto.')
   await transfer('avatar',assets=>api('avatar',{assets}));me=await api('me');await render(true)
  }
  if(form.getAttribute('id')==='studio'){
   const unit={course:form.dataset.course,position:Number(form.dataset.position)}
   if(b.mode==='material'){
    b.original={}
    for(const k of Object.keys(b))if(k.startsWith('original-')){b.original[k.slice(9)]=b[k];delete b[k]}
   }
   const result=await transfer('aula',assets=>api('studio',{...b,...unit,assets}))
   invalidateStudy()
   go('cursos/'+result.course+'/'+result.position)
  }
  if(form.getAttribute('id')==='finishLesson'){
   await api('finishLesson',{...b,key:part+'-'+sub});me=await api('me');await render(true);toast('Aula concluída e registro salvo.')
  }
  if(form.getAttribute('id')==='account'){me=await signIn(signup?'signup':'login',b);history.replaceState(null,'','#inicio');await render()}
  if(form.getAttribute('id')==='edit'){me=await api('profile',b);await render(true);toast('Perfil atualizado.')}
  if(form.getAttribute('id')==='tank'||form.getAttribute('id')==='reading'){await api(form.id,b);await render(true)}
  if(form.getAttribute('id')==='quiz'){
   me=await api('quiz',{...b,key:part+'-'+sub});await render(true)
   $('.feedback')?.scrollIntoView({block:'center'})
  }
  if(form.getAttribute('id')==='publish'){
   const isContest=page==='concursos'
   b.pic=await upload(b.pic)
   await api('publish',{...b,contest:isContest?competition.current:null})
   dialog.close();go(isContest?'concursos':'comunidade')
  }
  if(form.getAttribute('id')==='send'){
   const current=thread
   if(!current||form.inert||!form.isConnected)return
   if(!b.body.trim()&&!staged.get('chat').items.length)throw Error('Escreva ou selecione uma mídia.')
   await transfer('chat',assets=>api('send',{...b,...current,assets}));if(form.elements.body.value===b.body)form.reset()
   if(thread===current){form.elements.body.focus();await refreshChat()}
  }
  if(form.classList.contains('comment')){await api('comment',{...b,post:+form.dataset.id});await reloadPost(form.dataset.id)}
 }catch(err){
  if(form.getAttribute('id')==='quiz')$('.feedback').textContent=err.message
  else toast(err.message)
 }finally{submit.disabled=false}
})
// Mídias e autoria
const photoTypes='image/jpeg,image/png,image/webp',videoTypes='video/mp4,video/webm'
const allow=photoTypes+','+videoTypes
const communityTopics=[...topics,'Corais','Amazônico','Montagem','Equipamentos','Saúde e manejo','Aquapaisagismo','Invertebrados']
let stories=[],publicUser=null,socialTab='feed',packs=[],viewer=null,viewerTimer=0
const staged=new Map()
const photoFor=u=>u.avatar?'<img alt="" class="avatar" loading="lazy" decoding="async" src="'+privateURL('/media/'+esc(u.avatar))+'">':'<span class="avatar">'+esc(u.name.slice(0,1).toUpperCase())+'</span>'
function mediaHtml(a,opts=''){
 const src=a.url||privateURL('/media/'+a.key)
 return a.mime.startsWith('video/')?'<video src="'+esc(src)+'" controls playsinline preload="none" '+opts+'></video>':'<img alt="Foto de aquarismo" decoding="async" src="'+esc(src)+'" loading="lazy">'
}
function attachments(list=[],cls=''){
 if(!list.length)return ''
 return '<div class="attachments '+cls+'">'+list.map(a=>a.mime.startsWith('image/')?btn('zoom:'+a.key,mediaHtml(a),'','photoButton','aria-label="Ampliar foto"'):mediaHtml(a)).join('')+'</div>'
}
function picker(key,max,types=allow,existing=[]){
 release(key)
 staged.set(key,{items:existing.map(a=>({...a})),max,types})
 return '<div class="picker" data-picker="'+key+'"><div class="previews"></div><label class="pick ghost" title="Anexar mídia">'+ic('photo')+'<span>'+(types===photoTypes?'Escolher foto':types===videoTypes?'Escolher vídeo':'Anexar fotos e vídeos')+'</span><input class="sr" type="file" aria-label="Anexar mídia" accept="'+types+'" '+(max>1?'multiple':'')+'></label><small class="transfer" role="status"></small></div>'
}
function release(key){
 for(const item of staged.get(key)?.items||[])if(item.url)URL.revokeObjectURL(item.url)
 staged.delete(key)
}
function paintFiles(k){
 const panel=$('[data-picker="'+k+'"]'),s=staged.get(k)
 if(!panel||!s)return
 panel.querySelector('.previews').innerHTML=s.items.map((a,i)=>'<div>'+mediaHtml(a)+icon('unpick:'+k+':'+i,'Retirar anexo','x')+'</div>').join('')
 panel.querySelector('.pick').hidden=s.items.length>=s.max
 if(k==='aula')panel.closest('form')?.dispatchEvent(new Event('attachments'))
}
function duration(file){
 return new Promise((resolve,reject)=>{
  const vid=document.createElement('video'),url=URL.createObjectURL(file)
  const timer=setTimeout(()=>finish(),10000)
  function finish(d){
   clearTimeout(timer);vid.onloadedmetadata=null;vid.onerror=null;URL.revokeObjectURL(url)
   if(d>0&&vid.videoWidth)resolve(d)
   else reject(Error('Vídeo não reconhecido. Tente um MP4 com vídeo H.264 ou WebM.'))
  }
  vid.preload='metadata';vid.onloadedmetadata=()=>finish(vid.duration);vid.onerror=()=>finish();vid.src=url
 })
}
async function pick(input){
 const k=input.closest('.picker').dataset.picker,s=staged.get(k),files=Array.from(input.files)
 input.value=''
 if(!files.length||!s)return
 const mode=$('#format')?.value
 if(s.items.length+files.length>s.max)throw Error('Limite de '+s.max+' arquivo(s).')
 const form=input.closest('form'),submit=form.querySelector('button:not([type=button])')
 submit.disabled=input.disabled=true
 try{
  for(const file of files){
   if(!s.types.split(',').includes(file.type))throw Error('Selecione um formato permitido.')
   let data=file
   if(file.type.startsWith('video/')){
    const max=k==='aula'&&!online?512:100
    if(file.size>max*1024**2)throw Error('Escolha um vídeo de até '+max+' MB.')
    const seconds=await duration(file)
    if(k==='social'&&['story','reel'].includes(mode)&&seconds>(mode==='story'?60:90)+.05)throw Error(mode==='story'?'Stories aceitam até 60 segundos.':'Curtos aceitam até 90 segundos.')
   }else{
    if(file.size>14*1024**2)throw Error('Escolha uma foto de até 14 MB.')
    data=await processPhoto(file,k)
   }
   if(staged.get(k)!==s)return
   s.items.push({file:data,mime:data.type,url:URL.createObjectURL(data)})
   paintFiles(k)
  }
 }finally{submit.disabled=input.disabled=false}
}
function uploadBlob(file,progress,retry=true){
 return new Promise((resolve,reject)=>{
  const xhr=new XMLHttpRequest()
  xhr.open('POST',backend+'/upload');for(const [header,value] of Object.entries(sessionHeaders()))xhr.setRequestHeader(header,value);xhr.setRequestHeader('Content-Type',file.type)
  xhr.responseType='json'
  xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.round(e.loaded/e.total*100))}
  xhr.onerror=xhr.onabort=()=>reject(Error('Envio interrompido. Tente novamente.'))
  xhr.onload=async()=>{
   if(xhr.status===200)return resolve(xhr.response.key)
   if(xhr.status===401&&retry&&!leaving){
    try{if(await restoreDevice())return resolve(uploadBlob(file,progress,false))}
    catch(e){return reject(e)}
   }
   reject(Error(xhr.response?.error||'Falha ao enviar arquivo.'))
  }
  xhr.send(file)
 })
}
async function transfer(k,done){
 const panel=$('[data-picker="'+k+'"]'),s=staged.get(k)
 if(!s||!panel)throw Error('Reabra o formulário para enviar os arquivos.')
 const pending=[],keys=[],status=panel.querySelector('.transfer')
 panel.inert=true
 try{
  for(const a of s.items){
   if(a.key){keys.push(a.key);continue}
   const id=await uploadBlob(a.file,pct=>status.textContent='Enviando '+(keys.length+1)+' de '+s.items.length+' · '+pct+'%')
   pending.push(id);keys.push(id)
   if(!panel.isConnected||s!==staged.get(k))throw Error('Envio cancelado.')
  }
  const result=await done(keys)
  if(s===staged.get(k)){s.items.forEach(a=>{if(a.url)URL.revokeObjectURL(a.url)});s.items=[];paintFiles(k)}
  return result
 }catch(e){if(pending.length)api('discard',{keys:pending}).catch(()=>{});throw e}
 finally{panel.inert=false;status.textContent=''}
}
function studioForm(mode,course=part,index=sub){
 const c=courses.find(c=>c.id===course),l=c?.lessons[Number(index)]
 const raw=library.courses.find(c=>c.id===course)?.lessons[Number(index)]
 const entry=studyEdits['lesson.'+course+'-'+index]||{}
 const val=k=>esc(entry[k]||raw?.[k])
 const data=mode==='material'?l?.material:mode==='update'?l:null
 const creating=mode==='new'
 modal(`<h2>${creating?'Novo curso':mode==='material'?'Editar aula e mídias':mode==='update'?'Editar aula':'Nova aula'}</h2>
 <p>${creating?'Publique a primeira aula do curso. Depois, adicione quantas quiser.':c.title}</p>
 <form id="studio" data-course="${esc(course||'new')}" data-position="${Number(index)}">
 <input type="hidden" name="mode" value="${mode}">
 ${creating?`<label>Nome do curso<input name="courseName" required maxlength="90" placeholder="Ex. Substratos para aquários"></label>
 <div class="row"><label>Nível<select name="level">${options(levels.slice(0,3))}</select></label><label>Capa<select name="art"><option value="mata">Plantado</option><option value="rio">Amazônico</option><option value="reef">Recife</option><option value="agua">Água</option><option value="disco">Disco</option><option value="cardume">Cardume</option></select></label></div>`:''}
 ${mode==='material'?`<label>Título da aula<input required name="original-title" maxlength="110" value="${val('title')}"></label>
<label>Material escrito<textarea name="original-body" required rows="7" maxlength="30000">${val('body')}</textarea></label>
<details class="questions"><summary>Atividade e perguntas</summary>
<label>Atividade<textarea name="original-task" required maxlength="2500">${val('task')}</textarea></label>
<label>Pergunta<textarea name="original-q" required maxlength="550">${val('q')}</textarea></label>
${raw.options.map((o,i)=>'<label>Opção '+(i+1)+(o===raw.correct?' · correta':'')+'<input required maxlength="400" name="original-a'+i+'" value="'+esc(entry['a'+i]||o)+'"></label>').join('')}
<label>Dica<textarea name="original-hint" required maxlength="850">${val('hint')}</textarea></label></details>`:'<label>Título da aula<input required name="title" maxlength="110" placeholder="Ex. Como escolher o substrato" value="'+esc(data?.title)+'"></label>'}
 <label>${mode==='material'?'Texto complementar':'Material escrito'}<textarea name="body" ${mode==='material'?'':'required'} rows="7" maxlength="30000" placeholder="Explique o tema e inclua as referências…">${esc(data?.body)}</textarea></label>
 ${picker('aula',10,allow,data?.assets)}
 <small>Até 10 anexos na ordem de seleção. Fotos JPG, PNG ou WebP até 14 MB e vídeos MP4 ou WebM até ${online?100:512} MB cada. Material disponível a todas as contas após a publicação.</small>
 <details class="questions" id="lessonPreview"><summary>Prévia da aula</summary><article></article></details>
 <button class="primary">${creating?'Publicar curso':'Salvar e publicar'}</button></form>`,'editor')
 paintFiles('aula')
 const form=$('#studio'),preview=$('#lessonPreview')
 function drawLesson(){
  if(!preview.open)return
  const data=new FormData(form)
  const body=data.get('original-body')||data.get('body')||''
  const media=staged.get('aula')?.items||[]
  preview.querySelector('article').innerHTML='<h3>'+esc(data.get('original-title')||data.get('title'))+'</h3><div class="attachments">'+media.map(item=>mediaHtml(item)).join('')+'</div>'+(data.has('original-body')?paragraphs(data.get('body')):'')+paragraphs(body)+(data.has('original-task')?'<h3>Na prática</h3>'+paragraphs(data.get('original-task'))+paragraphs(data.get('original-q')):'')
 }
 preview.ontoggle=()=>{if(preview.open)drawLesson();else preview.querySelector('article').replaceChildren()}
 form.addEventListener('input',drawLesson)
 form.addEventListener('attachments',drawLesson)
}
function mergeCatalog(base,extra){
 const result=base.map(c=>({...c,lessons:c.lessons.map((l,i)=>({...l,material:extra.materials.find(a=>a.unit===c.id+'-'+i)}))}))
 for(const row of [...extra.courses].reverse())result.unshift({id:'autor'+row.id,title:esc(row.title),level:row.level,art:row.art,tag:'Do autor',lessons:[],custom:true})
 for(const row of extra.units){
  const c=result.find(c=>c.id===row.course)
  if(c)c.lessons[row.position]={...row,custom:true,title:esc(row.title),q:'',links:[]}
 }
 return result
}
function paragraphs(v){return (v||'').split('\n').filter(Boolean).map(x=>'<p>'+esc(x)+'</p>').join('')}
function material(l){
 const content=l.custom?l:l.material
 return (me.admin?btn('studio:'+(l.custom?'update':'material'),'Editar aula e mídias','edit','ghost editLesson'):'')+
 (content?'<div class="lessonMedia">'+attachments(content.assets,'lessons')+paragraphs(content.body)+'</div>':'')
}
function customLesson(c,l,i,done){
 return link('cursos/'+c.id,c.title,'back','crumb')+`<article class="pane reading"><small>Aula ${i+1} de ${c.lessons.length}${done?' · Concluída':''}</small>
 <h1>${l.title}</h1>${material(l)}
 <form id="finishLesson"><label>Anotações privadas<textarea name="note" maxlength="600">${esc(done?.val)}</textarea></label>
 <button class="primary">${done?'Salvar anotações':'Concluir aula'}</button></form>
 ${done?link(c.lessons[i+1]?'cursos/'+c.id+'/'+(i+1):'cursos/'+c.id,c.lessons[i+1]?'Próxima aula':'Ver progresso','arrow','line'):''}</article>`
}
function postComposer(kind='post'){
 modal(`<h2>Criar publicação</h2><form id="socialPost">
 <label>Formato<select id="format" name="kind">${[['post','Feed'],['story','Story · 24 horas'],['reel','Curtos · vídeo vertical']].map(([k,t])=>'<option value="'+k+'" '+(kind===k?'selected':'')+'>'+t+'</option>').join('')}</select></label>
 <label>Tema de aquarismo<select name="topic">${options(communityTopics)}</select></label>
 <label>Legenda ou texto<textarea name="body" rows="3" maxlength="1400" placeholder="Mostre seu aquário ou compartilhe uma experiência…"></textarea></label>
 <div id="pickSlot"></div>
 <label class="choice"><input type="checkbox" name="aquatic" required>O conteúdo é sobre aquarismo e tenho autorização para publicá-lo.</label>
 <small>Visível no seu perfil e para seus seguidores. Outros membros também podem visitar seu perfil.</small><button class="primary">Publicar</button></form>`,'editor')
 formatPicker()
}
function formatPicker(){
 const kind=$('#format').value
 $('#pickSlot').innerHTML=picker('social',kind==='post'?6:1,kind==='reel'?videoTypes:allow)+'<small>'+({story:'Uma foto ou um vídeo de até 60 segundos. Some em 24 horas.',reel:'Um vídeo de até 90 segundos. Prefira gravar na vertical.',post:'Publique texto ou até seis fotos e vídeos.'})[kind]+' Fotos até 14 MB. Vídeos MP4 ou WebM até 100 MB.</small>'
}
function storyList(){
 let cards=new Map()
 for(const s of stories)if(!cards.has(s.uid))cards.set(s.uid,s)
 return '<div class="storyrow">'+(page==='comunidade'||publicUser?.id===me.user.id?btn('publishAs:story',photoFor(me.user)+'<b>+</b><small>Criar story</small>','','storyicon own'):'')+
 [...cards.values()].map(s=>btn('watch:'+s.id,'<span class="ring">'+photoFor(s)+'</span><small>'+esc(s.uid===me.user.id?'Meu story':s.handle)+'</small>','','storyicon')).join('')+
 (page==='comunidade'&&!cards.size?'<div class="storyPrompt"><b>Stories</b><small>'+copy('community','stories')+'</small></div>':'')+'</div>'
}
function profileTabs(base){
 return '<div class="seg">'+link(base,'Feed','home',socialTab==='feed'?'active':'')+link(base+'/curtos','Curtos','clip',socialTab==='reel'?'active':'')+'</div>'
}
function socialProfile(){
 const u=publicUser,own=u.id===me.user.id
 return `<section class="pane bio"><div class="bioTop">${photoFor(u)}<div><h1>${esc(u.name)}</h1><small>@${esc(u.handle)} · ${esc(u.level)}</small></div></div>
 <p class="body">${esc(u.bio)}</p>
 <div class="row counts"><span><b>${u.count}</b> ${u.count===1?'publicação':'publicações'}</span>${btn('connections:followers','<b>'+u.followers+'</b> '+(u.followers===1?'seguidor':'seguidores'),'','count')}${btn('connections:following','<b>'+u.following+'</b> seguindo','','count')}</div>
 <div class="row tools">${own?btn('newpost','Publicar','plus','primary')+link('perfil/editar','Editar perfil','edit','ghost'):btn('follow:'+u.id,u.follows?'Deixar de seguir':'Seguir',u.follows?'check':'plus','primary')+btn('direct:'+u.id,'Mensagem','send')+btn('block:'+u.id,'Bloquear','','link danger')}</div></section>
 ${stories.length||own?storyList():''}
 <div class="toolbar">${profileTabs('perfil/'+u.id)}${btn('lookup','Buscar aquaristas','search','link')}</div>
 <div id="stream">${stream()}</div>`
}
function findPeople(){
 modal('<h2>Buscar aquaristas</h2><input id="peopleSearch" type="search" placeholder="Nome ou @usuário" aria-label="Buscar pelo nome ou usuário"><div id="results">'+peopleResults()+'</div>')
 $('#peopleSearch').focus()
}
function peopleResults(q=''){
 return contacts.filter(u=>normalize(u.name+' '+u.handle).includes(normalize(q.replace(/^@/,'').trim()))).map(u=>link('perfil/'+u.id,profileLabel(u)+ic('arrow'),'','contact')).join('')||'<p>Nenhum perfil encontrado.</p>'
}
function socialHome(){
 return heading(copy('community','title'),btn('newpost','Publicar','plus','primary'))+
 '<div class="feedlayout"><section class="socialcol">'+btn('lookup',copy('community','search'),'search','lookup')+storyList()+
 '<div class="toolbar">'+profileTabs('comunidade')+btn('reload','Atualizar','','link')+'</div>'+
 '<div class="row feedsettings"><small>Só você e quem você segue</small><select id="topic" aria-label="Filtrar tema">'+options(['Todos os temas',...communityTopics])+'</select></div><div id="stream">'+stream()+'</div></section>'+
 '<aside class="pane rooms"><h2>Compartilhe</h2>'+btn('publishAs:story','Criar story','plus','line')+btn('publishAs:reel','Publicar vídeo curto','clip','line')+'<h3>Salas de conversa</h3>'+topics.map((t,i)=>link('chat/sala/'+i,t,'chat','line')).join('')+link('chat','Mensagens privadas','send','line')+
 (me.admin?btn('reports','Revisar denúncias','lock','line'):'')+'</aside></div>'
}
function reportForm(id){
 modal('<h2>Denunciar publicação</h2><form id="flag"><input type="hidden" name="id" value="'+id+'"><label>Motivo<select name="reason">'+options(['Fora do tema aquarismo','Spam ou propaganda','Assédio ou desrespeito','Risco ao bem-estar animal','Uso indevido de imagem'])+'</select></label><p>O administrador pode revisar e retirar o conteúdo.</p><button class="primary">Enviar denúncia</button></form>')
}
async function reports(){
 const list=await api('reports')
 modal('<h2>Denúncias</h2>'+ (list.map(p=>'<article class="review"><strong>'+esc(p.name)+'</strong><p>'+esc(p.reasons)+'</p>'+attachments(p.assets)+(p.photo?'<img class="uploaded" src="'+privateURL('/photo/'+p.id)+'" alt="Foto denunciada">':'')+'<p class="body">'+esc(p.body)+'</p><div class="row">'+btn('moderate:'+p.id,'Manter')+btn('askRemove:'+p.id,'Excluir','trash','link danger')+'</div></article>').join('')||'<p>Nada para revisar.</p>'),'editor')
}
function openViewer(id){
 const isStory=stories.some(s=>s.id===id)
 const list=isStory?stories.filter(s=>s.at+86400000>Date.now()).sort((a,b)=>a.uid-b.uid||a.id-b.id):postList.filter(p=>p.kind==='reel'&&(!$('#topic')||$('#topic').value==='Todos os temas'||$('#topic').value===p.topic))
 const index=list.findIndex(s=>s.id===id)
 if(index<0)throw Error('Esta mídia já não está disponível.')
 viewer={list,index,isStory}
 showSlide()
}
function showSlide(step=0){
 clearTimeout(viewerTimer)
 if(!viewer)return
 viewer.index+=step
 const {index,list,isStory}=viewer,s=list[index]
 if(!s){dialog.close();return}
 const asset=s.assets[0],own=s.uid===me.user.id
 modal(`<div class="visual">${mediaHtml(asset,'autoplay muted playsinline')}</div>
 <div class="slideHead">${author(s)}<small>${index+1} / ${list.length}</small></div>
 <div class="slideFoot"><div class="body">${esc(s.body)}</div>
 <div class="row">${icon('step:-1','Anterior','back')}${!asset.mime.startsWith('video')?btn('hold','Pausar','','link'):''}
 ${isStory?'<small>'+esc(s.topic)+'</small>':btn('viewLike:'+s.id,s.likes,'heart',s.liked?'link liked':'link')+btn('viewComments:'+s.id,s.comments.length,'chat','link')}
 ${own?icon('delpost:'+s.id,'Excluir','trash'):btn('report:'+s.id,'Denunciar','','link')}
 ${icon('step:1','Próximo','arrow')}</div></div>`,'viewer')
 const video=$('dialog video')
 if(video){video.onended=()=>showSlide(1);video.play().catch(()=>{})}
 else viewerTimer=setTimeout(()=>showSlide(1),6500)
}
let gesture
dialog.addEventListener('touchstart',e=>{gesture=e.changedTouches[0].clientY},{passive:true})
dialog.addEventListener('touchend',e=>{
 const dy=e.changedTouches[0].clientY-gesture
 if(dialog.classList.contains('viewer')&&Math.abs(dy)>65&&!e.target.closest('.slideFoot'))showSlide(dy<0?1:-1)
},{passive:true})
document.addEventListener('keydown',e=>{
 if(!dialog.open||!dialog.classList.contains('viewer')||e.target.tagName==='VIDEO')return
 if(['ArrowDown','ArrowRight','ArrowLeft','ArrowUp'].includes(e.key))showSlide(['ArrowDown','ArrowRight'].includes(e.key)?1:-1)
})
function srcBody(){
 const b={kind:socialTab}
 if(page==='perfil'&&publicUser)b.author=publicUser.id
 return b
}
async function readSocial(n,v){
 const profileView=page==='perfil',who=profileView&&part?Number(part):me.user.id
 const kind=(profileView?sub:part)==='curtos'?'reel':'feed'
 const attr=profileView?{author:who}:{}
 const [user,list,items]=await Promise.all([profileView?api('viewProfile',{id:who}):null,api('feed',{...attr,kind}),api('feed',{...attr,kind:'story'})])
 if(n!==renderId)return
 publicUser=user;socialTab=kind;postList=list;stories=items
 v.innerHTML=profileView?'<div class="profilepage">'+socialProfile()+'</div>':socialHome()
}
try{
 const ownerLogin=!pages&&online&&new URLSearchParams(location.search).get('gestao')==='1'
 if(ownerLogin){
  history.replaceState(null,'','/')
  try{me=await signIn('owner',{})}catch(error){toast(error.message)}
 }
 if(!me)me=await openAccount()
 await render()
}catch{app.innerHTML=empty('Aqua-Brasil indisponível','Verifique se o servidor está ativo.','<a class="ghost" href="./">Tentar novamente</a>')}

