// Carregado apenas ao abrir o editor. A prévia usa exclusivamente materiais oficiais.
export function openEditor({start,defaults,theme,library,courses,courseOriginals,studyEdits,modal,dialog,esc,ic,illustration,processPhoto,publish,lesson}){
 const labels={
  entry:['Frase da marca','Título de entrada','Apresentação','Título do cadastro','Texto do cadastro','Botão de entrada','Botão de cadastro'],
  home:['Nome em destaque','Nome científico','Características','Botão da ficha'],
  contest:['Nome do concurso','Convite','Botão','Inscrições abertas','Votação encerrada'],
  community:['Título','Botão do feed','Chamada inicial','Apresentação','Botão de publicação','Descrição dos stories','Busca de aquaristas'],
  menu:Object.values(defaults.menu),
  palette:['Destaques e links','Fundo base','Texto principal','Vidro','Texto secundário','Botões','Texto dos botões'],
  fish:['Nome popular','Nome científico','Temperamento','Tipo de água','Faixa de pH','Temperatura em °C','Sobre a espécie','Espaço e quantidade','Convivência'],
  course:['Nome do curso','Nível','Categoria']
 }
 const limits={entry:[130,45,180,48,180,30,30],home:[35,80,120,48],contest:[65,180,42,150,150],community:[45,75,90,250,45,140,85],menu:[22,22,22,22,22,25,22,22,22,22],fish:[65,95,130,12,32,32,3000,3000,3000],course:[90,35,50]}
 const groups=[
  ['Identidade',[['logo','Logotipo'],['mascot','Mascote'],['background','Imagem de fundo'],['palette','Cores']]],
  ['Páginas',[['entry','Entrada e cadastro'],['home','Destaque do início'],['contest','Concursos'],['community','Comunidade'],['menu','Menu de navegação']]],
  ['Cursos e aulas',courses.map(c=>['course.'+c.id,c.title])],
  ['Guia de espécies',library.fish.map(f=>['fish.'+f.id,esc(f.name)])]
 ]
 const images=['logo','mascot','background','home','contest','fish','course']
 const published={...theme,...studyEdits}
 const raw=text=>{const e=document.createElement('textarea');e.innerHTML=text;return e.value}
 let slot=start||'home',file=null,url='',dirty=false,base,values,kind,id,editingImage,version=0,busy=false
 const dispose=()=>{if(url)URL.revokeObjectURL(url);url='';file=null}
 const handleClose=()=>{dispose();dialog.removeEventListener('close',handleClose)}
 modal(`<h2>Editor visual</h2>
 <div class="editPick"><label>O que você quer editar?<select id="editSection">${groups.map(([g,list])=>'<optgroup label="'+g+'">'+list.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</optgroup>').join('')}</select></label>
 <button class="ghost" type="button" id="newClass">${ic('plus')} Novo curso</button></div>
 <div class="editWork"><section class="previewSide"><div class="row spread"><strong>Prévia</strong><small id="draftState" role="status">Versão atual</small></div>
 <div id="designPreview"></div>
 <p class="editorNote">${ic('lock')} Só o conteúdo oficial aparece neste editor. Mensagens, rascunhos e dados dos aquaristas ficam fora da prévia.</p></section>
 <form id="visualForm"><div id="editFields"></div><p id="editError" role="alert" hidden></p>
 <div class="editActions"><button class="link" id="restoreDesign" type="button">Restaurar padrão</button><button class="primary" id="saveDesign" type="submit" disabled>Publicar</button></div></form></div>`,'visualEditor')
 dialog.addEventListener('close',handleClose)
 const q=sel=>dialog.querySelector(sel)
 const select=q('#editSection'),form=q('#visualForm'),fields=q('#editFields'),preview=q('#designPreview'),status=q('#draftState'),submit=q('#saveDesign'),error=q('#editError')
 function displayError(message=''){error.textContent=message;error.hidden=!message}
 function change(){
  dirty=true
  submit.disabled=busy
  status.textContent='Alterações na prévia'
  displayError()
 }
 function lock(on){
  busy=on
  submit.disabled=on||!dirty
  for(const el of [select,q('#newClass'),q('#restoreDesign'),q('.dismiss')])el.disabled=on
  fields.inert=on
 }
 function show(){
  const picture=editingImage?url||illustration(slot,{image:editingImage}):''
  const image=(name,fallback)=>slot===name?picture||fallback:illustration(name)||fallback
  const palette={...defaults.palette,...theme.palette,...(kind==='palette'?values:{})}
  const value=(k,name=kind)=>esc((kind===name?values[k]:theme[name]?.[k])||defaults[name]?.[k]||'')
  const back=image('background','./agua-vertical.webp?v=230')
  preview.style.backgroundImage='linear-gradient(#03222c33,#031e26aa),url("'+back+'")'
  preview.style.color=palette.paper
  preview.style.backgroundColor=palette.ink
  preview.style.setProperty('--preview-pane',palette.glass+'e6')
  const logo='<img class="sampleLogo" alt="Aqua-Brasil" src="'+esc(image('logo','./marca.svg?v=230'))+'">'
  const mascot='<img class="sampleIcon" alt="Mascote" src="'+esc(image('mascot','./oscar-320.webp?v=230'))+'">'
  const action=title=>'<span class="sampleAction" style="background:'+palette.button+';color:'+palette.buttonText+'">'+title+'</span>'
  let html=''
  if(['logo','background','mascot','entry','palette'].includes(kind)){
   html=mascot+logo+'<div class="sampleLine">'+value('tagline','entry')+'</div><div class="samplePane"><strong>'+value('title','entry')+'</strong><p style="color:'+palette.dim+'">'+value('intro','entry')+'</p>'+action(value('login','entry'))+'<span class="sampleLine" style="color:'+palette.mint+'">'+value('create','entry')+'</span></div>'
  }else if(kind==='menu'){
   html=logo+'<div class="samplePane sampleMenu">'+Object.keys(values).map(k=>'<span>'+value(k)+'</span>').join('')+'</div>'
  }else if(kind==='community'){
   html=logo+'<div class="samplePane"><strong>'+value('title')+'</strong><p>'+value('headline')+'</p><p>'+value('body')+'</p>'+action(value('post'))+'</div>'
  }else{
   const course=courses.find(c=>c.id===id),n=library.fish.findIndex(f=>f.id===id)
   const fishArt=n>0?'gridPic':'oscar'
   const style=picture?'background-image:url('+esc(picture)+');background-size:cover;background-position:center':kind==='fish'&&n>0?'--x:'+(n-1)%3*50+'%;--y:'+([0,46.8,100][Math.floor((n-1)/3)])+'%':''
   const art=kind==='home'?'oscar':kind==='contest'?'sampleContest':kind==='course'?'courseArt '+course.art:fishArt
   const summary=kind==='home'?value('latin')+'<p>'+value('facts')+'</p>':kind==='contest'?value('invite'):kind==='fish'?value('latin')+'<p>'+value('mood')+' · '+value('water')+' · pH '+value('ph')+'</p>':value('level')+' · '+value('tag')
   html='<div class="samplePhoto '+art+'" style="'+style+'"></div><div class="samplePane"><strong>'+value(kind==='fish'?'name':'title')+'</strong><p>'+summary+'</p>'+(['home','contest'].includes(kind)?action(value('cta')):'')+'</div>'
  }
  preview.innerHTML=html
 }
 function fill(reset=false){
  version++
  displayError()
  dispose()
  select.value=slot
  ;[kind,id]=slot.split('.')
  const course=courses.find(c=>c.id===id)
  const original=library.courses.find(c=>c.id===id)||courseOriginals.find(c=>'autor'+c.id===id)
  base=defaults[kind]||{}
  if(kind==='course')base={title:original?.title||raw(course.title),level:original?.level||raw(course.level),tag:original?.tag||'Do autor'}
  if(kind==='fish'){
   const fish=library.fish.find(f=>f.id===id)
   base=Object.fromEntries(['name','latin','mood','water','ph','temp','about','space','mix'].map(k=>[k,fish[k]]))
  }
  editingImage=reset?null:published[slot]?.image
  values=Object.fromEntries(Object.entries(base).map(([key,v])=>[key,reset?v:published[slot]?.[key]||v]))
  dirty=reset
  submit.disabled=!dirty
  status.textContent=reset?'Padrão na prévia':'Versão atual'
  const field=(key,i)=>{
   const title=labels[kind][i],v=esc(values[key])
   if(kind==='palette')return '<label class="paintField"><input type="color" name="'+key+'" value="'+v+'"><span>'+title+'<small>'+v.toUpperCase()+'</small></span></label>'
   const len=limits[kind][i]
   return '<label>'+title+(key==='water'?'<select name="water">'+['Doce','Salgada'].map(w=>'<option '+(w===v?'selected':'')+'>'+w+'</option>').join('')+'</select>':len>100?'<textarea required name="'+key+'" rows="'+(len>500?5:2)+'" maxlength="'+len+'">'+v+'</textarea>':'<input name="'+key+'" required maxlength="'+len+'" value="'+v+'">')+'</label>'
  }
  fields.innerHTML=(images.includes(kind)?'<div class="imageChooser"><label class="ghost">'+ic('photo')+'Escolher imagem<input class="sr" type="file" id="brandFile" accept="image/jpeg,image/png,image/webp"></label><button type="button" class="link" id="defaultPhoto" '+(!editingImage?'hidden':'')+'>Usar original</button></div><small>JPG, WebP ou PNG de até 14 MB. Para transparência, use PNG ou WebP.</small>':'')+
  (['logo','background','mascot','palette','entry'].includes(kind)?'<small>Esta seção também aparece antes do login.</small>':'')+
  '<div class="'+(kind==='palette'?'colorFields':'textFields')+'">'+Object.keys(base).map(field).join('')+'</div>'+
  (kind==='course'?'<div class="lessonsEdit"><h3>Aulas e vídeos</h3>'+course.lessons.map((l,i)=>'<button type="button" class="line" data-lesson="'+i+'"><span>'+l.title+'</span>'+ic('edit')+'</button>').join('')+'<button type="button" data-lesson="new" class="ghost">'+ic('plus')+'Adicionar aula</button></div>':'')
  show()
 }
 function leave(){return !busy&&(!dirty||confirm('Descartar as alterações desta prévia?'))}
 select.onchange=()=>{if(!leave()){select.value=slot;return}slot=select.value;fill()}
 q('#restoreDesign').onclick=()=>fill(true)
 q('#newClass').onclick=()=>{if(leave()){handleClose();lesson('','new')}}
 fields.onclick=e=>{
  const button=e.target.closest('[data-lesson]')
  if(button&&leave()){handleClose();lesson(id,button.dataset.lesson)}
  if(e.target.id==='defaultPhoto'){dispose();editingImage=null;e.target.hidden=true;change();show()}
 }
 fields.oninput=({target})=>{
  if(!Object.hasOwn(values,target.name))return
  values[target.name]=target.value
  if(kind==='palette')target.parentElement.querySelector('small').textContent=target.value.toUpperCase()
  change();show()
 }
 fields.onchange=async({target})=>{
  if(target.id!=='brandFile'||!target.files?.length)return
  const picked=target.files[0],generation=version
  target.value=''
  if(!['image/png','image/webp','image/jpeg'].includes(picked.type)||picked.size>14*1024**2){displayError('Use uma imagem JPG, PNG ou WebP de até 14 MB.');return}
  lock(true)
  status.textContent='Preparando imagem…'
  try{
   const data=await processPhoto(picked,kind==='mascot'?'avatar':'official')
   if(generation!==version||!form.isConnected)return
   dispose();file=data;url=URL.createObjectURL(file);editingImage={}
   q('#defaultPhoto').hidden=false
   change();show()
  }catch{status.textContent='Imagem indisponível';displayError('Não foi possível abrir esta imagem. Escolha outra.')}
  finally{if(form.isConnected)lock(false)}
 }
 form.onsubmit=async e=>{
  e.preventDefault();e.stopPropagation()
  if(!dirty||busy)return
  const changes=Object.fromEntries(Object.entries(values).filter(([k,v])=>v!==base[k]))
  lock(true);status.textContent='Publicando…'
  try{
   await publish(slot,changes,file,editingImage?.key,pct=>status.textContent='Enviando '+pct+'%')
   handleClose()
  }catch(e){if(form.isConnected){lock(false);status.textContent='Confira a prévia';displayError(e.message)}}
 }
 fill()
}
