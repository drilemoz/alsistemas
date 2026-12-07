'use strict'
const $ = id => document.getElementById(id)
let csrf = ''
let devicesGeneration = 0
let updateMethod = 'github'
let bootstrap = ''
let challenge = ''
let noticeTimeout = null
let auditEvents = []
let auditFilter = 'all'
const shown = name => { if(name!=='dashboard') { syncClear(); devicesClear(); overviewDevicesClear(); } for (const id of ['setup', 'login', 'dashboard']) $(id).classList.toggle('hidden', id !== name) }
function notice(text, error = false) {
  if (noticeTimeout) clearTimeout(noticeTimeout)
  $('message').textContent = text
  $('message').className = 'message' + (error ? ' error' : '')
  // Feedback transitório: não permanece em todas as abas após a ação.
  if (!error) noticeTimeout = setTimeout(clearNotice, 7000)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
function clearNotice() {
  if (noticeTimeout) clearTimeout(noticeTimeout)
  noticeTimeout = null
  $('message').classList.add('hidden')
}
function confirmAction(detail, label) {
  const dialog = $('confirm-dialog')
  if (dialog.open) return Promise.resolve(false)
  $('confirm-detail').textContent = detail
  $('confirm-accept').textContent = label
  // Só a submissão do botão explícito aprova. Fechar encerra como cancelado.
  dialog.returnValue = ''
  return new Promise(resolve => {
    const form = dialog.querySelector('form')
    const finish = approved => {
      form.removeEventListener('submit', submitChoice)
      dialog.removeEventListener('close', closed)
      resolve(approved)
    }
    const closed = () => finish(false)
    const submitChoice = event => {
      event.preventDefault()
      const approved = event.submitter === $('confirm-accept')
      finish(approved)
      dialog.close()
    }
    form.addEventListener('submit', submitChoice)
    dialog.addEventListener('close', closed, { once: true })
    dialog.showModal()
  })
}
async function api(url, method = 'GET', payload, { timeoutMs = 0 } = {}) {
  const response = await fetch(url, { method, credentials: 'same-origin',
    ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    ...(method === 'GET' ? { cache: 'no-store' } : {}), headers: {
    ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(csrf ? { 'X-CSRF-Token': csrf } : {})
  }, body: payload === undefined ? undefined : JSON.stringify(payload) })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) { const error = new Error(data.error || `HTTP ${response.status}`); error.httpStatus = response.status; throw error }
  return data
}
function node(tag, text, className = '') {
  const elem = document.createElement(tag)
  elem.textContent = text
  if (className) elem.className = className
  return elem
}
function appendLine(where, left, right, rightClass = '') {
  const row = node('div', '', 'line')
  row.append(node('div', left), node('div', right, rightClass))
  where.append(row)
}
const serviceVisuals = {
  nginx: { icon: 'globe', label: 'Nginx', description: 'Servidor web' },
  'php8.3-fpm': { icon: 'code', label: 'PHP 8.3-FPM', description: 'Processamento PHP' },
  mariadb: { icon: 'database', label: 'MariaDB', description: 'Banco de dados' },
  'alsistemas-vps': { icon: 'server', label: 'AL Sistemas', description: 'Painel administrativo' }
}
function serviceCard(container, name, state, extra = '') {
  const service = serviceVisuals[name] || { icon: 'server', label: name, description: 'Serviço do sistema' }
  const active = state === 'active'
  const card = node('div', '', 'service-card')
  const glyph = node('span', '', 'service-icon')
  glyph.append(iconGraphic(service.icon))
  const body = node('div', '', 'service-main')
  body.append(node('strong', service.label), node('span', service.description + (extra ? ` · ${extra}` : ''), 'small muted'))
  card.append(glyph, body, node('span', active ? 'Ativo' : (state === 'inactive/unknown' ? 'Indisponível' : state), active ? 'status-chip status-ok' : 'status-chip status-issue'))
  container.append(card)
}
const bytes = n => n >= 1073741824 ? `${(n/1073741824).toFixed(1)} GiB` : `${(n/1048576).toFixed(0)} MiB`
function iconGraphic(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use')
  use.setAttribute('href', `#i-${name}`)
  svg.append(use)
  return svg
}
function hostFact(label,value,icon) {
  const row=node('div','','host-system-row')
  const term=node('dt','','host-fact-label small muted')
  const glyph=node('span','','host-fact-icon')
  glyph.append(iconGraphic(icon))
  term.append(glyph,node('span',label,'break-text'))
  row.append(term,node('dd',String(value||'Indisponível'),'host-fact-value small break-text'))
  return row
}
function metric(title, value, icon, usage=null, foot='') {
  const card = node('div', '', 'stat host-metric')
  const label = node('div', '', 'stat-label')
  label.append(iconGraphic(icon), node('span', title))
  card.append(label, node('strong', value))
  if (Number.isFinite(usage)) {
    const bar=node('progress','','host-meter')
    bar.max=100;bar.value=Math.max(0,Math.min(100,usage))
    bar.setAttribute('aria-label',title+' utilizado')
    if (usage>=90) bar.classList.add('high')
    card.append(bar)
  } else card.append(node('span','','host-meter-placeholder'))
  if (foot) card.append(node('small',foot,'muted break-text'))
  $('metrics').append(card)
}
const hostPercent = (available,total) => Number.isFinite(available) && Number.isFinite(total) && total>0 ? Math.round(100*(total-available)/total) : null
const hostShortDate = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}) : 'Indisponível'
const hostTimeOnly = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}) : 'Não informado'
let hostSample=null, hostSiteSample=null, hostReboot=null, hostRequest=0, hostPoll, hostPollId=0, hostSending=false
const hostUptime = value => {
  if (!Number.isFinite(value) || value < 0) return null
  const parts = [Math.floor(value/86400), Math.floor(value%86400/3600), Math.floor(value%3600/60)]
  return parts.map((n,i)=>n ? n+['d','h','min'][i] : '').filter(Boolean).join(' ') || 'menos de 1 min'
}
const hostBytePair = (available,total) => Number.isFinite(available) && Number.isFinite(total)
  ? bytes(available)+' / '+bytes(total) : 'Indisponível'
function renderMetrics(m) {
  hostSample=m
  const {ram,disk,swap}=m
  const uptime=hostUptime(m.uptimeSeconds)
  $('metrics').replaceChildren()
  $('overview-host').textContent=m.hostname||'VM Linux'
  $('overview-uptime').textContent=uptime?'Ligada há '+uptime:'Tempo ligado indisponível'
  $('overview-sample-time').textContent='Leitura local · '+hostTimeOnly(m.timestamp)
  metric('CPU',Number.isFinite(m.cpuPercent)?m.cpuPercent+'%':'Sem amostra','cpu',m.cpuPercent,Number.isFinite(m.cpuCount)?m.cpuCount+' vCPU':'')
  metric(ram.source==='free'?'RAM livre':'RAM disponível',hostBytePair(ram.available,ram.total),'memory',hostPercent(ram.available,ram.total))
  metric('Disco livre',hostBytePair(disk.free,disk.total),'disk',hostPercent(disk.free,disk.total))
  metric('Swap livre',swap.total===0?'Sem swap':hostBytePair(swap.free,swap.total),'updates',hostPercent(swap.free,swap.total))
  const details=[]
  const put=(key,value,icon)=>details.push(hostFact(key,value,icon))
  put('Host',m.hostname,'server')
  if(m.system?.kernel) put('Kernel Linux',m.system.kernel,'terminal')
  if(m.bootedAt) put('Último boot',hostShortDate(m.bootedAt),'backup')
  put('Em execução',uptime,'clock')
  if(Number.isFinite(m.disk?.inodes?.total) && m.disk.inodes.total>0 && Number.isFinite(m.disk.inodes.free)) put('Inodes livres',m.disk.inodes.free.toLocaleString('pt-BR')+' / '+m.disk.inodes.total.toLocaleString('pt-BR'),'disk')
  if(Array.isArray(m.loadAverage)) put('Carga média · 1 / 5 / 15 min',m.loadAverage.map(value=>Number(value).toFixed(2)).join(' / '),'activity')
  if(m.system?.interfacesAvailable===false) put('Rede','Interfaces indisponíveis nesta leitura','network')
  else for(const item of m.system?.interfaces||[]) put(item.name+' · '+item.family,item.address,'network')
  $('overview-details-status').hidden=true
  $('overview-system-info').replaceChildren(...details)
  $('overview-services').replaceChildren()
  for (const [name,status] of Object.entries(m.services||{})) serviceCard($('overview-services'),name,status)
  renderHostAlerts()
}
function renderHostAlerts() {
  if(!hostSample) return
  const m=hostSample, alerts=[]
  const resource=m.resourceHealth
  if (!resource) {
    if(m.ram.source!=='free' && m.ram.total>0 && Number.isFinite(m.ram.available) && m.ram.available/m.ram.total<.12) alerts.push('Pouca RAM disponível')
    if(m.disk.total>0 && Number.isFinite(m.disk.free) && m.disk.free/m.disk.total<.1) alerts.push('Pouco espaço disponível no disco')
    const inactive=Object.entries(m.services||{}).filter(([name,state])=>state!=='active' && (name==='nginx' || name==='alsistemas-vps' || !['inactive/unknown','unknown'].includes(state)))
    if(inactive.length) alerts.push('Verificar '+inactive.map(([name])=>serviceVisuals[name]?.label||name).join(', '))
  }
  if(m.system?.rebootRequired) alerts.push('O Linux sinalizou reinício pendente')
  for(const task of m.maintenance?.busy||[]) alerts.push(task+' em andamento')
  for(const site of hostSiteSample?.sites||[]) {
    if((site.https && !site.https.certificate?.valid) || (site.https?.status>=500 || !site.https && site.http && (!site.http.status || site.http.status>=500)))
      alerts.push('Verificar '+site.name)
    else if(site.https?.certificate?.expiresAt && Date.parse(site.https.certificate.expiresAt)-Date.now()<14*86400000)
      alerts.push('Certificado perto do vencimento em '+site.name)
  }
  const banner=$('overview-alerts')
  const rows=Array.isArray(resource?.alerts)?resource.alerts:[]
  const unknown=Array.isArray(resource?.unavailable)?resource.unavailable:[]
  const critical=rows.filter(row=>row.severity==='critical').length
  banner.hidden=false
  banner.classList.toggle('needs-attention',!!(rows.length||alerts.length||unknown.length))
  const title=critical?`${critical} alerta(s) crítico(s)`:rows.length||alerts.length?'Pontos de atenção':unknown.length?'Verificação parcial':'Sem alertas na última leitura'
  const content=[node('strong',title)]
  const list=node('ul','','host-resource-alert-list')
  for(const row of rows) {
    const item=node('li','','break-text')
    item.append(node('strong',(row.severity==='critical'?'Crítico · ':'Atenção · ')+row.message,row.severity==='critical'?'bad':''),node('span',row.suggestion,'small muted'))
    list.append(item)
  }
  for (const message of alerts) list.append(node('li',message,'break-text'))
  if(rows.length||alerts.length) content.push(list)
  if(unknown.length) content.push(node('p','Sem confirmação: '+unknown.join(', ')+'.','small muted break-text'))
  if(!hostSiteSample) content.push(node('p','Teste dos sites ainda não concluído.','small muted'))
  else content.push(node('p','Sites: último teste local às '+hostTimeOnly(hostSiteSample.checkedAt)+'. Use Atualizar para repetir.','small muted'))
  banner.replaceChildren(...content)
}
function hostProbeLabel(probe) {
  if (!probe?.status) return 'Sem resposta'
  if(probe.status===405) return '405 · HEAD recusado'
  if(probe.status>=300 && probe.status<400) return probe.status+' · Redireciona'
  return String(probe.status)
}
function renderHostSites(data) {
  hostSiteSample=data
  const out=$('overview-sites')
  const checked=data.sites.length
  const local='Teste local · '+hostTimeOnly(data.checkedAt)
  $('overview-sites-meta').textContent=checked ? local+(data.total>checked?' · '+checked+' de '+data.total:'') : 'Nenhum site detectado no Nginx.'
  $('overview-sites-dialog-meta').textContent=checked ? local+'. Não verifica DNS público ou acesso pela internet.' : 'Nenhum site com configuração local identificada.'
  const counts={responding:0,restricted:0,attention:0}
  for (const site of data.sites) {
    const best=site.https||site.http
    if (!best?.status || (site.https && !best.certificate?.valid) || best.status>=500) counts.attention++
    else if ([401,403].includes(best.status)) counts.restricted++
    else if (best.status>=200 && best.status<400) counts.responding++
    else counts.attention++
  }
  $('overview-site-counts').replaceChildren(
    ...(counts.responding ? [node('span',counts.responding+' com resposta 2xx/3xx','pill good')] : []),
    ...(counts.restricted ? [node('span',counts.restricted+' com acesso restrito','pill muted')] : []),
    ...(counts.attention ? [node('span',counts.attention+' para verificar','pill bad')] : []))
  out.replaceChildren(...data.sites.map(site=>{
    const row=node('article','','host-site')
    const main=node('div','','host-site-main')
    main.append(node('strong',site.name,'break-text'))
    const badges=node('div','','host-site-badges')
    for(const [label,value] of [['HTTP',site.http],['HTTPS',site.https]]) if(value) {
      const secure=label==='HTTPS'
      const good=value.status>=200 && value.status<400 && (!secure || value.certificate?.valid)
      const warning=!!value.status && secure && !value.certificate?.valid
      badges.append(node('span',label+' · '+hostProbeLabel(value)+(warning?' · TLS inválido':''),'pill '+(good?'good':warning||!value.status||value.status>=500?'bad':'muted')))
    }
    main.append(badges)
    const certificate=site.https?.certificate
    if(certificate?.expiresAt) main.append(node('small','Certificado vence em '+hostShortDate(certificate.expiresAt),'muted break-text'))
    else if(site.https) main.append(node('small','Certificado não verificado.','muted'))
    row.append(main)
    const route='project/'+site.project+'/runtime-logs'
    if(validAppRoute(route)) {
      const logs=node('button','Logs','outline button-small')
      logs.type='button';logs.setAttribute('aria-label','Logs de '+site.name)
      logs.addEventListener('click',()=>navigateApp(route));row.append(logs)
    }
    return row
  }))
  renderHostAlerts()
}
let ec2Request=0, ec2FromLocal=false
let ebsRequest=0, ebsTimer, ebsPosting=false, ebsCanCreate=false
const ec2Lifecycle={pending:'Iniciando',running:'Em execução','shutting-down':'Encerrando',terminated:'Encerrada',stopping:'Parando',stopped:'Parada'}
const ec2Health={ok:'Normal',impaired:'Falha detectada',initializing:'Inicializando','insufficient-data':'Dados insuficientes','not-applicable':'Não aplicável'}
const ec2Disks={attached:'Conectado',attaching:'Conectando',detaching:'Desconectando',detached:'Desconectado'}
const ec2Reasons={cli_missing:'AWS CLI v2 não detectada.',role_missing:'Perfil IAM não está disponível.',
  access_denied:'O perfil IAM não tem a permissão necessária.',not_reported:'A AWS não retornou dados para esta instância.',
  unavailable:'A API da AWS não respondeu à consulta.'}
function resetEc2View() {
  for(const id of ['host-ec2-cards','host-ec2-fields','host-ec2-network','host-ec2-checks','host-ec2-volumes']) $(id).replaceChildren()
  for(const id of ['host-ec2-content','host-ec2-checks-section','host-ec2-volumes-section','host-ec2-network-note','host-ec2-console','host-ec2-setup']) $(id).hidden=true
  $('host-ec2-console').removeAttribute('href')
  $('host-ec2-updated').textContent=''
  $('host-ec2-mode').textContent='Amazon EC2'
}
const ebsOpen=()=>$('host-ec2-dialog').open&&!$('ec2-snapshots-panel').hidden
const ebsStates={pending:'Em andamento',completed:'Concluído',error:'Falhou',recoverable:'Recuperável',recovering:'Recuperando'}
function toggleEbsPanel(open,load=true){
  clearTimeout(ebsTimer)
  ebsRequest++
  ebsCanCreate=false
  $('ec2-snapshots-panel').hidden=!open
  $('ec2-snapshots-open').setAttribute('aria-expanded',String(open))
  $('ec2-snapshots-open').textContent=open?'Ocultar snapshots':'Ver snapshots'
  $('ec2-snapshots-create').disabled=true
  $('ec2-snapshots-confirm').hidden=true
  $('ec2-snapshots-refresh').disabled=false
  $('ec2-snapshots-feedback').textContent=''
  $('ec2-snapshots-list').replaceChildren()
  if(open&&load)void loadEbsSnapshots()
}
async function loadEbsSnapshots(){
  if(!csrf||!ebsOpen())return
  clearTimeout(ebsTimer)
  const request=++ebsRequest, session=csrf
  const current=()=>request===ebsRequest&&session===csrf&&ebsOpen()
  const status=$('ec2-snapshots-status'), list=$('ec2-snapshots-list')
  const create=$('ec2-snapshots-create'), refresh=$('ec2-snapshots-refresh')
  ebsCanCreate=false
  create.disabled=refresh.disabled=true
  status.textContent='Consultando a AWS…'
  try{
    const result=await api('/api/host/ec2/snapshots','GET',undefined,{timeoutMs:24000})
    if(!current())return
    list.replaceChildren()
    if(result.state!=='ok'){
      status.textContent=result.error||'Não foi possível consultar os snapshots.'
      $('ec2-snapshots-confirm').hidden=true
      return
    }
    const rows=result.snapshots||[]
    const pending=rows.some(item=>item.status==='pending')
    ebsCanCreate=!pending
    if(pending)$('ec2-snapshots-confirm').hidden=true
    status.textContent=pending?'Há um snapshot em andamento. A lista atualiza sozinha.':
      !rows.length?'Ainda não há snapshots para este disco.':
        result.more?'Mostrando até 50 resultados da AWS. Veja a lista completa no console.':'Snapshots disponíveis para este disco.'
    for(const item of rows){
      const li=node('li','','ec2-volume ec2-snapshot-row'), left=node('div')
      left.append(node('strong',item.id,'small break-text'))
      if(item.startedAt)left.append(node('div',hostShortDate(item.startedAt),'small muted'))
      const state=[ebsStates[item.status]||'Estado não informado',item.status==='pending'?item.progress:null].filter(Boolean).join(' · ')
      li.append(left,node('span',state,'ec2-pill'))
      list.append(li)
    }
    if(pending)ebsTimer=setTimeout(()=>void loadEbsSnapshots(),15000)
  } catch(error){
    if(current()){
      list.replaceChildren()
      $('ec2-snapshots-confirm').hidden=true
      status.textContent=error.httpStatus===401?'Entre novamente para consultar os snapshots.':'Não foi possível atualizar a lista agora.'
    }
  } finally{
    if(current()){
      refresh.disabled=false
      create.disabled=ebsPosting||!ebsCanCreate
    }
  }
}
$('ec2-snapshots-open').addEventListener('click',()=>toggleEbsPanel(!ebsOpen()))
$('ec2-snapshots-refresh').addEventListener('click',()=>void loadEbsSnapshots())
$('ec2-snapshots-create').addEventListener('click',()=>{
  if(!ebsCanCreate||ebsPosting)return
  $('ec2-snapshots-confirm').hidden=false
  $('ec2-snapshots-cancel').focus()
})
$('ec2-snapshots-cancel').addEventListener('click',()=>{
  $('ec2-snapshots-confirm').hidden=true
  $('ec2-snapshots-create').focus()
})
$('ec2-snapshots-submit').addEventListener('click',async()=>{
  if(!ebsCanCreate||ebsPosting||!ebsOpen())return
  const feedback=$('ec2-snapshots-feedback'), session=csrf
  const sameView=()=>session===csrf&&ebsOpen()
  ebsPosting=true
  $('ec2-snapshots-confirm').hidden=true
  $('ec2-snapshots-create').disabled=true
  feedback.textContent='Solicitando o snapshot à AWS…'
  try {
    const data=await api('/api/host/ec2/snapshots','POST',{confirm:'CRIAR_SNAPSHOT'},{timeoutMs:41000})
    if(sameView())feedback.textContent='Solicitação aceita pela AWS · '+data.snapshot.id
  } catch(error){
    if(sameView())feedback.textContent=error.httpStatus?error.message:'Não recebemos confirmação. Consulte a lista antes de tentar novamente.'
  } finally {
    ebsPosting=false
    if(sameView())void loadEbsSnapshots()
  }
})
function paintEc2(data) {
  const {identity,checks,resources}=data
  const row=(target,label,value,icon)=>$(target).append(hostFact(label,value,icon))
  const cards=$('host-ec2-cards')
  for(const [label,value,icon] of [['Tipo',identity.instanceType,'cpu'],['Zona',identity.zone,'pin'],['Estado na AWS',ec2Lifecycle[checks?.instanceState],'activity']]){
    const card=node('div','','ec2-card')
    const title=node('div','','ec2-card-label small muted')
    title.append(iconGraphic(icon),node('span',label,'break-text'))
    card.append(title,node('strong',value||'Não consultado','break-text'))
    cards.append(card)
  }
  row('host-ec2-fields','ID da instância',identity.instanceId,'list')
  row('host-ec2-fields','Região',identity.region,'pin')
  if(identity.launchedAt)row('host-ec2-fields','Lançamento',hostShortDate(identity.launchedAt),'clock')
  row('host-ec2-network','IPv4 privado',identity.privateIp,'lock')
  row('host-ec2-network','IPv4 público',identity.publicIp || (identity.publicIpState==='not_assigned'?'Não atribuído':null),'globe')
  const full=checks?.state==='ok'&&resources?.state==='ok'
  $('host-ec2-mode').textContent=full?'Dados da AWS':'Dados parciais'
  $('host-ec2-updated').textContent='Consulta · '+hostShortDate(data.checkedAt)
  if(checks?.state==='ok'){
    $('host-ec2-checks-section').hidden=false
    row('host-ec2-checks','Sistema',ec2Health[checks.system],'activity')
    row('host-ec2-checks','Instância',ec2Health[checks.instance],'server')
    if(checks.ebs)row('host-ec2-checks','EBS',ec2Health[checks.ebs],'disk')
  }
  if(resources?.state==='ok') {
    row('host-ec2-network','VPC',resources.vpc,'cloud')
    row('host-ec2-network','Sub-rede',resources.subnet,'network')
    for(const group of resources.groups||[]) row('host-ec2-network','Grupo de segurança',group,'shield')
    const list=$('host-ec2-volumes')
    $('host-ec2-volumes-section').hidden=false
    for(const volume of resources.volumes||[]){
      const item=node('li','','ec2-volume')
      item.append(node('strong',volume.id,'break-text'),
        node('span',[volume.root?'Disco raiz':null,volume.device,ec2Disks[volume.status]].filter(Boolean).join(' · '),'small muted break-text'))
      list.append(item)
    }
    if(!list.hasChildNodes())list.append(node('li','Nenhum volume EBS retornado.','small muted'))
  } else if(checks?.state==='ok') {
    $('host-ec2-network-note').hidden=false
    $('host-ec2-network-note').textContent='Inventário de rede e discos indisponível. '+(ec2Reasons[resources?.state]||'')
  }
  $('host-ec2-setup').hidden=!['cli_missing','role_missing','access_denied'].includes(checks?.state)
    &&!['cli_missing','role_missing','access_denied'].includes(resources?.state)
  $('host-ec2-status').textContent=full?'Metadados e inventário específicos desta instância.':
    (checks?.state==='ok'?'Metadados e verificações carregados. O inventário não está completo.':
      'Metadados carregados. '+(ec2Reasons[checks?.state]||'Verificações da AWS indisponíveis.'))
  if(typeof data.consoleUrl==='string' &&
     /^https:\/\/(?:[a-z0-9-]+\.console\.aws\.amazon\.com|console\.amazonaws-us-gov\.com)\/ec2\/home\?region=[a-z0-9-]+#InstanceDetails:instanceId=i-[0-9a-f]+$/.test(data.consoleUrl)){
    const link=$('host-ec2-console')
    link.href=data.consoleUrl
    link.hidden=false
  }
  $('host-ec2-content').hidden=false
}
async function loadHostEc2() {
  if(!csrf)return
  const request=++ec2Request,session=csrf
  const button=$('host-ec2-refresh'),status=$('host-ec2-status')
  button.disabled=true
  resetEc2View()
  status.textContent='Consultando a instância local…'
  const current=()=>request===ec2Request&&session===csrf
  try{
    const data=await api('/api/host/ec2','GET',undefined,{timeoutMs:14500})
    if(!current())return
    if(data.state!=='metadata_ok'||!data.identity){
      status.textContent='Identidade EC2 indisponível. Verifique se esta VPS está na EC2 com IMDSv2 acessível.'
      return
    }
    paintEc2(data)
  } catch(error){
    if(current())status.textContent=error.httpStatus===401?'Entre novamente para consultar a AWS.':'Não foi possível consultar a AWS agora.'
  } finally{
    if(current())button.disabled=false
  }
}
for(const button of document.querySelectorAll('[data-ec2-dialog]')){
  button.addEventListener('click',()=>{
    ec2FromLocal=$('overview-details').open
    closePanelPopups()
    $('host-ec2-back').hidden=!ec2FromLocal
    $('host-ec2-dialog').showModal()
    $('host-ec2-dialog').querySelector('.popup-scroll').scrollTop=0
    void loadHostEc2()
  })
}
$('host-ec2-dialog').addEventListener('close',()=>{
  if($('host-ec2-dialog').open)return
  ec2Request++
  toggleEbsPanel(false)
  $('host-ec2-refresh').disabled=false
  if(!ec2FromLocal&&currentAppRoute==='overview')$('host-ec2-open').focus()
})
$('host-ec2-back').addEventListener('click',()=>{
  $('host-ec2-dialog').close()
  $('overview-details').showModal()
  $('overview-details').querySelector('[data-ec2-dialog]').focus()
})
$('host-ec2-refresh').addEventListener('click',()=>{
  toggleEbsPanel(false)
  void loadHostEc2()
})
const hostRebootKey='als-host-reboot-v1'
const hostRebootDismissKey='als-host-reboot-dismiss-v1'
const hostRebootWindow=240_000
let hostTrack=null, hostRecheck=null, hostCountdownTimer
const hostAwaiting=state=>['sending','scheduled','dispatching','reconnecting'].includes(state)
function storedHostTrack() {
  try {
    const row=JSON.parse(localStorage.getItem(hostRebootKey)||'null')
    return row && Number.isFinite(row.deadline) && Date.now()<row.deadline+86400_000 &&
      (row.target===null || Number.isFinite(row.target)) && (row.requestedAt===null || Number.isFinite(Date.parse(row.requestedAt))) ? row : null
  } catch { return null }
}
function saveHostTrack(track) {
  hostTrack=track
  try {
    if (track) {
      const json=JSON.stringify(track)
      if(localStorage.getItem(hostRebootKey)!==json) localStorage.setItem(hostRebootKey,json)
    } else localStorage.removeItem(hostRebootKey)
  } catch {}
}
function hostNoticeDismissed(state) {
  try { return !!state?.requestedAt && localStorage.getItem(hostRebootDismissKey)===state.requestedAt } catch { return false }
}
function paintRebootClock() {
  const clock=$('host-reboot-countdown')
  const remaining=hostTrack?.target ? Math.max(0,Math.ceil((hostTrack.target-Date.now())/1000)) : 0
  clock.hidden=hostReboot?.state!=='scheduled'||remaining===0
  if (!clock.hidden) clock.textContent='00:'+String(Math.min(59,remaining)).padStart(2,'0')
  else if (hostReboot?.state==='scheduled' && hostTrack?.target) paintHostReboot({...hostReboot,state:'dispatching'})
}
function paintHostReboot(state) {
  hostReboot=state
  const phase=state?.state
  const pending=hostAwaiting(phase)
  const busy=hostSample?.maintenance?.busy||[]
  const banner=$('overview-reboot-status'), note=$('host-reboot-note')
  const visible=!!phase && phase!=='idle' && (pending||!hostNoticeDismissed(state))
  banner.hidden=!visible
  banner.classList.toggle('needs-attention',['blocked','unconfirmed','offline','auth'].includes(phase))
  if (visible) {
    const title={sending:'Confirmando o pedido',scheduled:'Reinício previsto em',dispatching:'Aguardando a VPS voltar',
      reconnecting:'Aguardando a VPS voltar',rebooted:'Novo boot confirmado',blocked:'Reinício não executado',
      unconfirmed:'Reinício não confirmado',offline:'Ainda sem resposta da VPS',auth:'Entre para confirmar o reinício'}[phase]
    const copy=state.message||({sending:'Ainda não foi possível confirmar o agendamento.',
      scheduled:'O painel e os sites podem ficar indisponíveis.',
      dispatching:'Verificando automaticamente. A última leitura foi mantida.',
      reconnecting:'Sem conexão no momento. Tentando confirmar o novo boot…',
      rebooted:'O identificador mudou e a VPS respondeu.',
      unconfirmed:'O painel respondeu, mas não confirmou um novo boot.',
      offline:'Confira o console da AWS ou o SSH. O pedido não será reenviado.'})[phase]||''
    if ($('host-reboot-label').textContent!==title) $('host-reboot-label').textContent=title||'Status do reinício'
    if ($('host-reboot-copy').textContent!==copy) $('host-reboot-copy').textContent=copy
  }
  const details=$('host-reboot-details')
  details.hidden=!visible||!['blocked','unconfirmed','offline','auth'].includes(phase)
  if (details.hidden) details.open=false
  else {
    const when=state.requestedAt||hostTrack?.requestedAt
    const at=when?'Pedido registrado em '+hostShortDate(when)+'. ':''
    $('host-reboot-details-copy').textContent=at+'Só um novo boot comprova que a VPS reiniciou. Nenhum pedido é reenviado automaticamente.'
  }
  $('host-reboot-recheck').hidden=!['unconfirmed','offline','reconnecting','auth'].includes(phase)
  $('host-reboot-dismiss').hidden=!visible||!['rebooted','blocked'].includes(phase)
  $('host-reboot-open').disabled=hostSending||pending||!state?.canCheckBoot||busy.length>0||phase==='offline'||phase==='auth'
  note.textContent=pending?'Há um reinício em acompanhamento.':busy.length?'Aguarde as tarefas em andamento.':
    !state?.canCheckBoot?'Não foi possível verificar o boot do Linux.':'O painel e os sites ficam indisponíveis durante o reinício.'
  clearTimeout(hostCountdownTimer)
  if(visible && phase==='scheduled' && hostTrack?.target) {
    paintRebootClock()
    if(!clockSettled())hostCountdownTimer=setTimeout(tickHostReboot,250)
  } else $('host-reboot-countdown').hidden=true
}
function clockSettled() {return hostReboot?.state!=='scheduled'||!hostTrack?.target}
function tickHostReboot() {
  paintRebootClock()
  if(!clockSettled())hostCountdownTimer=setTimeout(tickHostReboot,250)
}
function receiveHostReboot(state, {poll=false}={}) {
  if (!state || typeof state.state!=='string') return
  const {state:phase,requestedAt}=state
  if (hostTrack && (phase==='idle' || (hostTrack.prior && requestedAt===hostTrack.prior))) {
    if(!poll) return
    if(!hostTrack.requestedAt && Date.now()-hostTrack.sentAt<25_000) return
    paintHostReboot({...state,state:'unconfirmed',message:'O servidor não encontrou o registro deste pedido.'})
    saveHostTrack(null)
    return
  }
  if (hostTrack?.requestedAt && requestedAt && Date.parse(requestedAt)<Date.parse(hostTrack.requestedAt)) return
  if (['scheduled','dispatching'].includes(phase)) {
    if (requestedAt && hostTrack?.requestedAt!==requestedAt && Number.isFinite(Date.parse(requestedAt))) {
      const now=Date.now(), server=Date.parse(state.serverTime)
      const delta=Number.isFinite(server)?server-Date.now():0
      const scheduled=Date.parse(state.scheduledFor)-delta
      const deadline=Date.parse(state.deadlineAt)-delta
      saveHostTrack({requestedAt, sentAt:hostTrack?.sentAt||now,
        target:Number.isFinite(scheduled)?Math.min(now+8000,scheduled):null,
        deadline:Number.isFinite(deadline)?Math.min(now+hostRebootWindow,deadline):now+hostRebootWindow})
    }
    if(!hostTrack)saveHostTrack({requestedAt:null,sentAt:Date.now(),target:null,deadline:Date.now()+hostRebootWindow})
    const canCount=phase==='scheduled' && hostTrack.target>Date.now()
    paintHostReboot({...state,state:canCount?'scheduled':phase==='scheduled'&&!hostTrack.target?'sending':'dispatching'})
    followHostReboot()
    return
  }
  if(!poll && hostTrack && ['reconnecting','offline','auth'].includes(hostReboot?.state) && requestedAt!==hostTrack.requestedAt) return
  if(hostTrack && ['rebooted','blocked','unconfirmed'].includes(phase)) saveHostTrack(null)
  paintHostReboot(state)
}
function followHostReboot(immediate=false) {
  if (!csrf || hostRecheck) return hostRecheck
  if(hostPoll && !immediate)return
  clearTimeout(hostPoll)
  const session=csrf, id=hostPollId
  const current=()=>session===csrf&&id===hostPollId
  async function check() {
    hostPoll=null
    if(!current())return
    $('host-reboot-recheck').disabled=true
    const work=api('/api/host/reboot','GET',undefined,{timeoutMs:4500})
    hostRecheck=work
    try {
      const next=await work
      if(!current())return
      receiveHostReboot(next,{poll:true})
      if(!hostTrack && next.state==='rebooted' && currentAppRoute==='overview') void loadDashboardOverview()
    } catch(error) {
      if(!current())return
      const ended=Date.now()>=(hostTrack?.deadline||0)
      if(error.httpStatus===401) paintHostReboot({state:'auth',message:'Sua sessão expirou. Reabra o painel e entre para retomar o acompanhamento.'})
      else if(ended)paintHostReboot({state:'offline'})
      else paintHostReboot({state:'reconnecting'})
    } finally {
      if(hostRecheck===work)hostRecheck=null
      if(current()){
        $('host-reboot-recheck').disabled=false
        if(hostTrack && hostAwaiting(hostReboot?.state) && Date.now()<hostTrack.deadline) followHostReboot()
      }
    }
  }
  if(immediate)return check()
  hostPoll=setTimeout(check,3200)
}
function resumeHostReboot() {
  hostTrack=storedHostTrack()
  if(hostTrack){
    const phase=Date.now()>=hostTrack.deadline?'offline':hostTrack.target>Date.now()?'scheduled':hostTrack.requestedAt?'dispatching':'sending'
    paintHostReboot({state:phase,requestedAt:hostTrack.requestedAt})
    void followHostReboot(true)
  } else if(currentAppRoute!=='overview') void followHostReboot(true)
}
$('host-reboot-recheck').addEventListener('click',()=>{
  if(hostReboot?.state==='auth')location.reload()
  else void followHostReboot(true)
})
$('host-reboot-dismiss').addEventListener('click',()=>{
  try { if(hostReboot?.requestedAt)localStorage.setItem(hostRebootDismissKey,hostReboot.requestedAt) } catch {}
  $('overview-reboot-status').hidden=true
})
window.addEventListener('storage',event=>{if(csrf&&event.key===hostRebootKey&&!hostSending)resumeHostReboot()})
window.addEventListener('online',()=>{if(csrf&&hostTrack)void followHostReboot(true)})
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&csrf&&hostTrack)void followHostReboot(true)})
// v2.0.20: projetos são páginas navegáveis. Nenhum dado sensível é colocado no endereço.
let knownProjects = new Map()
let projectCatalogLoaded = false
let projectCatalogError = ''
let projectCatalogRequest = null
let projectCatalogSession = 0
let projectTechRequest = 0
const projectOverviewCache = new Map()
const projectOverviewTtlMs = 30_000
const projectNumber = new Intl.NumberFormat('pt-BR')
let currentAppRoute = 'overview'
const mainTabs = new Set(['overview', 'projects', 'services', 'terminal', 'backups', 'updates', 'dependencies', 'integrations', 'domains', 'security', 'audit', 'help', 'modules', 'apis', 'mongo', 'github', 'vercel', 'sync', 'devices'])
const projectSections = new Set(['diagnostics', 'permissions', 'updates', 'backups', 'logs', 'progress'])
function appRouteFromUrl() {
  try { return decodeURIComponent(location.hash.replace(/^#/, '')) || 'overview' }
  catch { return 'overview' }
}
function validAppRoute(route) {
  if (mainTabs.has(route)) return true
  if (/^project\/(?!iguatama-teste(?:\/|$)|alsistemas(?:\/|$))(?![^/]*--)[a-z][a-z0-9-]{1,39}\/permissions$/.test(route)) return true
  if (/^project\/(?!iguatama-teste(?:\/|$)|alsistemas(?:\/|$))[A-Za-z0-9][A-Za-z0-9._-]{0,79}\/(?:insights|activity|runtime-logs|backup-center)$/.test(route)) return true
  const found = /^project\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})(?:\/(aws)(?:\/([a-z]+))?)?$/.exec(route)
  return !!found && (!found[2] || (found[1] === 'iguatamaonline' && (!found[3] || projectSections.has(found[3]))))
}
function showAppRoute(route, { keepPopup = null } = {}) {
  if (!validAppRoute(route)) route = 'projects'
  if (currentAppRoute !== route) {
    for (const id of ['confirm-dialog', 'external-auth-dialog', 'project-tech-dialog']) {
      if ($(id).open) $(id).close()
    }
    closePanelPopups(keepPopup)
  }
  if (currentAppRoute==='terminal' && route!=='terminal') terminalSetExpanded(false)
  if (currentAppRoute === 'devices' && route !== 'devices') devicesClear()
  if (currentAppRoute === 'overview' && route !== 'overview') overviewDevicesClear()
  currentAppRoute = route
  const genericPermissions = /^project\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/permissions$/.exec(route)
  const genericInformation = /^project\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/(insights|activity|runtime-logs|backup-center)$/.exec(route)
  const matched = genericPermissions || genericInformation || /^project\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})(?:\/(aws)(?:\/([a-z]+))?)?$/.exec(route)
  const page = genericPermissions ? 'project-permissions-general' : genericInformation ? 'project-' + genericInformation[2] : matched ? (!matched[2] ? 'project-detail' : matched[3] ? 'project-' + matched[3] : 'project-aws') : route
  for (const section of document.querySelectorAll('.tab-page')) section.classList.toggle('hidden', section.id !== `page-${page}`)
  const navTab = matched ? 'projects' : ['apis','mongo','github','vercel','sync','services','terminal','backups','dependencies','integrations'].includes(route) ? 'modules' : route
  if (page === 'overview') { void loadDashboardOverview(); void overviewDevicesRefresh() }
  else stopOverviewRefresh()
  if (page === 'services') {void updateDiagnostics();void loadTimers();void loadDatabase()}
  else if ($('database-panel').open) resetDatabaseView()
  if (page === 'backups') void updateBackups()
  if (page === 'audit') void loadAuditPage()
  if (page === 'projects' || page === 'project-detail') void loadProjectCatalog()
  for (const button of document.querySelectorAll('.side-nav [data-tab], .bottom-nav [data-tab]')) {
    const sectionTab = ['domains','updates','security','audit','help'].includes(route) && button.closest('.bottom-nav') ? 'modules' : navTab
    const active = button.dataset.tab === sectionTab
    button.classList.toggle('active', active)
    if (active) button.setAttribute('aria-current', 'page')
    else button.removeAttribute('aria-current')
  }
  if (matched && page === 'project-detail') renderProjectPage(matched[1])
  if (genericPermissions) void loadGeneralPermissions(genericPermissions[1])
  if (genericInformation && genericInformation[2] === 'insights') void loadProjectInsights(genericInformation[1])
  if (genericInformation && genericInformation[2] === 'activity') void loadProjectActivity(genericInformation[1])
  if (genericInformation && genericInformation[2] === 'runtime-logs') void loadProjectRuntimeLogs(genericInformation[1])
  if (genericInformation && genericInformation[2] === 'backup-center') void loadProjectBackupCenter(genericInformation[1])
  if (matched && matched[1] === 'iguatamaonline') {
    if (!externalUploading && (page === 'project-aws' || page === 'project-updates' || page === 'project-progress')) void checkExternalStatus({ follow: true })
    if (page === 'project-diagnostics' || page === 'project-backups' || page === 'project-updates') void reloadExternalInspection()
    if (page === 'project-updates') void refreshExternalRelease()
    if (page === 'project-logs') void loadExternalReport()
  }
  if (route === 'updates') {
    void loadUpdateInfo().catch(e => notice(e.message, true))
    void refreshRelease()
  }
  paintRelease()
  if (route === 'devices') void devicesRefresh()
  if (route === 'sync') void syncRefresh()
  if (route === 'apis') void refreshApisPage()
  if (route === 'vercel') void vercelRefresh()
  if (route === 'mongo') void refreshMongoPage()
  if (route === 'github') {void (async()=>{await Promise.all([developmentLoad(),githubLoadFavorites()]);if(currentAppRoute==='github'&&!githubBusy)await githubList(1)})()}
  if (route === 'dependencies') void refreshDependencies()
  if (route === 'domains') void openDomainsPage()
  if (route === 'integrations') refreshIntegrations().catch(e => notice(e.message, true))
  if (route === 'security') loadTrustedDevices().catch(e => notice(e.message, true))
  window.scrollTo({ top: 0, behavior: 'instant' })
}
function navigateApp(route, { replace = false, keepPopup = null } = {}) {
  if (!validAppRoute(route)) route = 'projects'
  const url = '#' + encodeURI(route)
  if (replace) history.replaceState({ alRoute: route }, '', url)
  else if (location.hash !== url) history.pushState({ alRoute: route, fromRoute: currentAppRoute }, '', url)
  clearNotice()
  showAppRoute(route, { keepPopup })
}
window.addEventListener('popstate', () => showAppRoute(appRouteFromUrl()))
window.addEventListener('hashchange', () => { if (appRouteFromUrl() !== currentAppRoute) showAppRoute(appRouteFromUrl()) })
function projectBack(fallback, allowed = [fallback]) {
  if (allowed.includes(history.state?.fromRoute)) history.back()
  else navigateApp(fallback)
}
for (const button of document.querySelectorAll('[data-project-back]')) {
  button.addEventListener('click', () => {
    const fallback = button.dataset.projectBack
    const igu = 'project/iguatamaonline'
    projectBack(fallback, fallback === igu + '/aws' ? [igu, igu + '/aws', igu + '/insights', igu + '/activity', igu + '/backup-center'] : [fallback])
  })
}
for (const button of document.querySelectorAll('[data-project-route]')) button.addEventListener('click', () => navigateApp(button.dataset.projectRoute === 'permissions' ? 'project/iguatamaonline/permissions' : 'project/iguatamaonline/aws/' + button.dataset.projectRoute))
function projectTechnology(type) {
  return { php: 'PHP', node: 'Node.js', static: 'HTML / estático' }[type] || 'Não identificada'
}
function projectAccess(item) {
  if (item.protected) return 'Protegido'
  if (item.managed) return 'Gerenciado'
  return item.capabilities?.files || item.capabilities?.updates ? 'Acesso limitado' : 'Somente leitura'
}
function projectNginx(sites, managedState) {
  if (sites.some(site => site.enabled)) return 'Configuração habilitada'
  if (sites.length || managedState === false) return 'Configuração desabilitada'
  if (managedState === true) return 'Configuração habilitada'
  return 'Não identificado'
}
function projectTool(title, icon, path, detail = '') {
  const button = node('button', '', 'project-tool')
  button.type = 'button'
  const badge = node('span', '', 'project-tool-icon')
  badge.append(iconGraphic(icon))
  const label = node('span')
  label.append(node('strong', title))
  if (detail) label.append(node('small', detail))
  const arrow = node('span', '›')
  arrow.setAttribute('aria-hidden', 'true')
  button.append(badge, label, arrow)
  button.addEventListener('click', () => typeof path === 'function' ? path() : navigateApp(path))
  return button
}
function renderProjectPage(name) {
  const item = knownProjects.get(name)
  const actions = $('project-detail-actions')
  const status = $('project-detail-status')
  actions.replaceChildren()
  $('project-tech-open').disabled = !item
  $('project-detail-retry').hidden = !!item || !projectCatalogError
  $('project-management-panel').hidden = true
  $('project-detail-subtitle').textContent = ''
  status.hidden = false
  if (!item) {
    $('project-details-title').textContent = name
    status.textContent = projectCatalogError ? 'Não foi possível carregar o projeto. Tente novamente.'
      : projectCatalogLoaded ? 'Projeto não encontrado.' : 'Carregando projeto…'
    return
  }
  $('project-details-title').textContent = item.displayName || item.name
  $('project-detail-subtitle').textContent = [item.domain, projectAccess(item)].filter(Boolean).join(' · ')
  if (item.protected) {
    status.textContent = 'Projeto protegido. As ferramentas administrativas não estão disponíveis aqui.'
    return
  }
  status.hidden = true
  const route = 'project/' + item.name
  const capabilities = item.capabilities || {}
  if (capabilities.files) actions.append(projectTool('Configurações do servidor','activity',()=>openUploadLimits(item),'Limites de upload Nginx e PHP'))
  if (capabilities.files) actions.append(projectTool('Arquivos', 'folder', route + '/permissions'))
  if (capabilities.hosting) {
    const publish = projectTool('Publicação e domínio','globe',() => openManagedHosting(item),'Enviar ZIP, testar DNS e acompanhar HTTPS')
    actions.append(publish)
  }
  if (capabilities.updates) actions.append(projectTool('Atualizar site', 'updates', route + '/aws/updates', 'ZIP ou GitHub'))
  if (capabilities.diagnostics) actions.append(
    projectTool('Diagnóstico', 'activity', route + '/insights'),
    projectTool('Central de diagnóstico', 'activity', () => openDiagnosticCenter(item), 'Relatório completo, consultas e reparos'),
    projectTool('Logs e erros', 'list', route + '/runtime-logs'),
    projectTool('Histórico', 'file', route + '/activity'),
  )
  if (capabilities.backups) actions.append(projectTool('Backups', 'backup',
    capabilities.updates ? route + '/aws/backups' : route + '/backup-center',
    capabilities.updates ? 'Código de produção' : 'Pasta public/',
  ))
  if (capabilities.siteState) {
    const label = item.enabled ? 'Desativar site' : 'Ativar site'
    const toggle = node('button', label, 'outline project-site-toggle')
    toggle.type = 'button'
    toggle.addEventListener('click', async () => {
      const enabled = !item.enabled
      if (!await confirmAction(`${label} ${item.name} no Nginx? Os arquivos serão preservados.`, label)) return
      toggle.disabled = true
      try {
        await api('/api/tasks', 'POST', { action: 'set_site_state', name: item.name, enabled })
        projectOverviewCache.delete(item.name)
        await loadProjectCatalog({ force: true })
        notice(`Site ${item.name} ${enabled ? 'ativado' : 'desativado'} no Nginx.`)
      } catch (error) { notice(error.message, true) }
      finally { toggle.disabled = false }
    })
    actions.append(toggle)
  }
  $('project-management-panel').hidden = !actions.childElementCount
}

// Diagnóstico local de cada projeto. A API informa quando o valor é parcial ou não verificado.
function projectReadableSize(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 'Indisponível'
  if (value < 1024) return value + ' B'
  const units = ['KiB', 'MiB', 'GiB', 'TiB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)) - 1)
  const precision = index === 0 ? 0 : 1
  return (value / (1024 ** (index + 1))).toLocaleString('pt-BR', { minimumFractionDigits: precision, maximumFractionDigits: precision }) + ' ' + units[index]
}
function projectInfoField(label, value, note = '') {
  const field = node('div', '', 'project-insight-card')
  field.append(node('span', label, 'small muted'), node('strong', String(value ?? 'Indisponível')))
  if (note) field.append(node('small', note, 'small muted'))
  return field
}
function getProjectOverview(name, { force = false } = {}) {
  const cached = projectOverviewCache.get(name)
  if (cached?.pending || (!force && cached && cached.expires > Date.now())) return cached.promise
  const entry = { pending: true, expires: 0 }
  entry.promise = api(`/api/projects/${encodeURIComponent(name)}/overview`, 'GET', undefined, { timeoutMs: 15_000 })
    .then(info => { entry.pending = false; entry.expires = Date.now() + projectOverviewTtlMs; return info }, error => {
      if (projectOverviewCache.get(name) === entry) projectOverviewCache.delete(name)
      throw error
    })
  projectOverviewCache.delete(name)
  projectOverviewCache.set(name, entry)
  if (projectOverviewCache.size > 40) projectOverviewCache.delete(projectOverviewCache.keys().next().value)
  return entry.promise
}
function projectSheetSection(title) {
  const section = node('section', '', 'project-tech-section')
  section.append(node('h3', title))
  return section
}
function renderProjectSheet(item, info) {
  const content = $('project-details-content')
  const sites = info?.sites?.map(site => ({ ...site, enabled: site.nginxEnabled, https: site.httpsConfigured, http: site.httpConfigured })) || item.sites || []
  const summary = projectSheetSection('Configuração')
  const facts = node('div', '', 'project-tech-facts')
  facts.append(
    projectInfoField('Tecnologia', projectTechnology(item.type), info?.php?.version ? 'PHP CLI ' + info.php.version : ''),
    projectInfoField('Acesso', projectAccess(item)),
    projectInfoField('Versão instalada', info ? info.version || 'Não identificada' : '—'),
    projectInfoField('Nginx', projectNginx(sites, info?.nginx?.enabled ?? item.enabled), 'Configuração local'),
  )
  summary.append(facts)
  const domainBox = projectSheetSection('Domínios')
  if (!sites.length) domainBox.append(node('p', 'Nenhum domínio identificado na configuração local.', 'small muted'))
  for (const site of sites) {
    const row = node('div', '', 'project-tech-site')
    const labels = node('div')
    const protocol = site.https ? 'HTTPS' : site.http ? 'HTTP' : 'Protocolo não identificado'
    labels.append(node('strong', site.name), node('small', protocol + (site.enabled ? '' : ' · Desabilitado'), 'small muted'))
    row.append(labels)
    if (site.enabled && site.url === (site.https ? 'https://' : 'http://') + site.name && (site.https || site.http)) {
      const open = node('a', 'Abrir', 'button-link outline button-small')
      open.href = site.url
      open.target = '_blank'
      open.rel = 'noopener noreferrer'
      open.setAttribute('aria-label', 'Abrir ' + site.name)
      row.append(open)
    }
    domainBox.append(row)
  }
  if (sites.length) domainBox.append(node('p', 'A configuração não confirma acesso público nem validade do certificado.', 'small muted'))
  const storage = projectSheetSection('Arquivos e armazenamento')
  const dir = node('div', '', 'project-tech-directory')
  dir.append(node('code', item.path || 'Diretório não identificado', 'break-text'))
  if (item.path) {
    const copy = node('button', 'Copiar', 'outline button-small')
    copy.type = 'button'
    copy.setAttribute('aria-label', 'Copiar caminho do projeto')
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(item.path); copy.textContent = 'Copiado' }
      catch { copy.textContent = 'Não copiado' }
    })
    dir.append(copy)
  }
  storage.append(dir)
  if (info?.storage) {
    const counts = node('div', '', 'project-tech-facts')
    counts.append(
      projectInfoField('Arquivos observados', projectNumber.format(info.storage.files)),
      projectInfoField('Tamanho observado', projectReadableSize(info.storage.bytes)),
    )
    storage.append(counts)
    storage.append(node('p', info.storage.incomplete
      ? 'Leitura parcial. Não representa o total do projeto.'
      : 'Tamanho dos arquivos observados. Pastas e itens protegidos podem ficar fora da contagem.', 'small muted'))
  }
  content.replaceChildren(summary, domainBox, storage)
}
async function openProjectSheet() {
  const name = currentAppRoute.split('/')[1]
  const item = knownProjects.get(name)
  const dialog = $('project-tech-dialog')
  if (!item || dialog.open || currentAppRoute !== 'project/' + name) return
  const request = ++projectTechRequest
  const allowed = item.capabilities?.diagnostics === true && !item.protected
  const status = $('project-tech-status')
  $('project-tech-title').textContent = name
  $('project-tech-diagnostics').hidden = !allowed
  status.textContent = allowed ? 'Carregando versão e armazenamento…' : 'Medição indisponível para este projeto protegido.'
  renderProjectSheet(item)
  dialog.showModal()
  if (!allowed) return
  try {
    const info = await getProjectOverview(name)
    if (request !== projectTechRequest || !dialog.open || currentAppRoute !== 'project/' + name) return
    renderProjectSheet(item, info)
    status.textContent = info.checkedAt ? 'Consultado em ' + new Date(info.checkedAt).toLocaleString('pt-BR') : ''
  } catch {
    if (request === projectTechRequest && dialog.open) status.textContent = 'Não foi possível consultar a versão e o armazenamento. Feche e abra novamente para tentar.'
  }
}
let projectInsightsRequest = 0
function insightRow(label, value) {
  const row = node('div', '', 'insight-data-row')
  row.append(node('dt', label), node('dd', String(value ?? 'Indisponível')))
  return row
}
async function loadProjectInsights(name, { force = false } = {}) {
  const request = ++projectInsightsRequest
  const route = 'project/' + name + '/insights'
  const active = () => currentAppRoute === route && request === projectInsightsRequest
  $('project-insights-aws').hidden = name !== 'iguatamaonline'
  $('project-insights-title').textContent = 'Diagnóstico · ' + name
  $('project-insights-back').textContent = '‹ ' + name
  $('project-insights-status').textContent = 'Consultando…'
  $('project-insights-reload').disabled = true
  $('project-insights-technical').disabled = true
  $('project-insights-domains').disabled = true
  $('project-probe-output').textContent = 'Pronto para testar.'
  $('project-insights-grid').replaceChildren()
  $('project-insights-sites').replaceChildren()
  $('project-insights-details').replaceChildren()
  try {
    const info = await getProjectOverview(name, { force })
    if (!active()) return
    const size = projectReadableSize(info.storage?.bytes)
    const nginx = projectNginx((info.sites || []).map(site => ({ enabled: site.nginxEnabled })), info.nginx?.enabled)
    const storage = projectInfoField('Espaço observado', size)
    if (info.storage?.incomplete) storage.append(node('span','Leitura parcial','pill insight-partial'))
    $('project-insights-grid').replaceChildren(
      projectInfoField('Versão', info.version || 'Não identificada'),
      projectInfoField('Tecnologia', projectTechnology(info.type)),
      storage,
      projectInfoField('Nginx', nginx)
    )
    const count = value => Number.isFinite(value) ? projectNumber.format(value) : 'Indisponível'
    const entries = [
      ['Arquivos observados', count(info.storage?.files)],
      ['Pastas observadas', count(info.storage?.directories)],
      ['Disco livre na VPS', projectReadableSize(info.diskFreeBytes)],
      ['PHP CLI', info.php?.version || (info.type === 'php' ? 'Indisponível' : 'Não se aplica')],
      ['Composer', info.composer?.present ? info.composer.dependencies + ' dependência(s)' : 'Não identificado'],
      ['MariaDB na VPS', info.database?.mariadbService || 'Não identificado'],
    ]
    $('project-insights-details').replaceChildren(...entries.map(([label,value]) => insightRow(label,value)))
    const sites = $('project-insights-sites')
    if (!info.sites?.length) sites.append(node('p','Nenhum domínio vinculado foi identificado no Nginx.','small muted'))
    for (const site of info.sites || []) {
      const row = node('div','','insight-site-row')
      const content = node('div')
      content.append(node('strong',site.name), node('span',site.httpsConfigured ? 'HTTPS configurado' : site.httpConfigured ? 'HTTP configurado' : 'Protocolo não identificado','small muted'))
      row.append(content, node('span',site.nginxEnabled ? 'Habilitado' : 'Não confirmado','pill'))
      sites.append(row)
    }
    const date = new Date(info.checkedAt)
    $('project-insights-status').textContent = Number.isFinite(date.getTime()) ? 'Consulta de ' + date.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) : 'Consulta local'
    $('project-insights-technical').disabled = false
    $('project-insights-domains').disabled = false
  } catch (error) {
    if (active()) $('project-insights-status').textContent = 'Falha no diagnóstico: ' + error.message
  } finally { if (active()) $('project-insights-reload').disabled = false }
}
$('project-insights-aws').addEventListener('click', () => void reloadExternalInspection())
let projectActivityReport = ''
async function loadProjectActivity(name) {
  $('project-activity-aws').hidden = name !== 'iguatamaonline'
  $('project-activity-title').textContent = 'Histórico · ' + name
  $('project-activity-back').textContent = '‹ ' + name
  $('project-activity-status').textContent = 'Consultando auditoria…'
  $('project-activity-events').replaceChildren()
  projectActivityReport = ''
  const route = `project/${name}/activity`
  try {
    const data = await api(`/api/projects/${encodeURIComponent(name)}/activity`)
    if (currentAppRoute !== route) return
    const events = $('project-activity-events')
    if (!data.events?.length) events.append(node('p', 'Nenhuma operação registrada para este projeto.', 'small muted'))
    for (const event of data.events || []) {
      const title = event.action ? `${event.event} · ${event.action}` : event.event
      const time = event.time ? new Date(event.time).toLocaleString('pt-BR') : 'Horário não disponível'
      const row = node('div', '', 'project-activity-event')
      row.append(node('strong', title || 'Evento'), node('span', time, 'small muted'))
      events.append(row)
    }
    if (data.lastProjectUpdate) {
      events.prepend(projectInfoField('Última atualização de código', data.lastProjectUpdate.stage || 'Não identificada', data.lastProjectUpdate.message || ''))
    }
    $('project-activity-status').textContent = `${data.events?.length || 0} evento(s) disponível(is) · somente histórico administrativo.`
    projectActivityReport = ['AL Sistemas · Histórico do projeto ' + name, 'Gerado: ' + new Date().toISOString(), data.note || '', '', ...(data.lastProjectUpdate ? [JSON.stringify(data.lastProjectUpdate, null, 2), ''] : []), ...((data.events || []).map(ev => JSON.stringify(ev)))].join('\n')
  } catch (error) {
    if (currentAppRoute === route) $('project-activity-status').textContent = 'Falha ao consultar histórico: ' + error.message
  }
}
for (const id of ['project-insights-back', 'project-activity-back']) {
  $(id).addEventListener('click', () => {
    const path = /^project\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/(?:insights|activity|runtime-logs|backup-center)$/.exec(currentAppRoute)
    if (path) projectBack(`project/${path[1]}`)
  })
}
$('project-probe-run').addEventListener('click', async () => {
  const found = /^project\/([^/]+)\/insights$/.exec(currentAppRoute)
  if (!found) return
  const name = found[1]
  const button = $('project-probe-run')
  button.disabled = true
  $('project-probe-output').textContent = 'Testando Nginx local…'
  try {
    const data = await api(`/api/projects/${encodeURIComponent(name)}/probe`)
    if (currentAppRoute !== `project/${name}/insights`) return
    $('project-probe-output').textContent = data.checked
      ? `Resposta HTTP ${data.statusCode} · ${data.elapsedMs} ms · ${data.site}. Medição local; acesso público não verificado.`
      : 'Teste indisponível: ' + (data.note || data.errorCode || 'sem resposta')
  } catch (error) { if (currentAppRoute === `project/${name}/insights`) $('project-probe-output').textContent = 'Erro no teste: ' + error.message }
  finally { button.disabled = false }
})
$('project-insights-reload').addEventListener('click', () => {
  const found = /^project\/([^/]+)\/insights$/.exec(currentAppRoute)
  if (found) void loadProjectInsights(found[1], { force: true })
})
$('project-activity-reload').addEventListener('click', () => {
  const found = /^project\/([^/]+)\/activity$/.exec(currentAppRoute)
  if (found) void loadProjectActivity(found[1])
})
$('project-activity-copy').addEventListener('click', async () => {
  if (!projectActivityReport) { notice('Relatório ainda indisponível.', true); return }
  try { await navigator.clipboard.writeText(projectActivityReport); notice('Relatório copiado.') }
  catch { notice('Cópia indisponível no navegador.', true) }
})
$('project-activity-download').addEventListener('click', () => {
  if (!projectActivityReport) { notice('Relatório ainda indisponível.', true); return }
  const name = /^project\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/activity$/.exec(currentAppRoute)?.[1] || 'projeto'
  const url = URL.createObjectURL(new Blob([projectActivityReport + '\n'], {type:'text/plain;charset=utf-8'}))
  const link = document.createElement('a')
  link.href = url
  link.download = `AL-Sistemas-${name}-historico.txt`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

// v2.0.34 — logs de escopo local. Filtragem apenas de dados recebidos da API autenticada.
let projectRuntimeLogData = null
let projectRuntimeReport = ''
function projectRuntimeLineLevel(line) {
  return /\b(?:error|fatal|critical|exception|panic)\b/i.test(line) ? 'error' : /\b(?:warn|warning|notice)\b/i.test(line) ? 'warning' : 'info'
}
function projectRuntimeEntries(data) {
  return (data?.sources || []).flatMap(source => (source.lines || []).map(line => ({ origin:source.label, line })))
}
function renderProjectRuntimeLogs() {
  const content = $('project-runtime-logs-content')
  const query = $('project-runtime-logs-search').value.trim().toLocaleLowerCase('pt-BR')
  const chosen = $('project-runtime-logs-source').value
  const level = $('project-runtime-logs-level').value
  const accepts = line => (level === 'all' || projectRuntimeLineLevel(line) === level) && (!query || line.toLocaleLowerCase('pt-BR').includes(query))
  content.replaceChildren()
  if (!projectRuntimeLogData) return
  for (const source of projectRuntimeLogData.sources || []) {
    if (chosen !== 'all' && source.label !== chosen) continue
    const lines = (source.lines || []).filter(accepts)
    if (!lines.length && source.available) continue
    const group = node('section', '', 'project-log-group')
    group.append(node('strong', source.label), node('span', source.available ? `${lines.length} linha(s) exibida(s)${source.truncated ? ' · trecho final' : ''}` : source.reason || 'Indisponível', 'small muted'))
    for (const line of lines) group.append(node('div', line, 'project-log-line'))
    content.append(group)
  }
  if (!content.childElementCount) content.append(node('p', query ? 'Nenhum registro corresponde à pesquisa.' : 'Nenhum log isolado legível foi encontrado.', 'small muted'))
  const entries = projectRuntimeEntries(projectRuntimeLogData).filter(entry => (chosen === 'all' || entry.origin === chosen) && accepts(entry.line))
  projectRuntimeReport = [
    'AL Sistemas · Logs locais do projeto ' + projectRuntimeLogData.name,
    'Consulta: ' + projectRuntimeLogData.checkedAt,
    'Atenção: revise possíveis dados sensíveis antes de compartilhar.',
    '', ...entries.map(entry => `[${entry.origin}] ${entry.line}`),
  ].join('\n')
  $('project-runtime-logs-status').textContent = `${entries.length} linha(s) · ${(projectRuntimeLogData.sources || []).length} arquivo(s) identificado(s) · ${projectRuntimeLogData.note}`
}
async function loadProjectRuntimeLogs(name) {
  const route = `project/${name}/runtime-logs`
  $('project-runtime-logs-title').textContent = 'Logs e erros · ' + name
  $('project-runtime-logs-status').textContent = 'Consultando registros locais…'
  $('project-runtime-logs-content').replaceChildren()
  $('project-runtime-logs-source').replaceChildren(new Option('Todas as origens', 'all'))
  projectRuntimeLogData = null
  projectRuntimeReport = ''
  try {
    const data = await api(`/api/projects/${encodeURIComponent(name)}/logs`)
    if (currentAppRoute !== route) return
    projectRuntimeLogData = data
    for (const source of data.sources || []) $('project-runtime-logs-source').append(new Option(source.label, source.label))
    renderProjectRuntimeLogs()
  } catch (error) {
    if (currentAppRoute === route) $('project-runtime-logs-status').textContent = 'Falha ao consultar logs: ' + error.message
  }
}
$('project-runtime-logs-back').addEventListener('click', () => {
  const found = /^project\/([^/]+)\/runtime-logs$/.exec(currentAppRoute)
  if (found) projectBack(`project/${found[1]}`)
})
$('project-runtime-logs-reload').addEventListener('click', () => {
  const found = /^project\/([^/]+)\/runtime-logs$/.exec(currentAppRoute)
  if (found) void loadProjectRuntimeLogs(found[1])
})
for (const id of ['project-runtime-logs-source', 'project-runtime-logs-level', 'project-runtime-logs-search']) {
  $(id).addEventListener(id.endsWith('search') ? 'input' : 'change', renderProjectRuntimeLogs)
}
$('project-runtime-logs-copy').addEventListener('click', async () => {
  if (!projectRuntimeReport) return notice('Relatório ainda indisponível.', true)
  try { await navigator.clipboard.writeText(projectRuntimeReport); notice('Trechos copiados. Revise antes de compartilhar.') }
  catch { notice('Não foi possível copiar os registros.', true) }
})
$('project-runtime-logs-download').addEventListener('click', () => {
  if (!projectRuntimeReport) return notice('Relatório ainda indisponível.', true)
  const name = /^project\/([A-Za-z0-9][A-Za-z0-9._-]{0,79})\/runtime-logs$/.exec(currentAppRoute)?.[1] || 'projeto'
  const url = URL.createObjectURL(new Blob([projectRuntimeReport + '\n'], { type:'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `AL-Sistemas-${name}-logs.txt`
  document.body.append(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

function openProjectDetails(item) { navigateApp(`project/${item.name}`) }
// 2.0.31 — navegador de arquivos scoped, sem operações fora de projetos.
let explorerProject = ''
let explorerDir = ''
let explorerOffset = 0
let explorerEntries = []
let explorerFilters = { query: '', sort: 'name', kind: 'all' }
let explorerTotal = 0
let explorerRequest = 0
let explorerCurrentItem = null
let explorerHasActiveGrant = false
let explorerGrantKnown = false
let explorerModeBusy = false
let explorerModeSession = 0
function explorerModeText(value) { return value.toString(8).padStart(3, '0') }
function explorerNewMode() {
  return [...document.querySelectorAll('#explorer-mode-table input[data-bit]:checked')]
    .reduce((bits, check) => bits | Number(check.dataset.bit), 0)
}
function explorerModeReason(item) {
  if (item.editable) {
    if (generalBusy) return 'Uma operação de escrita temporária está em andamento.'
    if (!explorerGrantKnown) return 'A escrita temporária do projeto ainda não foi confirmada. Atualize a pasta antes de alterar permissões.'
    if (explorerHasActiveGrant) return 'Há escrita temporária ativa. Restaure-a em Informações → Escrita temporária antes de editar permissões individuais.'
    return ''
  }
  const messages = {
    protected: 'Este caminho é protegido pelo painel. Isso inclui arquivos ocultos, credenciais e algumas pastas do sistema.',
    symbolic_link: 'Links simbólicos não podem ser alterados por aqui.',
    special: 'Este tipo de item não aceita alteração de permissões pelo painel.',
    owner: 'O proprietário não é o dono da pasta do projeto nem root, por isso a edição foi bloqueada.',
    public_write: 'O item já permite escrita pública. Por segurança, o painel não altera esse tipo de item.',
    hard_links: 'O arquivo tem outros nomes ligados ao mesmo conteúdo. A edição poderia afetar outros caminhos.',
    special_mode: 'O item usa bits especiais de permissão. Esta tela só altera os modos comuns de leitura, escrita e execução.',
  }
  return messages[item.modeBlockedReason] || (item.protected ? messages.protected : item.kind === 'link' ? messages.symbolic_link : 'Este item é somente leitura na vistoria do servidor.')
}
function explorerUpdateModeControls() {
  const value = explorerNewMode()
  const item = explorerCurrentItem
  const isDir = item?.kind === 'directory'
  const blocked = !item?.editable || !explorerGrantKnown || explorerHasActiveGrant || generalBusy
  $('explorer-mode-new').textContent = explorerModeText(value)
  for (const check of document.querySelectorAll('#explorer-mode-table input[data-bit]')) {
    const bit = Number(check.dataset.bit)
    check.disabled = blocked || explorerModeBusy || bit === 2 || (isDir && ((bit === 16 && !check.checked) || ((bit === 256 || bit === 64) && check.checked)))
  }
  const valid = !(value & 0o002) && (!isDir || (!(value & 0o020) && (value & 0o500) === 0o500))
  $('explorer-mode-save').disabled = blocked || explorerModeBusy || !valid || value === parseInt(item?.mode, 8)
  if (item) {
    const details = [explorerModeReason(item)]
    if (!blocked) {
      details.push('Escrita para outros não é permitida.')
      if (isDir) details.push('Em pastas, o dono precisa manter leitura e entrada, e o grupo não pode ter escrita.')
    }
    if (isDir && !item.enterable && item.navigationBlockedReason === 'shared_write') details.push('Esta pasta não pode ser aberta enquanto permitir escrita para grupo ou outros.')
    $('explorer-mode-warning').textContent = details.filter(Boolean).join(' ')
  }
}
function explorerSetChecked(item) {
  const mode = parseInt(item.mode, 8)
  $('explorer-mode-current').textContent = item.mode
  for (const check of document.querySelectorAll('#explorer-mode-table input[data-bit]')) {
    check.checked = Boolean(mode & Number(check.dataset.bit))
  }
  explorerUpdateModeControls()
}
function explorerModified(item) {
  if (!Number.isFinite(item.modified)) return 'Indisponível'
  const date = new Date(item.modified * 1000)
  return Number.isFinite(date.getTime()) ? date.toLocaleString('pt-BR') : 'Indisponível'
}
function explorerOpenMode(item) {
  explorerCurrentItem = item
  explorerModeBusy = false
  explorerModeSession++
  $('explorer-mode-title').textContent = item.name
  $('explorer-mode-meta').textContent = `${item.path} · ${item.owner}:${item.group} · ${item.kind === 'directory' ? 'pasta' : item.kind === 'file' ? 'arquivo' : 'link ou item especial'}`
  const properties = $('explorer-properties')
  properties.replaceChildren()
  for (const [label, value] of [['Tamanho', item.kind === 'file' ? formatBytes(item.size) : 'Não calculado'], ['Modificado em', explorerModified(item)], ['Proprietário', item.owner], ['Grupo', item.group]]) {
    properties.append(node('dt', label), node('dd', String(value ?? 'Indisponível')))
  }
  $('explorer-mode-inline').textContent = ''
  explorerSetChecked(item)
  $('explorer-mode-dialog').showModal()
  if (!explorerGrantKnown) void refreshGeneralPermissions(explorerProject)
}
function explorerModeFeedback(message, error = false) {
  const inline = $('explorer-mode-inline')
  inline.textContent = message
  inline.className = error ? 'small bad' : 'small good'
  $('explorer-mode-result-title').textContent = error ? 'Não foi possível aplicar' : 'Permissões atualizadas'
  $('explorer-mode-result-message').textContent = message
  $('explorer-mode-result-dialog').showModal()
}
function explorerRenderEntries() {
  const container = $('explorer-items')
  container.replaceChildren()
  const matching = explorerEntries
  if (!matching.length) container.append(node('p', explorerFilters.query || explorerFilters.kind !== 'all' ? 'Nenhum resultado nas entradas examinadas.' : 'Nenhum item encontrado nas entradas examinadas.', 'explorer-empty small muted'))
  for (const item of matching) {
    const row = node('div', '', 'explorer-entry')
    const glyph = node('span', '', 'explorer-entry-glyph ' + (item.kind === 'directory' ? 'is-folder' : item.kind === 'link' ? 'is-link' : 'is-file'))
    glyph.append(iconGraphic(item.kind === 'directory' ? 'folder' : item.kind === 'file' ? 'file' : 'lock'))
    const main = node('button', '', 'explorer-entry-main')
    main.type = 'button'
    main.addEventListener('click', () => item.enterable ? void explorerBrowse(item.path) : explorerOpenMode(item))
    const title = node('strong', item.name, 'explorer-entry-title')
    const description = node('small', `${item.kind === 'directory' ? 'Pasta' : item.kind === 'file' ? formatBytes(item.size) : item.kind === 'link' ? 'Atalho simbólico' : 'Especial'} · ${item.mode}${item.protected ? ' · Protegido' : ''}`, 'muted')
    main.append(title, description)
    row.append(glyph, main)
    const action = node('button', '', 'outline explorer-entry-action')
    action.type = 'button'
    action.setAttribute('aria-label', `Ver propriedades de ${item.name}`)
    action.append(iconGraphic(item.editable ? 'shield' : 'lock'), node('span', 'Propriedades'))
    action.addEventListener('click', () => explorerOpenMode(item))
    row.append(action)
    container.append(row)
  }
}
function explorerCrumbs() {
  const crumbs = $('explorer-crumbs')
  crumbs.replaceChildren()
  const parts = explorerDir ? explorerDir.split('/') : []
  $('explorer-up').disabled = !parts.length
  if (!parts.length) { crumbs.hidden = true; return }
  crumbs.hidden = false
  const root = node('button', '', 'outline explorer-crumb explorer-crumb-root')
  root.type = 'button'
  root.setAttribute('aria-label', 'Voltar à raiz de arquivos')
  root.title = 'Raiz de arquivos'
  root.append(iconGraphic('folder'))
  root.addEventListener('click', () => void explorerBrowse(''))
  crumbs.append(root)
  for (let index = 0; index < parts.length; index++) {
    crumbs.append(node('span', '›', 'explorer-crumb-separator'))
    const part = node('button', parts[index], 'outline explorer-crumb')
    part.type = 'button'; part.disabled = index === parts.length - 1
    const path = parts.slice(0, index + 1).join('/')
    part.addEventListener('click', () => void explorerBrowse(path))
    crumbs.append(part)
  }
}
async function explorerBrowse(directory = '', offset = 0, { keepFilters = false } = {}) {
  if (!explorerProject) return
  const requestId = ++explorerRequest
  const name = explorerProject
  if (!offset) {
    if (!keepFilters && directory !== explorerDir) {
      explorerFilters = { ...explorerFilters, query: '', kind: 'all' }
      $('explorer-search').value = ''
      $('explorer-kind').value = 'all'
    }
    explorerDir = directory
    explorerEntries = []
    explorerOffset = null
    explorerTotal = 0
    $('explorer-more').hidden = true
    $('explorer-summary').textContent = 'Consultando pasta…'
    $('explorer-clear').disabled = !explorerFilters.query && explorerFilters.kind === 'all' && explorerFilters.sort === 'name'
    $('explorer-items').replaceChildren(node('p', 'Abrindo pasta…', 'small muted explorer-empty'))
    $('explorer-note').hidden = true
    explorerCrumbs()
  }
  $('explorer-more').disabled = true
  try {
    const params = new URLSearchParams({ dir: directory, offset: String(offset), q: explorerFilters.query, sort: explorerFilters.sort, kind: explorerFilters.kind })
    const result = await api(`/api/projects/${encodeURIComponent(name)}/files?${params}`)
    if (requestId !== explorerRequest || name !== explorerProject || currentAppRoute !== `project/${name}/permissions`) return
    explorerDir = directory
    explorerOffset = result.nextOffset
    explorerEntries = offset ? [...new Map([...explorerEntries, ...(result.items || [])].map(item => [item.path, item])).values()] : (result.items || [])
    explorerTotal = result.total
    $('explorer-summary').textContent = `${explorerEntries.length} de ${explorerTotal} ${explorerTotal === 1 ? 'item' : 'itens'}`
    const notes = []
    if (result.limited) notes.push('Busca parcial: até 4.000 entradas examinadas nesta pasta.')
    if (result.skipped) notes.push('Alguns itens desapareceram durante a consulta. Atualize a pasta.')
    $('explorer-note').textContent = notes.join(' ')
    $('explorer-note').hidden = !notes.length
    $('explorer-more').hidden = result.nextOffset == null
    $('explorer-more').disabled = false
    explorerCrumbs()
    explorerRenderEntries()
  } catch (error) {
    if (requestId !== explorerRequest || name !== explorerProject || currentAppRoute !== `project/${name}/permissions`) return
    $('explorer-summary').textContent = 'Não foi possível acessar a pasta'
    if (offset) {
      $('explorer-note').textContent = 'Não foi possível carregar mais itens: ' + error.message
      $('explorer-note').hidden = false
      $('explorer-more').disabled = false
    } else {
      $('explorer-items').replaceChildren(node('p', error.message, 'small bad explorer-empty'))
      $('explorer-more').hidden = true
    }
  }
}
$('explorer-refresh').addEventListener('click', () => {
  void explorerBrowse(explorerDir)
  if (explorerProject) void refreshGeneralPermissions(explorerProject)
})
function explorerApplyFilters() {
  explorerFilters = { query: $('explorer-search').value.trim(), sort: $('explorer-sort').value, kind: $('explorer-kind').value }
  void explorerBrowse(explorerDir, 0, { keepFilters: true })
}
$('explorer-filter-form').addEventListener('submit', event => { event.preventDefault(); explorerApplyFilters() })
$('explorer-kind').addEventListener('change', explorerApplyFilters)
$('explorer-sort').addEventListener('change', explorerApplyFilters)
$('explorer-up').addEventListener('click', () => { if (explorerDir) void explorerBrowse(explorerDir.split('/').slice(0, -1).join('/')) })
$('explorer-clear').addEventListener('click', () => {
  $('explorer-search').value = ''
  $('explorer-sort').value = 'name'
  $('explorer-kind').value = 'all'
  explorerApplyFilters()
})
$('explorer-more').addEventListener('click', () => { if (explorerOffset != null) void explorerBrowse(explorerDir, explorerOffset) })
for (const check of document.querySelectorAll('#explorer-mode-table input[data-bit]')) check.addEventListener('change', explorerUpdateModeControls)
$('explorer-mode-dialog').addEventListener('close', () => {
  if (!$('explorer-mode-dialog').open) explorerCurrentItem = null
})
$('explorer-mode-save').addEventListener('click', async () => {
  const item = explorerCurrentItem, name = explorerProject, session = explorerModeSession
  const dialog = $('explorer-mode-dialog')
  const sameItem = () => dialog.open && session === explorerModeSession && explorerCurrentItem === item && currentAppRoute === 'project/' + name + '/permissions'
  if (!item?.editable || !sameItem() || $('explorer-mode-save').disabled) return
  const newMode = explorerNewMode()
  const expectedMode = parseInt(item.mode, 8)
  const label = `Alterar ${item.path} de ${item.mode} para ${explorerModeText(newMode)}?`
  if (!await confirmAction(label, 'Aplicar permissões') || !sameItem() || !explorerGrantKnown || explorerHasActiveGrant || generalBusy) return
  explorerModeBusy = true
  explorerUpdateModeControls()
  try {
    const result = await api('/api/projects/' + encodeURIComponent(name) + '/files/mode', 'POST', {
      path: item.path, inode: item.inode, newMode, expectedMode
    })
    item.mode = typeof result.mode === 'string' && /^[0-7]{3}$/.test(result.mode) ? result.mode : explorerModeText(newMode)
    if (item.kind === 'directory' && item.navigationBlockedReason === 'shared_write') {
      item.enterable = true
      item.navigationBlockedReason = null
    }
    if (name === explorerProject && currentAppRoute === 'project/' + name + '/permissions') explorerRenderEntries()
    if (!sameItem()) return
    explorerSetChecked(item)
    explorerModeFeedback('Novo modo: ' + item.mode + '. Dono e grupo não foram alterados.')
  } catch (error) { if (sameItem()) explorerModeFeedback(error.message, true) }
  finally {
    if (session === explorerModeSession) {
      explorerModeBusy = false
      explorerUpdateModeControls()
    }
  }
})

// Escrita temporária no pop-up de ajuda. As operações do servidor permanecem as mesmas.
let generalPermissionsName = ''
let generalCatalogPaths = new Set()
let generalSelectedPaths = new Set()
let generalSavedPaths = new Set()
let generalSavedPhpUser = ''
let generalActive = false
let generalReady = false
let generalCatalogReady = false
let generalBusy = false
let generalLoadId = 0
function updatePermissionSelection() {
  const count = generalSelectedPaths.size
  $('general-permissions-count').textContent = generalCatalogReady && !generalActive ? 'Selecionados: ' + count + '/12' : ''
  const phpUser = $('general-permissions-php').value
  const allEligible = [...generalSelectedPaths].every(path => generalCatalogPaths.has(path))
  $('general-permissions-allow').disabled = generalBusy || !generalReady || !generalCatalogReady || generalActive || !phpUser || !allEligible || count < 1 || count > 12
  $('general-permissions-restore').disabled = generalBusy || !generalReady || !generalActive
  $('general-permissions-php').disabled = !generalCatalogReady || !generalReady || generalBusy || generalActive
  for (const checkbox of document.querySelectorAll('#general-permissions-selected input[type=checkbox]')) {
    checkbox.checked = generalSelectedPaths.has(checkbox.value)
    checkbox.disabled = generalActive || generalBusy || !generalReady || !generalCatalogReady || (count >= 12 && !checkbox.checked) || (!generalCatalogPaths.has(checkbox.value) && !checkbox.checked)
  }
}
function renderWritableChoices() {
  const target = $('general-permissions-selected')
  target.replaceChildren()
  const query = $('general-permissions-match').value.trim().toLocaleLowerCase('pt-BR')
  const paths = new Set([...generalSavedPaths, ...generalCatalogPaths])
  if (!generalCatalogReady && !generalReady) return
  for (const path of paths) {
    if (query && !path.toLocaleLowerCase('pt-BR').includes(query)) continue
    const row = node('label', '', 'grant-file-option')
    const input = node('input')
    input.type = 'checkbox'
    input.value = path
    input.setAttribute('aria-label', 'Selecionar ' + path)
    input.addEventListener('change', () => {
      if (input.checked) generalSelectedPaths.add(path)
      else generalSelectedPaths.delete(path)
      updatePermissionSelection()
    })
    const copy = node('span', path + (!generalCatalogPaths.has(path) && !generalActive ? ' (fora da lista atual)' : ''))
    row.append(input, copy)
    target.append(row)
  }
  if (!target.childElementCount && generalCatalogReady) target.append(node('p', query ? 'Nenhum resultado.' : 'Nenhum arquivo elegível disponível.', 'small muted'))
}
async function refreshGeneralPermissions(name, { catalog = false } = {}) {
  const loadId = ++generalLoadId
  const active = () => loadId === generalLoadId && generalPermissionsName === name && currentAppRoute === 'project/' + name + '/permissions'
  generalReady = false
  generalCatalogReady = false
  explorerGrantKnown = false
  if (catalog) $('general-permissions-status').textContent = 'Consultando permissões…'
  updatePermissionSelection()
  if ($('explorer-mode-dialog').open) explorerUpdateModeControls()
  try {
    const [data, listing] = await Promise.all([
      api('/api/projects/' + encodeURIComponent(name) + '/permissions'),
      catalog ? api('/api/projects/' + encodeURIComponent(name) + '/permissions/catalog').catch(error => ({error})) : null
    ])
    if (!active()) return
    generalCatalogReady = !!listing && !listing.error
    generalCatalogPaths = new Set((listing?.files || []).map(file => file.path))
    generalSavedPaths = new Set((data.files || []).map(file => file.path))
    generalSelectedPaths = new Set(generalSavedPaths)
    generalSavedPhpUser = data.phpUser || ''
    generalActive = !!data.active
    explorerHasActiveGrant = generalActive
    explorerGrantKnown = true
    generalReady = true
    const select = $('general-permissions-php')
    select.replaceChildren(new Option('Escolha o usuário PHP', ''))
    for (const user of listing?.phpUsers || []) select.append(new Option(user, user))
    if (generalSavedPhpUser && ![...select.options].some(opt => opt.value === generalSavedPhpUser)) {
      const previous = new Option(generalSavedPhpUser, generalSavedPhpUser)
      previous.disabled = !generalActive
      select.append(previous)
    }
    select.value = generalSavedPhpUser
    if (catalog) {
      $('general-permissions-status').textContent = listing.error
        ? generalActive ? 'A lista está indisponível, mas você pode restaurar a escrita agora.' : 'Lista de arquivos indisponível: ' + listing.error.message
        : generalActive ? 'Escrita ativa. Restaure as permissões ao terminar.' : listing.limited ? 'Parte dos arquivos foi listada pelo servidor.' : 'Escolha somente os arquivos que precisam da liberação.'
      renderWritableChoices()
    }
  } catch (error) {
    if (active()) $('general-permissions-status').textContent = 'Não foi possível consultar as permissões: ' + error.message
  } finally {
    if (active()) {
      updatePermissionSelection()
      if ($('explorer-mode-dialog').open) explorerUpdateModeControls()
    }
  }
}
function loadGeneralPermissions(name) {
  generalPermissionsName = name
  explorerProject = name
  explorerFilters = { query: '', sort: 'name', kind: 'all' }
  $('explorer-search').value = ''
  $('explorer-kind').value = 'all'
  $('explorer-sort').value = 'name'
  explorerGrantKnown = false
  explorerHasActiveGrant = false
  generalBusy = false
  $('general-project-permissions-title').textContent = 'Arquivos · ' + name
  $('general-permissions-back').textContent = '‹ ' + (history.state?.fromRoute === 'project/iguatamaonline/aws' ? 'Manutenção AWS' : name)
  $('general-permissions-result').textContent = ''
  $('general-permissions-selected').replaceChildren()
  void explorerBrowse('')
  void refreshGeneralPermissions(name)
}
async function changeGeneralPermissions(mode) {
  const name = generalPermissionsName
  if (!name || currentAppRoute !== 'project/' + name + '/permissions' || generalBusy || !generalReady) return
  const files = [...generalSelectedPaths].sort()
  const phpUser = $('general-permissions-php').value
  if (mode === 'allow' && $('general-permissions-allow').disabled) return
  if (mode === 'restore' && !generalActive) return
  const detail = mode === 'allow'
    ? `Liberar escrita temporária em ${files.length} arquivo(s) para ${phpUser}? Restaure depois da manutenção.`
    : 'Restaurar os grupos e modos anteriores dos arquivos selecionados?'
  if (!await confirmAction(detail, mode === 'allow' ? 'Liberar escrita' : 'Restaurar escrita')) return
  if (name !== generalPermissionsName || currentAppRoute !== 'project/' + name + '/permissions' || !$('general-permissions-write-dialog').open) return
  generalBusy = true
  updatePermissionSelection()
  const resultView = $('general-permissions-result')
  resultView.classList.remove('bad')
  resultView.textContent = 'Executando…'
  const endpoint = '/api/projects/' + encodeURIComponent(name) + '/permissions'
  try {
    if (mode === 'allow') {
      const isSameProfile = generalSavedPhpUser === phpUser && files.length === generalSavedPaths.size && files.every(file => generalSavedPaths.has(file))
      if (!isSameProfile) await api(endpoint + '/profile', 'POST', { files, phpUser })
    }
    await api(endpoint, 'POST', { mode })
    if (name === generalPermissionsName && currentAppRoute === 'project/' + name + '/permissions') {
      await refreshGeneralPermissions(name, { catalog:true })
      if (name === generalPermissionsName && currentAppRoute === 'project/' + name + '/permissions') {
        if ($('general-permissions-write-dialog').open) resultView.textContent = mode === 'allow' ? 'Escrita liberada.' : 'Permissões anteriores restauradas.'
        void explorerBrowse(explorerDir)
      }
    }
  } catch (error) {
    if (name === generalPermissionsName && currentAppRoute === 'project/' + name + '/permissions') {
      resultView.textContent = error.message
      resultView.classList.add('bad')
    }
  } finally {
    if (name === generalPermissionsName) { generalBusy = false; updatePermissionSelection() }
  }
}
$('general-permissions-back').addEventListener('click', () => projectBack('project/' + generalPermissionsName, generalPermissionsName === 'iguatamaonline' ? ['project/iguatamaonline', 'project/iguatamaonline/aws', 'project/iguatamaonline/aws/permissions'] : ['project/' + generalPermissionsName]))
$('general-permissions-write-open').addEventListener('click', () => {
  if ($('general-permissions-info-dialog').open) $('general-permissions-info-dialog').close()
  $('general-permissions-match').value = ''
  $('general-permissions-result').textContent = ''
  $('general-permissions-selected').replaceChildren()
  void refreshGeneralPermissions(generalPermissionsName, { catalog:true })
})
$('general-permissions-match').addEventListener('input', () => { renderWritableChoices(); updatePermissionSelection() })
$('general-permissions-php').addEventListener('change', updatePermissionSelection)
$('general-permissions-allow').addEventListener('click', () => changeGeneralPermissions('allow'))
$('general-permissions-restore').addEventListener('click', () => changeGeneralPermissions('restore'))
let externalPoll = null
let externalLastError = ''
const externalRoot = '/api/projects/iguatamaonline'
let externalUploading = false
function maintenanceMessage(message, problem = false) {
  const view = $('external-progress-text')
  view.textContent = message
  view.classList.toggle('error', problem)
  if (problem) externalLastError = String(message).slice(0, 1000)
}
// Diagnóstico em linguagem simples: acesso, escrita e permissão para alterar são estados diferentes.
function diagnosticCard(icon, title, description, tone = '') {
  const card = node('div', '', 'diagnostic-card ' + tone)
  const glyph = node('span', '', 'diagnostic-card-icon'); glyph.append(iconGraphic(icon))
  const text = node('div', '', 'diagnostic-card-body')
  text.append(node('strong', title))
  if (description) text.append(node('span', description, 'small muted'))
  card.append(glyph, text)
  return card
}
let externalInspectionRequest = 0
async function reloadExternalInspection() {
  const request = ++externalInspectionRequest
  const targets = [$('external-diagnosis'), $('project-insights-aws-content')]
  const detailButtons = [$('external-diagnostic-files-open'), $('insights-aws-files-open')]
  for (const area of targets) area.replaceChildren(node('p','Analisando arquivos…','small muted'))
  for (const button of detailButtons) button.disabled = true
  try {
    const data = await api(externalRoot + '/maintenance')
    if (request !== externalInspectionRequest) return
    $('external-current-version').textContent = data.version || 'Não identificada'
    externalInstalledVersion = data.version || null
    paintExternalRelease()
    const files = Array.isArray(data.files) ? data.files : []
    const checked = files.filter(file => file.safePath).length
    const danger = data.permissionsGrantActive
    const blocked = data.mutationAllowed === false
    const state = danger ? 'Escrita temporária ativa' : blocked ? 'Alterações bloqueadas' : 'Vistoria concluída'
    const description = danger ? 'Restaure as permissões em Arquivos quando terminar.' : blocked
      ? (data.mutationBlocker || 'A política de propriedade bloqueou alterações nesta pasta.') : data.dedicatedDeployOwner ? 'Conta de implantação dedicada reconhecida; não é necessário liberar escrita ao PHP.' : ''
    for (const area of targets) {
      const counters = node('div', '', 'diagnostic-overview')
      counters.append(projectInfoField('Versão',data.version || 'Não identificada'), projectInfoField('Arquivos verificados',checked + ' de ' + files.length))
      const status = diagnosticCard(danger ? 'alert' : blocked ? 'lock' : 'success', state, description, danger || blocked ? 'diagnostic-warning' : 'diagnostic-good')
      area.replaceChildren(status,counters)
    }
    const list = $('external-diagnostics-files')
    list.replaceChildren()
    if (blocked) list.append(node('p','Proprietário da pasta: ' + (data.rootOwner || 'não identificado') + '.','small muted'))
    if (!files.length) list.append(node('p','Nenhum arquivo retornado.','small muted'))
    for (const item of files) {
      const row = node('div','','insight-site-row')
      const body = node('div')
      body.append(node('strong',item.path),node('span',
        !item.safePath ? 'Não foi possível validar o arquivo.' :
          item.phpWritableEstimate === true ? 'Escrita PHP provável' :
          item.phpWritableEstimate === false ? 'Sem escrita PHP na estimativa' : 'Escrita PHP não identificada',
        'small muted'))
      row.append(body)
      list.append(row)
    }
    for (const button of detailButtons) button.disabled = false
    const select = $('external-backups')
    const previousBackup = select.value
    select.replaceChildren(new Option('Escolha um backup', ''))
    for (const item of data.backups || []) select.append(new Option(`${item.id} · ${item.from || '?'} → ${item.to || '?'}${item.databaseBackup ? ' · SQL' : ''}${item.schemaFrom != null ? ` · schema ${item.schemaFrom} → ${item.schemaTo}` : ''}`, item.id))
    if ([...select.options].some(item => item.value === previousBackup)) select.value = previousBackup
    $('external-restore-code').disabled = !select.value
  } catch (error) {
    if (request !== externalInspectionRequest) return
    externalInstalledVersion = null
    paintExternalRelease()
    for (const area of targets) area.replaceChildren(diagnosticCard('alert','Não foi possível verificar',error.message,'diagnostic-warning'))
  }
}

function stopExternalPolling() {
  if (externalPoll) clearInterval(externalPoll)
  externalPoll = null
}
function projectUpdateStageLabel(stage) {
  return ({ queued: 'Na fila', checking: 'Verificando', downloading: 'Baixando', validating: 'Validando', backup: 'Criando backup', installing: 'Instalando', migrating: 'Migrando banco de dados', verifying: 'Verificando instalação', rolling_back: 'Revertendo', complete: 'Concluída', failed: 'Falhou' })[stage] || ('Etapa: ' + (stage || 'desconhecida'))
}
async function checkExternalStatus({ follow = false } = {}) {
  try {
    const response = await api(externalRoot + '/update/status')
    const state = response.status
    externalActiveStage = !!state && !['complete', 'failed'].includes(state.stage)
    paintExternalRelease()
    if (!state) { if (!externalUploading) { $('external-project-status').textContent = 'Nenhuma atualização registrada.'; $('external-update-summary').textContent = 'Nenhuma atualização registrada.' }; return }
    if (externalUploading) return
    maintenanceMessage(`${state.stage}: ${state.message || ''}`, state.stage === 'failed')
    $('external-project-status').textContent = 'Última atualização: ' + state.stage + ' · ' + (state.message || '')
    $('external-update-summary').textContent = projectUpdateStageLabel(state.stage) + (state.message ? ' · ' + state.message : '')
    $('external-update-summary').className = 'small project-update-state ' + (state.stage === 'failed' ? 'bad' : state.stage === 'complete' ? 'good' : 'muted')
    const schemaDetail = Number.isInteger(state.schemaFrom) && Number.isInteger(state.schemaTo) ? ` · Schema ${state.schemaFrom} → ${state.schemaTo}` : ''
    if (schemaDetail) $('external-update-summary').textContent += schemaDetail
    if (state.migrationPolicy?.mode === 'cumulative') $('external-update-summary').textContent += ` · Migração cumulativa (a partir de ${state.migrationPolicy.min_from})`
    if (state.migrationPolicy?.contract === 'self-contained-v1') $('external-update-summary').textContent += ' · Verificação pelo pacote'
    if (state.minPhp) $('external-update-summary').textContent += ` · PHP ≥ ${state.minPhp}`
    $('external-progress-step').textContent = state.stage === 'failed' ? ('Falha em: ' + projectUpdateStageLabel(state.failedStage || 'failed') + '. Consulte Histórico e relatórios.') : state.stage === 'complete' ? 'Atualização concluída.' : 'Etapa atual: ' + state.stage
    const bar = $('external-progress')
    if (typeof state.percent === 'number' && Number.isFinite(state.percent)) {
      bar.hidden = false
      bar.value = state.percent
    } else if (!['complete', 'failed'].includes(state.stage)) {
      bar.hidden = false
      bar.removeAttribute('value') // Progresso indeterminado é mais honesto que porcentagem inventada.
    }
    const terminal = ['complete', 'failed'].includes(state.stage)
    if (!terminal && follow && !externalPoll) externalPoll = setInterval(() => void checkExternalStatus(), 1900)
    if (terminal) {
      const wasPolling = !!externalPoll
      bar.hidden = state.stage === 'failed'

      stopExternalPolling()
      $('external-reload').classList.toggle('hidden', state.stage !== 'complete')
      if (wasPolling) {
        projectOverviewCache.delete('iguatamaonline')
        await reloadExternalInspection()
      }
    }
  } catch (error) { maintenanceMessage('Consulta de progresso indisponível: ' + error.message, true) }
}
function startExternalPolling() {
  stopExternalPolling()
  $('external-reload').classList.add('hidden')
  externalPoll = setInterval(() => void checkExternalStatus(), 1900)
  void checkExternalStatus()
}
let externalConfirmResolve = null
const authDialog = $('external-auth-dialog')
function closeExternalAuth() { if (authDialog.open) authDialog.close() }
function requestExternalConfirmation(label, description) {
  if (externalConfirmResolve) return Promise.reject(new Error('Já existe uma confirmação aberta.'))
  $('external-auth-title').textContent = label
  $('external-auth-description').textContent = description
  authDialog.showModal()
  return new Promise(resolve => { externalConfirmResolve = resolve })
}
$('external-auth-form').addEventListener('submit', event => {
  event.preventDefault()
  const resolve = externalConfirmResolve
  externalConfirmResolve = null
  closeExternalAuth()
  if (resolve) resolve(true)
})
authDialog.addEventListener('close', () => {
  if (externalConfirmResolve) { const resolve = externalConfirmResolve; externalConfirmResolve = null; resolve(false) }
})
$('external-auth-close').addEventListener('click', closeExternalAuth)
$('external-auth-cancel').addEventListener('click', closeExternalAuth)
function externalResult(message, error = false) {
  const section = currentAppRoute.split('/').at(-1)
  const dest = section === 'permissions' ? $('external-permission-result') : section === 'backups' ? $('external-backup-result') : section === 'updates' ? $('external-update-summary') : $('external-progress-text')
  dest.textContent = message
  dest.classList.toggle('error', error)
  if (error) { externalLastError = String(message).slice(0, 1000); maintenanceMessage(message, true) }
}
async function externalCritical(mode) {
  const backup = $('external-backups').value
  if (mode === 'restore_code' && !backup) { externalResult('Selecione um backup de código.', true); return }
  const label = mode === 'allow' ? 'Liberar escrita temporária' : mode === 'restore' ? 'Restaurar permissões originais' : mode === 'backup_code' ? 'Criar backup do código' : 'Restaurar código da produção'
  const detail = mode === 'allow' ? 'Conceder escrita ao PHP somente aos três arquivos da vistoria? Aumenta o risco até restaurar as permissões.' :
    mode === 'restore' ? 'Restaurar os proprietários, grupos e modos registrados na liberação?' :
    mode === 'backup_code' ? 'Criar cópia privada do código sem banco de dados ou uploads?' :
    `Restaurar os arquivos da produção a partir de ${backup}? Banco e uploads não serão restaurados. Se o schema mudou, a restauração automática será bloqueada.`
  // A vistoria não altera nada. Se a árvore for insegura, não pedir código à toa.
  try {
    const inspection = await api(externalRoot + '/maintenance')
    if (inspection.mutationAllowed === false) {
      externalResult(inspection.mutationBlocker || 'A propriedade do projeto exige revisão manual antes da operação.', true)
      return
    }
  } catch (error) { externalResult('Não foi possível verificar o projeto: ' + error.message, true); return }
  if (!await requestExternalConfirmation(label, detail)) return
  try {
    externalResult('Executando operação administrativa…')
    const result = await api(externalRoot + '/maintenance', 'POST', { mode, ...(mode === 'restore_code' ? { backup } : {}) })
    if (mode === 'restore_code') projectOverviewCache.delete('iguatamaonline')
    externalResult(result.warning || (mode === 'restore_code' ? 'Código restaurado. Reavalie o portal.' : mode === 'backup_code' ? 'Backup de código salvo no servidor.' : 'Permissões atualizadas.'))
    await reloadExternalInspection()
  } catch (error) { externalResult(error.message, true) }
}
let externalInstalledVersion = null
let externalRelease = null
let externalReleaseError = ''
let externalReleaseRequest = 0
let externalReleaseBusy = false
let externalGithubBusy = false
let externalActiveStage = false
function externalRepository() { return $('external-owner').value.trim() + '/' + $('external-repo').value.trim() }
function portalVersionOrder(a, b) {
  if (![a,b].every(v => typeof v === 'string' && /^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(v))) return null
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i=0;i<3;i++) if (x[i] !== y[i]) return Math.sign(x[i]-y[i])
  return 0
}
function paintExternalRelease() {
  const data = externalRelease
  const order = data ? portalVersionOrder(data.latest, externalInstalledVersion) : null
  const ready = !!data?.assetsReady && order === 1 && data.repo === externalRepository()
  $('external-latest-version').textContent = data?.latest || '—'
  const message = $('external-release-message')
  message.textContent = externalReleaseBusy ? 'Consultando Release pública…' : externalReleaseError || (!data ? 'Consulte a versão disponível no GitHub.' : !data.assetsReady ? data.message : order === null ? 'Verificando versão instalada…' : order <= 0 ? 'O portal já está atualizado ou possui uma versão superior.' : `Pacote ${data.asset} · ${(data.bytes / 1048576).toFixed(1)} MiB · disponível para instalar.`)
  message.classList.toggle('error', !!externalReleaseError || (!!data && !data.assetsReady))
  $('external-release-details').hidden = !data?.notes
  $('external-release-notes').textContent = data?.notes || ''
  $('external-check-release').disabled = externalReleaseBusy
  $('external-github').disabled = !ready || externalReleaseBusy || externalGithubBusy || externalUploading || externalActiveStage
}
async function refreshExternalRelease() {
  const repo = externalRepository(), request = ++externalReleaseRequest
  externalRelease = null; externalReleaseError = ''; externalReleaseBusy = true
  paintExternalRelease()
  try {
    const data = await api(externalRoot + '/update/release?repo=' + encodeURIComponent(repo))
    if (request === externalReleaseRequest) externalRelease = data
  } catch (error) { if (request === externalReleaseRequest) externalReleaseError = error.message }
  finally { if (request === externalReleaseRequest) { externalReleaseBusy = false; paintExternalRelease() } }
}
function invalidateExternalRelease() {
  externalReleaseRequest++; externalReleaseBusy = false; externalRelease = null; externalReleaseError = ''; paintExternalRelease()
}
async function externalGithubUpdate() {
  const release = externalRelease, repo = externalRepository()
  if (!release?.assetsReady || release.repo !== repo || portalVersionOrder(release.latest, externalInstalledVersion) !== 1 || externalGithubBusy || externalActiveStage || externalUploading) return
  externalGithubBusy = true; paintExternalRelease()
  try {
    if (!await requestExternalConfirmation('Atualizar pelo GitHub', `Instalar ${release.latest} de ${repo} no IguatamaOnline, com backup automático do código e banco e verificação de schema?`)) return
    const started = await api(externalRoot + '/update/github', 'POST', { repo, expectedVersion: release.latest })
    maintenanceMessage('Atualização iniciada: ' + started.operationId)
    externalActiveStage = true
    navigateApp('project/iguatamaonline/aws/progress')
    startExternalPolling()
  } catch (error) { externalResult(error.message, true) }
  finally { externalGithubBusy = false; paintExternalRelease() }
}
async function externalFileUpdate() {
  const selected = $('external-zip').files?.[0]
  if (!selected || !selected.name.toLowerCase().endsWith('.zip') || selected.size < 512 || selected.size > 32 * 1024 * 1024) {
    externalResult('Escolha um ZIP válido de 512 B a 32 MiB.', true); return
  }
  if (!await requestExternalConfirmation('Atualizar pelo ZIP', `Enviar ${selected.name} e instalar no IguatamaOnline? Será criado backup do código e banco; o schema será verificado.`)) return
  const button = $('external-upload')
  button.disabled = true
  externalUploading = true
  navigateApp('project/iguatamaonline/aws/progress')
  maintenanceMessage('Enviando ZIP para a VPS…')
  try {
    const result = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', externalRoot + '/update/upload', true)
      xhr.withCredentials = true
      xhr.setRequestHeader('Content-Type', 'application/zip')
      xhr.setRequestHeader('X-CSRF-Token', csrf)
      xhr.upload.onprogress = event => {
        if (!event.lengthComputable) return
        const percent = Math.floor(event.loaded / event.total * 100)
        $('external-progress').hidden = false
        $('external-progress').value = percent
        maintenanceMessage('Envio do ZIP: ' + percent + '% dos bytes')
      }
      xhr.onload = () => {
        let parsed = {}
        try { parsed = JSON.parse(xhr.responseText) } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(parsed)
        else reject(new Error(parsed.error || `Falha HTTP ${xhr.status}`))
      }
      xhr.onerror = () => reject(new Error('Falha de rede no envio'))
      xhr.onabort = () => reject(new Error('Upload cancelado'))
      xhr.send(selected)
    })
    $('external-zip').value = ''
    syncFilePicker('external-zip', 'external-zip-name', 'Nenhum arquivo selecionado.')
    maintenanceMessage('Atualização iniciada: ' + result.operationId)
    externalUploading = false
    startExternalPolling()
  } catch (error) { maintenanceMessage(error.message, true) }
  finally {
    externalUploading = false
    paintExternalRelease()
    syncFilePicker('external-zip', 'external-zip-name')
  }
}
$('external-inspect').addEventListener('click', reloadExternalInspection)
$('external-allow').addEventListener('click', () => navigateApp('project/iguatamaonline/permissions'))
$('external-backups').addEventListener('change', () => { $('external-restore-code').disabled = !$('external-backups').value })
$('external-restore-code').disabled = true
$('external-restore-code').addEventListener('click', () => externalCritical('restore_code'))
$('external-backup-code').addEventListener('click', () => externalCritical('backup_code'))
$('external-github').addEventListener('click', externalGithubUpdate)
$('external-check-release').addEventListener('click', refreshExternalRelease)
for (const id of ['external-owner','external-repo']) $(id).addEventListener('input', invalidateExternalRelease)
$('external-upload').addEventListener('click', externalFileUpdate)
$('external-reload').addEventListener('click', () => window.location.reload())
$('external-check-progress').addEventListener('click', () => void checkExternalStatus())
$('external-refresh-version').addEventListener('click', () => { void reloadExternalInspection(); void refreshExternalRelease() })
$('external-refresh-logs').addEventListener('click', () => void loadExternalReport())
$('external-copy-report').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('external-report-text').textContent); notice('Relatório copiado.') }
  catch { notice('Cópia indisponível neste navegador.', true) }
})
$('external-download-report').addEventListener('click', () => {
  const blob = new Blob([$('external-report-text').textContent], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = 'IguatamaOnline-relatorio-' + new Date().toISOString().slice(0,10) + '.txt'
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
})
// O histórico visível usa elementos de texto, sem injetar JSON como HTML.
function renderProjectAuditEvent(event) {
  const failed = /failed|rejected/.test(event.event || '')
  const done = /success|complete/.test(event.event || '')
  const requested = /requested/.test(event.event || '')
  const names = {
    task_requested: 'Operação solicitada', task_success: 'Operação concluída', task_failed: 'Operação falhou',
    project_permissions: 'Permissões solicitadas', project_permissions_failed: 'Falha nas permissões',
    update_requested: 'Atualização solicitada', update_failed: 'Falha na atualização'
  }
  const title = names[event.event] || (failed ? 'Falha administrativa' : requested ? 'Operação iniciada' : done ? 'Operação concluída' : 'Evento administrativo')
  const item = node('article', '', 'project-log-event ' + (failed ? 'event-failed' : done ? 'event-success' : 'event-neutral'))
  const glyph = node('span', '', 'project-feature-icon ' + (failed ? 'tone-alert' : done ? 'tone-good' : ''))
  glyph.append(iconGraphic(failed ? 'alert' : done ? 'success' : 'clock'))
  const body = node('div', '', 'project-log-event-body')
  const heading = node('div', '', 'project-log-event-heading')
  heading.append(node('strong', title))
  const timestamp = new Date(event.time)
  const when = Number.isNaN(timestamp.getTime()) ? 'Horário indisponível' : timestamp.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  heading.append(node('span', when, 'small muted'))
  body.append(heading)
  const actionNames = { project_permissions: 'Permissões', other_project_permissions: 'Permissões', backup_external_code: 'Backup', restore_project_code: 'Restauração', start_project_update: 'Atualização' }
  const name = actionNames[event.action] || ((typeof event.action === 'string' && event.action) ? event.action.replaceAll('_', ' ') : '')
  const detail = typeof event.reason === 'string' && event.reason ? event.reason :
    event.mode === 'allow' ? 'Liberação temporária' : event.mode === 'restore' ? 'Restauração das permissões' : name
  if (detail) body.append(node('p', detail, 'small muted'))
  item.append(glyph, body)
  return item
}
async function loadExternalReport() {
  const raw = $('external-report-text')
  const current = $('external-log-current')
  const eventsArea = $('external-log-events')
  raw.textContent = 'Consultando…'
  current.replaceChildren(node('p', 'Consultando última atualização…', 'small muted'))
  eventsArea.replaceChildren(node('p', 'Carregando eventos…', 'small muted'))
  try {
    const [statusResult, auditResult] = await Promise.allSettled([api(externalRoot + '/update/status'), api('/api/audit')])
    const s = statusResult.value?.status
    const events = (auditResult.value?.events || []).filter(ev => ev.name === 'iguatamaonline' || (typeof ev.action === 'string' && /project_update|project_permissions|restore_project_code|backup_external_code|start_project_update/.test(ev.action)))
    current.replaceChildren()
    const statusGlyph = node('span', '', 'project-feature-icon ' + (s?.stage === 'failed' ? 'tone-alert' : s?.stage === 'complete' ? 'tone-good' : ''))
    statusGlyph.append(iconGraphic(s?.stage === 'failed' ? 'alert' : s?.stage === 'complete' ? 'success' : 'activity'))
    const statusText = node('div', '', 'project-log-current-text')
    statusText.append(node('span', 'Última atualização', 'small muted'), node('strong', s ? projectUpdateStageLabel(s.stage) : 'Nenhuma atualização registrada'))
    if (s?.message) statusText.append(node('span', s.message, 'small muted'))
    current.append(statusGlyph, statusText)
    eventsArea.replaceChildren()
    if (!events.length) eventsArea.append(node('p', 'Nenhum evento administrativo encontrado no histórico disponível.', 'small muted'))
    for (const ev of events.slice(0, 30)) eventsArea.append(renderProjectAuditEvent(ev))
    const lines = ['AL Sistemas · IguatamaOnline', 'Relatório consultado: ' + new Date().toLocaleString('pt-BR'), '', 'Última atualização:', s ? JSON.stringify(s, null, 2) : 'Nenhuma atualização registrada.', '', ...(externalLastError ? ['Último erro observado na interface:', externalLastError, ''] : []), 'Eventos administrativos recentes:']
    if (statusResult.status === 'rejected') lines.push('Falha ao consultar última atualização: ' + statusResult.reason.message)
    if (auditResult.status === 'rejected') lines.push('Falha ao consultar histórico: ' + auditResult.reason.message)
    if (!events.length) lines.push('Nenhum evento relacionado ao projeto encontrado no histórico disponível.')
    for (const ev of events.slice(0, 30)) lines.push(JSON.stringify(ev))
    raw.textContent = lines.join('\n') + '\n\nColetando diagnóstico do servidor…'
    try {
      const diagnostic = await api(externalRoot + '/diagnostics', 'GET', undefined, {timeoutMs: 55000})
      for (const check of diagnostic.checks || []) lines.push('\n[' + check.code + '] ' + check.label, check.output)
    } catch (error) { lines.push('Diagnóstico indisponível: ' + error.message) }
    raw.textContent = lines.join('\n')
  } catch (error) {
    current.replaceChildren()
    eventsArea.replaceChildren(diagnosticCard('alert', 'Consulta indisponível', error.message, 'diagnostic-warning'))
    raw.textContent = 'Falha ao consultar o relatório: ' + error.message
  }
}

let diagnosticProject = null
let diagnosticRequest = 0
function openDiagnosticCenter(item) {
  diagnosticProject = item.name
  $('diagnostic-center-title').textContent = 'Diagnóstico · ' + (item.displayName || item.name)
  $('diagnostic-center-group').value = 'all'
  const repairs = $('diagnostic-center-repair-kind')
  for (const option of repairs.options) option.disabled = option.value.startsWith('deploy-') && item.name !== 'iguatamaonline'
  repairs.selectedIndex = item.name === 'iguatamaonline' ? 0 : 1
  $('diagnostic-center').showModal()
  void runDiagnosticCenter()
}
async function runDiagnosticCenter() {
  const name = diagnosticProject
  if (!name) return
  const request = ++diagnosticRequest
  const status = $('diagnostic-center-status'), output = $('diagnostic-center-output')
  const group = $('diagnostic-center-group').value
  status.textContent = 'Consultando servidor…'
  $('diagnostic-center-run').disabled = true
  $('diagnostic-center-copy').disabled = true
  $('diagnostic-center-download').disabled = true
  $('diagnostic-center-repair').disabled = true
  output.textContent = ''
  const url = '/api/projects/' + encodeURIComponent(name)
  const jobs = [api(url + '/diagnostics?group=' + group, 'GET', undefined, {timeoutMs:55000})]
  if (group === 'all') jobs.push(api(url + '/overview'), api(url + '/activity'), api(url + '/logs'))
  const result = await Promise.allSettled(jobs)
  if (request !== diagnosticRequest || name !== diagnosticProject) return
  const lines = ['AL Sistemas · ' + name, new Date().toLocaleString('pt-BR'), 'Consulta: ' + group]
  const data = result[0].value
  const checks = data?.checks || []
  if (group === 'health' && data) {
    const suggestions = Array.isArray(data.suggestions) ? data.suggestions : []
    lines.push('', 'Sugestões (nenhuma ação automática):')
    for (const item of suggestions) {
      const option = [...$('diagnostic-center-repair-kind').options].find(o => !o.disabled && o.value === item.repair)
      if (option) lines.push(option.textContent + ' — ' + item.reason)
    }
    if (!suggestions.length) lines.push('Nenhum reparo de serviço sugerido. Revise os indicadores de recursos e estados desconhecidos.')
  }
  for (const check of checks) lines.push('', '['+check.code+'] '+check.label, check.output)
  if (result[0].status === 'rejected') lines.push('', 'Diagnóstico indisponível: '+result[0].reason.message)
  const labels = ['','Visão geral','Histórico','Logs do projeto']
  for (let i=1;i<result.length;i++) {
    // APIs existentes já limitam e filtram o conteúdo de cada projeto.
    lines.push('',labels[i]+':',result[i].status === 'fulfilled' ? JSON.stringify(result[i].value,null,2) : 'Indisponível: '+result[i].reason.message)
  }
  output.textContent = lines.join('\n')
  status.textContent = data ? `${checks.length} verificações coletadas. Código 0 indica consulta concluída; outros códigos exigem interpretação.` : 'Coleta parcial ou indisponível. O relatório registra a falha.'
  for (const id of ['run','copy','download','repair']) $('diagnostic-center-'+id).disabled=false
}
$('diagnostic-center-run').addEventListener('click',()=>void runDiagnosticCenter())
$('diagnostic-center-copy').addEventListener('click',async()=>{
  try { await navigator.clipboard.writeText($('diagnostic-center-output').textContent); notice('Relatório copiado.') }
  catch { notice('Use a opção Baixar TXT.',true) }
})
$('diagnostic-center-download').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([$('diagnostic-center-output').textContent],{type:'text/plain;charset=utf-8'}))
  const a=document.createElement('a'); a.href=url; a.download=diagnosticProject+'-diagnostico-'+new Date().toISOString().slice(0,10)+'.txt'
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
})
$('diagnostic-center-repair').addEventListener('click',async()=>{
  const name=diagnosticProject, kind=$('diagnostic-center-repair-kind'), repair=kind.value
  if (!name) return
  if (!await confirmAction(kind.selectedOptions[0].textContent+'? '+(repair.endsWith('-permissions') ? 'Ajusta somente as permissões de controle ou backup aprovadas. Não apaga locks nem altera conteúdo.' : repair === 'inbox-start' ? 'Pode processar atualizações pendentes na caixa de entrada. Confira os pacotes antes de prosseguir.' : repair.endsWith('-reload') ? 'Aplica a configuração validada de um serviço compartilhado. Pode afetar todos os sites.' : 'A operação pode afetar serviços compartilhados pela VPS. Não modifica arquivos do site.'),'Executar reparo') || name!==diagnosticProject) return
  const button=$('diagnostic-center-repair');button.disabled=true
  $('diagnostic-center-run').disabled=true
  try {
    const result=await api('/api/projects/'+encodeURIComponent(name)+'/diagnostics/repair','POST',{repair})
    notice(result.message)
    if (name===diagnosticProject) {
      await runDiagnosticCenter()
      $('diagnostic-center-output').textContent+='\n\nResultado do reparo: '+JSON.stringify(result,null,2)
    }
  }
  catch(error) { if(name===diagnosticProject) $('diagnostic-center-output').textContent+='\nReparo: '+error.message;notice(error.message,true) }
  finally { if(name===diagnosticProject) {button.disabled=false;$('diagnostic-center-run').disabled=false} }
})

function renderProjectCatalog() {
  const list = $('projects')
  const status = $('project-list-status')
  const search = $('project-search')
  const projects = [...knownProjects.values()]
  $('project-count').textContent = projectCatalogLoaded ? projectNumber.format(projects.length) : '—'
  $('project-search-field').hidden = projects.length < 5
  if (projects.length < 5) search.value = ''
  const query = search.value.trim().toLocaleLowerCase('pt-BR')
  const filtered = projects.filter(item => !query || [item.name, item.displayName, ...(item.domains || [])].join(' ').toLocaleLowerCase('pt-BR').includes(query))
  const rows = filtered.map(item => {
    const line = node('button', '', 'project-entry project-catalog-entry')
    line.type = 'button'
    line.setAttribute('aria-label', 'Abrir projeto ' + (item.displayName || item.name))
    line.addEventListener('click', () => openProjectDetails(item))
    const emblem = node('span', '', 'project-emblem')
    emblem.append(iconGraphic(item.type === 'php' ? 'code' : item.type === 'node' ? 'server' : 'folder'))
    const info = node('span', '', 'project-catalog-info')
    const top = node('span', '', 'project-catalog-top')
    top.append(node('strong', item.displayName || item.name), node('span', projectAccess(item), 'pill project-catalog-access'))
    info.append(top, node('small', [item.domain || 'Sem domínio', item.capabilities?.hosting ? (item.release ? 'Arquivos publicados' : 'Sem arquivos publicados') : ''].filter(Boolean).join(' · '), 'muted'))
    const arrow = node('span', '›', 'project-entry-chevron')
    arrow.setAttribute('aria-hidden', 'true')
    line.append(emblem, info, arrow)
    return line
  })
  list.replaceChildren(...rows)
  status.textContent = projectCatalogError
    ? (projectCatalogLoaded ? 'Não foi possível atualizar. A lista anterior continua exibida. ' : 'Não foi possível carregar a lista. ') + projectCatalogError
    : !projectCatalogLoaded ? 'Carregando projetos…' : !projects.length ? 'Nenhum projeto localizado na pasta de hospedagem.'
      : !filtered.length ? 'Nenhum projeto corresponde à busca.' : ''
  status.hidden = !status.textContent
}
function loadProjectCatalog({ force = false } = {}) {
  if (projectCatalogRequest) return force ? projectCatalogRequest.then(() => loadProjectCatalog({ force: true })) : projectCatalogRequest
  if (projectCatalogLoaded && !force) return Promise.resolve()
  const session = projectCatalogSession
  $('projects-refresh').disabled = true
  $('project-detail-retry').disabled = true
  projectCatalogError = ''
  if (!projectCatalogLoaded) renderProjectCatalog()
  projectCatalogRequest = api('/api/projects', 'GET', undefined, { timeoutMs: 12_000 }).then(data => {
    if (session !== projectCatalogSession) return
    if (!Array.isArray(data.projects)) throw new Error('Resposta inválida do servidor.')
    knownProjects = new Map(data.projects.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(item => [item.name, item]))
    projectCatalogLoaded = true
  }).catch(error => {
    if (session === projectCatalogSession) projectCatalogError = error.message
  }).finally(() => {
    if (session !== projectCatalogSession) return
    projectCatalogRequest = null
    $('projects-refresh').disabled = false
    $('project-detail-retry').disabled = false
    renderProjectCatalog()
    const detail = /^project\/([^/]+)$/.exec(currentAppRoute)
    if (detail) renderProjectPage(detail[1])
  })
  return projectCatalogRequest
}
const emptyHostMetrics=$('metrics').cloneNode(true)
let overviewTimer=null, overviewFailures=0
function stopOverviewRefresh() { clearTimeout(overviewTimer); overviewTimer=null }
function scheduleOverviewRefresh() {
  stopOverviewRefresh()
  const enabled=$('overview-auto-refresh').checked
  const delay=overviewFailures?Math.min(120000,30000*2**Math.min(overviewFailures,2)):30000
  $('overview-monitor-note').textContent=enabled?(overviewFailures?'Nova tentativa em '+delay/1000+' s.':'A cada 30 s nesta tela.'):'Atualização manual.'
  if(!enabled||!csrf||document.hidden||currentAppRoute!=='overview')return
  overviewTimer=setTimeout(()=>{overviewTimer=null;if(csrf&&!document.hidden&&currentAppRoute==='overview'&&$('overview-auto-refresh').checked&&!$('refresh').disabled)void loadDashboardOverview({metricsOnly:true})},delay)
}
$('overview-auto-refresh').addEventListener('change',scheduleOverviewRefresh)
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopOverviewRefresh();else if(csrf&&currentAppRoute==='overview'&&$('overview-auto-refresh').checked){if(!$('refresh').disabled)void loadDashboardOverview({metricsOnly:true});else scheduleOverviewRefresh()}})
function resetDashboardOverview() {
  overviewDevicesClear()
  stopOverviewRefresh();overviewFailures=0;hostRequest++
  $('refresh').disabled=false
  $('overview-auto-refresh').checked=true
  $('overview-monitor-note').textContent='A cada 30 s nesta tela.'
  $('metrics').replaceChildren(...emptyHostMetrics.cloneNode(true).childNodes)
  $('overview-sample-time').textContent='Leitura sob demanda da VPS.'
  $('overview-host').textContent='VM Linux'
  $('overview-uptime').textContent='Tempo ligado indisponível'
  for (const id of ['overview-system-info','overview-services','overview-site-counts','overview-sites']) $(id).replaceChildren()
  ec2Request++
  $('host-ec2-refresh').disabled=false
  $('host-ec2-status').textContent=''
  resetEc2View()
  $('overview-details-status').hidden=false
  $('overview-details-status').textContent='Aguardando leitura do servidor…'
  $('overview-sites-dialog-meta').textContent='Teste feito pelo Nginx local. Não verifica DNS público ou acesso pela internet.'
  $('overview-alerts').hidden=true
  $('overview-reboot-status').hidden=true
  $('host-reboot-open').disabled=true
}
async function loadDashboardOverview({metricsOnly=false}={}) {
  stopOverviewRefresh()
  const session=csrf, id=++hostRequest, status=$('overview-load-status'), refresh=$('refresh')
  const current=()=>id===hostRequest&&currentAppRoute==='overview'&&!!session&&csrf===session
  refresh.disabled=true
  status.hidden=true
  $('metrics').setAttribute('aria-busy','true')
  if(!hostSample) $('overview-details-status').textContent='Consultando o Linux…'
  if(!metricsOnly) $('overview-sites-meta').textContent=hostSiteSample?'Atualizando teste local…':'Testando os sites pelo Nginx local…'
  const metrics=api('/api/monitor','GET',undefined,{timeoutMs:12000}).then(data=>{
    if(!current())return
    overviewFailures=0
    renderMetrics(data)
    receiveHostReboot(data.reboot)
  }).catch(error=>{
    if(!current())return
    overviewFailures++
    if(error.httpStatus===401) $('overview-auto-refresh').checked=false
    const maintenance=hostAwaiting(hostReboot?.state)
    const message=maintenance ? (hostSample?'Última leitura antes do reinício.':'Aguardando nova leitura após o reinício.')
      : hostSample?'Leitura anterior mantida. Não foi possível atualizar a VPS.':'Dados da VPS indisponíveis. Use Atualizar para tentar novamente.'
    status.textContent=message
    status.classList.toggle('bad',!maintenance)
    status.classList.toggle('muted',maintenance)
    status.hidden=false
    const detailsStatus=$('overview-details-status')
    detailsStatus.textContent=message
    detailsStatus.hidden=false
    if(!hostSample) $('overview-sample-time').textContent='Leitura do Linux não concluída'
    $('host-reboot-open').disabled=true
    if(!hostReboot?.state || hostReboot.state==='idle') $('host-reboot-note').textContent='Aguarde uma leitura da VPS para verificar se o reinício está disponível.'
  }).finally(()=>{if(id===hostRequest) $('metrics').removeAttribute('aria-busy')})
  const sites=metricsOnly?Promise.resolve():api('/api/host/sites','GET',undefined,{timeoutMs:12000}).then(data=>{
    if(current())renderHostSites(data)
  }).catch(error=>{
    if(!current())return
    const message=hostAwaiting(hostReboot?.state) ? 'Teste local será atualizado após o reinício.'
      : hostSiteSample?'Exibindo o último teste local. Não foi possível atualizar.':'Teste local indisponível.'
    $('overview-sites-meta').textContent=message
    $('overview-sites-dialog-meta').textContent=message
  })
  try {await Promise.all([metrics,sites])}
  finally {if(id===hostRequest){refresh.disabled=false;if(current())scheduleOverviewRefresh()}}
}
async function loadAuditPage() {
  const status = $('audit-load-status')
  status.hidden = true
  try {
    const data = await api('/api/audit', 'GET', undefined, { timeoutMs: 10_000 })
    auditEvents = Array.isArray(data.events) ? data.events : []
    renderAudit()
  } catch (error) {
    status.textContent = 'Auditoria indisponível. ' + error.message
    status.hidden = false
  }
}
$('project-search').addEventListener('input', renderProjectCatalog)
for (const id of ['projects-refresh', 'project-detail-retry']) {
  $(id).addEventListener('click', () => void loadProjectCatalog({ force: true }))
}
const auditLabels = {
  login_success: ['Login realizado', 'login', 'access', 'ok'],
  login_failed: ['Login recusado', 'alert', 'access', 'issue'],
  setup_complete: ['Configuração concluída', 'success', 'system', 'ok'],
  setup_rejected: ['Configuração recusada', 'alert', 'access', 'issue'],
  device_trusted: ['Dispositivo confiável', 'mobile', 'access', 'ok'],
  device_revoked: ['Dispositivo revogado', 'lock', 'access', 'neutral'],
  all_devices_revoked: ['Dispositivos revogados', 'lock', 'access', 'issue'],
  task_requested: ['Tarefa solicitada', 'terminal', 'system', 'neutral'],
  task_success: ['Tarefa concluída', 'success', 'system', 'ok'],
  task_failed: ['Falha na tarefa', 'alert', 'system', 'issue'],
  update_requested: ['Atualização solicitada', 'updates', 'system', 'neutral'],
  update_repo_configured: ['Repositório configurado', 'gear', 'system', 'neutral'],
  package_install_requested: ['Instalação solicitada', 'package', 'system', 'neutral'],
  package_install_rejected: ['Instalação recusada', 'alert', 'system', 'issue'],
  integration_saved: ['Integração salva', 'key', 'system', 'ok'],
  domain_change: ['Domínio atualizado', 'globe', 'system', 'ok'],
  domain_redirect_change: ['Alteração de redirecionamento', 'globe', 'system', 'neutral'],
  integration_removed: ['Integração removida', 'key', 'system', 'neutral'],
  logout: ['Saída da conta', 'logout', 'access', 'neutral']
}
function auditDetail(item) {
  const field = value => typeof value === 'string' && !['undefined', 'null', '[object Object]'].includes(value.trim().toLowerCase()) ? value.trim() : ''
  const name = field(item.name)
  const action = field(item.action)
  const reason = field(item.reason)
  if (item.enabled === 'true' || item.enabled === 'false') return [name, item.enabled === 'true' ? 'ativar' : 'desativar'].filter(Boolean).join(' · ')
  return [name, action, reason].filter(Boolean).join(' · ')
}
function renderAudit() {
  $('audit').replaceChildren()
  for (const item of auditEvents) {
    const [title, icon, group, variant] = auditLabels[item.event] || [String(item.event || 'Evento do sistema').replaceAll('_', ' '), 'info', 'system', 'neutral']
    if (auditFilter !== 'all' && auditFilter !== group) continue
    const card = node('div', '', 'audit-item')
    const badge = node('span', '', `audit-icon audit-${variant}`)
    badge.append(iconGraphic(icon))
    const body = node('div', '', 'audit-content')
    const time = new Date(item.time)
    body.append(node('strong', title), node('span', Number.isNaN(time.getTime()) ? 'Horário indisponível' : time.toLocaleString('pt-BR'), 'small muted'))
    const detail = auditDetail(item)
    if (detail) body.append(node('span', detail, 'small audit-detail'))
    card.append(badge, body)
    $('audit').append(card)
  }
  if (!$('audit').children.length) $('audit').append(node('p', 'Nenhum evento para este filtro.', 'muted'))
}
for (const button of document.querySelectorAll('[data-audit-filter]')) {
  button.addEventListener('click', () => {
    auditFilter = button.dataset.auditFilter
    for (const item of document.querySelectorAll('[data-audit-filter]')) item.classList.toggle('active', item === button)
    renderAudit()
  })
}

function enterDashboard(sess) {
  if(csrf!==sess.csrf)githubResetSession()
  csrf = sess.csrf
  shown('dashboard')
  $('logout').classList.remove('hidden')
  activateTab(validAppRoute(appRouteFromUrl()) ? appRouteFromUrl() : 'overview', { record: false })
  void resumeUpdateIfNeeded()
  void watchPackages()
  resumeHostReboot()
  startReleaseWatch()
  if ('serviceWorker' in navigator && window.isSecureContext) void navigator.serviceWorker.register('/maintenance-worker.js').catch(()=>{})
}
async function bootstrapPage() {
  const status = await api('/api/status')
  $('version').textContent = 'v' + status.version
  $('footer-version').textContent = 'v' + status.version
  if (!status.configured) return shown('setup')
  setTrustedLogin(status.trustedDevice)
  let sess
  try { sess = await api('/api/session') }
  catch (error) {
    if (error.httpStatus === 401) { shown('login'); return }
    throw error
  }
  enterDashboard(sess)
}
async function submit(form, fn) {
  const button = form.querySelector('button[type=submit]')
  button.disabled = true
  clearNotice()
  try { await fn(Object.fromEntries(new FormData(form))) }
  catch (error) { notice(error.message, true) }
  finally { button.disabled = false }
}
function changeTheme(value) {
  if (!['system', 'light', 'dark'].includes(value)) value = 'system'
  document.documentElement.dataset.theme = value
  try { localStorage.setItem('als-theme', value) } catch { /* Navegador sem armazenamento disponível */ }
  for (const button of document.querySelectorAll('[data-theme-choice]')) {
    const chosen = button.dataset.themeChoice === value
    button.classList.toggle('selected', chosen)
    button.setAttribute('aria-pressed', String(chosen))
  }
}
let initialTheme = 'system'
try { initialTheme = localStorage.getItem('als-theme') || 'system' } catch { /* Tema do sistema */ }
changeTheme(initialTheme)
$('theme-open').addEventListener('click', () => $('theme-dialog').showModal())
for (const button of document.querySelectorAll('[data-theme-choice]')) {
  button.addEventListener('click', () => { changeTheme(button.dataset.themeChoice); $('theme-dialog').close() })
}
function closePanelPopups(except = null) {
  for (const dialog of [...document.querySelectorAll('dialog[data-panel-popup][open]')].reverse()) if (dialog.id !== except) dialog.close()
}
for (const button of document.querySelectorAll('[data-open-panel]')) {
  button.addEventListener('click', () => {
    const dialog = $(button.dataset.openPanel)
    if (!button.disabled && !dialog.open) dialog.showModal()
  })
}
for (const button of document.querySelectorAll('[data-close]')) {
  button.addEventListener('click', () => $(button.dataset.close).close())
}
const contextHelp = new Map([...document.querySelectorAll('template[data-help-topic]')]
  .map(template => [template.dataset.helpTopic, template]))
for (const button of document.querySelectorAll('[data-context-help]')) {
  button.addEventListener('click', () => {
    const topic = contextHelp.get(button.dataset.contextHelp)
    const dialog = $('context-help-dialog')
    if (!topic || dialog.open || button.closest('dialog')) return
    $('context-help-title').textContent = topic.dataset.helpTitle
    $('context-help-content').replaceChildren(topic.content.cloneNode(true))
    $('context-help-content').scrollTop = 0
    dialog.showModal()
  })
}
for (const button of document.querySelectorAll('[data-context-inline]')) {
  const topic = contextHelp.get(button.dataset.contextInline)
  const panel = $(button.getAttribute('aria-controls'))
  if (!topic || !panel) continue
  panel.append(node('strong', topic.dataset.helpTitle), topic.content.cloneNode(true))
  const setExpanded = expanded => {
    panel.hidden = !expanded
    button.setAttribute('aria-expanded', String(expanded))
  }
  button.addEventListener('click', () => setExpanded(panel.hidden))
  button.closest('dialog')?.addEventListener('close', () => setExpanded(false))
}
for (const button of document.querySelectorAll('[data-project-help]')) {
  button.addEventListener('click', () => $(button.dataset.projectHelp).showModal())
}
$('external-open-technical-report').addEventListener('click', () => { $('external-technical-report-dialog').showModal(); void loadExternalReport() })
// Nomes de arquivo não são caminhos: são dados visuais fornecidos pelo navegador.
function formatBytes(size) {
  if (!Number.isFinite(size) || size < 0) return 'tamanho desconhecido'
  if (size < 1024) return `${size} B`
  if (size < 1048576) return `${(size / 1024).toFixed(1)} KiB`
  return `${(size / 1048576).toFixed(2)} MiB`
}
function validSelectedZip(file) {
  return !!file && /\.zip$/i.test(file.name) && file.size >= 512 && file.size <= 32 * 1024 * 1024
}
function syncFilePicker(inputId, textId, emptyText = 'Nenhum arquivo selecionado.') {
  const input = $(inputId)
  const label = $(textId)
  if (!input || !label) return
  const file = input.files?.[0]
  const valid = validSelectedZip(file)
  label.textContent = file ? `${file.name} · ${formatBytes(file.size)}${valid ? ' · Pronto para enviar' : ' · ZIP inválido (512 B a 32 MiB)'}` : emptyText
  label.classList.toggle('has-file', !!file && valid)
  label.classList.toggle('invalid-file', !!file && !valid)
  if (inputId === 'update-file-input' && updateMethod === 'file') $('update-submit').disabled = !valid
  if (inputId === 'external-zip') $('external-upload').disabled = !valid || externalUploading
}
for (const [buttonId, inputId] of [['update-file-trigger', 'update-file-input'], ['external-zip-trigger', 'external-zip']]) {
  const button = $(buttonId)
  const input = $(inputId)
  if (button && input) {
    button.addEventListener('click', () => input.click())
    input.addEventListener('change', () => syncFilePicker(inputId, inputId === 'update-file-input' ? 'update-file-name' : 'external-zip-name'))
    input.addEventListener('input', () => syncFilePicker(inputId, inputId === 'update-file-input' ? 'update-file-name' : 'external-zip-name'))
  }
}
// Alguns seletores de arquivos do Android restauram o foco sem emitir 'change'.
// Reconciliar os FileLists também ao voltar para a página.
function reconcileFilePickers() {
  syncFilePicker('update-file-input', 'update-file-name')
  syncFilePicker('external-zip', 'external-zip-name')
}
window.addEventListener('focus', () => setTimeout(reconcileFilePickers, 100))
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(reconcileFilePickers, 100) })
window.addEventListener('pageshow', reconcileFilePickers)
$('project-tech-open').addEventListener('click', () => void openProjectSheet())
$('project-tech-diagnostics').addEventListener('click', () => {
  if (!$('project-tech-diagnostics').hidden && currentAppRoute.startsWith('project/')) {
    $('project-tech-dialog').close()
    navigateApp(currentAppRoute + '/insights')
  }
})
$('project-directory-open').addEventListener('click', () => $('project-directory-dialog').showModal())
$('project-directory-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('project-directory-path').textContent); notice('Caminho copiado.') }
  catch { notice('Copie o caminho exibido na janela.', true) }
})
syncFilePicker('update-file-input', 'update-file-name', 'Nenhum arquivo selecionado.')
syncFilePicker('external-zip', 'external-zip-name', 'Nenhum arquivo selecionado.')
$('setup-begin').addEventListener('submit', e => {
  e.preventDefault()
  submit(e.currentTarget, async data => {
    bootstrap = data.bootstrap
    const step = await api('/api/setup/begin', 'POST', { bootstrap })
    challenge = step.challenge
    $('otp-secret').textContent = step.secret
    $('setup-begin').classList.add('hidden')
    $('setup-step2').classList.remove('hidden')
    notice('Configure o autenticador com a chave e confirme o primeiro código TOTP.')
  })
})
$('copy-secret').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('otp-secret').textContent); notice('Chave copiada.') } catch { notice('Cópia indisponível neste navegador.', true) } })
$('setup-finish').addEventListener('submit', e => {
  e.preventDefault()
  submit(e.currentTarget, async data => {
    await api('/api/setup/finish', 'POST', { bootstrap, challenge, password: data.password, otp: data.otp })
    $('otp-secret').textContent = ''; bootstrap = ''; challenge = ''
    shown('login'); notice('Painel configurado. Entre com a senha e o código TOTP.')
  })
})
$('login-form').addEventListener('submit', e => {
  e.preventDefault()
  submit(e.currentTarget, async data => {
    // FormData lê o valor real do input, inclusive o que o Chrome preencheu
    // sem disparar eventos de input. Nunca enviar OTP de um campo desativado.
    let sess
    try {
      sess = await api('/api/login', 'POST', {
        password: e.currentTarget.elements.namedItem('password').value,
        otp: $('login-otp').disabled ? '' : (data.otp || ''),
        trustDevice: !$('trust-device').disabled && data.trustDevice === 'yes'
      })
    } catch (error) {
      if (error.httpStatus === 401) {
        throw new Error('Senha ou código TOTP inválido. Se usou uma senha salva, confira se ela corresponde à senha atual do painel.')
      }
      throw error
    }
    e.target.reset()
    enterDashboard(sess)
  })
})
$('host-logs-open').addEventListener('click',async()=>{
  const dialog=$('host-logs-dialog'), list=$('host-log-list')
  $('host-log-note').textContent='Consultando projetos…'
  list.replaceChildren()
  dialog.showModal()
  await loadProjectCatalog()
  if(!dialog.open)return
  const catalog=[...knownProjects.values()].filter(item=>!item.protected && item.capabilities?.diagnostics)
  $('host-log-note').textContent=catalog.length?'Escolha o projeto para ver os logs locais.':projectCatalogError||'Nenhum projeto com diagnóstico disponível.'
  list.replaceChildren(...catalog.map(item=>{
    const button=node('button',item.displayName||item.name,'outline host-log-button')
    button.type='button';button.addEventListener('click',()=>navigateApp('project/'+item.name+'/runtime-logs'))
    return button
  }))
})
$('host-nginx-test').addEventListener('click',async()=>{
  const button=$('host-nginx-test'), feedback=$('host-nginx-feedback')
  button.disabled=true
  feedback.className='small muted';feedback.textContent='Validando configuração…'
  try {
    const result=await api('/api/tasks','POST',{action:'validate_nginx'},{timeoutMs:25000})
    feedback.textContent=result.diagnostic
    feedback.className=result.valid?'small good':'small bad'
  } catch(error) {feedback.textContent=error.message;feedback.className='small bad'}
  finally {button.disabled=false}
})
$('host-reboot-open').addEventListener('click',()=>{
  $('host-reboot-form').reset()
  $('host-reboot-send').disabled=true
  $('host-reboot-error').hidden=true
  $('host-reboot-dialog').showModal()
})
$('host-reboot-confirm').addEventListener('input',e=>{
  $('host-reboot-send').disabled=hostSending||e.target.value!=='REINICIAR'
})
$('host-reboot-form').addEventListener('submit',async e=>{
  e.preventDefault()
  const confirmation=$('host-reboot-confirm'), dialog=$('host-reboot-dialog')
  if(hostSending||confirmation.value!=='REINICIAR')return
  hostSending=true
  $('host-reboot-send').disabled=true
  $('host-reboot-error').hidden=true
  const session=csrf
  const now=Date.now()
  const previous=hostReboot?.requestedAt
  saveHostTrack({requestedAt:null,target:null,sentAt:now,deadline:now+hostRebootWindow,prior:previous||null})
  try {
    const response=await api('/api/host/reboot','POST',{confirm:confirmation.value},{timeoutMs:16000})
    if(csrf!==session)return
    dialog.close()
    receiveHostReboot(response)
    if(hostTrack) followHostReboot()
  } catch(error) {
    if(csrf!==session)return
    if (error.httpStatus && (error.httpStatus<500 || (error.httpStatus===503 && error.message!=='HTTP 503'))) {
      saveHostTrack(null)
      $('host-reboot-error').textContent=error.message
      $('host-reboot-error').hidden=false
      void loadDashboardOverview()
    } else {
      dialog.close()
      paintHostReboot({state:'sending',message:'A resposta não chegou. Consultando se o pedido foi registrado…'})
      followHostReboot()
    }
  } finally {
    hostSending=false
    $('host-reboot-send').disabled=confirmation.value!=='REINICIAR'
    $('host-reboot-open').disabled=!hostReboot?.canCheckBoot || hostAwaiting(hostReboot?.state) || !!hostSample?.maintenance?.busy?.length
  }
})
$('refresh').addEventListener('click', () => { clearNotice(); void loadDashboardOverview(); void overviewDevicesRefresh() })
$('logout').addEventListener('click', async () => {
  try {
    await api('/api/logout', 'POST')
    resetTerminalView()
    stopGithubWatch();githubResetSession();githubRepositories=[];githubRepo=null;githubSourceJobs.clear();githubPublicationHistory=[];mongoDatabase='alsistemas';developmentItems=[];developmentGeneration++;mongoGeneration++;mongoExport=null;$('github-repositories').replaceChildren();$('development-list').replaceChildren();$('mongo-result').textContent='';$('mongo-collections').replaceChildren();
    csrf = ''
    stopOverviewRefresh()
    resetServiceView()
    if ($('update-history-dialog').open) $('update-history-dialog').close()
    stopReleaseWatch()
    clearTimeout(aptTimer)
    clearTimeout(hostPoll)
    clearTimeout(hostCountdownTimer)
    hostPoll=null;hostRecheck=null;hostPollId++
    saveHostTrack(null)
    hostSample=null;hostSiteSample=null;hostReboot=null
    resetDashboardOverview()
    aptView=null
    $('apt-progress-panel').classList.add('hidden')
    projectCatalogSession++
    closePanelPopups()
    resetDomainsPage()
    projectCatalogRequest = null
    projectCatalogLoaded = false
    projectCatalogError = ''
    knownProjects.clear()
    projectOverviewCache.clear()
    projectTechRequest++
    $('project-tech-dialog').close()
    $('project-search').value = ''
    stopExternalPolling()
    shown('login')
    $('logout').classList.add('hidden')
    setTrustedLogin((await api('/api/status')).trustedDevice)
  }
  catch (e) { notice(e.message, true) }
})
bootstrapPage().catch(e => notice(`Não foi possível carregar o painel: ${e.message}`, true))


let currentBackupCenterName = ''
let backupCenterRequest = 0
async function loadProjectBackupCenter(name) {
  const request = ++backupCenterRequest
  currentBackupCenterName = name
  $('project-backup-center-title').textContent = `Backups · ${name}`
  $('project-backup-center-status').textContent = 'Consultando inventário…'
  $('project-backup-center-list').replaceChildren()
  $('project-backup-center-scopes').replaceChildren()
  await loadProjectCatalog()
  if (request !== backupCenterRequest || currentAppRoute !== `project/${name}/backup-center`) return
  const item = knownProjects.get(name)
  if (!item) {
    $('project-backup-center-status').textContent = 'Projeto não encontrado. Atualize a lista.'
    return
  }
  const info = (title, detail) => {
    const block = node('div', '', 'project-backup-scope')
    block.append(node('strong', title), node('span', detail, 'small muted'))
    $('project-backup-center-scopes').append(block)
  }
  const managedCopy = item.capabilities?.backups && name !== 'iguatamaonline'
  if (name === 'iguatamaonline') {
    info('Código de produção', 'Backups privados do código podem ser criados e restaurados na Manutenção AWS.')
    const link = node('button', 'Abrir backups do IguatamaOnline', 'outline')
    link.type = 'button'
    link.addEventListener('click', () => navigateApp('project/iguatamaonline/aws/backups'))
    $('project-backup-center-list').append(link)
    $('project-backup-center-status').textContent = 'Backups manuais: código. Atualizações: código e dump SQL quando disponíveis; uploads preservados.'
  } else if (managedCopy) {
    info('Código público', 'Backups criptografados de public/; não abrangem arquivos privados, banco nem uploads fora de public/.')
    const create = node('button', 'Criar backup criptografado de public/', 'outline')
    create.type = 'button'
    create.addEventListener('click', () => openBackup(name))
    $('project-backup-center-list').append(create)
    try {
      const result = await api(`/api/projects/${encodeURIComponent(name)}/backups`)
      if (request !== backupCenterRequest || currentAppRoute !== `project/${name}/backup-center`) return
      const matching = (result.backups || []).filter(b => b.name === name && b.scope === 'public-only')
      if (Number.isInteger(result.capacity) && result.capacity > 0) create.disabled = matching.length >= result.capacity
      for (const backup of matching) {
        const row = node('div', '', 'project-backup-entry')
        row.append(node('strong', new Date(backup.createdAt).toLocaleString('pt-BR')),
          node('span', `${projectReadableSize(backup.bytes)} criptografados · ${backup.files} arquivos · public/`, 'small muted'),
          node('small', backup.archive, 'small muted break-text'))
        const verify = node('button', 'Verificar SHA-256', 'outline button-small')
        verify.type = 'button'
        const feedback = node('span', 'Verificação não executada.', 'small muted')
        verify.addEventListener('click', async () => {
          verify.disabled = true
          feedback.textContent = 'Conferindo bytes do arquivo armazenado…'
          try {
            const data = await api(`/api/projects/${encodeURIComponent(name)}/backups/verify`, 'POST', { archive: backup.archive })
            feedback.textContent = data.ok ? 'SHA-256 confere com o manifesto. A restauração não foi testada.' : 'SHA-256 divergente. Não confie nesta cópia.'
            feedback.className = data.ok ? 'small good' : 'small bad'
          } catch (error) {
            feedback.textContent = 'Verificação indisponível: ' + error.message
            feedback.className = 'small bad'
          } finally { verify.disabled = false }
        })
        row.append(verify, feedback)
        $('project-backup-center-list').append(row)
      }
      $('project-backup-center-status').textContent = `${matching.length}${Number.isInteger(result.capacity) ? ' de ' + result.capacity : ''} cópias de public/ registradas.`
    } catch (error) {
      if (request === backupCenterRequest && currentAppRoute === `project/${name}/backup-center`) $('project-backup-center-status').textContent = 'Não foi possível listar os backups: ' + error.message
    }
  } else {
    info('Código', 'Backup pelo painel indisponível para projetos externos ou não reconhecidos como gerenciados.')
    $('project-backup-center-status').textContent = 'Nenhuma operação de backup autorizada para este projeto.'
  }
  info('Banco de dados', name === 'iguatamaonline' ? 'Dump SQL preventivo nas atualizações do portal. Restauração de schema exige recuperação assistida.' : 'Não incluído. Backup e restauração SQL ainda não estão implementados para este projeto.')
  info('Uploads e arquivos privados', 'Não garantidos por backup de public/. É necessária uma estratégia própria e cópia fora da EC2.')
}
$('project-backup-center-back').addEventListener('click', () => navigateApp(`project/${currentBackupCenterName}`))
$('project-backup-center-refresh').addEventListener('click', () => { if (currentBackupCenterName) void loadProjectBackupCenter(currentBackupCenterName) })
const portalIntegrityLabels = { unchecked: 'SHA-256 ainda não conferido', verified: 'SHA-256 confere', legacy: 'Backup antigo sem hashes completos', incomplete: 'Arquivos ausentes ou inseguros', mismatch: 'Integridade divergente', invalid: 'Manifesto inválido ou inseguro', limit: 'Cópia acima do limite de verificação pelo painel' }
$('portal-backup-open').addEventListener('click', () => navigateApp('project/iguatamaonline/aws/backups'))
$('portal-backup-inventory-refresh').addEventListener('click', async () => {
  const button = $('portal-backup-inventory-refresh'), status = $('portal-backup-inventory-status'), list = $('portal-backup-inventory-list')
  button.disabled = true
  status.textContent = 'Consultando inventário…'
  list.replaceChildren()
  try {
    const data = await api('/api/backups/portal')
    status.textContent = `${data.backups.length} de ${data.total} cópias · ${bytes(data.listedBytes)} em arquivos identificados${data.diskFree == null ? '' : ' · ' + bytes(data.diskFree) + ' livres no volume'}`
    if (data.recoveryPending) list.append(node('p', 'Recuperação pendente. Preserve as cópias e consulte a central de diagnóstico antes de novas alterações.', 'small bad'))
    if (data.diskFree != null && data.diskFree < 196 * 1024 * 1024) list.append(node('p', 'Pouco espaço disponível. Planeje cópia externa antes de novas operações.', 'small bad'))
    list.append(node('p', (data.total > data.backups.length ? 'Mostrando somente as 20 cópias mais recentes. ' : '') + 'O tamanho considera somente arquivos identificados nos manifestos. Retenção manual; nenhuma cópia é excluída automaticamente.', 'small muted'))
    for (const item of data.backups) {
      const row = node('div', '', 'project-backup-entry')
      row.append(node('strong', item.id, 'break-text'), node('span', item.bytes == null ? 'Tamanho indisponível' : `${bytes(item.bytes)} · ${item.files} arquivos${item.databaseBackup ? ' · SQL: ' + bytes(item.sqlBytes) : ' · somente código'}`, 'small muted'))
      const feedback = node('span', portalIntegrityLabels[item.integrity] || 'Estado desconhecido', 'small muted')
      row.append(feedback)
      if (item.integrity !== 'invalid') {
        const verify = node('button', 'Verificar integridade', 'outline button-small')
        verify.type = 'button'
        verify.addEventListener('click', async () => {
          verify.disabled = true
          feedback.textContent = 'Conferindo arquivos armazenados…'
          try {
            const result = await api('/api/backups/portal', 'POST', { backup: item.id })
            feedback.textContent = (portalIntegrityLabels[result.integrity] || 'Estado desconhecido') + '. Restauração não testada.'
            feedback.className = result.integrity === 'verified' ? 'small good' : 'small muted'
          } catch (error) { feedback.textContent = 'Verificação indisponível: ' + error.message; feedback.className = 'small bad' }
          finally { verify.disabled = false }
        })
        row.append(verify)
      }
      list.append(row)
    }
  } catch (error) { status.textContent = 'Inventário indisponível: ' + error.message }
  finally { button.disabled = false }
})
let backupName = ''
function openBackup(name) {
  backupName = name
  $('backup-description').textContent = `Criar cópia criptografada da pasta public/ de ${name}. A operação não modifica os arquivos do site.`
  $('backup-form').reset()
  $('backup-dialog').showModal()
}
async function updateBackups() {
  $('backups').replaceChildren()
  try {
    const data = await api('/api/backups')
    $('backup-count').textContent = String(data.backups.length)
    for (const item of data.backups) {
      const wrapper = node('div', '', 'backup-item')
      wrapper.append(node('strong', `${item.name} • ${bytes(item.bytes)}`), node('div', `${item.files} arquivos • ${new Date(item.createdAt).toLocaleString('pt-BR')} • criptografado`, 'small muted'))
      wrapper.append(node('div', item.archive, 'small break-text'))
      const copy = node('button', 'Copiar SHA-256', 'outline')
      copy.type = 'button'
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(item.sha256); notice('SHA-256 do backup copiado.') }
        catch { notice('Não foi possível copiar neste navegador.', true) }
      })
      wrapper.append(copy)
      $('backups').append(wrapper)
    }
    if (!data.backups.length) $('backups').append(node('p', 'Nenhum backup registrado. A cópia permanece somente na VPS até transferência externa.', 'small muted'))
  } catch (e) {
    $('backup-count').textContent = 'indisponível'
    $('backups').append(node('p', `Inventário não disponível: ${e.message}`, 'small muted'))
  }
}
let serviceSnapshot = null, serviceLimit = 20, serviceFocus = null, serviceRequest = 0, serviceTimer = null
const serviceLabels = {active:'Em execução',inactive:'Parado',failed:'Falhou',activating:'Iniciando',deactivating:'Parando','not-loaded':'Não carregado',unknown:'Indisponível'}
function paintServiceDialog() {
  if (!$('service-control-dialog').open || !serviceFocus) return
  const item = serviceSnapshot?.services.find(row=>row.unit===serviceFocus)
  if (!item) return
  $('service-control-meta').textContent = (serviceLabels[item.active] || item.active) + ' · ' + (item.substate || item.enabled || '')
  const buttons = item.actions.map(operation=>{
    const label = {start:'Iniciar',stop:'Parar',restart:'Reiniciar'}[operation]
    const button = node('button',label,'outline button-small')
    button.type = 'button'
    button.disabled = operation==='start' && item.active==='active' || operation==='stop' && item.active==='inactive'
    button.addEventListener('click',async () => {
      if (!await confirmAction(label + ' ' + item.unit + '? Sites ou conexões que usam esse serviço podem ser interrompidos.',label)) return
      button.disabled = true
      try {
        await api('/api/services/action','POST',{unit:item.unit,operation})
        $('service-control-feedback').textContent = 'Solicitado ao systemd. O estado será consultado novamente.'
        clearTimeout(serviceTimer)
        await updateDiagnostics()
        serviceTimer = setTimeout(()=>{if(currentAppRoute==='services')void updateDiagnostics()},2100)
      } catch (error) { $('service-control-feedback').textContent = error.message }
      finally { button.disabled=false }
    })
    return button
  })
  if (!buttons.length) buttons.push(node('p','Somente consulta. Este serviço não tem ações gerenciadas pelo painel.','small muted'))
  $('service-commands').replaceChildren(...buttons)
}
function paintServices() {
  if (!serviceSnapshot) return
  const filter = $('services-filter').value, query = $('services-query').value.trim().toLowerCase()
  const {services,mail,inventoryAvailable,filesAvailable,unitsAvailable} = serviceSnapshot
  const rows = services.filter(item=>(!query || (item.unit+' '+(item.description||'')).toLowerCase().includes(query)) &&
    (filter==='all' || filter==='active'&&item.active==='active' || filter==='failed'&&item.active==='failed' || filter==='managed'&&item.actions.length || filter==='mail'&&item.mail))
  const totalActive = services.filter(item=>item.active==='active').length
  $('services-manager-status').textContent = inventoryAvailable ? (unitsAvailable===false?'Estados indisponíveis':totalActive+' ativos · '+services.filter(item=>item.active==='failed').length+' com falhas') + ' · ' + services.length + ' conhecidos · ' + rows.length + ' neste filtro' + (filesAvailable===false||unitsAvailable===false?' · Consulta parcial':'') : 'Systemd indisponível para consulta.'
  const mailInfo = $('services-mail-info')
  $('services-mail-row').hidden = filter!=='mail'
  mailInfo.textContent = 'Portas locais de e-mail: ' + (mail?.length ? mail.join(', ') : mail ? 'nenhuma detectada' : 'consulta indisponível')
  $('services-more').hidden = rows.length<=serviceLimit
  $('services').replaceChildren(...rows.slice(0,serviceLimit).map(item=>{
    const button=node('button','','service-manager-row outline')
    button.type='button'
    const left=node('span','','service-manager-copy')
    left.append(node('strong',item.unit,'break-text'),node('small',item.description || (item.actions.length?'Gerenciável':'Somente consulta'),'muted break-text'))
    button.append(left,dependencyPill(serviceLabels[item.active]||item.active,item.active==='active'?'good':item.active==='failed'?'bad':''))
    button.addEventListener('click',()=>{
      serviceFocus=item.unit
      $('service-control-title').textContent=item.unit
      $('service-control-feedback').textContent=''
      $('service-control-dialog').showModal()
      paintServiceDialog()
    })
    return button
  }))
  if (!rows.length && inventoryAvailable) $('services').append(node('p','Nenhum serviço neste filtro.','small muted'))
  paintServiceDialog()
}
async function updateDiagnostics() {
  const req=++serviceRequest, session=csrf
  if (!session) return
  $('refresh-services').disabled=true
  if(!serviceSnapshot) $('services-manager-status').textContent='Consultando o systemd…'
  try {
    const data=await api('/api/services/inventory')
    if(req!==serviceRequest || currentAppRoute!=='services' || csrf!==session) return
    serviceSnapshot=data
    paintServices()
  } catch(error) {
    if(req===serviceRequest && currentAppRoute==='services' && csrf===session) $('services-manager-status').textContent=error.message
  } finally { if(req===serviceRequest) $('refresh-services').disabled=false }
}
// MariaDB: inventário somente leitura; descarta respostas de outra sessão/tela.
let databaseSnapshot=null, databaseRequest=0, databaseLimit=15
function resetDatabaseView(){
  databaseRequest++;databaseSnapshot=null;databaseLimit=15
  for(const id of ['database-metrics','database-list','database-tables']) $(id).replaceChildren()
  $('database-status').textContent='Abra para consultar.';$('database-table-status').textContent='';$('database-query').value='';$('database-more').hidden=true;$('database-refresh').disabled=false;$('database-panel').open=false
}
function paintDatabaseTables(){
  if(!databaseSnapshot)return
  const query=$('database-query').value.trim().toLowerCase(), rows=databaseSnapshot.tables.filter(t=>(t.database+'.'+t.name).toLowerCase().includes(query))
  $('database-table-status').textContent=databaseSnapshot.available.tables?`${rows.length} tabelas no inventário${databaseSnapshot.truncated.tables?' (200 maiores; parcial)':''}`:'Tabelas indisponíveis.'
  $('database-more').hidden=rows.length<=databaseLimit
  $('database-tables').replaceChildren(...rows.slice(0,databaseLimit).map(t=>{
    const card=node('details','','timer-row'), head=node('summary',t.database+'.'+t.name,'break-text'), meta=node('div','','timer-meta small')
    appendLine(meta,'Motor',t.engine||'Indisponível');appendLine(meta,'Linhas estimadas',t.estimatedRows==null?'Indisponível':t.estimatedRows.toLocaleString('pt-BR'));appendLine(meta,'Dados',formatBytes(t.dataBytes));appendLine(meta,'Índices',formatBytes(t.indexBytes));card.append(head,meta);return card
  }))
}
function paintDatabase(){
  const d=databaseSnapshot, m=$('database-metrics'), list=$('database-list');m.replaceChildren();list.replaceChildren()
  const val=(x)=>x==null?'Indisponível':x.toLocaleString('pt-BR')
  $('database-status').textContent=(Object.values(d.available).every(Boolean)?'Consulta concluída':Object.values(d.available).some(Boolean)?'Consulta parcial':'MariaDB indisponível para consulta')+' · '+new Date(d.checkedAt).toLocaleTimeString('pt-BR')
  m.append(node('h3','Conexões e atividade'))
  appendLine(m,'Conexões atuais / limite',val(d.status.threads_connected)+' / '+val(d.variables.max_connections));appendLine(m,'Threads em execução',val(d.status.threads_running));appendLine(m,'Pico de conexões',val(d.status.max_used_connections));appendLine(m,'Conexões abortadas (acumulado)',val(d.status.aborted_connects));appendLine(m,'Consultas lentas (acumulado)',val(d.status.slow_queries));appendLine(m,'Consultas (acumulado)',val(d.status.questions));appendLine(m,'Tempo ligado (s)',val(d.status.uptime));appendLine(m,'Buffer pool InnoDB',formatBytes(d.variables.innodb_buffer_pool_size));appendLine(m,'Limiar de consulta lenta (s)',val(d.variables.long_query_time))
  const reads=d.status.innodb_buffer_pool_reads,requests=d.status.innodb_buffer_pool_read_requests
  if(Number.isFinite(reads)&&Number.isFinite(requests)&&requests>0&&reads<=requests)appendLine(m,'Acertos estimados do buffer InnoDB',((1-reads/requests)*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%')
  const n=d.status.threads_connected,max=d.variables.max_connections
  if(Number.isFinite(n)&&Number.isFinite(max)&&max>0&&n/max>=.8)m.append(node('p','Atenção: conexões próximas do limite. Confira a aplicação antes de alterar configurações.','small bad'))
  list.append(node('h3','Bancos de dados'))
  if(!d.available.databases)list.append(node('p','Inventário indisponível.','small muted'))
  else {list.append(node('p',`${d.databases.length} bancos${d.truncated.databases?' (100 maiores; parcial)':''} · bancos internos excluídos`,'small muted'));for(const b of d.databases){const row=node('div','','timer-row');row.append(node('strong',b.name,'break-text'));appendLine(row,'Tabelas / tamanho',val(b.tableCount)+' / '+formatBytes(b.bytes));list.append(row)}}
  paintDatabaseTables()
}
async function loadDatabase(){
  if(!csrf||currentAppRoute!=='services'||!$('database-panel').open||$('database-refresh').disabled)return
  const req=++databaseRequest,session=csrf,current=()=>req===databaseRequest&&csrf===session&&currentAppRoute==='services'&&$('database-panel').open
  $('database-refresh').disabled=true;$('database-status').textContent='Consultando MariaDB…'
  try{const data=await api('/api/database/inventory','GET',undefined,{timeoutMs:35000});if(current()){databaseSnapshot=data;databaseLimit=15;paintDatabase()}}
  catch(e){if(current()){$('database-status').textContent='Consulta não concluída: '+e.message;databaseSnapshot=null;for(const id of ['database-metrics','database-list','database-tables'])$(id).replaceChildren();$('database-table-status').textContent='';$('database-more').hidden=true}}
  finally{if(req===databaseRequest)$('database-refresh').disabled=false}
}
$('database-panel').addEventListener('toggle',()=>{if($('database-panel').open)void loadDatabase();else resetDatabaseView()})
$('database-refresh').addEventListener('click',()=>void loadDatabase())
$('database-query').addEventListener('input',()=>{databaseLimit=15;paintDatabaseTables()})
$('database-more').addEventListener('click',()=>{databaseLimit+=15;paintDatabaseTables()})

let timerSnapshot=null, timerRequest=0, timerLimit=15
const timerEnabledLabels={enabled:'Habilitado',disabled:'Desabilitado',static:'Estático',masked:'Mascarado',generated:'Gerado',unknown:'Indisponível','enabled-runtime':'Habilitado temporariamente'}
function resetServiceView() {
  resetDatabaseView()
  serviceRequest++;clearTimeout(serviceTimer);serviceSnapshot=null;serviceFocus=null;serviceLimit=20
  $('services').replaceChildren();$('services-manager-status').textContent='';$('refresh-services').disabled=false
  timerRequest++;timerSnapshot=null;timerLimit=15;$('timers-list').replaceChildren();$('timers-status').textContent='Abra para consultar.';$('timers-refresh').disabled=false;$('timers-more').hidden=true;$('timers-panel').open=false
}
function paintTimers() {
  if (!timerSnapshot) return
  const {timers,filesAvailable,unitsAvailable,detailsAvailable,truncated,detailsLimited,checkedAt}=timerSnapshot
  const filter=$('timers-filter').value, query=$('timers-query').value.trim().toLowerCase()
  const rows=timers.filter(item=>(!query||[item.name,item.trigger].join(' ').toLowerCase().includes(query)) && (filter==='all'||filter===item.active||filter==='inactive'&&item.active==='not-loaded'))
  const warnings=[]
  if(!filesAvailable||!unitsAvailable) warnings.push('Consulta parcial')
  if(!detailsAvailable) warnings.push('Detalhes indisponíveis ou parciais')
  if(truncated||detailsLimited) warnings.push('Limite de inventário/detalhes atingido')
  $('timers-status').textContent=(!filesAvailable&&!unitsAvailable?'Systemd indisponível':(unitsAvailable?timers.filter(t=>t.active==='active').length+' ativos · '+timers.filter(t=>t.active==='failed').length+' com falhas':'Estados indisponíveis')+' · '+timers.length+' conhecidos · '+rows.length+' neste filtro')+' · '+new Date(checkedAt).toLocaleTimeString('pt-BR')+(warnings.length?' · '+warnings.join(' · '):'')
  $('timers-more').hidden=rows.length<=timerLimit
  $('timers-list').replaceChildren(...rows.slice(0,timerLimit).map(item=>{
    const card=node('details','','timer-row');const head=node('summary','','timer-row-heading')
    head.append(node('strong',item.name,'break-text'),dependencyPill(item.active==='active'?'Ativo':serviceLabels[item.active]||item.active,item.active==='active'?'good':item.active==='failed'?'bad':''));card.append(head)
    const meta=node('div','','timer-meta small');appendLine(meta,'Inicialização',timerEnabledLabels[item.enabled]||item.enabled||'Indisponível')
    appendLine(meta,'Serviço acionado',item.trigger||'Indisponível');appendLine(meta,'Último disparo (UTC)',item.last||'Não informado')
    appendLine(meta,'Próximo disparo (UTC)',item.next||(item.monotonic?'Relógio monotônico; sem horário civil informado':'Não informado'))
    appendLine(meta,'Resultado do timer',item.result==='success'?'Sem erro informado':item.result||'Indisponível');card.append(meta);return card
  }))
  if(!rows.length&&(filesAvailable||unitsAvailable)) $('timers-list').append(node('p','Nenhum timer neste filtro.','small muted'))
}
async function loadTimers() {
  if(!csrf||currentAppRoute!=='services'||!$('timers-panel').open)return
  const req=++timerRequest,session=csrf,current=()=>req===timerRequest&&csrf===session&&currentAppRoute==='services'&&$('timers-panel').open
  $('timers-refresh').disabled=true;$('timers-status').textContent='Consultando tarefas agendadas…'
  try {const data=await api('/api/services/timers','GET',undefined,{timeoutMs:9000});if(current()){timerSnapshot=data;paintTimers()}}
  catch(e){if(current()){$('timers-status').textContent='Consulta não concluída: '+e.message;$('timers-list').replaceChildren();$('timers-more').hidden=true;timerSnapshot=null}}
  finally{if(req===timerRequest)$('timers-refresh').disabled=false}
}
$('timers-panel').addEventListener('toggle',()=>{if($('timers-panel').open)void loadTimers();else{timerRequest++;$('timers-refresh').disabled=false}})
$('timers-refresh').addEventListener('click',()=>void loadTimers())
$('timers-filter').addEventListener('change',()=>{timerLimit=15;paintTimers()})
$('timers-query').addEventListener('input',()=>{timerLimit=15;paintTimers()})
$('timers-more').addEventListener('click',()=>{timerLimit+=15;paintTimers()})
$('refresh-services').addEventListener('click',()=>{void updateDiagnostics();void loadTimers();void loadDatabase()})
for(const id of ['services-filter','services-query']) $(id).addEventListener(id==='services-query'?'input':'change',()=>{serviceLimit=20;paintServices()})
$('services-more').addEventListener('click',()=>{serviceLimit+=25;paintServices()})
$('nginx-test').addEventListener('click', async () => {
  $('nginx-test').disabled = true
  $('nginx-diagnostic').textContent = 'Executando nginx -t…'
  try {
    const value = await api('/api/tasks', 'POST', { action: 'validate_nginx' })
    $('nginx-diagnostic').textContent = value.diagnostic
    $('nginx-diagnostic').className = value.valid ? 'small good' : 'small bad'
  } catch (e) {
    $('nginx-diagnostic').textContent = e.message
    $('nginx-diagnostic').className = 'small bad'
  } finally { $('nginx-test').disabled = false }
})
$('backup-cancel').addEventListener('click', () => {
  $('backup-form').reset(); $('backup-dialog').close()
})
$('backup-form').addEventListener('submit', async e => {
  e.preventDefault()
  const passphrase = $('backup-secret').value
  $('backup-save').disabled = true
  $('backup-cancel').disabled = true
  $('backup-save').textContent = 'Criptografando…'
  try {
    const result = await api('/api/tasks', 'POST', { action: 'backup_project', name: backupName, passphrase })
    $('backup-form').reset()
    $('backup-dialog').close()
    await updateBackups()
    if (currentAppRoute === `project/${backupName}/backup-center`) await loadProjectBackupCenter(backupName)
    notice(`Backup criptografado criado: ${result.backup.archive}. Guarde a frase secreta e copie o arquivo para fora da VPS.`)
  } catch (e) { notice(e.message, true) }
  finally {
    $('backup-save').disabled = false
    $('backup-cancel').disabled = false
    $('backup-save').textContent = 'Criar backup'
    $('backup-secret').value = ''
  }
})


// Catálogo de pacotes da VPS. A instalação confirma um único ID e acompanha o APT.
const dependencyGroups = [
  {id:'node', title:'Node.js e npm', icon:'code', summary:'Runtime e ferramentas de compilação', detail:'O Node.js é o runtime do próprio painel. O npm é consultado localmente. As ferramentas ajudam a compilar módulos nativos, mas as dependências de cada projeto não são instaladas por esta tela.'},
  {id:'php', title:'PHP e Composer', icon:'code', summary:'CLI, PHP-FPM e extensões', detail:'Instale o PHP 8.3, extensões ou o Composer. O conector MySQL não instala um servidor de banco, e o Composer aqui não executa projetos.'},
  {id:'database', title:'Banco de dados', icon:'database', summary:'MariaDB, MongoDB, Redis e clientes', detail:'Instala os pacotes do banco ou do cliente. Não cria bancos, contas ou regras de acesso.'},
  {id:'ruby', title:'Ruby on Rails', icon:'code', summary:'Ruby, Rails e Bundler', detail:'Instala pelo APT. Usa o Rails da distribuição, sem criar nem publicar aplicativos.'},
  {id:'mail', title:'E-mail', icon:'terminal', summary:'Clientes e serviços de e-mail', detail:'Mutt e msmtp são clientes. Postfix e Dovecot são servidores e precisam de configuração. Diagnóstico local em Serviços.'},
  {id:'tools', title:'Ferramentas da VPS', icon:'package', summary:'Certbot, Git, cURL e ZIP', detail:'Ferramentas do sistema para HTTPS, repositórios, consultas e arquivos. O Nginx aparece só para consulta.'}
]
const packageBusy = state => ['queued','checking','installing','removing'].includes(state?.stage)
let packageToInstall = null, packageOperation = 'install', packageGroup = null, packageInventory = null
let packageRequest = 0, packageSubmitting = false
function dependencyPill(text, css = '') {return node('span',text,'status-chip dependency-pill ' + css)}
function dependencyState(id,state,packages) {
  const el = $(id)
  el.hidden = !state
  if (!state) { el.replaceChildren(); return }
  const title = packages.find(item=>item.id === state.package)?.label || state.package || 'Pacote'
  const status = {queued:'Na fila',checking:'Verificando',installing:'Instalando',removing:'Removendo',canceled:'Cancelado',completed:'Concluído',failed:'Não concluído'}[state.stage] || 'Andamento'
  el.replaceChildren(dependencyPill(status,state.stage === 'completed' ? 'good' : state.stage === 'failed' ? 'bad' : ''),node('strong',title),node('small',state.message || '','muted break-text'))
}
function dependencyRow(pkg, state, showGroup = false) {
  const line = node('div','','dependency-row')
  const info = node('div','','dependency-row-copy')
  info.append(node('strong',pkg.label))
  if (showGroup) {
    const group = dependencyGroups.find(item=>item.id===pkg.group)
    if (group) info.append(node('small',group.title,'muted'))
  }
  if (pkg.detail) info.append(node('small',pkg.detail,'muted'))
  if (pkg.apt) info.append(node('small',pkg.apt,'muted dependency-apt break-text'))
  if (pkg.version) info.append(node('small','v' + String(pkg.version).replace(/^v/,''),'muted break-text'))
  line.append(info)
  if (pkg.installable && pkg.installed === false) {
    const working = state?.package === pkg.id && packageBusy(state)
    if (working) line.append(dependencyPill('Em andamento'))
    else {
      const install = node('button','Instalar','outline button-small')
      install.type = 'button'
      install.setAttribute('aria-label','Instalar ' + pkg.label)
      install.disabled = packageBusy(state)
      install.addEventListener('click',() => {
        openPackageOperation(pkg,'install')
      })
      line.append(install)
    }
  } else {
    const label = pkg.installed === true ? (pkg.readOnly ? 'Do sistema' : 'Instalado') : pkg.installed === false ? 'Não encontrado' : 'Não verificado'
    if (pkg.removable && pkg.installed) {
      const actions = node('div','','dependency-row-actions')
      actions.append(dependencyPill(label,'good'))
      const remove = node('button','Remover','outline button-small')
      remove.type='button'
      remove.setAttribute('aria-label','Remover '+pkg.label)
      remove.disabled=packageBusy(state)
      remove.addEventListener('click',()=>openPackageOperation(pkg,'remove'))
      actions.append(remove)
      line.append(actions)
    } else line.append(dependencyPill(label,pkg.installed ? 'good' : ''))
  }
  return line
}
function dependencySummary(group, data) {
  if (group.id === 'node') {
    const npm = data.runtime.npm
    return 'Node v' + data.runtime.node.version + ' · npm ' + (npm.version ? 'v'+npm.version : npm.state === 'missing' ? 'não encontrado' : 'não verificado')
  }
  const list = data.packages.filter(p=>p.group === group.id)
  return group.summary + (data.inventoryAvailable ? ' · ' + list.filter(p=>p.installed).length + '/' + list.length + ' instalados' : '')
}
function dependencyItems(data) {
  const list = [...data.packages]
  const npm = data.runtime.npm
  list.unshift(
    {id:'system-node',group:'node',label:'Node.js',apt:'nodejs',detail:'Versão do processo que está executando o painel.',version:data.runtime.node.version,installed:true,readOnly:true},
    {id:'system-npm',group:'node',label:'npm',detail:'Versão do npm detectada na VPS.',version:npm.version,installed:npm.state === 'ready' ? true : npm.state === 'missing' ? false : null,readOnly:true})
  list.push({id:'system-nginx',group:'tools',label:'Nginx',apt:'nginx',detail:'Servidor web do painel. Somente leitura.',version:data.runtime.nginx.version,installed:data.inventoryAvailable ? !!data.runtime.nginx.version : null,readOnly:true})
  return list
}
function dependencyGroupRows(group, data) {
  if (!group || !$('package-group-dialog').open) return
  $('package-group-title').textContent = group.title
  $('package-group-detail').textContent = group.detail
  const list = dependencyItems(data).filter(p=>p.group===group.id)
  $('package-list').replaceChildren(...list.map(pkg=>dependencyRow(pkg,data.status)))
  dependencyState('package-group-status',data.status,data.packages)
}
const dependencyNormalize = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase()
function filterDependencies(data) {
  const query = dependencyNormalize($('dependency-search').value).trim().split(/\s+/).filter(Boolean)
  const state = $('dependency-filter').value
  const filtered = !!query.length || state!=='all'
  $('dependency-groups').hidden = filtered
  $('dependency-results').hidden = !filtered
  const installed = data.packages.filter(p=>p.installed===true).length
  const missing = data.packages.filter(p=>p.installed===false).length
  $('dependency-counts').textContent = data.inventoryAvailable ? installed+' instalados · '+missing+' não instalados' : 'Inventário ainda não verificado'
  if (!filtered) return
  const results = dependencyItems(data).filter(pkg=>{
    if (state==='installed' && pkg.installed!==true || state==='missing' && pkg.installed!==false) return false
    const group = dependencyGroups.find(item=>item.id===pkg.group)?.title
    const fields = dependencyNormalize([pkg.apt,pkg.label,pkg.id,pkg.detail,group].filter(Boolean).join(' '))
    return query.every(term=>fields.includes(term))
  })
  $('dependency-results-title').textContent = results.length + (results.length===1 ? ' resultado' : ' resultados')
  $('dependency-results-list').replaceChildren(...(results.length ? results.map(pkg=>dependencyRow(pkg,data.status,true)) :
    [node('p','Nenhum pacote corresponde à busca ou ao filtro.','small muted')]))
}
for (const id of ['dependency-search','dependency-filter']) $(id).addEventListener(id==='dependency-search'?'input':'change',()=>{
  if (packageInventory) filterDependencies(packageInventory)
})
function renderDependencies(data) {
  const cards = dependencyGroups.map(group => {
    const btn = node('button','','dependency-category outline')
    btn.type = 'button'
    btn.setAttribute('aria-haspopup','dialog')
    const badge = node('span','','package-icon')
    badge.append(iconGraphic(group.icon))
    const copy = node('span','','dependency-category-copy')
    copy.append(node('strong',group.title),node('small',dependencySummary(group,data),'muted break-text'))
    const arrow = node('span','›','dependency-arrow')
    arrow.setAttribute('aria-hidden','true')
    btn.append(badge,copy,arrow)
    btn.addEventListener('click',() => {
      packageGroup = group
      if (!$('package-group-dialog').open) $('package-group-dialog').showModal()
      dependencyGroupRows(group,packageInventory)
    })
    return btn
  })
  $('dependency-groups').replaceChildren(...cards)
  dependencyState('package-status',data.status,data.packages)
  dependencyGroupRows(packageGroup,data)
  filterDependencies(data)
}
function dependencyFeedback(message, bad = false) {
  const el = $('dependencies-feedback')
  el.hidden = !message
  el.textContent = message
  el.classList.toggle('bad',bad)
}
async function refreshDependencies({ background = false } = {}) {
  const token = ++packageRequest
  if (!background) {
    $('reload-packages').disabled = true
    if (!packageInventory) dependencyFeedback('Consultando a VPS…')
  }
  try {
    const data = await api('/api/dependencies')
    if (currentAppRoute !== 'dependencies' || token !== packageRequest) return
    packageInventory = data
    dependencyFeedback(data.inventoryAvailable ? '' : 'Não foi possível ler o inventário do APT. Atualize para liberar instalações.',!data.inventoryAvailable)
    renderDependencies(data)
  } catch (error) {
    if (token !== packageRequest || currentAppRoute !== 'dependencies') return
    dependencyFeedback(error.message,true)
  } finally { if (token === packageRequest) $('reload-packages').disabled = false }
}
$('reload-packages').addEventListener('click', () => void refreshDependencies())
$('package-form').addEventListener('submit', async event => {
  event.preventDefault()
  if (!packageToInstall || packageSubmitting) return
  const pkg = packageToInstall, op = packageOperation
  const submitButton = event.currentTarget.querySelector('button[type=submit]')
  const feedback = $('package-install-feedback')
  packageSubmitting = true
  submitButton.disabled = true
  feedback.hidden = true
  try {
    await launchPackageOperation(pkg,op)
    if (currentAppRoute !== 'dependencies') return
    if ($('package-dialog').open) $('package-dialog').close()
    if (currentAppRoute === 'dependencies') await refreshDependencies({background:true})
  } catch (error) {
    if (currentAppRoute === 'dependencies' && $('package-dialog').open) {
      feedback.textContent = error.message
      feedback.hidden = false
      feedback.classList.add('bad')
    }
  } finally { packageSubmitting = false; submitButton.disabled = false }
})

let dependencyHistoryToken=0, dependencyHistoryLog=''
const dependencyStage = value => ({queued:'Na fila',checking:'Verificando',installing:'Instalando',removing:'Removendo',
  completed:'Concluído',failed:'Falhou',canceled:'Cancelado'})[value] || 'Operação'
const formatPackageDate = value => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}) : 'Hora não registrada'
function formatPackageDuration(start,end) {
  const elapsed = Math.round((Date.parse(end)-Date.parse(start))/1000)
  if (!Number.isFinite(elapsed) || elapsed<0) return ''
  const minutes = Math.floor(elapsed/60)
  return minutes ? minutes+' min '+(elapsed%60)+' s' : elapsed+' s'
}
function dependencyHistoryMode(detail) {
  $('dependency-history-list').hidden=detail
  $('dependency-history-record').hidden=!detail
  $('dependency-history-back').hidden=!detail
  $('dependency-history-copy').hidden=true
  dependencyHistoryLog=''
}
async function readDependencyHistory() {
  const token=++dependencyHistoryToken, dialog=$('dependency-history-dialog')
  $('dependency-history-title').textContent='Histórico do APT'
  $('dependency-history-list').replaceChildren()
  $('dependency-history-feedback').textContent='Consultando operações recentes…'
  dependencyHistoryMode(false)
  if (!dialog.open) dialog.showModal()
  try {
    const {history}=await api('/api/dependencies/history')
    if(token!==dependencyHistoryToken || !dialog.open)return
    $('dependency-history-feedback').textContent=history.length?'Últimas 20 operações concluídas, falhas ou canceladas.':'Nenhuma operação finalizada registrada.'
    $('dependency-history-list').replaceChildren(...history.map(entry=>{
      const label=entry.operation==='remove'?'Remoção':'Instalação'
      const row=node('button','','depend-history-row outline')
      row.type='button'
      const copy=node('span','','depend-history-copy')
      copy.append(node('strong',entry.label,'break-text'),node('small',label+' · '+formatPackageDate(entry.time),'muted break-text'))
      row.append(copy,dependencyPill(dependencyStage(entry.stage),entry.stage==='failed'?'bad':entry.stage==='completed'?'good':''))
      row.addEventListener('click',()=>void openDependencyRecord(entry))
      return row
    }))
  } catch(error) {
    if(token===dependencyHistoryToken && dialog.open) $('dependency-history-feedback').textContent=error.message
  }
}
async function openDependencyRecord(entry) {
  const token=++dependencyHistoryToken
  const dialog=$('dependency-history-dialog'), box=$('dependency-history-log')
  dependencyHistoryMode(true)
  $('dependency-history-title').textContent=entry.label
  $('dependency-history-meta').textContent=(entry.operation==='remove'?'Remoção':'Instalação')+' · '+dependencyStage(entry.stage)+' · '+formatPackageDate(entry.time)
  box.hidden=true
  $('dependency-history-feedback').textContent='Lendo o registro…'
  try {
    const {record}=await api('/api/dependencies/history?job='+encodeURIComponent(entry.job))
    if(token!==dependencyHistoryToken || !dialog.open)return
    dependencyHistoryLog=record.log || ''
    const duration=formatPackageDuration(record.startedAt,record.time)
    box.textContent=dependencyHistoryLog
    box.hidden=!dependencyHistoryLog
    $('dependency-history-copy').hidden=!dependencyHistoryLog
    $('dependency-history-feedback').textContent=[record.message, duration?'Duração '+duration:'', dependencyHistoryLog?'':'Nenhuma saída adicional.'].filter(Boolean).join(' · ')
  } catch(error) {
    if(token===dependencyHistoryToken && dialog.open) $('dependency-history-feedback').textContent=error.message
  }
}
async function copyPackageLog(content,target) {
  if (!content) return
  try {await navigator.clipboard.writeText(content);target.textContent='Registro copiado.'}
  catch {target.textContent='Não foi possível copiar. Selecione o texto do registro.'}
  target.hidden=false
}
$('dependency-history-open').addEventListener('click',()=>void readDependencyHistory())
$('dependency-history-back').addEventListener('click',()=>void readDependencyHistory())
$('dependency-history-copy').addEventListener('click',()=>void copyPackageLog(dependencyHistoryLog,$('dependency-history-feedback')))

let aptTimer, aptView, aptWatchId=0, aptExpanded=true, aptDismissed=null, aptCanceling=false
function openPackageOperation(pkg,operation) {
  packageToInstall=pkg; packageOperation=operation
  const verb=operation==='remove'?'Remover':'Instalar'
  $('package-title').textContent=verb+' '+pkg.label
  $('package-description').textContent=operation==='remove' ?
    'Pode interromper serviços que usam este pacote. Remove pelo APT sem purgar configurações nem apagar dados pelo painel. Faça backup se houver dados importantes.' :
    pkg.detail+' O APT verifica o plano antes de alterar a VPS.'
  $('package-install-feedback').hidden=true
  const submit=$('package-form').querySelector('[type=submit]')
  submit.textContent=verb+' pacote';submit.disabled=false
  $('package-dialog').showModal()
}
function paintApt(state) {
  aptView=state
  const frame=$('apt-progress-panel')
  const busy=packageBusy(state)
  if(!state || !csrf || (!busy && (!state.job || aptDismissed===state.job))) {frame.classList.add('hidden');return}
  frame.classList.remove('hidden')
  const label=packageInventory?.packages.find(pkg=>pkg.id===state.package)?.label || ({'node-build':'Compiladores e Make','ruby-rails':'Ruby on Rails',mongodb:'MongoDB Community'})[state.package] || state.package
  const stage=dependencyStage(state.stage)
  $('apt-progress-title').textContent=stage+' · '+label
  $('apt-progress-message').textContent=(state.message || '') + (['installing','removing'].includes(state.stage)?' Aguarde esta etapa antes de reiniciar.':'')
  const log=$('apt-progress-log')
  const follow=log.scrollHeight-log.scrollTop-log.clientHeight<35
  const lines=state.log || (busy?'Aguardando saída do APT…':'Sem saída adicional.')
  if (log.textContent!==lines) {log.textContent=lines;if(follow)log.scrollTop=log.scrollHeight}
  $('apt-copy').hidden=!state.log
  const steps=$('apt-progress-steps')
  steps.hidden=!busy
  if (busy) {
    const phase={queued:0,checking:1,installing:2,removing:2}[state.stage]
    steps.replaceChildren(...['Fila','Plano','Aplicação'].map((label,index)=>{
      const item=node('small',label,phase===index?'current':phase>index?'past':'muted')
      if(phase===index)item.setAttribute('aria-current','step')
      return item
    }))
  }
  const time=$('apt-progress-time'), duration=formatPackageDuration(state.startedAt,state.time)
  time.textContent=duration?(busy?'Tempo decorrido · ':'Duração · ')+duration:''
  time.hidden=!duration
  $('apt-progress-body').hidden=!aptExpanded
  $('apt-toggle').textContent=aptExpanded?'Minimizar':'Ver progresso'
  $('apt-toggle').setAttribute('aria-expanded',String(aptExpanded))
  $('apt-cancel').hidden=!state.job || !['queued','checking'].includes(state.stage)
  $('apt-cancel').disabled=aptCanceling
  $('apt-retry').hidden=!['failed','canceled'].includes(state.stage)
  $('apt-dismiss').hidden=busy
}
async function watchPackages() {
  clearTimeout(aptTimer)
  const session=csrf, id=++aptWatchId
  if(!session)return
  try {
    const {status}=await api('/api/dependencies/status')
    if(csrf!==session || id!==aptWatchId)return
    const previous=aptView
    if (!previous && status && !packageBusy(status)) aptDismissed=status.job
    paintApt(status)
    if (packageInventory && currentAppRoute==='dependencies' &&
        (previous?.stage!==status?.stage || previous?.job!==status?.job || previous?.message!==status?.message)) {
      packageInventory={...packageInventory,status}
      if (packageBusy(previous) && !packageBusy(status)) void refreshDependencies({background:true})
      else if (packageBusy(previous)!==packageBusy(status)) renderDependencies(packageInventory)
      else {
        dependencyState('package-status',status,packageInventory.packages)
        if ($('package-group-dialog').open) dependencyState('package-group-status',status,packageInventory.packages)
      }
    }
  } catch { /* reconecta sem perder a última saída */ }
  finally { if(csrf===session && id===aptWatchId)aptTimer=setTimeout(watchPackages,packageBusy(aptView)?2200:15000) }
}
async function launchPackageOperation(pkg,op) {
  const result=await api('/api/dependencies/'+op,'POST',{package:pkg.id})
  aptDismissed=null;aptExpanded=true
  $('apt-progress-feedback').hidden=true
  const status={package:pkg.id,job:result.job,operation:op,stage:'queued',message:'Solicitação enviada. Aguardando o APT.'}
  paintApt(status)
  if (packageInventory && currentAppRoute==='dependencies') {
    packageInventory={...packageInventory,status}
    renderDependencies(packageInventory)
  }
  void watchPackages()
}
$('apt-copy').addEventListener('click',()=>void copyPackageLog(aptView?.log,$('apt-progress-feedback')))
$('apt-toggle').addEventListener('click',()=>{aptExpanded=!aptExpanded;paintApt(aptView)})
$('apt-dismiss').addEventListener('click',()=>{aptDismissed=aptView?.job;paintApt(aptView)})
$('apt-cancel').addEventListener('click',async()=>{
  if(!aptView?.job || aptCanceling)return
  const feedback=$('apt-progress-feedback')
  aptCanceling=true;paintApt(aptView)
  try { await api('/api/dependencies/cancel','POST',{job:aptView.job});feedback.textContent='Cancelamento solicitado. Aguardando etapa segura.' }
  catch(error) { feedback.textContent=error.message }
  finally {aptCanceling=false;feedback.hidden=false;void watchPackages()}
})
$('apt-retry').addEventListener('click',()=>{
  if(!aptView || packageBusy(aptView))return
  const pkg=packageInventory?.packages.find(row=>row.id===aptView.package) || {id:aptView.package,label:aptView.package,detail:'Repete a última operação selecionada.'}
  if(currentAppRoute!=='dependencies')navigateApp('dependencies')
  openPackageOperation(pkg,aptView.operation==='remove'?'remove':'install')
})

function activateTab(tab, { record = true } = {}) {
  if (!mainTabs.has(tab) && !validAppRoute(tab)) return
  if (record) navigateApp(tab)
  else showAppRoute(tab)
}
for (const nav of document.querySelectorAll('[data-tab]')) nav.addEventListener('click', () => activateTab(nav.dataset.tab))
$('new-project').addEventListener('click', () => {
  resetManagedWizard()
  if (!$('project-dialog').open) $('project-dialog').showModal()
  $('create').elements.displayName.focus()
})
$('repo-settings').addEventListener('click', async () => {
  try {
    await loadUpdateInfo()
    $('repo-dialog').showModal()
    $('update-repo').focus()
  } catch (e) { notice(e.message, true) }
})
$('update-repo').addEventListener('input', () => {
  const repo = $('update-repo').value.trim()
  document.querySelector('.repo-url').textContent = /^[\w.-]+\/[\w.-]+$/.test(repo) ? `https://github.com/${repo}` : 'Informe proprietário/repositório'
})

function setTrustedLogin(enabled) {
  const trusted = !!enabled
  const otp = $('login-otp')
  const remember = $('trust-device')
  $('login-otp-row').classList.toggle('hidden', trusted)
  $('trusted-note').classList.toggle('hidden', !trusted)
  otp.required = !trusted
  // Campos ocultos continuam participando de FormData e podem ser preenchidos
  // novamente pelo navegador. Desativá-los impede enviar um TOTP antigo.
  otp.disabled = trusted
  remember.disabled = trusted
  if (trusted) { otp.value = ''; remember.checked = false }
}
for (const button of document.querySelectorAll('.password-toggle')) button.addEventListener('click', () => {
  const input = $(button.dataset.target)
  const showing = input.type === 'password'
  input.type = showing ? 'text' : 'password'
  button.textContent = showing ? 'Ocultar' : 'Mostrar'
  button.setAttribute('aria-label', showing ? 'Ocultar senha' : 'Mostrar senha')
})

async function loadTrustedDevices() {
  const result = await api('/api/security/devices')
  $('trusted-devices').replaceChildren()
  for (const device of result.devices) {
    const ua = String(device.label || '')
    const browser = /Firefox/i.test(ua) ? 'Firefox' : /Edg\//i.test(ua) ? 'Edge' : /SamsungBrowser/i.test(ua) ? 'Samsung Internet' : /Chrome/i.test(ua) ? 'Chrome' : 'Navegador'
    const system = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Linux/i.test(ua) ? 'Linux' : 'Sistema não identificado'
    const current = device.id === result.currentId
    const line = node('div', '', 'trusted-card')
    const glyph = node('span', '', 'service-icon')
    glyph.append(iconGraphic(/Android|iPhone|iPad/i.test(ua) ? 'mobile' : 'monitor'))
    const main = node('div', '', 'trusted-main')
    main.append(node('strong', `${browser} · ${system}`), node('span', `Confiança até ${new Date(device.expires).toLocaleDateString('pt-BR')}`, 'small muted'))
    const detail = node('details', '', 'trusted-raw')
    detail.append(node('summary', 'Detalhes do navegador'), node('p', ua || 'Não informado', 'small muted break-text'))
    main.append(detail)
    line.append(glyph, main)
    if (current) line.append(node('span', 'Este dispositivo', 'status-chip status-ok'))
    $('trusted-devices').append(line)
  }
  if (!result.devices.length) $('trusted-devices').append(node('p', 'Nenhum dispositivo confiável cadastrado.', 'muted small'))
  $('forget-device').disabled = !result.currentId
}
$('forget-device').addEventListener('click', async () => {
  if (!await confirmAction('Esquecer este dispositivo? Na próxima entrada, senha e TOTP serão obrigatórios.', 'Esquecer')) return
  try { await api('/api/security/forget-device', 'POST', {}); await loadTrustedDevices(); notice('Confiança deste dispositivo revogada.') }
  catch (e) { notice(e.message, true) }
})
$('revoke-devices').addEventListener('submit', e => {
  e.preventDefault()
  submit(e.currentTarget, async data => {
    if (!await confirmAction('Revogar o acesso confiável de todos os dispositivos?', 'Revogar todos')) return
    await api('/api/security/revoke-all', 'POST', {})
    e.target.reset()
    resetTerminalView()
    stopGithubWatch();githubResetSession();githubRepositories=[];githubRepo=null;githubSourceJobs.clear();githubPublicationHistory=[];mongoDatabase='alsistemas';developmentItems=[];developmentGeneration++;mongoGeneration++;mongoExport=null;$('github-repositories').replaceChildren();$('development-list').replaceChildren();$('mongo-result').textContent='';$('mongo-collections').replaceChildren();
    csrf = ''
    hostSample=null;hostSiteSample=null;hostReboot=null
    resetDashboardOverview()
    if ($('update-history-dialog').open) $('update-history-dialog').close()
    stopReleaseWatch()
    shown('login')
    $('logout').classList.add('hidden')
    setTrustedLogin(false)
    notice('Todos os dispositivos e sessões foram revogados. Entre novamente com senha e TOTP.')
  })
})

let lastRelease = null, releaseIssue = '', updatePanelInfo = null, releasePending = null, releaseGeneration = 0
let releaseTimer = null, releaseAttemptAt = 0, reviewedUpdateVersion = null
const releaseNoticeKey = 'als-release-notice-v1'
function showReleaseNotes(data) {
  const button = $('update-release-help')
  const content = $('update-notes-content')
  content.replaceChildren()
  $('update-readme-content').textContent = ''
  $('update-readme-link').replaceChildren()
  $('update-readme-button').classList.add('hidden')
  if (!data || data.releaseStatus !== 'published') {
    button.classList.add('hidden')
    return
  }
  button.classList.remove('hidden')
  const note = String(data.releaseNotes || '').trim()
  const readme = String(data.readme || '').trim()
  if (note) {
    const block = node('div', '', 'release-block')
    block.append(node('h4', 'Notas da Release'), node('p', note, 'release-text'))
    content.append(block)
  }
  if (data.changes) {
    const block = node('div', '', 'release-block')
    block.append(node('h4', 'Alterações do CHANGELOG'), node('p', String(data.changes).slice(0, 2500), 'release-text'))
    content.append(block)
  }
  if (readme) {
    $('update-readme-content').textContent = readme
    $('update-readme-button').classList.remove('hidden')
    if (data.readmeUrl && /^https:\/\/github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+\/blob\/v\d+\.\d+\.\d+\/README\.md$/i.test(data.readmeUrl)) {
      const link = node('a', 'Ver README completo no GitHub')
      link.href = data.readmeUrl
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
      $('update-readme-link').append(link)
    }
  }
  if (!note && !readme && !data.changes) content.append(node('p', 'Esta Release não possui notas nem README disponível na tag.', 'small muted'))
}
$('update-release-help').addEventListener('click', () => $('update-release-dialog').showModal())
$('update-readme-button').addEventListener('click', () => {
  $('update-release-dialog').close()
  $('update-readme-dialog').showModal()
})
$('update-readme-back').addEventListener('click', () => {
  $('update-readme-dialog').close()
  $('update-release-dialog').showModal()
})
const releaseInterval = 30 * 60_000
const releaseRetry = 60_000
function releaseNoticeId() {
  return lastRelease?.available && lastRelease.assetsReady && !lastRelease.checkError &&
    (!updatePanelInfo || updatePanelInfo.installed === lastRelease.installed) ? lastRelease.repo + ':v' + lastRelease.latest : ''
}
function dismissedRelease() {
  try { return localStorage.getItem(releaseNoticeKey) } catch { return null }
}
function paintRelease() {
  const info=updatePanelInfo
  const release=lastRelease
  const knownRelease=release && (!info || (info.repo===release.repo && info.installed===release.installed))
  const available=!!(knownRelease && release.available && release.latest)
  const ready=!!(available && release.assetsReady && !releaseIssue && !release.checkError)
  const stage=info?.status?.stage
  const busy=updateBusy.has(stage) && !(updateControl?.idle && updateControl?.orphan && updateControl?.canCancel && updateControl.operationId===info?.status?.id)
  const state=$('update-release-state')
  state.textContent=releasePending && !release ? 'Verificando GitHub…' : releaseIssue || (knownRelease && release.checkError)
    ? 'Não foi possível verificar' : available ? (ready ? 'Atualização disponível' : 'Release sem pacote pronto')
    : knownRelease && release.releaseStatus==='published' ? 'Painel atualizado'
    : knownRelease && release.releaseStatus==='no_stable_release' ? 'Sem Release estável'
    : knownRelease && release.releaseStatus==='repo_unavailable' ? 'Repositório indisponível' : 'Aguardando verificação'
  state.classList.toggle('good',ready)
  $('update-installed-version').textContent=info?.installed || release?.installed ? 'v'+(info?.installed || release.installed) : '—'
  $('update-available-version').textContent=available ? 'v'+release.latest : '—'
  $('update-release-copy').textContent=releaseIssue || (knownRelease && release.message) || 'O painel verifica o GitHub automaticamente.'
  $('update-source-label').textContent=info?.repo || release?.repo || 'GitHub Releases'
  $('update-check-time').textContent=knownRelease && release.checkedAt ? 'Última consulta · '+hostShortDate(release.checkedAt) : 'Ainda não verificado'
  const operation=info?.status
  $('update-last-operation').textContent=stage==='completed' ? 'v'+info.installed+' instalada e verificada.' :
    operation ? updateStageLabel(stage)+' · '+(operation.message||'') : 'Nenhuma operação registrada.'
  $('view-update-progress').hidden=false
  $('view-update-progress').textContent=busy?'Acompanhar':operation?'Ver detalhes':'Verificar operação'
  $('apply-update').hidden=!ready
  $('apply-update').disabled=busy||!ready
  $('upload-update').disabled=busy
  $('check-update').disabled=!!releasePending
  const key=releaseNoticeId()
  $('global-update-notice').hidden=!csrf||!key||busy||!!releaseIssue||currentAppRoute==='updates'||dismissedRelease()===key
  $('global-update-label').textContent=key ? 'Atualização disponível · v'+release.latest : ''
}
$('global-update-open').addEventListener('click',()=>navigateApp('updates'))
$('global-update-dismiss').addEventListener('click',()=>{
  const key=releaseNoticeId()
  try { if(key) localStorage.setItem(releaseNoticeKey,key) } catch {}
  $('global-update-notice').hidden=true
})
window.addEventListener('storage',event=>{if(event.key===releaseNoticeKey)paintRelease()})
async function loadUpdateInfo() {
  const session=csrf
  const data=await api('/api/updates','GET',undefined,{timeoutMs:8000})
  if (session!==csrf) return data
  updatePanelInfo=data
  if (lastRelease && (data.installed!==lastRelease.installed || data.repo!==lastRelease.repo)) {
    lastRelease=null
    showReleaseNotes(null)
    releaseAttemptAt=0
  }
  $('update-repo').value=data.repo || 'drilemoz/alsistemas'
  document.querySelector('.repo-url').textContent='https://github.com/'+$('update-repo').value
  const repo=data.repo || 'drilemoz/alsistemas'
  $('github-releases-link').href=/^[a-zA-Z0-9][a-zA-Z0-9_.-]*\/[a-zA-Z0-9_.-]+$/.test(repo) ? 'https://github.com/'+repo+'/releases' : 'https://github.com/drilemoz/alsistemas/releases'
  paintRelease()
  return data
}
function refreshRelease({force=false}={}) {
  if (!csrf || (!force && (document.hidden || hostAwaiting(hostReboot?.state)))) return
  if (releasePending) return releasePending
  if (!force && Date.now()-releaseAttemptAt<(releaseIssue||lastRelease?.checkError?releaseRetry:releaseInterval)) return
  releaseAttemptAt=Date.now()
  const generation=releaseGeneration, session=csrf
  const current=()=>csrf===session&&releaseGeneration===generation
  releasePending=(force?api('/api/updates/check','POST',{},{timeoutMs:20000})
    :api('/api/updates/availability','GET',undefined,{timeoutMs:20000})).then(data=>{
    if(!current())return
    if(typeof data?.repo!=='string'||typeof data?.installed!=='string') throw new Error('Resposta indisponível')
    lastRelease=data
    releaseIssue=''
    if (updatePanelInfo && (updatePanelInfo.repo!==data.repo || updatePanelInfo.installed!==data.installed)) updatePanelInfo=null
    showReleaseNotes(data)
  }).catch(error=>{
    if(!current())return
    releaseIssue=error.httpStatus===401?'Entre novamente para verificar.':'Não foi possível consultar o GitHub agora.'
  }).finally(()=>{
    if(!current())return
    releasePending=null
    paintRelease()
  })
  paintRelease()
  return releasePending
}
function stopReleaseWatch() {
  clearInterval(releaseTimer)
  releaseGeneration++
  lastRelease=updatePanelInfo=releasePending=null
  releaseIssue=''
  releaseAttemptAt=0
  showReleaseNotes(null)
  paintRelease()
}
function startReleaseWatch() {
  clearInterval(releaseTimer)
  void refreshRelease()
  releaseTimer=setInterval(()=>void refreshRelease(),60_000)
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshRelease()})
window.addEventListener('online',()=>void refreshRelease())
$('check-update').addEventListener('click',()=>void refreshRelease({force:true}))
$('update-repo-form').addEventListener('submit', e => {
  e.preventDefault()
  submit(e.currentTarget, async data => {
    await api('/api/updates/configure', 'POST', data)
    stopReleaseWatch()
    e.target.reset()
    $('repo-dialog').close()
    await loadUpdateInfo()
    startReleaseWatch()
    notice('Repositório salvo. Verificando as Releases.')
  })
})
// Atualizações: cada etapa usa o estado persistido no servidor; percentuais somente
// durante transferência de bytes, nunca uma porcentagem fictícia da instalação.
const updateSteps = [
  ['queued', 'Solicitação recebida'], ['checking', 'Consultando versão'],
  ['uploading', 'Enviando ZIP'], ['downloading', 'Baixando ZIP'],
  ['validating', 'Validando SHA-256 e pacote'], ['backup', 'Criando backup'],
  ['installing', 'Instalando'], ['verifying', 'Verificando serviço'],
  ['completed', 'Concluído']
]
const updateBusy = new Set(['queued', 'checking', 'uploading', 'downloading', 'validating', 'backup', 'installing', 'verifying', 'rolling_back'])
let updatePollingTimeout = null
let currentOperation = null
let updateControl = null
let updateControlGeneration = 0
let latestUpdateReport = ''
let lastSelectedZip = null
function rememberUpdateZip(file) {
  lastSelectedZip = file ? { name: file.name, size: file.size } : null
  try {
    if (lastSelectedZip) sessionStorage.setItem('als-update-zip', JSON.stringify(lastSelectedZip))
    else sessionStorage.removeItem('als-update-zip')
  } catch { /* sessao sem armazenamento */ }
}
function progressConnection(text, issue = false) {
  const panel = $('update-progress-connection')
  panel.textContent = text
  panel.classList.toggle('connection-issue', issue)
}
function showProgressSource() {
  const info = $('update-progress-file')
  info.classList.toggle('hidden', updateMethod !== 'file' || !lastSelectedZip)
  if (updateMethod === 'file' && lastSelectedZip) info.textContent = `Arquivo enviado: ${lastSelectedZip.name} · ${formatBytes(lastSelectedZip.size)}`
}
function updateConnectionTimestamp(state) {
  const date = state?.time ? new Date(state.time) : null
  const recent = date && !Number.isNaN(date.getTime()) ? ` · último registro da etapa às ${date.toLocaleTimeString('pt-BR')}` : ''
  progressConnection(`Conectado ao painel · consulta às ${new Date().toLocaleTimeString('pt-BR')}${recent}`)
}
const updateHistoryLabels = {queued:'Na fila',checking:'Consultando release',downloading:'Download',validating:'Validação',backup:'Backup',installing:'Instalação',verifying:'Verificação',migrating:'Migração do banco',rolling_back:'Reversão',completed:'Concluída',failed:'Falhou',up_to_date:'Já atualizado',cancelled:'Cancelada'}
const updateHistoryRecovery = {attempted:'Reversão iniciada; resultado não registrado',confirmed:'Reversão concluída pelo executor',unconfirmed:'Reversão não confirmada',assisted_required:'Recuperação assistida necessária'}
const updateHistoryBackup = {creating:'Criação iniciada, não confirmada',ready:'Criação concluída na operação',removed:'Cópia parcial removida',unconfirmed:'Não confirmado'}
const updateHistoryReasons = {integrity:'Possível divergência de integridade',compatibility:'Possível incompatibilidade do pacote',capacity:'Possível falta de espaço',concurrency:'Outra atualização ou restauração em andamento',download:'Consulta ou download',health:'Verificação após instalação',migration:'Migração ou verificação do banco',backup:'Preparação ou criação do backup',installation:'Instalação',validation:'Validação do pacote ou pré-requisitos',startup:'Inicialização do serviço',unknown:'Causa não classificada'}
let historyReport = '', historyGeneration = 0
function historyDate(value) {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? 'Data não informada' : d.toLocaleString('pt-BR')
}
function historyDetails(op) {
  const lines = []
  const add = (label, value) => { if (value !== undefined && value !== null) lines.push(`${label}: ${value}`) }
  add('Operação', op.operationId)
  add('Início', historyDate(op.startedAt))
  add('Último evento', historyDate(op.updatedAt))
  add('Origem', op.mode === 'file' ? 'ZIP' : op.mode === 'github' ? 'GitHub' : undefined)
  add('Versão anterior', op.installedBefore)
  add('Versão alvo', op.targetVersion)
  add('Versão após execução', op.installed)
  if (Number.isInteger(op.schemaFrom) || Number.isInteger(op.schemaTo)) add('Schema', `${op.schemaFrom ?? '?'} → ${op.schemaTo ?? '?'}`)
  add('Backup', op.backupSnapshot)
  add('Estado do backup', updateHistoryBackup[op.backupState])
  if (typeof op.databaseBackup === 'boolean') add('Exportação SQL registrada', op.databaseBackup ? 'Sim' : 'Não')
  add('Recuperação', updateHistoryRecovery[op.recovery])
  add('Etapa da falha', updateHistoryLabels[op.failedStage])
  add('Indício da causa', updateHistoryReasons[op.reasonCode])
  add('Tipo de erro', op.errorType)
  add('Retorno do instalador', op.installerExitCode)
  lines.push('Etapas registradas:')
  for (const step of op.steps || []) lines.push(`  ${historyDate(step.updatedAt)} — ${updateHistoryLabels[step.stage] || step.stage}${step.backupState ? ' · ' + (updateHistoryBackup[step.backupState] || '') : ''}${step.recovery ? ' · ' + (updateHistoryRecovery[step.recovery] || '') : ''}`)
  return lines
}
async function loadUpdateHistory() {
  const generation = ++historyGeneration, session = csrf, target = $('update-history-target').value
  const list = $('update-history-list'), message = $('update-history-state')
  historyReport = ''; $('update-history-download').disabled = true; list.replaceChildren(); message.textContent = 'Consultando histórico…'
  const current = () => generation === historyGeneration && session === csrf && $('update-history-dialog').open
  try {
    const data = await api('/api/updates/history', 'GET', undefined, {timeoutMs:8000})
    if (!current()) return
    const result = data.targets.find(t => t.id === target)
    if (!result?.available) { message.textContent = 'Histórico indisponível. O status atual continua acessível na tela de atualização.'; return }
    const lines = ['AL Sistemas | Histórico de atualizações', `Alvo: ${target}`, 'Registro informativo; backups podem ter sido removidos após a operação. Não comprova recuperação em produção.', '']
    message.textContent = result.operations.length ? `${result.operations.length} operação(ões) registrada(s).` : 'Nenhuma operação registrada desde a ativação.'
    for (const op of result.operations) {
      const details = node('details', '', 'update-history-entry')
      const stage = updateHistoryLabels[op.stage] || op.stage
      const terminal = ['completed','failed','up_to_date','cancelled'].includes(op.stage)
      const summary = `${stage}${op.targetVersion ? ' · v' + op.targetVersion : ''} · ${historyDate(op.updatedAt)}`
      details.append(node('summary', summary), node('p', terminal ? '' : 'Última etapa registrada; não confirma que o processo esteja ativo.', 'small muted'), node('pre', historyDetails(op).join('\n'), 'release-text'))
      list.append(details); lines.push(summary, ...historyDetails(op), '')
    }
    historyReport = lines.join('\n'); $('update-history-download').disabled = !result.operations.length
  } catch (error) { if (current()) message.textContent = 'Não foi possível consultar: ' + error.message }
}
function openUpdateHistory(target) {
  $('update-history-target').value = target
  if (!$('update-history-dialog').open) $('update-history-dialog').showModal()
  void loadUpdateHistory()
}
$('core-update-history-open').addEventListener('click', () => openUpdateHistory('al-sistemas-vps'))
$('project-update-history-open').addEventListener('click', () => openUpdateHistory('iguatamaonline'))
$('update-history-target').addEventListener('change', loadUpdateHistory)
$('update-history-refresh').addEventListener('click', loadUpdateHistory)
$('update-history-dialog').addEventListener('close', () => { historyGeneration++; historyReport = ''; $('update-history-list').replaceChildren(); $('update-history-download').disabled = true })
$('update-history-download').addEventListener('click', () => {
  if (!csrf || !historyReport) return
  const url = URL.createObjectURL(new Blob([historyReport], {type:'text/plain;charset=utf-8'}))
  const a = document.createElement('a'); a.href = url; a.download = `historico-${$('update-history-target').value}-${new Date().toISOString().slice(0,10)}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
})
function composeUpdateReport(state) {
  const when = state?.time || new Date().toISOString()
  const error = String(state?.message || 'Falha sem mensagem do serviço.').slice(0, 2400)
  const status = state?.httpStatus ? `HTTP ${state.httpStatus}` : 'não informado'
  const hint = state?.httpStatus === 413
    ? 'O servidor recusou o tamanho do envio. Verifique client_max_body_size no Nginx do painel (incluindo proxy intermediário).'
    : /verificação de saúde/i.test(error)
      ? 'Verifique a versão instalada, a resposta de /api/health e os logs de alsistemas-vps e alsistemas-updater na EC2.'
      : 'Confira os logs de alsistemas-updater.service na VPS para identificar a causa.'
  const lines = [
    'AL Sistemas | Relatório de erro de atualização',
    `Data/hora (UTC): ${when}`,
    `Método: ${state?.mode === 'file' ? 'Arquivo ZIP' : state?.mode === 'github' ? 'GitHub Releases' : updateMethod}`,
    `Operação: ${state?.id || currentOperation || 'não iniciada'}`,
    `Etapa: ${state?.stage || 'desconhecida'}`,
    `Código HTTP: ${status}`,
    `Versão do painel (navegador): ${document.querySelector('footer')?.textContent?.match(/v\d+\.\d+\.\d+/)?.[0] || 'não confirmada'}`,
    `Mensagem: ${error}`,
    `Orientação: ${hint}`,
  ]
  const append = (label, value) => {
    if (value === undefined || value === null || value === '') return
    if (typeof value === 'object') lines.push(`${label}: ${JSON.stringify(value, null, 2)}`)
    else lines.push(`${label}: ${String(value)}`)
  }
  append('Versão instalada antes da tentativa', state?.installedBefore)
  append('Versão alvo informada', state?.target)
  append('Versão candidata do pacote', state?.candidateVersion)
  append('Versão instalada após tentativa', state?.installed)
  append('Arquivo/asset informado', state?.archive)
  append('Repositório configurado', state?.repo)
  append('SHA-256 informado (prefixo)', state?.sha256Prefix)
  append('Snapshot de backup', state?.backupSnapshot)
  append('Diagnóstico de saúde', state?.healthDiagnostics)
  append('Pré-verificação Systemd', state?.systemdPreflight)
  append('Falha 219/CGROUP na instalação', state?.installerCgroupFailure219)
  append('Retorno do instalador', state?.installerExitCode)
  append('Saída do instalador', state?.installerStderrTail)
  append('Falhas de reversão', state?.rollbackErrors)
  append('Bytes recebidos', typeof state?.bytesReceived === 'number' ? `${state.bytesReceived}${typeof state?.bytesTotal === 'number' ? ` / ${state.bytesTotal}` : ''}` : '')
  const ignored = new Set(['time','message','mode','id','stage','httpStatus','installedBefore','target','candidateVersion','installed','archive','repo','sha256Prefix','backupSnapshot','healthDiagnostics','systemdPreflight','installerCgroupFailure219','installerExitCode','installerStderrTail','rollbackErrors','bytesReceived','bytesTotal','percent'])
  const extras = Object.entries(state || {}).filter(([key]) => !ignored.has(key))
  if (extras.length) {
    lines.push('Outros campos recebidos:')
    for (const [key, value] of extras) append(` - ${key}`, value)
  }
  lines.push('Observação: o relatório agora tenta reunir o máximo de contexto do painel, mas ainda não substitui os logs da EC2. Remova informações privadas antes de compartilhar.')
  return lines.join('\n')
}
function openProgress() {
  if (!$('update-progress-dialog').open) $('update-progress-dialog').showModal()
  $('view-update-progress').classList.remove('hidden')
}
function updateStageLabel(stage) {
  return updateSteps.find(([key]) => key === stage)?.[1] || ({failed:'Falha na atualização', up_to_date:'Nenhuma versão nova', rolling_back:'Revertendo instalação', stalled:'Progresso interrompido', cancelled:'Atualização cancelada', rejected:'Solicitação recusada', idle:'Nenhuma atualização registrada'})[stage] || 'Estado não informado'
}
function showUpdateProgress(state) {
  const stage = state?.stage || 'queued'
  const label=updateStageLabel(stage)
  $('update-progress-state').textContent = label
  $('update-progress-state').classList.toggle('update-state-error', ['failed','stalled','rejected'].includes(stage))
  $('update-progress-message').textContent = state?.message || 'Verificando a atualização no servidor.'
  showProgressSource()
  const percent = Number(state?.percent)
  const determinate = Number.isInteger(percent) && percent >= 0 && percent <= 100 && (stage === 'downloading' || stage === 'uploading' || stage === 'completed')
  $('update-progress-track').classList.toggle('indeterminate', !determinate && updateBusy.has(stage))
  $('update-progress-fill').style.width = determinate ? `${percent}%` : (updateBusy.has(stage) ? '' : '0%')
  $('update-progress-track').setAttribute('aria-valuenow', determinate ? String(percent) : '0')
  $('update-progress-percent').textContent = determinate ? (stage === 'completed' ? 'Concluído · 100%' : `Transferência: ${percent}%`) : (updateBusy.has(stage) ? 'Etapa em andamento · progresso percentual indisponível' : stage === 'rejected' ? 'Nova solicitação não confirmada' : stage === 'idle' ? 'Sem operação registrada' : 'Operação finalizada')
  $('update-step-list').replaceChildren()
  const sequence = updateSteps.filter(([key]) => updateMethod === 'file' ? key !== 'downloading' && key !== 'checking' : key !== 'uploading')
  const index = sequence.findIndex(([key]) => key === (stage === 'failed' ? state?.failedStage : stage))
  for (const [i, [key, name]] of sequence.entries()) {
    const li = node('li', `${i < index || stage === 'completed' ? '✓' : i === index ? '●' : '○'} ${name}`)
    if (i < index || stage === 'completed') li.classList.add('done')
    if (i === index && stage !== 'completed') li.classList.add(stage === 'failed' ? 'step-failed' : 'active')
    $('update-step-list').append(li)
  }
  if (['failed','stalled','rejected'].includes(stage)) latestUpdateReport = composeUpdateReport(state)
  else if (updateBusy.has(stage) || stage === 'completed') latestUpdateReport = ''
  $('update-report-open').classList.toggle('hidden', !['failed','stalled','rejected'].includes(stage))
  const terminal = ['completed', 'failed', 'up_to_date', 'stalled', 'cancelled', 'rejected', 'idle'].includes(stage)
  $('update-progress-reload').classList.toggle('hidden', stage !== 'completed')
  $('update-progress-reload').textContent = 'Atualizar página'
  $('update-progress-close').textContent = terminal ? 'Fechar' : 'Ocultar'
  if (terminal && !['stalled','rejected'].includes(stage)) { try { sessionStorage.removeItem('als-update-id'); sessionStorage.removeItem('als-update-zip') } catch {} }
}
async function refreshUpdateControl() {
  const generation=++updateControlGeneration
  const button=$('update-control-cancel')
  button.classList.add('hidden'); updateControl=null
  try {
    const data=await api('/api/updates/control','GET',undefined,{timeoutMs:12000})
    if (generation!==updateControlGeneration) return null
    updateControl=data
    paintRelease()
    $('update-control-status').textContent=`${data.message} Serviço: ${data.activeState}/${data.subState}.`
    button.textContent=data.orphan?'Encerrar pendência':'Cancelar atualização'
    button.classList.toggle('hidden',!data.canCancel)
    return data
  } catch(error) {
    if (generation===updateControlGeneration) $('update-control-status').textContent='Não foi possível verificar o serviço: '+error.message
    return null
  }
}
async function inspectUpdateOperation() {
  const info=await loadUpdateInfo()
  if (info.status) {
    currentOperation=info.status.id||null; updateMethod=info.status.mode||updateMethod
    showUpdateProgress(info.status); updateConnectionTimestamp(info.status)
  } else showUpdateProgress({stage:'idle',message:'Nenhuma atualização registrada neste servidor.'})
  const control=await refreshUpdateControl()
  if (control && !control.idle) {
    if (control.operationId) currentOperation=control.operationId
    beginUpdatePolling()
  }
}
$('update-control-check').addEventListener('click',async()=>{
  try { await inspectUpdateOperation() } catch(error) { progressConnection(error.message,true) }
})
$('update-control-cancel').addEventListener('click',async()=>{
  const selected=updateControl
  if (!selected?.canCancel || !selected.operationId) return
  if (!await confirmAction(selected.orphan?'Encerrar a solicitação pendente sem interromper serviços?':'Solicitar cancelamento antes da instalação? A tarefa terminará no próximo ponto seguro.', 'Confirmar cancelamento')) return
  const button=$('update-control-cancel'); button.disabled=true
  try {
    const result=await api('/api/updates/cancel','POST',{id:selected.operationId},{timeoutMs:15000})
    await inspectUpdateOperation()
    progressConnection(result.message)
  } catch(error) { await refreshUpdateControl(); progressConnection(error.message,true) }
  finally { button.disabled=false }
})
function clearUpdateTimer() { if (updatePollingTimeout) clearTimeout(updatePollingTimeout); updatePollingTimeout = null }
function beginUpdatePolling() {
  clearUpdateTimer()
  let errors = 0
  const poll = async () => {
    try {
      const info = await loadUpdateInfo()
      errors = 0
      updateConnectionTimestamp(info.status)
      if (info.status && (!currentOperation || info.status.id === currentOperation)) {
        updateMethod = info.status.mode || updateMethod
        showUpdateProgress(info.status)
        const control=$('update-progress-dialog').open ? await refreshUpdateControl() : null
        if (!updateBusy.has(info.status.stage) && (!control || control.idle)) return
      } else if (currentOperation) {
        progressConnection('Conectado, mas o serviço ainda não informou o estado desta operação.', true)
        if ($('update-progress-dialog').open) await refreshUpdateControl()
      }
    } catch (error) {
      errors++
      const authRequired = error?.httpStatus === 401
      progressConnection(authRequired
        ? 'Sessão anterior não foi recuperada. Entre novamente para retomar o acompanhamento; o ZIP não deve ser reenviado.'
        : `Conexão temporariamente indisponível (${errors} tentativa${errors === 1 ? '' : 's'}). Última etapa conhecida preservada.`, true)
      if (authRequired) {
        $('update-progress-reload').classList.remove('hidden')
        $('update-progress-reload').textContent = 'Entrar e retomar'
        return
      }
      if (errors >= 3) {
        $('update-progress-reload').classList.remove('hidden')
        $('update-progress-reload').textContent = 'Reabrir painel'
      }
      if (errors >= 45) {
        progressConnection('Sem resposta após várias tentativas. Reabra o painel ou confira o serviço na VPS. O andamento salvo poderá ser recuperado.', true)
        return
      }
    }
    updatePollingTimeout = setTimeout(poll, 3000)
  }
  updatePollingTimeout = setTimeout(poll, 1000)
}
function beginTrackedUpdate(result) {
  currentOperation = result.operationId || null
  try { if (currentOperation) sessionStorage.setItem('als-update-id', currentOperation) } catch {}
  showUpdateProgress({ stage:'queued', message:result.message || 'Solicitação recebida.' })
  progressConnection('Pedido aceito · aguardando a primeira atualização do instalador.')
  void refreshUpdateControl()
  beginUpdatePolling()
}
async function resumeUpdateIfNeeded() {
  let stored = null
  try { stored = sessionStorage.getItem('als-update-id') } catch {}
  if (!stored) return
  currentOperation = stored
  try {
    const previous = JSON.parse(sessionStorage.getItem('als-update-zip') || 'null')
    if (previous && typeof previous.name === 'string' && Number.isFinite(previous.size)) lastSelectedZip = previous
  } catch { /* nenhum arquivo de atualização salvo */ }
  try {
    const info = await loadUpdateInfo()
    if (info.status?.id === stored) {
      updateMethod = info.status.mode || 'github'
      activateTab('updates')
      openProgress()
      showUpdateProgress(info.status)
      updateConnectionTimestamp(info.status)
      if (updateBusy.has(info.status.stage)) beginUpdatePolling()
    } else sessionStorage.removeItem('als-update-id')
  } catch { /* Pode exigir login depois de restart; recuperação no próximo login */ }
}
function configureUpdateDialog(method) {
  updateMethod = method
  reviewedUpdateVersion = method==='github' ? lastRelease?.latest : null
  if(method==='github' && (!reviewedUpdateVersion || $('apply-update').disabled))return
  $('update-title').textContent = method === 'file' ? 'Atualizar por arquivo ZIP' : 'Instalar v'+reviewedUpdateVersion+' pelo GitHub'
  $('update-confirm-description').textContent = method === 'file'
    ? 'Escolha um ZIP confiável de versão superior. O servidor verificará SHA-256, estrutura e versão. Depois fará backup e reiniciará o serviço. ZIPs locais não comprovam a identidade do autor.'
    : 'O painel baixará a Release, validará o manifesto SHA-256 e o ZIP, fará backup e reiniciará o serviço.'
  $('update-file-label').classList.toggle('hidden', method !== 'file')
  $('update-file-input').required = method === 'file'
  if (method !== 'file') { $('update-file-input').value = ''; rememberUpdateZip(null) }
  syncFilePicker('update-file-input', 'update-file-name', 'Nenhum arquivo selecionado.')
  $('update-submit').disabled = method === 'file' && !validSelectedZip($('update-file-input').files?.[0])
  $('update-submit').textContent = method === 'file' ? 'Enviar e instalar' : 'Instalar'
  $('update-dialog').showModal()
}
$('apply-update').addEventListener('click', () => configureUpdateDialog('github'))
$('upload-update').addEventListener('click', () => configureUpdateDialog('file'))
$('update-cancel').addEventListener('click', () => { $('update-dialog').close(); $('update-apply-form').reset(); syncFilePicker('update-file-input', 'update-file-name', 'Nenhum arquivo selecionado.') })
$('update-progress-hide').addEventListener('click', () => $('update-progress-dialog').close())
$('update-progress-close').addEventListener('click', () => $('update-progress-dialog').close())
$('update-progress-reload').addEventListener('click', () => window.location.reload())
$('update-report-open').addEventListener('click', () => {
  if (!latestUpdateReport) return
  $('update-report-text').textContent = latestUpdateReport + (updateControl ? '\nEstado confirmado do atualizador: '+JSON.stringify(updateControl) : '')
  $('update-report-dialog').showModal()
})
$('update-report-copy').addEventListener('click', async () => {
  if (!latestUpdateReport) return
  try {
    await navigator.clipboard.writeText($('update-report-text').textContent)
    notice('Relatório copiado. Revise antes de compartilhá-lo.')
  } catch {
    const selection = window.getSelection()
    selection?.selectAllChildren($('update-report-text'))
    notice('Selecione e copie o texto do relatório manualmente.', true)
  }
})
$('update-report-download').addEventListener('click', () => {
  if (!latestUpdateReport) return
  const blob = new Blob([latestUpdateReport + (updateControl ? '\nEstado confirmado do atualizador: '+JSON.stringify(updateControl) : '') + '\n'], { type:'text/plain;charset=utf-8' })
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = `AL-Sistemas-erro-atualizacao-${new Date().toISOString().slice(0, 10)}.txt`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})
$('view-update-progress').addEventListener('click', async () => {
  openProgress()
  try { await inspectUpdateOperation() }
  catch (error) { showUpdateProgress({stage:'rejected', message:error.message, httpStatus:error.httpStatus}); progressConnection(error.message,true) }
})
function sendZip(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/updates/upload')
    xhr.withCredentials = true
    xhr.setRequestHeader('Content-Type', 'application/zip')
    xhr.setRequestHeader('X-CSRF-Token', csrf)
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.min(100, Math.floor(100 * event.loaded / event.total))) }
    xhr.onload = () => {
      let result
      try { result = JSON.parse(xhr.responseText) } catch { result = {} }
      if (xhr.status >= 200 && xhr.status < 300) resolve(result)
      else { const error = new Error(result.error || `Falha no envio: HTTP ${xhr.status}`); error.httpStatus = xhr.status; reject(error) }
    }
    xhr.onerror = () => reject(new Error('Conexão perdida durante envio do arquivo'))
    xhr.ontimeout = () => reject(new Error('Tempo limite do envio excedido'))
    xhr.timeout = 120000
    xhr.send(file)
  })
}
$('update-apply-form').addEventListener('submit', async e => {
  e.preventDefault()
  const form = e.currentTarget
  const button = $('update-submit')
  const file = $('update-file-input').files[0]
  if (updateMethod === 'file' && (!file || !/\.zip$/i.test(file.name) || file.size < 512 || file.size > 32 * 1024 * 1024)) {
    notice('Selecione um arquivo .zip válido de até 32 MiB.', true)
    return
  }
  button.disabled = true
  clearUpdateTimer(); currentOperation=null; updateControl=null; updateControlGeneration++
  $('update-control-cancel').classList.add('hidden'); $('update-control-status').textContent=''
  rememberUpdateZip(updateMethod === 'file' ? file : null)
  $('update-dialog').close()
  openProgress()
  showUpdateProgress({ stage:updateMethod === 'file' ? 'uploading' : 'queued', message:'Preparando solicitação…', percent:0 })
  progressConnection('Enviando solicitação ao servidor…')
  try {
    const result = updateMethod === 'file'
      ? await sendZip(file, percent => showUpdateProgress({ stage:'uploading', percent, message:`Enviando ${file.name} para a VPS` }))
      : await api('/api/updates/apply', 'POST', {version:reviewedUpdateVersion})
    form.reset()
    syncFilePicker('update-file-input', 'update-file-name', 'Nenhum arquivo selecionado.')
    beginTrackedUpdate(result)
  } catch (error) {
    showUpdateProgress({ stage:'rejected', message:error.message, mode:updateMethod, httpStatus:error.httpStatus })
    progressConnection('Pedido não confirmado pelo servidor; verificando se já existe uma operação.',true)
    const control=await refreshUpdateControl()
    if (control && !control.idle) {
      currentOperation=control.operationId||null
      try { await inspectUpdateOperation() } catch {}
    }
  } finally { button.disabled = false }
})

async function openUploadLimits(item) {
  const dialog = $('upload-limits-dialog'), form = $('upload-limits-form'), note = $('upload-limits-note')
  const url = '/api/projects/'+encodeURIComponent(item.name)+'/upload-limits'
  $('upload-limits-title').textContent = item.displayName || item.name
  note.textContent = 'Consultando configurações…'; form.hidden = true
  dialog.showModal()
  try {
    const current = await api(url)
    note.textContent = `Atual: Nginx ${current.nginx}; PHP ${current.upload}; POST ${current.post}. Valores PHP do arquivo de configuração, sujeitos a overrides.`
    form.hidden = false
    $('upload-limits-php').hidden = !current.php
    form.elements.nginx.value = 80; form.elements.upload.value = 64; form.elements.post.value = 80
    form.onsubmit = async event => {
      event.preventDefault()
      const values = Object.fromEntries(['nginx','upload','post'].map(k=>[k,Number(form.elements[k].value)]))
      if (current.php && !(values.nginx >= values.post && values.post > values.upload)) { note.textContent='Use Nginx ≥ POST > upload.'; return }
      const button = $('upload-limits-save'); button.disabled = true; note.textContent='Aplicando e validando Nginx…'
      try { const result = await api(url,'POST',values,{timeoutMs:50000}); note.textContent=`Configuração aplicada: Nginx ${result.nginx}; PHP ${result.upload}; POST ${result.post}.` }
      catch(error) { note.textContent=error.message }
      finally { button.disabled=false }
    }
  } catch(error) { note.textContent=error.message }
}

$('upload-limits-close').addEventListener('click',()=> $('upload-limits-dialog').close())

// Bash real, transporte HTTP autenticado e emulador ANSI local.
let terminalId='', terminalCursor=0, terminalGeneration=0, terminalTimer=null, terminalBusy=false
let terminalPollGeneration=-1, terminalPollFailures=0
let terminalLast='', terminalScreen=new ALTerminalScreen(), terminalQueue=null, terminalCtrl=false
const terminalHistory=new ALTerminalView.History()
const terminalPreferenceKey='als-terminal-view-v1'
let terminalPrefs=ALTerminalView.preferences(),terminalSummaryRequest=0
try{terminalPrefs=ALTerminalView.preferences(JSON.parse(localStorage.getItem(terminalPreferenceKey)||'null'))}catch{/* storage optional */}
function terminalSavePrefs(){try{localStorage.setItem(terminalPreferenceKey,JSON.stringify(terminalPrefs))}catch{/* storage optional */}}
function terminalPaintPrefs(){
  const simple=terminalPrefs.mode==='simple'
  $('terminal-mode-simple').setAttribute('aria-pressed',String(simple));$('terminal-mode-raw').setAttribute('aria-pressed',String(!simple))
  $('terminal-friendly').hidden=!simple;$('terminal-output').dataset.font=String(terminalPrefs.font);$('terminal-font').value=String(terminalPrefs.font)
}
function terminalSetMode(mode){terminalPrefs=ALTerminalView.preferences({...terminalPrefs,mode});terminalPaintPrefs();terminalSavePrefs()}
function terminalSetExpanded(expanded){
  $('terminal-panel').classList.toggle('terminal-expanded',expanded)
  $('terminal-expand').setAttribute('aria-pressed',String(expanded));$('terminal-expand').textContent=expanded?'Reduzir':'Ampliar'
}
function terminalHistoryPaint(){
  const items=terminalHistory.search($('terminal-history-search').value),list=$('terminal-history-list'),previous=list.value
  list.replaceChildren(new Option(items.length?'Selecione um comando':'Nenhum comando encontrado',''))
  for(const value of items)list.add(new Option(value.length>100?value.slice(0,100)+'…':value,value))
  if(items.includes(previous))list.value=previous
  list.disabled=!items.length;$('terminal-history-use').disabled=!list.value||!terminalId||terminalBusy
  $('terminal-history-forget').disabled=!terminalHistory.items.length
}
function terminalForgetHistory(){terminalHistory.clear();terminalLast='';$('terminal-history-search').value='';terminalHistoryPaint()}
function terminalClearSummary(){
  terminalSummaryRequest++;$('terminal-summary-data').replaceChildren();$('terminal-summary-data').hidden=true
  $('terminal-summary-status').textContent='Consulte para ver os recursos em português.';$('terminal-summary-refresh').disabled=false
}
async function terminalLoadSummary(){
  if(!csrf||$('terminal-summary-refresh').disabled)return
  const request=++terminalSummaryRequest,auth=csrf
  const current=()=>request===terminalSummaryRequest&&csrf===auth&&!!csrf
  $('terminal-summary-refresh').disabled=true;$('terminal-summary-status').textContent='Consultando a VPS…'
  $('terminal-summary-data').replaceChildren();$('terminal-summary-data').hidden=true
  try{
    const data=await api('/api/monitor','GET',undefined,{timeoutMs:12000})
    if(!current())return
    const facts=ALTerminalView.summary(data)
    for(const [label,value] of facts)$('terminal-summary-data').append(node('dt',label),node('dd',value))
    $('terminal-summary-data').hidden=false;$('terminal-summary-status').textContent='Leitura do painel · '+hostShortDate(data?.timestamp)
  }catch(error){if(current())$('terminal-summary-status').textContent='Consulta indisponível: '+error.message}
  finally{if(current())$('terminal-summary-refresh').disabled=false}
}

function terminalStatus(message){$('terminal-status').textContent=message}
function terminalFeedback(message){$('terminal-feedback').textContent=message}
function terminalStopInput(){terminalQueue?.close();terminalQueue=null;terminalSetCtrl(false);terminalForgetHistory()}
function terminalControls(active){
  $('terminal-open').disabled=active||terminalBusy
  for(const id of ['terminal-close','terminal-input','terminal-send','terminal-interrupt','terminal-eof','terminal-live','terminal-ctrl','terminal-history']) $(id).disabled=!active||terminalBusy
  for(const key of document.querySelectorAll('[data-terminal-key]')) key.disabled=!active||terminalBusy
  $('terminal-font').disabled=active||terminalBusy;terminalHistoryPaint()
}
function terminalSetCtrl(active){terminalCtrl=active;$('terminal-ctrl').setAttribute('aria-pressed',String(active))}
function resetTerminalView(){
  terminalSetExpanded(false);terminalClearSummary();terminalGeneration++;clearTimeout(terminalTimer);terminalId='';terminalCursor=0;terminalBusy=false;terminalLast='';terminalScreen.reset();terminalStopInput();terminalFeedback('');$('terminal-output').replaceChildren();$('terminal-input').value='';$('terminal-live').value='';$('terminal-size').textContent='';terminalControls(false);terminalStatus('Desconectado')
}
function terminalAppend(raw){if(raw){terminalScreen.write(raw);terminalScreen.render($('terminal-output'))}}
async function terminalPoll(generation){
  if(generation!==terminalGeneration||!terminalId||!csrf||terminalBusy||terminalPollGeneration===generation)return
  terminalPollGeneration=generation
  try{
    const data=await api(`/api/terminal/${terminalId}/poll`,'POST',{cursor:terminalCursor},{timeoutMs:5000})
    if(generation!==terminalGeneration)return
    if(data.truncated){terminalScreen.reset();terminalAppend('[Saída anterior truncada]\r\n')}
    terminalAppend(data.output||'');terminalCursor=data.cursor
    if(data.closed){terminalId='';terminalStopInput();terminalControls(false);terminalStatus(data.reason||'Encerrado');return}
    terminalStatus(terminalPollFailures?'Conexão restabelecida · Bash isolado':'Conectado · Bash isolado')
    terminalPollFailures=0
  }catch(e){
    if(generation!==terminalGeneration)return
    if([401,403,404,410].includes(e.httpStatus)){if([401,403].includes(e.httpStatus))terminalClearSummary();terminalId='';terminalStopInput();terminalControls(false);terminalStatus(e.message);return}
    terminalPollFailures=Math.min(4,terminalPollFailures+1)
    terminalStatus('Conexão temporariamente indisponível. Tentando novamente…')
  }finally{if(terminalPollGeneration===generation)terminalPollGeneration=-1}
  if(generation===terminalGeneration&&terminalId)terminalTimer=setTimeout(()=>terminalPoll(generation),Math.max(document.hidden||currentAppRoute!=='terminal'?2500:300,terminalPollFailures?500*2**terminalPollFailures:0))
}
function terminalWake(){
  if(document.hidden||!terminalId||terminalBusy||terminalPollGeneration===terminalGeneration)return
  clearTimeout(terminalTimer);void terminalPoll(terminalGeneration)
}
document.addEventListener('visibilitychange',terminalWake)
window.addEventListener('online',terminalWake)
function terminalDimensions(){
  const out=$('terminal-output'),css=getComputedStyle(out),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  ctx.font=`${css.fontSize} ${css.fontFamily}`
  const width=out.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-4
  const height=out.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom)
  return {cols:Math.max(20,Math.min(160,Math.floor(width/ctx.measureText('M').width))),rows:Math.max(10,Math.min(60,Math.floor(height/parseFloat(css.lineHeight))))}
}
$('terminal-open').addEventListener('click',async()=>{
  if(terminalBusy||terminalId)return
  if(!window.confirm('Abrir Bash isolado nesta VPS? Os comandos serão executados de verdade, sem privilégios root.'))return
  terminalBusy=true;terminalControls(false);const g=++terminalGeneration
  terminalStatus('Conectando…')
  try{
    const data=await api('/api/terminal/open','POST',{confirm:'ABRIR'},{timeoutMs:6000})
    if(g!==terminalGeneration)return
    terminalId=data.id;terminalCursor=0;terminalPollFailures=0;terminalStopInput();terminalFeedback(data.resumed?'Sessão existente retomada.':'');
    terminalQueue=new ALTerminalInputQueue(value=>api(`/api/terminal/${data.id}/input`,'POST',{value},{timeoutMs:5000}),message=>{if(g===terminalGeneration&&terminalId===data.id)terminalFeedback(message)})
    let cols=data.cols||100,rows=data.rows||30
    if(!data.resumed){try{const size=terminalDimensions();await api(`/api/terminal/${terminalId}/resize`,'POST',size,{timeoutMs:5000});cols=size.cols;rows=size.rows}catch{ /* fallback: dimensões do PTY original */ }}
    if(g!==terminalGeneration)return
    terminalScreen=new ALTerminalScreen(cols,rows);terminalScreen.render($('terminal-output'));$('terminal-size').textContent=`${cols} colunas × ${rows} linhas · tamanho definido ao conectar`
    terminalBusy=false;terminalControls(true);terminalStatus(data.resumed?'Sessão retomada · Bash isolado':'Conectado · Bash isolado');void terminalPoll(g)
  }catch(e){if(g===terminalGeneration){terminalBusy=false;terminalControls(!!terminalId);terminalStatus(e.message)}}
})
function terminalSend(value){
  if(!terminalId||terminalBusy||!terminalQueue||!value)return Promise.resolve(false)
  if(value==='\x03')terminalSetCtrl(false)
  return terminalQueue.push(value)
}
function terminalLiveText(value){if(!value)return;let text=value;if(terminalCtrl){terminalSetCtrl(false);if(/^[a-z]$/i.test(text))text=String.fromCharCode(text.toUpperCase().charCodeAt(0)-64)}void terminalSend(text)}
function terminalKeydown(e){
  if(e.isComposing||e.key==='Process'||!terminalId)return
  if(e.ctrlKey&&!e.altKey&&!e.metaKey&&/^[a-z]$/i.test(e.key)){if(e.key.toLowerCase()==='c'&&(e.currentTarget.id==='terminal-output'?window.getSelection()?.toString():e.target.selectionStart!==e.target.selectionEnd))return;if(e.key.toLowerCase()==='v')return;e.preventDefault();void terminalSend(String.fromCharCode(e.key.toUpperCase().charCodeAt(0)-64));return}
  const value=terminalScreen.key(e.key)
  if(value){e.preventDefault();void terminalSend(value)}else if(e.currentTarget.id==='terminal-output'&&e.key.length===1&&!e.metaKey&&!e.altKey&&!e.ctrlKey){e.preventDefault();terminalLiveText(e.key)}
}
$('terminal-form').addEventListener('submit',async e=>{e.preventDefault();const field=$('terminal-input'),value=field.value,g=terminalGeneration,id=terminalId;if(await terminalSend(value+'\n')&&g===terminalGeneration&&id===terminalId){terminalLast=value;terminalHistory.add(value);terminalHistoryPaint();if(field.value===value)field.value=''}})
$('terminal-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('terminal-form').requestSubmit()}else if(e.ctrlKey&&e.key.toLowerCase()==='c'&&e.target.selectionStart===e.target.selectionEnd){e.preventDefault();void terminalSend('\x03')}})
$('terminal-output').addEventListener('keydown',terminalKeydown)
const live=$('terminal-live');live.addEventListener('keydown',terminalKeydown)
function terminalFlushLive(){const value=live.value;live.value='';terminalLiveText(value)}
live.addEventListener('paste',e=>{e.preventDefault();const text=e.clipboardData?.getData('text/plain')||'';if(text)void terminalSend(terminalScreen.pasteMode?'\x1b[200~'+text+'\x1b[201~':text)})
live.addEventListener('input',e=>{if(!e.isComposing)terminalFlushLive()});live.addEventListener('compositionend',terminalFlushLive)
live.addEventListener('beforeinput',e=>{if(e.inputType==='deleteContentBackward'&&!live.value&&!e.isComposing){e.preventDefault();void terminalSend('\x7f')}})
for(const el of document.querySelectorAll('[data-terminal-key]')){el.addEventListener('click',()=>void terminalSend(terminalScreen.key(el.dataset.terminalKey)))}
$('terminal-ctrl').addEventListener('click',()=>{terminalSetCtrl(!terminalCtrl);live.focus()})
$('terminal-interrupt').addEventListener('click',()=>void terminalSend('\x03'))
$('terminal-eof').addEventListener('click',()=>void terminalSend('\x04'))
$('terminal-history').addEventListener('click',()=>{$('terminal-input').value=terminalLast;$('terminal-input').focus()})
$('terminal-clear').addEventListener('click',()=>{if(terminalId){terminalScreen.history=[];terminalScreen.render($('terminal-output'));void terminalSend('\x0c')}else{terminalScreen.reset();$('terminal-output').replaceChildren()}})
$('terminal-close').addEventListener('click',async()=>{
  if(!terminalId||terminalBusy)return
  const g=terminalGeneration;terminalBusy=true;terminalControls(false);terminalQueue?.cancelWaiting()
  try{await api(`/api/terminal/${terminalId}/close`,'POST',{}, {timeoutMs:5000});if(g===terminalGeneration){terminalId='';terminalStopInput();clearTimeout(terminalTimer);terminalGeneration++;terminalStatus('Encerrado')}}catch(e){if(g===terminalGeneration)terminalStatus(e.message)}finally{if(!terminalId||g===terminalGeneration){terminalBusy=false;terminalControls(!!terminalId);if(terminalId&&terminalPollGeneration!==g){clearTimeout(terminalTimer);void terminalPoll(g)}}}
})
$('terminal-copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(terminalScreen.text());terminalFeedback('Saída copiada')}catch(e){terminalFeedback('Não foi possível copiar: '+e.message)}})
$('terminal-download').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([terminalScreen.text()],{type:'text/plain;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=`terminal-vps-${new Date().toISOString().slice(0,10)}.txt`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})
$('terminal-preset').addEventListener('change',e=>{if(e.target.value){$('terminal-input').value=e.target.value;e.target.value='';if(terminalId)$('terminal-input').focus()}})
$('terminal-mode-simple').addEventListener('click',()=>terminalSetMode('simple'))
$('terminal-mode-raw').addEventListener('click',()=>terminalSetMode('raw'))
$('terminal-font').addEventListener('change',e=>{if(terminalId||terminalBusy){terminalPaintPrefs();return}terminalPrefs=ALTerminalView.preferences({...terminalPrefs,font:Number(e.target.value)});terminalPaintPrefs();terminalSavePrefs()})
$('terminal-expand').addEventListener('click',()=>terminalSetExpanded(!$('terminal-panel').classList.contains('terminal-expanded')))
$('terminal-summary-refresh').addEventListener('click',()=>void terminalLoadSummary())
$('terminal-history-search').addEventListener('input',terminalHistoryPaint)
$('terminal-history-list').addEventListener('change',terminalHistoryPaint)
$('terminal-history-use').addEventListener('click',()=>{const value=$('terminal-history-list').value;if(terminalId&&!terminalBusy&&terminalHistory.items.includes(value)){$('terminal-input').value=value;$('terminal-input').focus()}})
$('terminal-history-forget').addEventListener('click',terminalForgetHistory)
terminalPaintPrefs()
terminalControls(false)



// Portal institucional: conteúdo editável e publicação explícita, sem instalar outro app.
const institutionalDialog = $('institutional-dialog'), institutionalForm = $('institutional-form')
let institutionalBusy = false
function institutionalProject(project = {name:'',description:'',url:''}) {
  const container = $('institutional-projects')
  if (container.children.length >= 20) return
  const row = node('div','','panel'); row.classList.add('institutional-project')
  for (const [key,label,max] of [['name','Nome',80],['description','Descrição',300],['url','Link HTTPS (opcional)',500]]) {
    const field = node('label',label), input=document.createElement('input'); input.name=key; input.maxLength=max; input.required=key!=='url'; input.type=key==='url'?'url':'text';input.value=project[key]; field.append(input);row.append(field)
  }
  const remove=node('button','Remover projeto','outline button-small');remove.type='button';remove.addEventListener('click',()=>row.remove());row.append(remove);container.append(row)
}
function institutionalFeedback(message){$('institutional-feedback').textContent=message}
function institutionalPublicationFeedback(message){$('institutional-publication-feedback').textContent=message}
function institutionalRenderState(state){
  const target=$('institutional-status'), summary=$('institutional-summary')
  target.replaceChildren()
  for(const [label,ok] of [['Frontend interno',state.runtime],['Domínio disponível',!state.conflict],['Certificado instalado',state.certificate],['HTTPS configurado',state.configured]])appendLine(target,label,ok?'✓ Sim':'✕ Não',ok?'success':'error')
  if(state.conflict)appendLine(target,'Configuração em conflito',(state.conflictFiles||[]).join(', ')||'Outro site')
  if(state.migrationProject)appendLine(target,'Projeto provisório',state.migrationProject)
  let operation=null, tone='pending', title, message
  if(!state.runtime){title='Portal interno indisponível';message='Verifique a saúde do AL Sistemas antes de publicar.';tone='error'}
  else if(state.conflict){
    if(state.migrationProject && state.certificate){title='Pronto para migrar';message='O endereço ainda mostra a página provisória antiga. Toque em Migrar e publicar portal para substituí-la, preservando os arquivos e o certificado.';operation='migrate'}
    else{title='Domínio ocupado';message='O endereço está vinculado a outro site. A migração automática exige uma página provisória intacta e um certificado instalado. Consulte os detalhes técnicos; não exclua o projeto.';tone='error'}
  }else if(state.configured){title='Portal configurado';message='O HTTPS está configurado. Abra o site público para confirmar o acesso externo.';tone='success'}
  else if(state.certificate||state.prepared){title='Pronto para publicar';message='Toque em Publicar com HTTPS. Depois abra o site público para confirmar.';operation='publish'}
  else{title='Publicação pendente';message='Prepare a publicação para permitir a emissão do certificado. Depois publique com HTTPS.';operation='prepare'}
  summary.replaceChildren(node('strong',title),node('p',message,'small'));summary.dataset.state=tone
  for(const name of ['prepare','publish','migrate']){const button=$('institutional-'+name);button.hidden=name!==operation;button.disabled=institutionalBusy||name!==operation}
}
let institutionalStatusGeneration=0
async function institutionalStatus(){
  const generation=++institutionalStatusGeneration, target=$('institutional-status'),summary=$('institutional-summary')
  $('institutional-refresh').disabled=true
  target.replaceChildren();summary.textContent='Verificando situação do portal…';summary.dataset.state='pending'
  for(const name of ['prepare','publish','migrate']){$('institutional-'+name).disabled=true;$('institutional-'+name).hidden=true}
  try{const state=await api('/api/institutional/publication');if(generation===institutionalStatusGeneration)institutionalRenderState(state)}catch(e){if(generation===institutionalStatusGeneration){summary.textContent='Não foi possível verificar a publicação. '+e.message;summary.dataset.state='error'}}finally{if(generation===institutionalStatusGeneration)$('institutional-refresh').disabled=institutionalBusy}
}
async function institutionalOpen(){
  if (!institutionalDialog.open) institutionalDialog.showModal()
  $('institutional-editor').open=false;$('institutional-diagnostics').open=false;institutionalPublicationFeedback('');$('institutional-save').disabled=true;institutionalFeedback('Carregando conteúdo…');$('institutional-projects').replaceChildren()
  try{const content=await api('/api/institutional/content');for(const key of ['headline','description','contact'])institutionalForm.elements.namedItem(key).value=content[key];content.projects.forEach(institutionalProject);$('institutional-save').disabled=false;institutionalFeedback('')}catch(e){institutionalFeedback(e.message)}
  await institutionalStatus()
}
for(const button of document.querySelectorAll('[data-institutional-open]'))button.addEventListener('click',institutionalOpen)
$('institutional-add').addEventListener('click',()=>institutionalProject())
$('institutional-refresh').addEventListener('click',institutionalStatus)
institutionalForm.addEventListener('submit',async event=>{event.preventDefault();const button=$('institutional-save');button.disabled=true;try{const content=Object.fromEntries(['headline','description','contact'].map(key=>[key,institutionalForm.elements.namedItem(key).value]));content.projects=[...$('institutional-projects').children].map(row=>Object.fromEntries([...row.querySelectorAll('input')].map(input=>[input.name,input.value])));await api('/api/institutional/content','POST',content);institutionalFeedback('Conteúdo salvo. Para acessar o novo portal, confirme a publicação acima.')}catch(e){institutionalFeedback(e.message)}finally{button.disabled=false}})
for(const [id,operation] of [['institutional-prepare','prepare'],['institutional-publish','publish'],['institutional-migrate','migrate']])$(id).addEventListener('click',async()=>{if(institutionalBusy)return;if(!await confirmAction(operation==='migrate'?'Transferir o domínio do projeto provisório para o portal nativo? O vhost antigo será salvo e os arquivos do projeto preservados.':operation==='prepare'?'Criar somente o vhost HTTP de validação do domínio institucional?':'Publicar o portal institucional em HTTPS? O certificado poderá ser solicitado ao Let’s Encrypt.','Confirmar'))return;institutionalBusy=true;$('institutional-prepare').disabled=true;$('institutional-publish').disabled=true;$('institutional-migrate').disabled=true;$('institutional-refresh').disabled=true;institutionalPublicationFeedback('Executando publicação. Se a conexão expirar, verifique novamente antes de repetir.');try{await api('/api/institutional/publication','POST',{operation},{timeoutMs:135000});institutionalPublicationFeedback('Operação concluída. Confira a situação acima e abra o site público.')}catch(e){institutionalPublicationFeedback(e.message+' Verifique novamente antes de repetir.')}finally{institutionalBusy=false;await institutionalStatus()}})

// Central privada de desenvolvimento; consultas públicas e explícitas ao GitHub.
const developmentDialog=$('development-edit-dialog'), developmentForm=$('development-form')
let developmentItems=[],developmentEdit=null,developmentBusy=false,developmentGeneration=0
const developmentFields=['name','repo','type','packageId','installed','channel']
const developmentTypes={android:'Android',web:'Web',service:'Serviço',other:'Outro'}
function developmentFeedback(message){$('development-feedback').textContent=message}
function developmentFormState(project=null){
  developmentEdit=project?.id??null
  developmentForm.reset()
  for(const key of developmentFields) if(project) developmentForm.elements.namedItem(key).value=project[key]
  $('development-form-title').textContent=project?'Editar projeto':'Novo projeto'
  if(!developmentDialog.open)developmentDialog.showModal();developmentPackageState();developmentForm.elements.namedItem('name').focus()
}
function developmentPackageState(){const f=developmentForm.elements;f.namedItem('packageId').disabled=f.namedItem('type').value!=='android';if(f.namedItem('packageId').disabled)f.namedItem('packageId').value=''}
function developmentLink(url,label){const a=node('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a}
function developmentButton(label,callback,iconOverride=''){const b=node('button','','outline');const icon=iconOverride||((label.includes('compilação')||label.includes('Workflows'))?'activity':label.includes('Release')?'package':label==='Remover'?'close':label==='Editar'?'gear':label.includes('GitHub')?'github':'plus');b.append(iconGraphic(icon),document.createTextNode(' '+label));b.type='button';b.addEventListener('click',callback);return b}
function githubPill(text,variant=''){return node('span',text,['pill','github-pill',variant].filter(Boolean).join(' '))}
function githubActionButton(label,icon,callback,compact=false){const b=node('button','',compact?'outline button-small github-compact-action':'outline');b.type='button';b.append(iconGraphic(icon),document.createTextNode(' '+label));b.addEventListener('click',callback);return b}
function githubIconButton(label,icon,callback){const b=node('button','','outline icon-button github-icon-action');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.append(iconGraphic(icon));b.addEventListener('click',callback);return b}
function githubIconLink(url,label,icon='download'){const a=developmentLink(url,'');a.className='outline icon-button button-link github-icon-action';a.title=label;a.setAttribute('aria-label',label);a.append(iconGraphic(icon));return a}
const githubAbiOrder=['arm64-v8a','armeabi-v7a','x86_64','x86','universal','APK sem arquitetura indicada','Outros arquivos']
function githubAssetArchitecture(name){
  const value=String(name||'').toLowerCase();if(!value.endsWith('.apk'))return 'Outros arquivos';
  for(const abi of githubAbiOrder.slice(0,5))if(new RegExp('(?:^|[._-])'+abi+'(?=[._-]|$)').test(value))return abi;
  return 'APK sem arquitetura indicada'
}
function githubFilterAssets(assets,abi){return abi==='all'?assets:assets.filter(a=>githubAssetArchitecture(a.name)===abi)}
function githubGroupedAssets(where,assets,makeRow){
  const groups=[...new Set(assets.map(a=>githubAssetArchitecture(a.name)))];const content=node('div','','github-asset-list');
  const draw=abi=>{content.replaceChildren();const filtered=githubFilterAssets(assets,abi);for(const key of githubAbiOrder){const items=filtered.filter(a=>githubAssetArchitecture(a.name)===key);if(!items.length)continue;content.append(node('h4',key,'github-asset-group'));for(const asset of items)content.append(makeRow(asset))}};
  if(groups.length>1){const select=node('select');select.setAttribute('aria-label','Filtrar arquivos por arquitetura');select.add(new Option('Todas as arquiteturas / arquivos','all'));for(const key of githubAbiOrder)if(groups.includes(key))select.add(new Option(key,key));select.addEventListener('change',()=>draw(select.value));const filter=node('label','Arquitetura','github-asset-filter');filter.append(select);where.append(filter)}
  where.append(content);draw('all')
}
function githubCopyUrl(url,origin){const parsed=new URL(url,origin);if(parsed.username||parsed.password||parsed.hash)return null;if(parsed.origin===origin&&parsed.pathname==='/api/github/download'&&[...parsed.searchParams.keys()].every(k=>['repo','kind','id','ref'].includes(k)))return parsed.href;if(parsed.origin==='https://github.com'&&!parsed.search&&parsed.pathname.includes('/releases/download/'))return parsed.href;return null}
async function githubCopyAsset(url,feedback){try{const value=githubCopyUrl(url,location.origin);if(!value)throw Error('Link não disponível para cópia.');await navigator.clipboard.writeText(value);feedback.textContent=value.startsWith(location.origin+'/')?'Link copiado · exige sessão no painel.':'Link copiado.'}catch(e){feedback.textContent='Não foi possível copiar. Abra o download ou use o menu do navegador.'}}
function githubAssetRow(asset,url,remove=null){const row=node('div','','github-asset-row'),name=node('div','','github-asset-name');name.append(node('strong',asset.name,'break-text'));if(Number.isFinite(asset.bytes))name.append(node('span',`${(asset.bytes/1048576).toFixed(2)} MB`,'small muted'));if(asset.expired)name.append(node('span','Expirado','small muted'));row.append(name);if(!asset.expired){row.append(githubIconLink(url,'Baixar '+asset.name));const feedback=node('span','','small muted github-copy-feedback');feedback.setAttribute('role','status');name.append(feedback);row.append(githubIconButton('Copiar link de '+asset.name,'copy',()=>void githubCopyAsset(url,feedback)))}if(remove)row.append(githubIconButton('Excluir '+asset.name,'trash',remove));return row}
const githubRunActive=status=>['queued','in_progress','waiting','requested','pending'].includes(status)
function githubRunState(run){const state=run.conclusion||run.status;return ({success:['Sucesso','good'],failure:['Falha','bad'],cancelled:['Cancelado',''],timed_out:['Tempo esgotado','bad'],action_required:['Ação necessária','bad'],in_progress:['Em andamento','running'],queued:['Na fila','running'],waiting:['Aguardando','running'],requested:['Solicitada','running'],pending:['Pendente','running'],completed:['Concluída',''],skipped:['Ignorada',''],neutral:['Neutra','']})[state]||[state||'Desconhecido','']}
function githubRepoMetaCard(title,value){const item=node('div','','github-fact');item.append(node('span',title,'small muted'),node('strong',value||'—'));return item}
function developmentRender(){
  const list=$('development-list');list.replaceChildren()
  const query=$('development-filter').value.trim().toLowerCase()
  const items=developmentItems.filter(p=>[p.name,p.repo,p.packageId].some(v=>(v||'').toLowerCase().includes(query)))
  if(!items.length){list.append(node('p',query?'Nenhum projeto encontrado.':'Nenhum projeto cadastrado.','small muted'));return}
  for(const p of items){
    const card=node('article','','panel development-card github-card')
    const head=node('div','','github-card-head')
    const title=node('div','','github-card-title')
    title.append(node('h3',p.name),node('p',p.repo,'small muted break-text'))
    const chips=node('div','','github-chip-row')
    chips.append(githubPill(developmentTypes[p.type]||'Projeto',''),githubPill(p.channel==='stable'?'Canal estável':'Pré-Releases',p.channel==='stable'?'good':''))
    if(p.packageId)chips.append(githubPill('Pacote Android',''))
    head.append(title,chips)
    card.append(head)
    if(p.packageId)card.append(node('p',p.packageId,'small muted break-text'))
    const facts=node('div','','github-fact-grid')
    facts.append(githubRepoMetaCard('Versão local',p.installed||'Não registrada'),githubRepoMetaCard('Catálogo',p.channel==='stable'?'Somente estáveis':'Inclui pré-Releases'))
    card.append(facts)
    const result=node('div','','hosting-stages github-inline-result');result.setAttribute('role','status')
    const actions=node('div','','github-card-actions')
    const releaseCheck=async(authenticated=false)=>{
      check.disabled=true;privateCheck.disabled=true;result.replaceChildren(node('p','Consultando GitHub…','small'))
      try{const r=await api(authenticated?`/api/vault/github/projects/${p.id}/release`:`/api/development/projects/${p.id}/release`,'GET',undefined,{timeoutMs:15000});result.replaceChildren()
        if(r.status!=='published'){result.append(node('p',r.message,'small'));return}
        const overview=node('div','','github-fact-grid');overview.append(githubRepoMetaCard('Release',r.tag+(r.prerelease?' · pré-Release':'')),githubRepoMetaCard('Publicada',new Date(r.publishedAt).toLocaleString('pt-BR')),githubRepoMetaCard('Comparação',({same:'Igual à registrada',different:'Tag diferente',unknown:'Sem versão local'})[r.comparison]));result.append(overview,developmentLink(r.url,'Abrir Release no GitHub'))
        const apks=r.assets.filter(a=>a.apk);if(p.type==='android')result.append(node('p',apks.length?`${apks.length} APK(s) listado(s)`:'Nenhum APK listado nesta Release.','small'))
        githubGroupedAssets(result,p.type==='android'?apks:r.assets,a=>githubAssetRow(a,a.url))
        result.append(node('p','Metadados declarados pelo GitHub; arquivos e assinaturas não verificados.','small muted'))
      }catch(e){result.replaceChildren(node('p',e.message,'small error'))}finally{check.disabled=false;privateCheck.disabled=false}
    }
    const check=githubActionButton('Release pública','package',()=>releaseCheck(false),true),privateCheck=githubActionButton('Release autenticada','lock',()=>releaseCheck(true),true)
    const workflowBox=node('div','','hosting-stages github-inline-result')
    const workflows=githubActionButton('Builds','activity',()=>loadGithubActions(p,workflowBox,workflows),true)
    const secondary=node('details','','github-secondary-actions'),secondaryRow=node('div','','github-card-actions');secondary.append(node('summary','Mais ações'),secondaryRow);actions.append(workflows,githubActionButton('Abrir GitHub','github',()=>openGithubRepo({...p,defaultBranch:''}),true));secondaryRow.append(check,privateCheck,githubIconButton('Editar projeto','gear',()=>{if(!developmentBusy)developmentFormState(p)}),githubActionButton('Remover','close',async()=>{if(developmentBusy)return;if(!await confirmAction(`Remover ${p.name} apenas do catálogo? O GitHub não será alterado.`,'Remover'))return;try{developmentBusy=true;await api(`/api/development/projects/${p.id}`,'DELETE');if(developmentEdit===p.id){if(developmentDialog.open)developmentDialog.close();developmentEdit=null}await developmentLoad();developmentFeedback('Projeto removido do catálogo.')}catch(e){developmentFeedback(e.message)}finally{developmentBusy=false}},true))
    card.append(actions,secondary,result,workflowBox);list.append(card)
  }
}
async function developmentLoad(){const gen=++developmentGeneration;try{const items=await api('/api/development/projects');if(gen!==developmentGeneration)return;developmentItems=items;developmentRender();if(githubRepositories.length)renderGithubRepos();developmentFeedback(`${items.length} projeto(s) cadastrado(s).`)}catch(e){if(gen===developmentGeneration)developmentFeedback(e.message)}}
$('development-new').addEventListener('click',()=>{if(!developmentBusy)developmentFormState()})
$('development-refresh').addEventListener('click',()=>{if(!developmentBusy)developmentLoad()})
$('development-filter').addEventListener('input',developmentRender)
$('development-cancel').addEventListener('click',()=>{if(!developmentBusy){developmentEdit=null;if(developmentDialog.open)developmentDialog.close()}})
developmentForm.elements.namedItem('type').addEventListener('change',developmentPackageState)
developmentForm.addEventListener('submit',async e=>{e.preventDefault();if(developmentBusy)return;developmentBusy=true;$('development-save').disabled=true;const id=developmentEdit;try{const payload=Object.fromEntries(developmentFields.map(key=>[key,developmentForm.elements.namedItem(key).value]));await api(`/api/development/projects${id?'/'+id:''}`,id?'PUT':'POST',payload);if(developmentDialog.open)developmentDialog.close();developmentEdit=null;await developmentLoad();developmentFeedback('Projeto salvo.')}catch(e){developmentFeedback(e.message)}finally{developmentBusy=false;$('development-save').disabled=false}})

// Cofre inicial: somente administração autenticada; nenhuma chave retornada ao navegador.
const vaultDialog=$('vault-dialog'), vaultConfig=$('vault-config'), vaultCredential=$('vault-credential');let vaultBusy=false
let providerItem=null,providerEditing=false;
let selectedVaultProvider='mongo',vaultRefreshing=false,vaultGeneration=0,vaultEditing=false,vaultSaved=false,vaultInfo=null
function vaultButtons(){for(const id of ['vault-save-connection','vault-refresh','vault-refresh-provider','vault-test-saved','vault-edit','vault-disconnect','vault-edit-cancel','vault-provider-edit','vault-provider-cancel','vault-provider-disconnect'])$(id).disabled=vaultBusy||vaultRefreshing}
function vaultConnectionStatus(message,failed=false){const el=$('vault-connection-status');el.textContent=message;el.classList.toggle('bad',failed)}
function vaultSecretVisibility(name,visible=false){const field=vaultConfig.elements.namedItem(name),button=$('vault-'+name+'-toggle');field.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',(visible?'Ocultar ':'Mostrar ')+(name==='uri'?'URI':'senha'));button.querySelector('use').setAttribute('href',visible?'#i-eye-off':'#i-eye')}
for(const name of ['password','uri'])$('vault-'+name+'-toggle').addEventListener('click',()=>vaultSecretVisibility(name,vaultConfig.elements.namedItem(name).type==='password'))
vaultConfig.addEventListener('invalid',()=>vaultConnectionStatus('Preencha os campos obrigatórios da conexão.',true),true)
const providerNames={mongo:'MongoDB Atlas',github:'GitHub',gemini:'Gemini',openai:'OpenAI',groq:'Groq',anthropic:'Anthropic',cloudflare:'Cloudflare',spaceship:'Spaceship',vercel:'Vercel',openrouter:'OpenRouter',deepseek:'DeepSeek',mistral:'Mistral AI',huggingface:'Hugging Face',cloudinary:'Cloudinary',supabase:'Supabase',telegram:'Telegram Bot',resend:'Resend',googledrive:'Google Drive',firebase:'Firebase',aws:'AWS'}
function vaultModeState(){
  const atlas=$('vault-mode').value==='atlas';$('vault-atlas-fields').hidden=!atlas;$('vault-uri-fields').hidden=atlas
  for(const name of ['cluster','username','password'])vaultConfig.elements.namedItem(name).disabled=!atlas
  vaultConfig.elements.namedItem('uri').disabled=atlas
  vaultSecretVisibility('password');vaultSecretVisibility('uri')
}
const vaultImportDialog=$('vault-import-dialog');let vaultImportGeneration=0
function vaultReset(){providerItem=null;providerEditing=false;$('vault-provider-history-details').open=false;$('vault-provider-danger').open=false;$('vault-provider-overview').hidden=true;vaultEditing=false;vaultSaved=false;vaultInfo=null;$('vault-overview').hidden=true;vaultConfig.hidden=true;if(vaultImportDialog.open&&typeof vaultImportDialog.close==='function')vaultImportDialog.close();$('vault-password-feedback').textContent='';vaultConfig.reset();vaultModeState();vaultCredential.reset();$('vault-import-text').value='';$('vault-import-file').value='';$('vault-import-feedback').textContent='';vaultConnectionStatus('')}
const vaultImportFeedback=message=>{$('vault-import-feedback').textContent=message}
function vaultImportClear(){vaultImportGeneration++;$('vault-import-text').value='';$('vault-import-file').value='';vaultImportFeedback('')}
$('vault-import-open').addEventListener('click',()=>{if(!vaultDialog.open||vaultBusy||vaultImportDialog.open)return;vaultImportClear();vaultImportDialog.showModal()})
vaultImportDialog.addEventListener('close',vaultImportClear)
async function vaultImport(text){
  const generation=vaultImportGeneration
  try{const {importAtlasText}=await import('/atlas-import.js');const fields=importAtlasText(text);if(!vaultDialog.open||!vaultImportDialog.open||generation!==vaultImportGeneration)return;$('vault-mode').value='atlas';vaultModeState();vaultConfig.elements.namedItem('uri').value='';for(const name of ['cluster','username','password'])vaultConfig.elements.namedItem(name).value=fields[name];vaultImportDialog.close();vaultImportClear();vaultConnectionStatus(fields.password?'Configuração preenchida. Confira os campos e toque em Testar e salvar.':'Modelo preenchido. Complete usuário e senha antes de testar.')}
  catch(e){if(vaultImportDialog.open&&generation===vaultImportGeneration)vaultImportFeedback(e.message||'Não foi possível importar a conexão.')}
}
$('vault-import-apply').addEventListener('click',()=>vaultImport($('vault-import-text').value))
$('vault-import-paste').addEventListener('click',async()=>{const generation=vaultImportGeneration;try{const text=await navigator.clipboard.readText();if(vaultImportDialog.open&&generation===vaultImportGeneration){if(text.length>65536){vaultImportFeedback('Texto muito grande. Limite: 64 KiB.');return}$('vault-import-text').value=text;vaultImportFeedback('Confira o texto e toque em Preencher.')}}catch{if(vaultImportDialog.open&&generation===vaultImportGeneration){$('vault-import-text').focus();vaultImportFeedback('Use a opção Colar do teclado e toque em Preencher.')}}})
$('vault-import-file-button').addEventListener('click',()=>$('vault-import-file').click())
$('vault-import-file').addEventListener('change',async e=>{const file=e.target.files[0],generation=vaultImportGeneration;e.target.value='';if(!file)return;if(file.size>65536){vaultImportFeedback('Arquivo muito grande. Limite: 64 KiB.');return}try{const text=await file.text();if(vaultImportDialog.open&&generation===vaultImportGeneration){$('vault-import-text').value=text;vaultImportFeedback('Arquivo carregado. Toque em Preencher.')}}catch{if(vaultImportDialog.open&&generation===vaultImportGeneration)vaultImportFeedback('Não foi possível ler o arquivo.')}})
const vaultPasswordFeedback=message=>{$('vault-password-feedback').textContent=message}
$('vault-password-paste').addEventListener('click',async()=>{const field=vaultConfig.elements.namedItem('password');try{const text=await navigator.clipboard.readText();if(!vaultDialog.open||field.disabled)return;if(text.length>1024||/[\x00-\x1f\x7f]/.test(text)){vaultPasswordFeedback('Senha inválida na área de transferência.');return}field.value=text;vaultPasswordFeedback('Senha colada.')}catch{field.focus();vaultPasswordFeedback('Use o botão Colar do teclado.')}})
$('vault-password-copy').addEventListener('click',async()=>{const field=vaultConfig.elements.namedItem('password');if(!field.value){vaultPasswordFeedback('Nenhuma senha preenchida para copiar.');return}try{await navigator.clipboard.writeText(field.value);vaultPasswordFeedback('Senha copiada. Limpe a área de transferência após usar.')}catch{field.focus();field.select();vaultPasswordFeedback('Cópia automática indisponível. Use o menu do teclado.')}})
$('vault-mode').addEventListener('change',()=>{vaultConfig.elements.namedItem('password').value='';vaultConfig.elements.namedItem('uri').value='';vaultModeState()})

function vaultShowMode(){
  $('vault-overview').hidden=!vaultSaved||vaultEditing;vaultConfig.hidden=vaultSaved&&!vaultEditing;$('vault-edit-cancel').hidden=!vaultSaved;
}
function vaultRenderOverview(info,result=null){
  const last=result||info.history?.[0];const set=(id,value)=>{$(id).textContent=value??'—'};
  set('vault-info-cluster',info.cluster);set('vault-info-database',info.database);set('vault-info-user',info.username||'—');set('vault-info-driver',info.driver?(info.driverVersion||'Disponível'):'Indisponível');
  set('vault-info-checked',last?.time?new Date(last.time).toLocaleString('pt-BR'):'—');set('vault-info-permissions',last?.permission==='read-ok'?'Autorizada':last?.permission==='read-failed'?'Recusada':'Não verificada');
  const fmt=n=>Number.isFinite(n)?n.toLocaleString('pt-BR'):'—';set('vault-metric-latency',Number.isFinite(last?.latencyMs)?fmt(last.latencyMs)+' ms':'—');set('vault-metric-collections',fmt(last?.stats?.collections));set('vault-metric-documents',fmt(last?.stats?.documents));set('vault-metric-storage',Number.isFinite(last?.stats?.storageBytes)?(last.stats.storageBytes/1048576).toLocaleString('pt-BR',{maximumFractionDigits:2})+' MiB':'—');
  const state=$('vault-overview-state');state.textContent=last?(last.connected?'Conectado · ':'Falha · ')+last.message:'Aguardando verificação';state.classList.toggle('bad',last?.connected===false||last?.permission==='read-failed');
  const history=$('vault-check-history');history.replaceChildren();for(const item of (result?.history||info.history||[]))appendLine(history,new Date(item.time).toLocaleString('pt-BR'),(item.connected?'Conectado':'Falha')+' · '+item.message);if(!(result?.history||info.history||[]).length)history.textContent='Nenhuma verificação registrada.';
}
function renderProvider(item){
  providerItem=item||null;const list=$('vault-list'),history=$('vault-provider-history');list.replaceChildren();history.replaceChildren();
  $('vault-provider-overview').hidden=!item||providerEditing;vaultCredential.hidden=!!item&&!providerEditing;$('vault-provider-cancel').hidden=!item;$('vault-refresh-provider').hidden=!item;$('vault-provider-disconnect').hidden=!item||!!item.legacy;$('vault-provider-danger').hidden=!item||!!item.legacy;
  $('vault-provider-form-title').textContent=item?'Alterar credencial':'Configurar credencial';
  if(!item)return;
  const check=item.lastCheck,ok=check?.connected===true,failed=check?.connected===false;
  const state=node('div','','provider-state '+(ok?'provider-ok':failed?'provider-failed':'provider-unknown'));
  state.append(iconGraphic(ok?'check':failed?'alert':'key'));
  const message=node('div','','provider-state-text');message.append(node('strong',ok?'Autenticação aceita':failed?'Falha no último teste':'Credencial cadastrada'),node('span',ok?'Teste de autenticação concluído':failed?'Revise a conexão ou altere a credencial':'Ainda não verificada','small muted'));state.append(message);list.append(state);
  const facts=node('div','','provider-facts');
  for(const [label,value] of [['Latência',Number.isFinite(check?.latencyMs)?check.latencyMs+' ms':'Não medida'],['Última verificação',check?.checkedAt?new Date(check.checkedAt).toLocaleString('pt-BR'):'Não realizada'],['Alterada em',item.updatedAt?new Date(item.updatedAt).toLocaleString('pt-BR'):'Não informada']]){const fact=node('div','','provider-fact');fact.append(node('span',label,'small muted'),node('strong',value));facts.append(fact)}
  list.append(facts);if(check?.message)list.append(node('p',check.message,'small '+(failed?'bad':'muted')));if(item.legacy)list.append(node('p','DNS legado · migre para o cofre para histórico persistente','small muted'));
  const rows=item.history||[];$('vault-history-count').textContent=String(rows.length);
  for(const row of rows){const entry=node('div','','provider-history-row');const glyph=node('span','',row.connected?'good':'bad');glyph.append(iconGraphic(row.connected?'check':'alert'));const body=node('div','','provider-history-text');body.append(node('strong',row.connected?'Autenticação aceita':'Falha'),node('span',new Date(row.checkedAt).toLocaleString('pt-BR'),'small muted'));if(row.message)body.append(node('span',row.message,'small muted'));entry.append(glyph,body,node('span',Number.isFinite(row.latencyMs)?row.latencyMs+' ms':'—','small muted'));history.append(entry)}
  if(!rows.length)history.append(node('p','Nenhuma verificação registrada.','small muted'));
}
$('vault-provider-edit').addEventListener('click',()=>{if(vaultBusy||vaultRefreshing)return;providerEditing=true;$('vault-feedback').textContent='';renderProvider(providerItem)});
$('vault-provider-cancel').addEventListener('click',()=>{if(vaultBusy||vaultRefreshing)return;providerEditing=false;$('vault-feedback').textContent='';for(const name of ['secret','apiKey','apiSecret','cloudName'])vaultCredential.elements.namedItem(name).value='';renderProvider(providerItem)});
$('vault-provider-disconnect').addEventListener('click',async()=>{if(vaultBusy||vaultRefreshing||!providerItem||providerItem.legacy)return;vaultBusy=true;vaultButtons();try{if(!await confirmAction('Remover a credencial do cofre? O token não será revogado no provedor. Os módulos que usam esta chave deixarão de funcionar.','Desconectar'))return;await api('/api/vault/provider/disconnect','POST',{provider:selectedVaultProvider,confirm:'DESCONECTAR'});providerEditing=false;$('vault-feedback').textContent='Credencial removida do cofre.';await vaultRefresh()}catch(e){$('vault-feedback').textContent=e.message}finally{vaultBusy=false;vaultButtons()}});
async function vaultRefresh(){
  if(vaultRefreshing)return;
  const generation=++vaultGeneration,active=()=>generation===vaultGeneration&&vaultDialog.open;
  vaultRefreshing=true;vaultButtons();const status=$('vault-status'),list=$('vault-list');status.textContent='Verificando configuração…';
  if(selectedVaultProvider==='mongo')vaultConnectionStatus('Verificando conexão salva…');
  list.replaceChildren();$('vault-provider-overview').hidden=true;vaultCredential.hidden=true;$('vault-credentials-hint').hidden=false;
  try{
    if(selectedVaultProvider==='mongo'){
      const info=await api('/api/vault/overview','GET',undefined,{timeoutMs:10000});if(!active())return;if(typeof info.configured!=='boolean'||typeof info.driver!=='boolean')throw Error('Resposta de status inválida.');
      vaultSaved=info.configured;vaultInfo=info;vaultShowMode();$('vault-driver-state').textContent=info.driver?'Driver disponível':'Driver indisponível; revise a instalação do painel.';
      if(!info.configured){status.textContent='MongoDB não configurado';vaultConnectionStatus(info.driver?'Preencha os campos e toque em Testar e salvar.':'Driver MongoDB indisponível. Revise a instalação do AL Sistemas.',!info.driver);return}
      vaultRenderOverview(info);status.textContent='Verificando conexão salva…';const result=await api('/api/vault/check','POST',{}, {timeoutMs:25000});if(!active())return;vaultInfo={...info,history:result.history};vaultRenderOverview(vaultInfo,result);status.textContent=result.connected?'MongoDB conectado':'MongoDB não pôde ser conectado';vaultConnectionStatus(result.message,!result.connected||result.permission==='read-failed');return;
    }
    const state=await api('/api/vault/status','GET',undefined,{timeoutMs:10000});if(!active())return;
    if(state.configured&&state.driver){const items=await api('/api/vault/providers','GET',undefined,{timeoutMs:15000});if(!active())return;status.textContent='Cofre acessível';$('vault-credentials-hint').hidden=true;renderProvider(items.find(i=>i.provider===selectedVaultProvider&&i.configured))}
    else status.textContent=state.driver?'Configure o MongoDB primeiro.':'Driver MongoDB indisponível; revise a instalação do painel.';
  }catch(e){if(active()){status.textContent=e.message;if(selectedVaultProvider==='mongo'){if(!vaultSaved)vaultShowMode();vaultConnectionStatus('Não foi possível verificar a conexão salva: '+e.message,true);if(vaultSaved)$('vault-overview-state').textContent='Verificação indisponível: '+e.message}}}
  finally{if(generation===vaultGeneration){vaultRefreshing=false;vaultButtons()}}
}
$('vault-edit').addEventListener('click',()=>{if(vaultBusy||vaultRefreshing||!vaultSaved)return;vaultEditing=true;vaultConfig.reset();vaultModeState();if(vaultInfo){vaultConfig.elements.namedItem('cluster').value=vaultInfo.cluster||'';vaultConfig.elements.namedItem('username').value=vaultInfo.username||'';if(vaultInfo.cluster&&!vaultInfo.cluster.endsWith('.mongodb.net')){$('vault-mode').value='uri';vaultModeState()}}vaultConnectionStatus('Informe a senha novamente. A conexão atual permanece se o novo teste falhar.');vaultShowMode()});
$('vault-edit-cancel').addEventListener('click',()=>{if(vaultBusy||vaultRefreshing)return;vaultEditing=false;vaultConfig.reset();vaultModeState();vaultShowMode()});
$('vault-test-saved').addEventListener('click',()=>{if(!vaultBusy)void vaultRefresh()});
$('vault-open-mongo').addEventListener('click',()=>{vaultDialog.close();navigateApp('mongo')});
$('vault-disconnect').addEventListener('click',async()=>{if(vaultBusy||vaultRefreshing)return;vaultBusy=true;vaultButtons();try{if(!await confirmAction('Desconectar o Atlas? GitHub e demais integrações ficarão indisponíveis até reconectar. Os dados no Atlas e a chave mestra não serão apagados.','Desconectar')||!vaultDialog.open)return;await api('/api/vault/disconnect','POST',{confirm:'DESCONECTAR'});if(!vaultDialog.open)return;vaultReset();$('vault-feedback').textContent='Conexão removida. Dados no Atlas preservados.';await vaultRefresh()}catch(e){if(vaultDialog.open)$('vault-feedback').textContent=e.message}finally{vaultBusy=false;vaultButtons()}});
let githubPage=1,githubBusy=false,githubRepositories=[],githubRepo=null
const githubFavorites=new Set();let githubFavoritesOnly=false,githubActivity=[],githubFavoritesReady=false,githubFavoriteBusy=false,githubFavoriteGeneration=0;
function githubFavoriteKey(repo){return String(repo||'').toLowerCase()}
function githubFilterFavorites(items,favorites,only){return items.filter(r=>!only||favorites.has(githubFavoriteKey(r.repo))).sort((a,b)=>Number(favorites.has(githubFavoriteKey(b.repo)))-Number(favorites.has(githubFavoriteKey(a.repo))))}
function githubAddActivity(items,event){const key=githubFavoriteKey(event.repo)+':'+event.id;if(items.some(item=>item.key===key))return items;return [{...event,key,read:false},...items].slice(0,50)}
function githubApplyFavorites(items){githubFavorites.clear();for(const repo of items)githubFavorites.add(repo)}
async function githubLoadFavorites(){
  if(!csrf||githubFavoritesReady||githubFavoriteBusy)return;
  const session=csrf,gen=++githubFavoriteGeneration;githubFavoriteBusy=true;
  try{const r=await api('/api/development/github-favorites','GET',undefined,{timeoutMs:10000});if(csrf!==session||gen!==githubFavoriteGeneration)return;githubApplyFavorites(r.favorites);githubFavoritesReady=true}
  catch(e){if(csrf===session&&gen===githubFavoriteGeneration)notice('Favoritos indisponíveis: '+e.message,true)}
  finally{if(gen===githubFavoriteGeneration){githubFavoriteBusy=false;if(currentAppRoute==='github')renderGithubRepos()}}
}
async function githubToggleFavorite(repo){
  if(!csrf||githubFavoriteBusy)return;
  const initialSession=csrf;if(!githubFavoritesReady){await githubLoadFavorites();if(!githubFavoritesReady||csrf!==initialSession)return}
  const session=csrf,gen=++githubFavoriteGeneration,key=githubFavoriteKey(repo);githubFavoriteBusy=true;renderGithubRepos();
  try{const r=await api('/api/development/github-favorites','PUT',{repo:key,favorite:!githubFavorites.has(key)},{timeoutMs:10000});if(csrf===session&&gen===githubFavoriteGeneration)githubApplyFavorites(r.favorites)}
  catch(e){if(csrf===session&&gen===githubFavoriteGeneration){githubFavoritesReady=false;notice('Não foi possível confirmar o favorito: '+e.message,true)}}
  finally{if(gen===githubFavoriteGeneration){githubFavoriteBusy=false;if(currentAppRoute==='github')renderGithubRepos()}}
}
function githubFavoriteButton(repo){const key=githubFavoriteKey(repo);const b=githubIconButton('Favoritar '+repo,'star',()=>void githubToggleFavorite(repo));const active=githubFavorites.has(key);b.disabled=githubFavoriteBusy;b.setAttribute('aria-pressed',String(active));b.setAttribute('aria-label',(active?'Remover dos favoritos: ':'Favoritar ')+repo);b.title=b.getAttribute('aria-label');return b}
function githubRenderActivity(){const count=githubActivity.filter(a=>!a.read).length,badge=$('github-activity-count');badge.hidden=!count;badge.textContent=String(count);$('github-activity-open').setAttribute('aria-label',`Atividades do GitHub · ${count} não lidas`);const out=$('github-activity-list');out.replaceChildren();for(const a of githubActivity){const row=node('article','','github-activity-row');const main=node('div','','github-asset-name');main.append(node('strong',a.repo,'break-text'),node('span',a.name+' · #'+a.id,'small muted break-text'),node('span',new Date(a.time).toLocaleString('pt-BR'),'small muted'));row.append(main,githubPill(a.state,a.tone));out.append(row)}if(!githubActivity.length)out.append(node('p','Nenhuma conclusão observada nesta sessão.','small muted'));$('github-activity-clear').disabled=!githubActivity.length}
function githubRecordFinished(repo,run){if(!csrf)return;const [state,tone]=githubRunState(run);githubActivity=githubAddActivity(githubActivity,{repo,id:run.id,name:run.name||'Build',state,tone,time:Date.now()});githubRenderActivity()}
function githubResetSession(){githubFavoriteGeneration++;githubFavoriteBusy=false;githubFavoritesReady=false;githubFavorites.clear();githubFavoritesOnly=false;githubActivity=[];$('github-favorites-filter').setAttribute('aria-pressed','false');if($('github-activity-dialog').open)$('github-activity-dialog').close();githubRenderActivity()}
$('github-favorites-filter').addEventListener('click',()=>{if(!csrf)return;githubFavoritesOnly=!githubFavoritesOnly;$('github-favorites-filter').setAttribute('aria-pressed',String(githubFavoritesOnly));renderGithubRepos()})
$('github-activity-open').addEventListener('click',()=>{if(!csrf)return;githubActivity=githubActivity.map(a=>({...a,read:true}));githubRenderActivity();$('github-activity-dialog').showModal()})
$('github-activity-clear').addEventListener('click',()=>{githubActivity=[];githubRenderActivity()})
function githubBase(project){return project.id?`/api/vault/github/projects/${project.id}`:`/api/vault/github/repositories/${project.repo.split('/').map(encodeURIComponent).join('/')}`}
function setButtonContent(id,icon,label,title=label){const button=$(id);if(!button)return;button.replaceChildren(iconGraphic(icon),document.createTextNode(' '+label));button.title=title;button.setAttribute('aria-label',title)}
function githubRepoStatusBadges(repo,exists){
  const wrap=node('div','','github-chip-row')
  wrap.append(githubPill(repo.private?'Privado':'Público',repo.private?'':'good'))
  if(repo.archived)wrap.append(githubPill('Arquivado',''))
  if(repo.defaultBranch)wrap.append(githubPill('Branch '+repo.defaultBranch,''))
  wrap.append(githubPill(exists?'No catálogo':'Não cadastrado',exists?'good':''))
  return wrap
}
function renderGithubRepos(){
  const list=$('github-repositories');list.replaceChildren()
  const q=$('github-repo-filter').value.trim().toLowerCase()
  const matches=githubFilterFavorites(githubRepositories.filter(r=>r.repo.toLowerCase().includes(q)),githubFavorites,githubFavoritesOnly)
  for(const r of matches){
    const exists=developmentItems.some(p=>p.repo.toLowerCase()===r.repo.toLowerCase())
    const row=node('article','','panel github-card github-repo-row')
    const head=node('div','','github-card-head')
    const title=node('div','','github-card-title')
    title.append(node('strong',r.repo.split('/').at(-1),'break-text'),node('p',r.repo.split('/')[0],'small muted break-text'))
    head.append(title,node('span',r.private?'Privado':'Público','small muted'))
    const actions=node('div','','github-card-actions')
    const open=githubIconButton('Abrir '+r.repo,'chevron',()=>openGithubRepo(r))
    const register=githubIconButton(exists?'Já cadastrado':'Cadastrar '+r.repo,exists?'check':'plus',()=>{developmentFormState();developmentForm.elements.namedItem('name').value=r.repo.split('/')[1].slice(0,80);developmentForm.elements.namedItem('repo').value=r.repo})
    register.disabled=exists
    actions.append(githubFavoriteButton(r.repo),open,register)
    row.append(head,actions)
    list.append(row)
  }
  if(!matches.length)list.append(node('p',githubFavoritesOnly?'Nenhum favorito nesta página para o filtro.':'Nenhum repositório nesta página para o filtro.','small'));$('github-page-note').textContent=`Página ${githubPage} · ${matches.length} de ${githubRepositories.length} nesta página`
}
async function githubList(page=1){if(githubBusy)return;githubBusy=true;const session=csrf,section=$('github-results'),list=$('github-repositories');section.hidden=false;$('github-page-note').textContent='';list.replaceChildren(node('p','Consultando GitHub…','small'));$('github-prev').disabled=true;$('github-next').disabled=true
  try{const result=await api('/api/vault/github/repos?page='+page,'GET',undefined,{timeoutMs:20000});if(csrf!==session||currentAppRoute!=='github')return;githubPage=result.page;githubRepositories=result.repositories;renderGithubRepos();$('github-next').disabled=!result.hasNext;$('github-prev').disabled=githubPage<=1}catch(e){if(csrf===session&&currentAppRoute==='github'){githubRepositories=[];list.replaceChildren(node('p',e.message,'small error'))}}finally{githubBusy=false}}
$('github-repo-filter').addEventListener('input',renderGithubRepos)
let githubWatchStop=null
function stopGithubWatch(){if(githubWatchStop)githubWatchStop();githubWatchStop=null}
function setGithubRepoSection(active=''){
  stopGithubWatch();
  for(const id of ['github-repo-overview','github-repo-actions','github-repo-release','github-repo-source','github-repo-manage']){const b=$(id);b.classList.toggle('github-section-active',id===active);b.setAttribute('aria-pressed',String(id===active))}
  const area=node('div','','hosting-stages github-view');$('github-repo-result').replaceChildren(area);return area
}
function githubOverviewDate(value){return value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('pt-BR'):'Não informada'}
function githubOverviewProject(repo,items){return items.find(p=>p.repo.toLowerCase()===repo.repo.toLowerCase())||null}
function renderGithubRepoHome(repo){
  const area=setGithubRepoSection('github-repo-overview'),session=csrf;
  const active=()=>!!session&&csrf===session&&area.isConnected&&githubRepo===repo&&$('github-repo-dialog').open;
  const facts=node('div','','github-fact-grid'),status=node('p','','small muted');status.setAttribute('role','status');
  const catalog=githubOverviewProject(repo,developmentItems);
  facts.append(githubRepoMetaCard('Visibilidade',repo.private===undefined?'Não informada':repo.private?'Privado':'Público'),githubRepoMetaCard('Branch padrão',repo.defaultBranch||'—'),githubRepoMetaCard('Estado',repo.archived===undefined?'Não informado':repo.archived?'Arquivado':'Ativo'));
  const meta=node('div','','hosting-stages'),head=node('div','','github-section-heading');
  const refresh=githubIconButton('Consultar informações','updates',()=>void loadInfo(1));head.append(node('h3','Visão geral'),refresh);area.append(head,facts,status,meta);
  area.append(managerButton('Explorar arquivos e README','folder',()=>void showGithubExplorer(repo)));
  const comparison=node('section','','panel github-overview-block'),compareResult=node('div','','hosting-stages');compareResult.setAttribute('role','status');
  const compare=managerButton('Consultar release','package',async()=>{if(!active()||compare.disabled)return;compare.disabled=true;compareResult.textContent='Consultando…';try{const r=await api(githubBase(catalog||repo)+'/release','GET',undefined,{timeoutMs:20000});if(!active())return;compareResult.replaceChildren();if(r.status!=='published'){compareResult.append(node('p',r.message,'small'));return}const grid=node('div','','github-fact-grid');grid.append(githubRepoMetaCard('Tag publicada',r.tag),githubRepoMetaCard('Publicação',githubOverviewDate(r.publishedAt)));compareResult.append(grid,node('p',catalog?.installed?({same:'Tag igual à versão registrada.',different:'Tag diferente da versão registrada.',unknown:'Comparação indisponível.'}[r.comparison]||'Comparação indisponível.'):'Sem versão local registrada.','small muted'),node('p',r.prerelease?'Pré-Release':'Release publicada','small'),githubIconLink(r.url,'Abrir release no GitHub','external'))}catch(e){if(active())compareResult.textContent=e.message}finally{compare.disabled=false}});
  comparison.append(node('h3','Versões'),githubRepoMetaCard('Versão local registrada',catalog?.installed||'Não registrada'),node('p',catalog?.channel==='stable'?'Canal estável':catalog?'Inclui pré-Releases':'Sem projeto no catálogo · inclui pré-Releases','small muted'),compare,compareResult);area.append(comparison);
  const history=node('section','','panel github-overview-block'),branch=node('select'),branchSearch=node('input'),rows=node('div','','hosting-stages'),branchNote=node('p','','small muted');branch.setAttribute('aria-label','Branch dos commits');branchSearch.type='search';branchSearch.placeholder='Pesquisar branch carregada';branchSearch.setAttribute('aria-label','Pesquisar branch carregada');branchSearch.maxLength=150;
  let loaded=[],branchPage=0,moreBranches=false,infoBusy=false,commitGen=0;
  const more=managerButton('Mais branches','plus',()=>void loadInfo(branchPage+1));more.hidden=true;
  const next=managerButton('Próxima página','chevron',()=>void loadCommits(commitPage+1)),prev=managerButton('Página anterior','list',()=>void loadCommits(commitPage-1));let commitPage=1;next.disabled=true;prev.disabled=true;
  const load=managerButton('Consultar commits','activity',()=>void loadCommits(1));load.disabled=true;
  const nav=node('div','','github-card-actions');nav.append(prev,next);history.append(node('h3','Histórico de commits'),branchSearch,branch,more,branchNote,load,rows,nav);area.append(history);
  function renderBranches(preferred=branch.value){const q=branchSearch.value.trim().toLowerCase();branch.replaceChildren();for(const b of loaded.filter(b=>b.name.toLowerCase().includes(q))){const o=node('option',b.name+(b.protected?' · protegida':''));o.value=b.name;branch.append(o)}if([...branch.options].some(o=>o.value===preferred))branch.value=preferred;load.disabled=!branch.value;branchNote.textContent=loaded.length+' branch(es) carregada(s)';more.hidden=!moreBranches}
  function clearCommits(){commitGen++;rows.replaceChildren();prev.disabled=true;next.disabled=true;load.disabled=!branch.value}
  branch.addEventListener('change',clearCommits);branchSearch.addEventListener('input',()=>{renderBranches();clearCommits()});
  async function loadInfo(page){if(!active()||infoBusy)return;infoBusy=true;refresh.disabled=true;more.disabled=true;status.textContent='Consultando GitHub…';try{const data=await api(githubManagerUrl(repo,'info',{page}),'GET',undefined,{timeoutMs:25000});if(!active())return;facts.replaceChildren(githubRepoMetaCard('Visibilidade',data.private?'Privado':'Público'),githubRepoMetaCard('Branch padrão',data.defaultBranch||'—'),githubRepoMetaCard('Estado',data.archived?'Arquivado':'Ativo'),githubRepoMetaCard('Linguagem',data.language||'Não informada'),githubRepoMetaCard('Atualizado',githubOverviewDate(data.updatedAt)),githubRepoMetaCard('Último push',githubOverviewDate(data.pushedAt)));meta.replaceChildren();if(data.description)meta.append(node('p',data.description,'small break-text'));loaded=page===1?data.branches:[...new Map([...loaded,...data.branches].map(b=>[b.name,b])).values()];branchPage=page;moreBranches=data.hasNext&&page<100;renderBranches(page===1?data.defaultBranch:branch.value);clearCommits();status.textContent='Informações consultadas.'}catch(e){if(active())status.textContent=e.message}finally{infoBusy=false;refresh.disabled=false;more.disabled=false}}
  async function loadCommits(page){const selected=branch.value;if(!active()||!selected||page<1||page>100)return;const gen=++commitGen;load.disabled=true;prev.disabled=true;next.disabled=true;rows.textContent='Consultando commits…';try{const r=await api(githubManagerUrl(repo,'commits',{branch:selected,page}),'GET',undefined,{timeoutMs:25000});if(!active()||gen!==commitGen||branch.value!==selected)return;commitPage=page;rows.replaceChildren(node('p','Página '+page+' · até 20 commits','small muted'));for(const c of r.items){const card=node('article','','github-commit-row'),content=node('div','','github-asset-name');content.append(node('strong',c.message||'Sem mensagem','break-text'),node('span',[c.sha.slice(0,8),c.author,githubOverviewDate(c.date)].filter(Boolean).join(' · '),'small muted break-text'));card.append(content,githubIconLink('https://github.com/'+repo.repo+'/commit/'+c.sha,'Abrir commit '+c.sha.slice(0,8),'external'));rows.append(card)}if(!r.items.length)rows.append(node('p','Nenhum commit nesta página.','small muted'));prev.disabled=page<=1;next.disabled=!r.hasNext||page>=100}catch(e){if(active()&&gen===commitGen){rows.textContent=e.message;prev.disabled=page<=1}}finally{if(active()&&gen===commitGen)load.disabled=!branch.value}}
  status.textContent='Toque em atualizar para consultar os dados do GitHub.';
}
function openGithubRepo(r){githubRepo=r;$('github-repo-title').textContent=r.repo;$('github-repo-link').href='https://github.com/'+r.repo;renderGithubRepoHome(r);$('github-repo-dialog').showModal()}
$('github-repo-overview').addEventListener('click',()=>{if(githubRepo)renderGithubRepoHome(githubRepo)})
$('github-repo-dialog').addEventListener('close',()=>{stopGithubWatch();githubRepo=null;$('github-repo-result').replaceChildren()})
$('github-repo-actions').addEventListener('click',()=>{if(githubRepo){const box=setGithubRepoSection('github-repo-actions');void loadGithubActions(githubRepo,box,$('github-repo-actions'))}})
$('github-repo-release').addEventListener('click',async()=>{if(!githubRepo)return;const r=githubRepo,b=$('github-repo-release'),box=setGithubRepoSection('github-repo-release');b.disabled=true;box.textContent='Consultando Releases…';try{const release=await api(githubBase(r)+'/release','GET',undefined,{timeoutMs:20000});if(!box.isConnected||githubRepo!==r||!$('github-repo-dialog').open)return;box.replaceChildren();if(release.status!=='published'){box.append(node('p',release.message,'small'));return}const head=node('div','','github-section-heading');head.append(node('h3',release.tag,'break-text'),githubIconLink(release.url,'Abrir Release no GitHub','external'));box.append(head,node('p',`${release.assets.length} arquivo(s) · ${release.prerelease?'Pré-Release':'Publicada'}`,'small muted'));githubGroupedAssets(box,release.assets,a=>githubAssetRow(a,a.url));if(!release.assets.length)box.append(node('p','Nenhum arquivo publicado.','small'))}catch(e){if(box.isConnected)box.textContent=e.message}finally{b.disabled=false}})
$('github-list').addEventListener('click',()=>githubList(1))
$('github-prev').addEventListener('click',()=>githubList(githubPage-1))
$('github-next').addEventListener('click',()=>githubList(githubPage+1))
$('github-search-toggle').addEventListener('click',()=>{const area=$('github-search-area'),button=$('github-search-toggle');area.hidden=!area.hidden;button.setAttribute('aria-expanded',String(!area.hidden));if(!area.hidden)$('development-filter').focus();else{$('development-filter').value='';$('github-repo-filter').value='';developmentRender();renderGithubRepos()}});$('development-filter').addEventListener('input',()=>{$('github-repo-filter').value=$('development-filter').value;renderGithubRepos()})
const advancedVaultProviders=new Set(['googledrive','firebase','aws']);let advancedJsonGeneration=0;
function fillAdvancedJson(text,generation){if(!vaultDialog.open||vaultCredential.hidden||vaultBusy||vaultRefreshing||generation!==advancedJsonGeneration||!advancedVaultProviders.has(selectedVaultProvider))return;try{if(new TextEncoder().encode(text).length>12000)throw Error();const parsed=JSON.parse(text);if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error();vaultCredential.elements.namedItem('secret').value=JSON.stringify(parsed);$('vault-feedback').textContent='JSON preenchido. Toque em Testar e salvar.'}catch{$('vault-feedback').textContent='JSON inválido ou maior que 12 KiB.'}}
$('vault-json-open').addEventListener('click',()=>{if(!vaultBusy)$('vault-json-file').click()});
$('vault-json-file').addEventListener('change',async e=>{const f=e.target.files[0],generation=advancedJsonGeneration;e.target.value='';if(!f)return;if(f.size>12000){$('vault-feedback').textContent='Limite: 12 KiB.';return}try{fillAdvancedJson(await f.text(),generation)}catch{$('vault-feedback').textContent='Não foi possível ler o JSON.'}});
$('vault-json-paste').addEventListener('click',async()=>{const generation=advancedJsonGeneration;try{fillAdvancedJson(await navigator.clipboard.readText(),generation)}catch{vaultCredential.elements.namedItem('secret').focus();$('vault-feedback').textContent='Use Colar no teclado ou Arquivo JSON.'}});
vaultCredential.elements.namedItem('secret').addEventListener('paste',e=>{if(!advancedVaultProviders.has(selectedVaultProvider))return;if(e.clipboardData){e.preventDefault();fillAdvancedJson(e.clipboardData.getData('text'),advancedJsonGeneration)}});
vaultDialog.addEventListener('close',()=>{advancedJsonGeneration++});
function openProvider(provider){
  if(!Object.hasOwn(providerNames,provider)||vaultBusy||vaultDialog.open)return;
  selectedVaultProvider=provider;vaultReset();$('vault-feedback').textContent='';$('vault-title').textContent=providerNames[provider];
  const mongo=provider==='mongo';$('vault-atlas-section').hidden=!mongo;$('vault-atlas-section').open=mongo;$('vault-credentials-section').hidden=mongo;
  $('vault-refresh-provider').hidden=true;$('vault-provider-field').hidden=true;if(!mongo)vaultCredential.elements.namedItem('provider').value=provider;const cloud=provider==='cloudinary',pair=provider==='spaceship'||cloud;$('vault-single-secret').hidden=pair;$('vault-spaceship-fields').hidden=!pair;$('vault-cloud-name').hidden=!cloud;vaultCredential.elements.namedItem('cloudName').disabled=!cloud;vaultCredential.elements.namedItem('secret').disabled=pair;for(const name of ['apiKey','apiSecret'])vaultCredential.elements.namedItem(name).disabled=!pair;$('vault-provider-help').textContent=cloud?'Use as credenciais do ambiente Cloudinary. A CLOUDINARY_URL pode ser importada pelo .env.':provider==='supabase'?'Use um Personal Access Token da Management API com leitura de projetos, não a chave anon ou service_role.':provider==='telegram'?'Token do bot criado no BotFather. O teste não envia mensagens.':provider==='resend'?'Use uma chave com acesso de leitura aos domínios (Full access). O teste não envia e-mails.':provider==='github'?'Use um token com acesso somente aos repositórios e operações necessários. O teste de autenticação não confirma todas as permissões.':'';
  const advanced=advancedVaultProviders.has(provider);advancedJsonGeneration++;$('vault-json-tools').hidden=!advanced;$('vault-secret-label').textContent=advanced?'Credenciais JSON':'Chave ou token';vaultCredential.elements.namedItem('secret').maxLength=advanced?12000:4096;
  if(advanced)$('vault-provider-help').textContent=provider==='aws'?'JSON: accessKeyId, secretAccessKey, region e sessionToken (se temporário). Também importa AWS_ACCESS_KEY_ID e AWS_SECRET_ACCESS_KEY do .env. Prefira IAM com privilégio mínimo. Não altera a função EC2.':provider==='firebase'?'Selecione o JSON da conta de serviço do projeto Firebase. O teste consulta o projeto, sem modificar dados.':'Use JSON de conta de serviço ou OAuth authorized_user (client_id, client_secret, refresh_token). A autorização da conta pessoal deve ser obtida previamente. O teste não envia arquivos.';
  vaultDialog.showModal();void vaultRefresh();
}
$('github-config').addEventListener('click',()=>openProvider('github'));
for(const button of document.querySelectorAll('[data-api-provider]'))button.addEventListener('click',()=>openProvider(button.dataset.apiProvider));
let apisGeneration=0;
async function refreshApisPage(){const gen=++apisGeneration,active=()=>gen===apisGeneration;const tiles=[...document.querySelectorAll('[data-api-provider]')];for(const tile of tiles){tile.querySelector('span').textContent='Consultando…';tile.classList.remove('api-configured','api-failed')}try{const state=await api('/api/vault/status');if(!active())return;const items=state.configured&&state.driver?await api('/api/vault/providers','GET',undefined,{timeoutMs:15000}):[];if(!active())return;$('apis-status').textContent=state.configured&&state.driver?'Cofre configurado · '+items.filter(i=>i.configured).length+' provedor(es) com credencial.':state.driver?'Configure o MongoDB Atlas antes de cadastrar chaves.':'Driver MongoDB indisponível; revise a instalação do AL Sistemas.';for(const tile of tiles){const p=tile.dataset.apiProvider,item=items.find(i=>i.provider===p&&i.configured),ready=p==='mongo'?state.configured:!!item;tile.querySelector('span').textContent=ready?(item?.legacy?'DNS legado configurado':item?.lastCheck?.connected===false?'Falha no último teste':item?.lastCheck?.connected===true?'Autenticação aceita':'Cadastrado · abrir'): 'Configurar conexão';tile.classList.toggle('api-configured',ready);tile.classList.toggle('api-failed',item?.lastCheck?.connected===false)}}catch(e){if(active()){$('apis-status').textContent=e.message;for(const tile of tiles)tile.querySelector('span').textContent='Estado indisponível'}}}
const apisImportDialog=$('apis-import-dialog'),apisExportDialog=$('apis-export-dialog');let apisImportBusy=false,apisImportText=null,apisImportGen=0,apisExportBusy=false;
function resetApiImport(){apisImportGen++;apisImportText=null;$('apis-import-text').value='';$('apis-import-file').value='';$('apis-import-options').replaceChildren();$('apis-import-note').textContent='';$('apis-import-result').textContent='';$('apis-import-apply').disabled=true}
function apiImportChanged(){apisImportText=null;$('apis-import-options').replaceChildren();$('apis-import-note').textContent='';$('apis-import-result').textContent='';$('apis-import-apply').disabled=true}
function apiImportLock(busy){apisImportBusy=busy;for(const id of ['apis-import-text','apis-import-paste','apis-import-file-button','apis-import-preview'])$(id).disabled=busy;$('apis-import-apply').disabled=busy||!apisImportText||!$('apis-import-options').querySelector('input:checked');for(const c of $('apis-import-options').querySelectorAll('input'))c.disabled=busy;for(const b of apisImportDialog.querySelectorAll('[data-close]'))b.disabled=busy}
$('apis-import-open').addEventListener('click',()=>{if(apisImportBusy||apisImportDialog.open)return;resetApiImport();apisImportDialog.showModal()});apisImportDialog.addEventListener('close',resetApiImport);apisImportDialog.addEventListener('cancel',e=>{if(apisImportBusy)e.preventDefault()});$('apis-import-text').addEventListener('input',apiImportChanged);
$('apis-import-file-button').addEventListener('click',()=>$('apis-import-file').click());$('apis-import-file').addEventListener('change',async e=>{const file=e.target.files[0],gen=apisImportGen;e.target.value='';if(!file)return;if(file.size>65536){$('apis-import-result').textContent='Limite: 64 KiB.';return}try{const text=await file.text();if(apisImportDialog.open&&gen===apisImportGen&&!apisImportBusy){$('apis-import-text').value=text;apiImportChanged()}}catch{$('apis-import-result').textContent='Não foi possível ler o arquivo.'}});
$('apis-import-paste').addEventListener('click',async()=>{const gen=apisImportGen;try{const text=await navigator.clipboard.readText();if(apisImportDialog.open&&gen===apisImportGen&&!apisImportBusy){if(new TextEncoder().encode(text).length>65536)throw Error();$('apis-import-text').value=text;apiImportChanged()}}catch{if(apisImportDialog.open)$('apis-import-result').textContent='Use Colar no teclado ou selecione o arquivo de até 64 KiB.'}});
$('apis-import-preview').addEventListener('click',async()=>{if(apisImportBusy)return;apiImportChanged();const text=$('apis-import-text').value,gen=apisImportGen;apiImportLock(true);try{const result=await api('/api/vault/import/preview','POST',{text},{timeoutMs:15000});if(!apisImportDialog.open||gen!==apisImportGen)return;apisImportText=text;for(const p of result.providers){const label=node('label','','apis-check'),check=node('input','');check.type='checkbox';check.value=p;check.checked=p!=='mongo'||!result.configured;label.append(check,document.createTextNode(providerNames[p]||p));check.addEventListener('change',()=>apiImportLock(false));$('apis-import-options').append(label)}$('apis-import-note').textContent=`${result.providers.length} provedor(es) encontrado(s). ${result.ignored} linha(s) ignorada(s).`+(result.invalid.length?' Incompletos ou conflitantes: '+result.invalid.map(p=>providerNames[p]||p).join(', ')+'.':'')+(result.configured?' A conexão Atlas atual fica desmarcada por padrão. Alterar o cluster pode tornar as chaves anteriores inacessíveis.':' Selecione MongoDB se ainda não configurado.');}catch(e){$('apis-import-result').textContent=e.message}finally{apiImportLock(false)}});
$('apis-import-apply').addEventListener('click',async()=>{if(apisImportBusy||!apisImportText)return;const selected=[...$('apis-import-options').querySelectorAll('input:checked')].map(c=>c.value);if(!selected.length)return;apiImportLock(true);try{if(!await confirmAction('Testar e substituir somente as credenciais selecionadas? Se um teste falhar, a chave anterior permanece.','Importar')||!apisImportDialog.open)return;$('apis-import-result').textContent='Testando e importando…';const resultBox=$('apis-import-result');resultBox.replaceChildren();let mongoFailed=false;for(const p of [...selected].sort((a,b)=>a==='mongo'?-1:b==='mongo'?1:0)){if(mongoFailed){appendLine(resultBox,providerNames[p]||p,'Não importado: conexão Atlas não confirmada.','bad');continue}const result=await api('/api/vault/import','POST',{text:apisImportText,selected:[p]},{timeoutMs:40000});for(const row of result.results){appendLine(resultBox,providerNames[row.provider]||row.provider,row.saved?'Salvo':row.message,row.saved?'':'bad');if(p==='mongo'&&!row.saved)mongoFailed=true}}apisImportText=null;$('apis-import-text').value='';$('apis-import-options').replaceChildren();void refreshApisPage()}catch(e){$('apis-import-result').textContent=e.message+' Confira as credenciais cadastradas antes de repetir.'}finally{apiImportLock(false)}});
$('apis-export-open').addEventListener('click',()=>{if(!apisExportBusy&&!apisExportDialog.open){$('apis-export-form').reset();$('apis-export-result').textContent='';apisExportDialog.showModal()}});apisExportDialog.addEventListener('close',()=>{$('apis-export-form').reset();$('apis-export-result').textContent=''});apisExportDialog.addEventListener('cancel',e=>{if(apisExportBusy)e.preventDefault()});
$('apis-export-form').addEventListener('submit',async e=>{e.preventDefault();if(apisExportBusy)return;const form=e.currentTarget,button=form.querySelector('button');apisExportBusy=true;button.disabled=true;for(const b of apisExportDialog.querySelectorAll('[data-close]'))b.disabled=true;try{const password=form.elements.namedItem('password').value;form.elements.namedItem('password').value='';const response=await fetch('/api/vault/export',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({password,confirm:'EXPORTAR'}),signal:AbortSignal.timeout(30000)});if(!response.ok){const result=await response.json().catch(()=>({}));throw Error(result.error||'Falha na exportação.')}const url=URL.createObjectURL(await response.blob()),link=node('a','');link.href=url;link.download='alsistemas-credenciais.env';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);$('apis-export-result').textContent='Arquivo enviado para download. Guarde-o com segurança.';form.reset()}catch(e){$('apis-export-result').textContent=e.message}finally{apisExportBusy=false;button.disabled=false;for(const b of apisExportDialog.querySelectorAll('[data-close]'))b.disabled=false}});
const recoveryDialog=$('apis-recovery-dialog'),recoveryForm=$('apis-recovery-form');let recoveryBusy=false;
function recoveryMode(){const restore=recoveryForm.elements.operation.value==='restore';$('apis-recovery-export-fields').hidden=restore;$('apis-recovery-restore-fields').hidden=!restore;recoveryForm.elements.repeat.disabled=restore;recoveryForm.elements.file.disabled=!restore;recoveryForm.elements.file.required=restore;recoveryForm.elements.restoreConfirm.disabled=!restore;$('apis-recovery-preview').hidden=!restore;$('apis-recovery-preview').disabled=!restore;$('apis-recovery-apply').textContent=restore?'Restaurar':'Baixar backup';$('apis-recovery-result').textContent=''}
$('apis-recovery-open').addEventListener('click',()=>{if(recoveryBusy||recoveryDialog.open)return;recoveryForm.reset();recoveryMode();recoveryDialog.showModal()});recoveryForm.elements.operation.addEventListener('change',recoveryMode);recoveryDialog.addEventListener('cancel',e=>{if(recoveryBusy)e.preventDefault()});recoveryDialog.addEventListener('close',()=>{recoveryForm.reset();recoveryMode()});
recoveryForm.addEventListener('submit',async e=>{e.preventDefault();if(recoveryBusy)return;const f=recoveryForm.elements,restore=f.operation.value==='restore',preview=e.submitter?.value==='preview',result=$('apis-recovery-result');const password=f.password.value,backupPassword=f.backupPassword.value;if(!restore&&backupPassword!==f.repeat.value){result.textContent='As senhas do backup não conferem.';return}if(restore&&!preview&&!f.restoreConfirm.checked){result.textContent='Confirme a restauração antes de prosseguir.';return}const file=f.file.files[0];if(restore&&(!file||file.size>16384)){result.textContent='Selecione um backup JSON de até 16 KiB.';return}recoveryBusy=true;const controls=[...recoveryForm.querySelectorAll('input,button,select'),...recoveryDialog.querySelectorAll('[data-close]')],states=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);result.textContent='Verificando…';try{const action=restore?(preview?'preview':'restore'):'export',payload={password,backupPassword,confirm:restore?(preview?'VERIFICAR':'RESTAURAR'):'EXPORTAR'};if(restore){try{payload.file=JSON.parse(await file.text())}catch{throw Error('Arquivo JSON inválido.')}}const data=await api('/api/vault/recovery/'+action,'POST',payload,{timeoutMs:45000});if(!restore){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),link=node('a','');link.href=url;link.download='alsistemas-recuperacao.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);result.textContent='Backup criptografado enviado para download. Guarde a senha separadamente.'}else{result.textContent=(data.restored?'Recuperação concluída.':'Verificação concluída sem gravar.')+' Cluster: '+data.cluster+'. Credenciais verificadas: '+data.providers.length+'. Meu Cofre: '+(data.personalDatabase?(data.personalDatabase+(data.personalRemote?' (cofre encontrado)':' (sem cofre integrado)')):'sem vínculo')+'.';if(data.restored)void refreshApisPage()} }catch(err){result.textContent=err.message}finally{f.password.value='';f.backupPassword.value='';f.repeat.value='';f.restoreConfirm.checked=false;controls.forEach((c,i)=>c.disabled=states[i]);recoveryBusy=false}});
let mongoDatabase='alsistemas';
let mongoGeneration=0,mongoCollection='',mongoPage=1,mongoFilter={},mongoExport=null
async function refreshMongoPage(keepDatabase=false){
  const gen=++mongoGeneration,status=$('mongo-status');status.textContent='Verificando conexão…';$('mongo-explorer').hidden=true;$('mongo-collection-detail').hidden=true;mongoCollection='';mongoExport=null;
  try{if(keepDatabase!==true){const db=await api('/api/mongo/databases','GET',undefined,{timeoutMs:15000});if(gen!==mongoGeneration)return;const selector=$('mongo-db');selector.replaceChildren();for(const n of db.databases){const o=node('option',n);o.value=n;selector.append(o)}if(!db.databases.includes(mongoDatabase))mongoDatabase='alsistemas';selector.value=mongoDatabase}const result=await api('/api/mongo/collections?'+new URLSearchParams({database:mongoDatabase}),'GET',undefined,{timeoutMs:15000});if(gen!==mongoGeneration)return;status.textContent='Conectado ao banco '+result.database+'.';$('mongo-explorer').hidden=false;const list=$('mongo-collections');list.replaceChildren();for(const name of result.collections){const b=node('button','','module-tile outline');b.type='button';b.append(iconGraphic('folder'),node('strong',name));b.addEventListener('click',()=>openMongoCollection(name));list.append(b)}$('mongo-collection-note').textContent=result.collections.length?'Selecione uma coleção.':'Nenhuma coleção disponível. Coleções reservadas permanecem ocultas.'}catch(e){if(gen===mongoGeneration)status.textContent=e.message}
}
function openMongoCollection(name){mongoCollection=name;mongoFilter={};$('mongo-filter-form').reset();$('mongo-collection-name').textContent=name;$('mongo-collection-detail').hidden=false;void loadMongoDetail('documents',1)}
async function loadMongoDetail(mode,page=1){if(!mongoCollection)return;const gen=++mongoGeneration;mongoExport=null;$('mongo-pagination').hidden=true;$('mongo-result').textContent='';$('mongo-result-note').textContent='Consultando…';$('mongo-filter-form').hidden=mode!=='documents';
  try{const params=new URLSearchParams({database:mongoDatabase,collection:mongoCollection,operation:mode,page:String(page),...mongoFilter});const data=await api('/api/mongo/inspect?'+params,'GET',undefined,{timeoutMs:15000});if(gen!==mongoGeneration||currentAppRoute!=='mongo')return;$('mongo-result').textContent=JSON.stringify(data.result,null,2);$('mongo-result-note').textContent=mode==='documents'?`Página ${page} · ${data.result.length} documento(s)${data.truncated?' · Limite de tamanho atingido':''}`:'Consulta concluída.';if(mode==='documents'){mongoPage=page;mongoExport=data.result;$('mongo-pagination').hidden=false;$('mongo-prev').disabled=page<=1;$('mongo-next').disabled=!data.hasNext}}catch(e){if(gen===mongoGeneration)$('mongo-result-note').textContent=e.message}
}
$('mongo-documents').addEventListener('click',()=>loadMongoDetail('documents',1));$('mongo-indexes').addEventListener('click',()=>loadMongoDetail('indexes'));$('mongo-stats').addEventListener('click',()=>loadMongoDetail('stats'));
$('mongo-filter-form').addEventListener('submit',e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));mongoFilter=f.field.trim()?{field:f.field.trim(),value:f.value}:{};void loadMongoDetail('documents',1)})
$('mongo-prev').addEventListener('click',()=>loadMongoDetail('documents',mongoPage-1));$('mongo-next').addEventListener('click',()=>loadMongoDetail('documents',mongoPage+1));
$('mongo-export').addEventListener('click',()=>{if(!mongoExport)return;const url=URL.createObjectURL(new Blob([JSON.stringify(mongoExport,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='mongo-documentos-pagina-'+mongoPage+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})
$('mongo-refresh').addEventListener('click',refreshMongoPage)
$('mongo-db').addEventListener('change',()=>{mongoDatabase=$('mongo-db').value;void refreshMongoPage(true)})
for(const b of document.querySelectorAll('[data-module-database]'))b.addEventListener('click',()=>{$('database-panel').open=true;$('database-panel').scrollIntoView({block:'start'})})
$('vault-refresh').addEventListener('click',()=>{if(!vaultBusy){$('vault-feedback').textContent='';void vaultRefresh()}})
$('vault-refresh-provider').addEventListener('click',async()=>{if(vaultBusy||vaultRefreshing)return;vaultBusy=true;vaultButtons();const p=selectedVaultProvider;try{$('vault-feedback').textContent='Testando credencial salva…';const result=await api('/api/vault/provider/check','POST',{provider:p},{timeoutMs:25000});if(vaultDialog.open){$('vault-feedback').textContent=result.connected?'Autenticação aceita · '+result.latencyMs+' ms. O teste não verifica todas as permissões.':result.message;await vaultRefresh();if(providerItem?.legacy)renderProvider({...providerItem,lastCheck:result})}}catch(e){if(vaultDialog.open)$('vault-feedback').textContent=e.message}finally{vaultBusy=false;vaultButtons()}})
vaultDialog.addEventListener('close',()=>{vaultGeneration++;vaultRefreshing=false;vaultReset();vaultButtons();if(currentAppRoute==='apis')void refreshApisPage()})
for(const [form,route,message] of [[vaultConfig,'configure','Testar e substituir a conexão do cofre? O banco anterior não será alterado.'],[vaultCredential,'credentials','Salvar ou substituir a chave deste provedor?']])form.addEventListener('submit',async e=>{
  e.preventDefault();if(vaultBusy||vaultRefreshing)return;vaultBusy=true;vaultButtons();const button=form.querySelector('button[type=submit]'),mongo=form===vaultConfig;button.disabled=true
  try{
    if(!await confirmAction(message,'Confirmar')||!vaultDialog.open)return
    const payload=Object.fromEntries(new FormData(form));if(!mongo)payload.provider=selectedVaultProvider
    $('vault-feedback').textContent=mongo?'Testando conexão…':'Testando credencial…';if(mongo){vaultSecretVisibility('password');vaultSecretVisibility('uri');vaultConnectionStatus('Testando conexão com o Atlas…')}
    await api('/api/vault/'+route,'POST',payload,{timeoutMs:30000})
    if(!vaultDialog.open)return
    if(mongo){form.elements.namedItem('password').value='';form.elements.namedItem('uri').value='';vaultEditing=false;vaultSaved=true;vaultInfo=null;vaultRenderOverview({});vaultShowMode()}else{providerEditing=false;for(const name of ['secret','apiKey','apiSecret','cloudName'])form.elements.namedItem(name).value=''}
    $('vault-feedback').textContent=mongo?'Conexão testada e salva com sucesso.':'Credencial testada e salva com sucesso.';await vaultRefresh()
  }catch(e){if(vaultDialog.open){const message=e.name==='TimeoutError'?'Tempo limite atingido. Verifique a conexão salva antes de tentar novamente.':e.message;$('vault-feedback').textContent=mongo?'':message;if(mongo){vaultConnectionStatus('Não foi possível confirmar o salvamento: '+message,true)}}}
  finally{vaultBusy=false;button.disabled=false;vaultButtons()}
})

// Ações autenticadas: sem compilação local e sem expor o token do cofre.
function githubRunMatches(run,filter){
  if(filter==='active')return githubRunActive(run.status);
  if(filter==='success')return run.conclusion==='success';
  if(filter==='failure')return ['failure','timed_out','action_required','startup_failure'].includes(run.conclusion);
  if(filter==='other')return !githubRunActive(run.status)&&!githubRunMatches(run,'success')&&!githubRunMatches(run,'failure');
  return true
}
function githubFinishedRuns(previous,next){const active=new Set(previous.filter(r=>githubRunActive(r.status)).map(r=>r.id));return next.filter(r=>active.has(r.id)&&r.status==='completed')}
async function loadGithubActions(project,box,button){
  if(button.disabled)return;button.disabled=true;box.replaceChildren(node('p','Consultando GitHub Actions…','small'))
  const base=githubBase(project),session=csrf,modal=box.closest('#github-repo-dialog');
  const valid=()=>box.isConnected&&csrf===session&&currentAppRoute==='github'&&(!modal||(modal.open&&githubRepo===project));
  try{
    const data=await api(base+'/actions','GET',undefined,{timeoutMs:20000});if(!valid())return;box.replaceChildren();
    const summary=node('div','','github-section-heading'),count=node('h3',''),refresh=githubIconButton('Atualizar execuções','updates',()=>void refreshRuns());summary.append(count,refresh);box.append(summary);
    const controls=node('div','','github-build-controls'),filter=node('select'),note=node('p','','small muted'),messages=node('div','','github-build-notices');note.setAttribute('role','status');messages.setAttribute('aria-live','polite');
    filter.setAttribute('aria-label','Filtrar execuções por estado');for(const [id,label] of [['all','Todas'],['active','Em andamento / fila'],['success','Sucesso'],['failure','Falhas'],['other','Outras concluídas']])filter.add(new Option(label,id));
    controls.append(filter);let watching=false,timer=null,busy=false,runs=data.runs,history=[];
    const watch=node('button','Acompanhar','outline button-small');watch.type='button';watch.setAttribute('aria-pressed','false');
    function stop(){watching=false;clearTimeout(timer);timer=null;watch.textContent='Acompanhar';watch.setAttribute('aria-pressed','false')}
    function schedule(){clearTimeout(timer);if(watching&&valid())timer=setTimeout(()=>{if(!valid()){stop();return}if(document.hidden||$('confirm-dialog').open||box.querySelector('button:disabled')||box.contains(document.activeElement)&&document.activeElement.matches('input,textarea')){schedule();return}void refreshRuns()},60000);else stop()}
    if(modal){controls.append(watch);githubWatchStop=stop;watch.onclick=()=>{if(watching){stop();return}watching=true;watch.textContent='Pausar';watch.setAttribute('aria-pressed','true');schedule()}}
    const alerts=node('details','','github-disclosure github-build-alerts'),alertTitle=node('summary','Avisos desta sessão (0)');alerts.append(alertTitle,messages);box.append(controls,note,alerts,node('h3','Workflows'));
    if(!data.workflows.length)box.append(node('p','Nenhum workflow acessível.','small'))
    for(const w of data.workflows){
      const panel=node('div','','panel github-workflow-card');panel.append(node('strong',w.name||`Workflow ${w.id}`),node('p',w.state==='active'?'Ativo':w.state,'small muted'))
      if(w.state==='active'){
        const label=node('label','Branch ou tag'),ref=node('input');ref.type='text';ref.placeholder='main';ref.maxLength=150;label.append(ref)
        const run=developmentButton('Solicitar compilação',async()=>{
          if(run.disabled)return;const branch=ref.value.trim();if(!branch){feedback.textContent='Informe a branch ou tag.';return}
          run.disabled=true
          try{if(!await confirmAction(`Disparar ${w.name||w.id} em ${project.repo}, referência ${branch}? A execução pode consumir minutos e realizar publicação conforme o workflow.`,'Disparar')||!panel.isConnected||csrf!==session)return;await api(base+'/dispatch','POST',{workflowId:w.id,ref:branch},{timeoutMs:20000});feedback.textContent='Solicitação aceita pelo GitHub. Atualize a lista para acompanhar a execução.'}catch(e){feedback.textContent=e.message}finally{run.disabled=false}
        });const feedback=node('p','','small');feedback.setAttribute('role','status');panel.append(label,run,feedback)
      }
      box.append(panel)
    }
    box.append(node('h3','Execuções recentes'));const runsBox=node('div','','hosting-stages github-runs-list');box.append(runsBox);
    function renderRuns(){count.textContent=`${runs.filter(r=>githubRunActive(r.status)).length} em andamento / fila`;const visible=runs.filter(r=>githubRunMatches(r,filter.value));runsBox.replaceChildren();if(!visible.length)runsBox.append(node('p','Nenhuma execução neste filtro.','small muted'));
    for(const r of visible){const panel=node('article','','panel github-run-card'),head=node('div','','github-section-heading'),main=node('div','','github-asset-name'),state=githubRunState(r);main.append(node('strong',r.name||`Execução ${r.id}`,'break-text'),node('span',`${r.branch||'—'} · #${r.id}`,'small muted'));head.append(main,githubPill(state[0],state[1]));const actions=node('div','','github-run-actions');actions.append(githubIconLink(r.url,'Abrir execução no GitHub','external'),githubIconLink(githubManagerUrl(project,'download',{kind:'logs',id:r.id}),'Baixar logs ZIP'),githubIconButton('Artefatos','package',()=>showGithubArtifacts(project,r.id,panel)));panel.append(head,actions);if(githubRunActive(r.status)){const status=node('p','','small');status.setAttribute('role','status');const cancel=githubIconButton('Cancelar execução','close',async()=>{if(cancel.disabled)return;cancel.disabled=true;if(!await confirmAction(`Cancelar a execução ${r.id} em ${project.repo}?`,'Cancelar execução')||!panel.isConnected||csrf!==session){cancel.disabled=false;return;}try{await api(base+'/cancel','POST',{runId:r.id});status.textContent='Cancelamento solicitado. Atualize para conferir.'}catch(e){status.textContent=e.message;cancel.disabled=false}});actions.append(cancel);panel.append(status)}runsBox.append(panel)}
    }
    filter.onchange=renderRuns;
    async function refreshRuns(){if(busy||!valid())return;busy=true;refresh.disabled=true;clearTimeout(timer);note.textContent='Atualizando…';
      try{const next=await api(base+'/actions','GET',undefined,{timeoutMs:20000});if(!valid())return;for(const r of githubFinishedRuns(runs,next.runs)){history.unshift(`${r.name||'Build'} #${r.id} · ${githubRunState(r)[0]}`);githubRecordFinished(project.repo,r)}history=history.slice(0,10);alertTitle.textContent=`Avisos desta sessão (${history.length})`;messages.replaceChildren(...history.map(text=>node('p',text,'small')));const changed=JSON.stringify(runs)!==JSON.stringify(next.runs);runs=next.runs;if(changed)renderRuns();note.textContent='Última consulta: '+new Date().toLocaleTimeString('pt-BR');}
      catch(e){if(valid()){note.textContent='Falha na atualização: '+e.message+' · acompanhamento pausado.';stop()}}finally{busy=false;refresh.disabled=false;if(watching)schedule()}
    }
    renderRuns();note.textContent='Última consulta: '+new Date().toLocaleTimeString('pt-BR');box.append(node('p','Até 30 workflows e 20 execuções. Acompanhamento opcional a cada 60 s, somente nesta seção aberta e visível. Avisos locais, sem push. Atualize a seção para recarregar workflows.','small muted'));
  }catch(e){if(valid())box.replaceChildren(node('p',e.message,'small error'))}finally{button.disabled=false}
}

// GitHub manager: all provider authentication stays inside the private server.
function githubManagerUrl(project,op,extra={}){return '/api/github/'+op+'?'+new URLSearchParams({repo:project.repo,...extra})}
function managerButton(label,icon,callback){const b=node('button','','outline');b.type='button';b.append(iconGraphic(icon),document.createTextNode(label));b.addEventListener('click',callback);return b}
function fieldControl(label,element){const l=node('label',label);l.append(element);return l}
function inputControl(type='text',value=''){const el=node('input');el.type=type;el.value=value;return el}
const githubSourceJobs=new Map()
let githubPublicationHistory=[]
function githubReviewCounts(review){
  const added=review.changes.filter(c=>c.operation==='added').length
  return {added,modified:review.changes.length-added,unchanged:review.unchanged,ignored:review.ignored.length}
}
function githubReviewFilter(review,kind,query){
  const q=query.trim().toLowerCase();const entries=kind==='ignored'?review.ignored.map(path=>({path,operation:'ignored'})):review.changes.filter(c=>kind==='all'||c.operation===kind)
  return entries.filter(c=>c.path.toLowerCase().includes(q))
}
function githubRememberPublication(history,repo,job,observedAt){
  if(!['running','completed','failed'].includes(job.state))return history
  const row={repo,id:job.id,branch:job.branch,state:job.state,commit:job.commit||null,observedAt}
  return [row,...history.filter(x=>x.repo!==repo||x.id!==job.id)].slice(0,20)
}
function githubSourceStage(step,title){const card=node('section','','panel github-source-stage'),heading=node('div','','github-section-heading');heading.append(node('span',String(step),'github-source-number'),node('h3',title));card.append(heading);return card}
function githubRenderPublicationHistory(where,repo){
  where.replaceChildren();const entries=githubPublicationHistory.filter(x=>x.repo===repo)
  if(!entries.length){where.append(node('p','Nenhuma publicação observada nesta sessão.','small muted'));return}
  for(const x of entries){const row=node('div','','github-activity-row'),main=node('div','','github-asset-name');main.append(node('strong',x.branch||'Branch não informada'),node('span',new Date(x.observedAt).toLocaleString('pt-BR')+(x.commit?' · '+x.commit.slice(0,12):''),'small muted'));row.append(main,githubPill(({running:'Em andamento',completed:'Publicado',failed:'Falha'})[x.state],x.state==='completed'?'good':x.state==='failed'?'bad':'running'));where.append(row)}
}
async function githubJobStatus(project,box,id,onStatus=()=>{}){
  const url=githubManagerUrl(project,'source-status',{id}),session=csrf;
  const progress=node('progress','','github-source-progress');progress.max=100;progress.setAttribute('aria-label','Progresso informado pelo servidor');box.after(progress);
  const active=()=>!!session&&box.isConnected&&$('github-repo-dialog').open&&githubRepo===project&&csrf===session
  try{
    while(active()){
      const j=await api(url,'GET',undefined,{timeoutMs:20000});if(!active())return
      progress.value=j.state==='completed'?100:Math.max(0,Math.min(100,Number(j.progress)||0));box.textContent=j.state==='completed'?'Commit publicado: '+j.commit:j.state==='failed'?'Falha: '+j.error:j.state==='running'?`Publicando · ${j.progress}%`:'Prévia disponível. Gere uma nova prévia para confirmar.';
      githubPublicationHistory=githubRememberPublication(githubPublicationHistory,project.repo,j,Date.now());onStatus(j)
      if(j.state!=='running')return j;await new Promise(r=>setTimeout(r,3000))
    }
  }finally{progress.remove()}
}
// Local review: bounded line comparison, never interprets repository HTML.
function githubTextDiff(before,after){const a=before.split('\n'),b=after.split('\n');let first=0,end=0;while(first<a.length&&first<b.length&&a[first]===b[first])first++;while(end<a.length-first&&end<b.length-first&&a[a.length-1-end]===b[b.length-1-end])end++;return {first,removed:a.slice(first,a.length-end),added:b.slice(first,b.length-end)}}
// Lightweight syntax coloring: text nodes only, bounded preview, no external scripts.
function githubCodeView(text,name){
  const pre=node('pre','','github-code-preview github-numbered-code'),lines=text.split('\n'),highlight=/\.(?:js|jsx|ts|tsx|java|kt|kts|py|php|c|cpp|cs|go|rs|json|sh|css|yaml|yml)$/i.test(name);
  const pattern=/(?:\/\/.*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:const|let|var|function|class|return|if|else|for|while|import|export|async|await|public|private|fun|val|def|from|true|false|null|None|True|False|try|catch|throw|new)\b|\b\d+(?:\.\d+)?\b)/g;
  for(const [i,line] of lines.slice(0,4000).entries()){
    const row=node('span','','github-code-line'),number=node('span',String(i+1),'github-line-number'),code=node('span','','github-line-content');number.setAttribute('aria-hidden','true');row.append(number,code);
    if(highlight&&line.length<=4096){let end=0;for(const m of line.matchAll(pattern)){code.append(document.createTextNode(line.slice(end,m.index)));const value=m[0],kind=/^(?:\/\/|#)/.test(value)?'comment':/^["']/.test(value)?'string':/^\d/.test(value)?'number':'keyword';code.append(node('span',value,'github-token-'+kind));end=m.index+value.length}code.append(document.createTextNode(line.slice(end)))}else code.textContent=line;pre.append(row);
  }if(lines.length>4000)pre.append(node('span','Prévia limitada a 4.000 linhas.','small muted'));return pre;
}
function githubFindText(text,query,start=0){if(!query)return -1;const from=Math.max(0,Math.min(text.length,start));const next=text.indexOf(query,from);return next<0?text.indexOf(query):next}
function githubEditorTools(editor){
  const wrap=node('div','','github-editor-frame'),gutter=node('pre','','github-editor-gutter'),tools=node('div','','github-editor-tools'),query=inputControl('search'),note=node('p','','small muted');gutter.setAttribute('aria-hidden','true');query.placeholder='Pesquisar no arquivo (exato)';query.setAttribute('aria-label','Pesquisar no arquivo');query.maxLength=200;editor.wrap='off';
  const update=()=>{const count=editor.value.split('\n').length;gutter.textContent=Array.from({length:count},(_,i)=>i+1).join('\n');gutter.scrollTop=editor.scrollTop;note.textContent=count+' linha(s) · '+new TextEncoder().encode(editor.value).length+' bytes'};
  const find=()=>{const i=githubFindText(editor.value,query.value,editor.selectionEnd);if(i<0){note.textContent='Texto não encontrado.';return}editor.focus();editor.setSelectionRange(i,i+query.value.length);const line=editor.value.slice(0,i).split('\n').length;editor.scrollTop=Math.max(0,(line-3)*parseFloat(getComputedStyle(editor).lineHeight));gutter.scrollTop=editor.scrollTop;note.textContent='Resultado na linha '+line};
  editor.addEventListener('input',update);editor.addEventListener('scroll',()=>{gutter.scrollTop=editor.scrollTop});query.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();find()}});tools.append(query,managerButton('Próximo resultado','search',find));wrap.append(gutter,editor);update();const group=node('div','','github-editor-tools-wrap');group.append(tools,wrap,note);return group;
}
function githubMarkdownPreview(text){const view=node('div','','github-markdown-preview');if(text.split('\n').length>4000)view.append(node('p','Prévia limitada a 4.000 linhas.','small muted'));let fence=false,code=[];for(const line of text.split('\n').slice(0,4000)){if(/^```/.test(line)){if(fence){view.append(node('pre',code.join('\n'),'github-code-preview'));code=[]}fence=!fence;continue}if(fence){code.push(line);continue}const heading=line.match(/^(#{1,6})\s+(.+)$/);if(heading)view.append(node('h'+Math.min(6,heading[1].length+2),heading[2]));else if(/^[-*]\s+/.test(line))view.append(node('p','• '+line.slice(2)));else if(line.trim())view.append(node('p',line))}if(code.length)view.append(node('pre',code.join('\n'),'github-code-preview'));return view}
// File browser: immutable snapshots; individual writes use explicit preview and commit.
async function showGithubExplorer(project){
  const session=csrf,area=setGithubRepoSection('github-repo-source');
  const active=()=>!!session&&csrf===session&&area.isConnected&&githubRepo===project&&$('github-repo-dialog').open;
  let generation=0,stack=[],items=[],snapshot='',listing=false;
  const header=node('div','','github-section-heading');header.append(node('h3','Arquivos'),githubIconButton('Voltar à publicação ZIP','file',()=>void showGithubSource(project)));
  const branch=inputControl('text',project.defaultBranch||'');branch.maxLength=150;branch.setAttribute('aria-label','Branch do explorador');
  const known=node('select');known.setAttribute('aria-label','Branches carregadas');known.add(new Option('Selecionar branch',''));
  const status=node('p','','small muted');status.setAttribute('role','status');
  const trail=node('p','/','small muted break-text'),rows=node('div','','hosting-stages github-tree-list'),preview=node('section','','github-file-preview');
  const search=inputControl('search');search.placeholder='Pesquisar nesta pasta';search.setAttribute('aria-label','Pesquisar nesta pasta');search.maxLength=255;
  const root=managerButton('Abrir branch','folder',()=>void loadTree(null,[])),up=githubIconButton('Voltar à pasta anterior','arrow-up',()=>{if(stack.length>1)void loadTree(stack.at(-2).sha,stack.slice(0,-1))});up.disabled=true;
  const readme=managerButton('Ver README','file',()=>{const entry=items.find(x=>x.type==='file'&&/^readme(?:\.(?:md|markdown|txt|rst))?$/i.test(x.name));if(entry)void openFile(entry)});readme.hidden=true;
  const create=managerButton('Novo arquivo','plus',()=>editText(null,''));create.disabled=true;
  const tools=node('div','','github-card-actions');tools.append(root,up,readme,create);
  area.append(header,fieldControl('Branch (editável)',branch),known,tools,status,trail,search,rows,preview);
  known.addEventListener('change',()=>{if(known.value){branch.value=known.value;reset()}});branch.addEventListener('input',reset);search.addEventListener('input',render);
  function reset(){generation++;listing=false;stack=[];items=[];snapshot='';create.disabled=true;rows.replaceChildren();preview.replaceChildren();trail.textContent='/';up.disabled=true;readme.hidden=true;root.disabled=false;status.textContent='Abra a branch para consultar os arquivos.'}
  function render(){rows.replaceChildren();const q=search.value.trim().toLowerCase();for(const entry of items.filter(x=>x.name.toLowerCase().includes(q))){const row=node('div','','github-tree-row'),main=node('button','','outline github-tree-entry');main.type='button';main.append(iconGraphic(entry.type==='dir'?'folder':'file'),node('span',entry.name,'break-text'));main.disabled=listing||entry.type==='special';main.addEventListener('click',()=>{if(entry.type==='dir')void loadTree(entry.sha,[...stack,{sha:entry.sha,name:entry.name}]);else void openFile(entry)});row.append(main);if(entry.type==='file'&&entry.size!==null&&entry.size<=1048576)row.append(githubIconLink(githubManagerUrl(project,'file-download',{sha:entry.sha,name:entry.name}),'Baixar '+entry.name));else if(entry.type==='special')row.append(node('span','Especial','small muted'));rows.append(row)}if(!rows.children.length)rows.append(node('p','Nenhum arquivo nesta seleção.','small muted'))}
  async function loadTree(sha,nextStack){if(!active()||!branch.value.trim())return;const gen=++generation;listing=true;root.disabled=true;up.disabled=true;create.disabled=true;readme.hidden=true;preview.replaceChildren();rows.replaceChildren();status.textContent='Consultando pasta…';try{const data=await api(githubManagerUrl(project,'tree',sha?{sha}:{branch:branch.value.trim()}),'GET',undefined,{timeoutMs:25000});if(!active()||gen!==generation)return;stack=sha?nextStack:[{sha:data.sha,name:''}];if(!sha)snapshot=data.commit||'';items=data.items;search.value='';trail.textContent='/'+stack.slice(1).map(x=>x.name).join('/');status.textContent=items.length+' item(ns)'+(data.truncated?' · listagem parcial':'')+(snapshot?' · commit '+snapshot.slice(0,8):'');readme.hidden=!items.some(x=>x.type==='file'&&/^readme(?:\.(?:md|markdown|txt|rst))?$/i.test(x.name))}catch(e){if(active()&&gen===generation){status.textContent=e.message;items=[]}}finally{if(active()&&gen===generation){listing=false;root.disabled=false;up.disabled=stack.length<=1;create.disabled=!snapshot||!stack.length||!items.length&&!!status.textContent&&!status.textContent.includes('item(ns)');render()}}}
  async function openFile(entry){if(!active()||listing)return;const gen=++generation;preview.replaceChildren(node('h3',entry.name,'break-text'),node('p','Consultando arquivo…','small muted'));try{const data=await api(githubManagerUrl(project,'file',{sha:entry.sha}),'GET',undefined,{timeoutMs:25000});if(!active()||gen!==generation)return;const h=node('div','','github-section-heading');h.append(node('h3',entry.name,'break-text'),githubIconLink(githubManagerUrl(project,'file-download',{sha:entry.sha,name:entry.name}),'Baixar '+entry.name),githubIconButton('Fechar prévia','close',()=>{generation++;preview.replaceChildren()}));preview.replaceChildren(h,node('p',data.size+' bytes · '+(data.content===null?'Prévia indisponível (binário ou acima de 256 KiB)':'Texto UTF-8 · sem execução'),'small muted'));if(data.content!==null){const code=githubCodeView(data.content,entry.name);preview.append(code);const actions=node('div','','github-card-actions');if(/\.(md|markdown)$/i.test(entry.name)){let formatted=false;actions.append(managerButton('Alternar Markdown','file',()=>{formatted=!formatted;const next=formatted?githubMarkdownPreview(data.content):githubCodeView(data.content,entry.name);codeView.replaceWith(next);codeView=next}));}let codeView=code;if(data.size<=65536&&snapshot)actions.append(managerButton('Editar texto','gear',()=>editText(entry,data.content)));if(snapshot&&data.size<=65536)actions.append(managerButton('Comparar commit','list',()=>compareFile(entry,data.content)));preview.append(actions)}if(snapshot)preview.append(pathActions(entry));preview.scrollIntoView({block:'nearest'})}catch(e){if(active()&&gen===generation)preview.replaceChildren(node('p',e.message,'small error'))}}
  function fullPath(entry){return [...stack.slice(1).map(x=>x.name),entry.name].join('/')}
  function compareFile(entry,current){
    if(!active()||!snapshot)return;const gen=++generation,path=fullPath(entry),base=snapshot,selected=branch.value.trim(),hash=inputControl('text'),result=node('div','','hosting-stages'),note=node('p','','small muted');hash.maxLength=40;hash.placeholder='Hash completo (40 caracteres)';hash.setAttribute('aria-label','Commit anterior');note.setAttribute('role','status');
    const compare=managerButton('Comparar','list',async()=>{if(!/^[a-f0-9]{40}$/.test(hash.value.trim())){note.textContent='Informe o hash completo em minúsculas.';return}const target=hash.value.trim();compare.disabled=true;note.textContent='Consultando commit…';result.replaceChildren();try{const r=await api(githubManagerUrl(project,'file-at-commit',{commit:target,path}),'GET',undefined,{timeoutMs:60000});if(!active()||generation!==gen||hash.value.trim()!==target)return;if(!r.exists){note.textContent='Arquivo não existia neste caminho no commit consultado.';return}if(r.content===null){note.textContent='Comparação indisponível: arquivo binário ou acima de 64 KiB.';return}const d=githubTextDiff(r.content,current);note.textContent=r.sha===entry.sha?'Conteúdo idêntico.':`Trecho a partir da linha ${d.first+1} · ${d.removed.length} anterior(es), ${d.added.length} atual(is)`;for(const [title,lines,sign] of [['Commit consultado',d.removed,'−'],['Snapshot aberto',d.added,'+']]){result.append(node('strong',title),node('pre',lines.slice(0,200).map(l=>sign+' '+l).join('\n')+(lines.length>200?'\n… limite de 200 linhas':''),'github-code-preview'))}}catch(e){if(active()&&generation===gen)note.textContent=e.message}finally{compare.disabled=false}});
    hash.addEventListener('input',()=>{result.replaceChildren();note.textContent=''});preview.replaceChildren(node('h3','Comparar '+entry.name,'break-text'),node('p','Mesmo caminho · snapshot '+base.slice(0,8)+' · '+selected,'small muted'),fieldControl('Commit para comparação (hash SHA completo)',hash),compare,note,result,managerButton('Voltar ao arquivo','file',()=>void openFile(entry)));
  }
  function pathActions(entry){
    const panel=node('details','','github-disclosure');panel.append(node('summary','Renomear ou excluir arquivo'));const path=fullPath(entry),base=snapshot,selected=branch.value.trim(),gen=generation,operation=node('select'),destination=inputControl('text',path),message=inputControl('text','Alterar '+entry.name),note=node('p','','small muted');note.setAttribute('role','status');operation.add(new Option('Renomear / mover','rename'));operation.add(new Option('Excluir arquivo','delete'));destination.maxLength=350;message.maxLength=250;const target=fieldControl('Novo caminho',destination);let draft=null,busy=false,rev=0;const alive=()=>active()&&gen===generation&&panel.isConnected&&branch.value.trim()===selected;
    const invalidate=()=>{rev++;draft=null;publish.disabled=true;target.hidden=operation.value==='delete';note.textContent='Revise antes de publicar.'};
    const analyze=managerButton('Revisar operação','check',async()=>{if(busy||!alive())return;const r=++rev,op=operation.value,to=destination.value;draft=null;publish.disabled=true;busy=true;analyze.disabled=true;try{note.textContent='Validando caminho e branch…';const j=await api(githubManagerUrl(project,'path-preview'),'POST',{branch:selected,base,path,expected:entry.sha,operation:op,destination:to},{timeoutMs:60000});if(!alive()||rev!==r)return;draft=j;note.textContent=op==='delete'?'Prévia: excluir '+path:'Prévia: mover '+path+' para '+to;publish.disabled=false}catch(e){if(alive()&&rev===r)note.textContent=e.message}finally{busy=false;analyze.disabled=false}});
    const publish=managerButton('Confirmar e publicar','check',async()=>{if(!draft||busy||!alive()||!message.value.trim())return;const j=draft,r=rev,op=operation.value,to=destination.value;busy=true;publish.disabled=true;analyze.disabled=true;try{if(!await confirmAction((op==='delete'?'Excluir '+path:'Mover '+path+' para '+to)+' em '+project.repo+', branch '+selected+'? Será criado um commit e workflows podem iniciar.','Publicar commit')||!alive()||rev!==r)return;draft=null;operation.disabled=true;destination.disabled=true;githubSourceJobs.set(project.repo,j.id);await api(githubManagerUrl(project,'source-commit'),'POST',{id:j.id,message:message.value.trim(),confirm:selected},{timeoutMs:25000});if(alive())await githubJobStatus(project,note,j.id);if(alive())panel.append(managerButton('Reabrir branch','updates',()=>void loadTree(null,[])))}catch(e){if(alive())note.textContent=e.message+' Confira o GitHub antes de repetir.'}finally{busy=false;operation.disabled=false;destination.disabled=false;analyze.disabled=false;publish.disabled=!draft}});publish.disabled=true;operation.addEventListener('change',invalidate);destination.addEventListener('input',invalidate);panel.append(node('p','Operação individual. Não substitui arquivos existentes.','small muted'),fieldControl('Operação',operation),target,fieldControl('Mensagem do commit',message),analyze,publish,note);return panel;
  }
  function editText(entry,original){
    if(!active()||listing||!snapshot)return;const gen=++generation,base=snapshot,selected=branch.value.trim(),prefix=stack.slice(1).map(x=>x.name).join('/');const alive=()=>active()&&generation===gen&&branch.value.trim()===selected;
    const path=inputControl('text',entry?[prefix,entry.name].filter(Boolean).join('/'):prefix?prefix+'/':'');path.maxLength=350;path.readOnly=!!entry;
    const editor=node('textarea');editor.value=original;editor.rows=12;editor.maxLength=65536;editor.className='github-text-editor';editor.setAttribute('aria-label','Conteúdo do arquivo');editor.spellcheck=false;
    const message=inputControl('text',entry?'Editar '+entry.name:'Criar arquivo');message.maxLength=250;const note=node('p','','small muted'),review=node('div','','hosting-stages');note.setAttribute('role','status');let draft=null,working=false,revision=0;
    const content=()=>{const value=editor.value;return original.includes('\r\n')&&!original.replace(/\r\n/g,'').includes('\n')?value.replace(/\n/g,'\r\n'):value};
    const invalidate=()=>{revision++;draft=null;review.replaceChildren();publish.disabled=true;note.textContent='Revise novamente antes de publicar.'};
    const analyze=managerButton('Revisar alterações','check',async()=>{if(working||!alive())return;const rev=++revision;draft=null;publish.disabled=true;review.replaceChildren();const value=content(),name=path.value;if(new TextEncoder().encode(value).length>65536){note.textContent='Limite: 64 KiB.';return}working=true;analyze.disabled=true;note.textContent='Validando branch e arquivo…';try{const j=await api(githubManagerUrl(project,'text-preview'),'POST',{branch:selected,base,path:name,expected:entry?.sha||null,content:value},{timeoutMs:60000});if(!alive()||revision!==rev)return;draft=j;const diff=githubTextDiff(original,value);review.append(node('strong',name,'break-text'),node('p',`Trecho alterado a partir da linha ${diff.first+1} · ${diff.removed.length} anterior(es) / ${diff.added.length} nova(s)`,'small muted'));for(const [label,lines,sign] of [['Antes',diff.removed,'−'],['Depois',diff.added,'+']]){const d=node('details','','github-disclosure');d.open=true;d.append(node('summary',label),node('pre',lines.slice(0,200).map(l=>sign+' '+l).join('\n')+(lines.length>200?'\n… prévia limitada a 200 linhas':''),'github-code-preview'));review.append(d)}note.textContent='Prévia validada. Confirme o commit para publicar.';publish.disabled=false}catch(e){if(alive()&&revision===rev)note.textContent=e.message}finally{working=false;if(alive())analyze.disabled=false}});
    const publish=managerButton('Publicar commit','check',async()=>{if(!draft||working||!alive()||!message.value.trim())return;const j=draft,rev=revision;working=true;publish.disabled=true;analyze.disabled=true;try{if(!await confirmAction(`Publicar ${path.value} em ${project.repo}, branch ${selected}? O GitHub pode iniciar workflows.`,'Publicar commit')||!alive()||revision!==rev)return;editor.disabled=true;path.disabled=true;draft=null;githubSourceJobs.set(project.repo,j.id);await api(githubManagerUrl(project,'source-commit'),'POST',{id:j.id,message:message.value.trim(),confirm:selected},{timeoutMs:25000});if(!alive())return;await githubJobStatus(project,note,j.id);if(alive())review.append(managerButton('Reabrir branch','updates',()=>void loadTree(null,[])))}catch(e){if(alive())note.textContent=e.message+' Confira o GitHub antes de repetir.'}finally{working=false;if(alive()){analyze.disabled=false;publish.disabled=!draft;editor.disabled=false;path.disabled=false}}});publish.disabled=true;
    editor.addEventListener('input',invalidate);path.addEventListener('input',invalidate);
    preview.replaceChildren(node('h3',entry?'Editar arquivo':'Novo arquivo'),fieldControl('Caminho (inclua pastas para criá-las)',path),githubEditorTools(editor),fieldControl('Mensagem do commit',message),node('p','Até 64 KiB. Não inclua segredos. Pastas são criadas junto com arquivos. A revisão mostra o trecho modificado, não um diff completo. Quebras de linha mistas podem ser normalizadas.','small muted'),analyze,review,publish,note);editor.focus();
  }
  try{const info=await api(githubManagerUrl(project,'info'),'GET',undefined,{timeoutMs:25000});if(!active())return;for(const b of info.branches)known.add(new Option(b.name,b.name));if(!branch.value)branch.value=info.defaultBranch||'';known.value=branch.value;if(!generation)status.textContent='Selecione a branch e toque em Abrir branch.'}catch(e){if(active()&&!generation)status.textContent=e.message}
}
async function showGithubSource(project){
  const session=csrf,box=setGithubRepoSection('github-repo-source');box.textContent='Consultando branches…';
  const active=()=>!!session&&csrf===session&&box.isConnected&&$('github-repo-dialog').open&&githubRepo===project
  try{
    const info=await api(githubManagerUrl(project,'info'),'GET',undefined,{timeoutMs:25000});if(!active())return;box.replaceChildren();
    box.append(node('p',`${info.private?'Privado':'Público'} · branch padrão: ${info.defaultBranch||'Não informada'}${info.archived?' · Arquivado':''}`,'small muted'))
    box.append(managerButton('Explorar arquivos e README','folder',()=>void showGithubExplorer(project)));
    const destination=githubSourceStage(1,'Branch de destino'),upload=githubSourceStage(2,'Arquivo ZIP'),review=githubSourceStage(3,'Revisão e publicação');box.append(destination,upload,review)
    const branch=inputControl('text',info.defaultBranch||'');branch.maxLength=150;const known=node('select');known.add(new Option('Selecionar branch carregada',''));for(const b of info.branches)known.add(new Option(b.name+(b.protected?' (protegida)':''),b.name));known.value=branch.value;
    const branchSearch=inputControl('search');branchSearch.placeholder='Pesquisar branches carregadas';branchSearch.setAttribute('aria-label','Pesquisar branches carregadas');branchSearch.addEventListener('input',()=>{const q=branchSearch.value.trim().toLowerCase();for(const o of known.options)o.hidden=!!o.value&&!!q&&!o.value.toLowerCase().includes(q)&&o.value!==branch.value});
    const download=managerButton('Baixar código','backup',()=>{if(branch.value.trim())window.open(githubManagerUrl(project,'download',{kind:'source',ref:branch.value.trim()}),'_blank','noopener,noreferrer')});destination.append(fieldControl('Pesquisar branch',branchSearch),fieldControl('Branches carregadas (até 30)',known),fieldControl('Destino / origem (editável)',branch),download)
    const newBranch=inputControl();newBranch.maxLength=150;const branchStatus=node('p','','small');branchStatus.setAttribute('role','status');
    let busy=false,revision=0,approvedPreview=null;
    const create=managerButton('Criar branch','plus',async()=>{const name=newBranch.value.trim(),from=branch.value.trim();if(busy||!name||!from||!active())return;lock(true);try{if(!await confirmAction(`Criar ${name} a partir de ${from}?`,'Criar')||!active())return;const r=await api(githubManagerUrl(project,'branches'),'POST',{name,from},{timeoutMs:25000});if(!active())return;if(!r.created)throw Error('Criação não confirmada. Atualize a tela.');branchStatus.textContent='Branch criada.';known.add(new Option(name,name));branch.value=name;known.value=name;newBranch.value='';invalidate()}catch(e){if(active())branchStatus.textContent=e.message}finally{lock(false)}});
    const branchTools=node('details','','github-disclosure');branchTools.append(node('summary','Criar nova branch'),fieldControl('Nome da nova branch',newBranch),create,branchStatus);destination.append(branchTools)
    const file=node('input');file.type='file';file.accept='.zip,application/zip';const fileNote=node('p','Nenhum ZIP selecionado.','small muted break-text');const strip=inputControl('checkbox');const stripLabel=fieldControl('Remover única pasta raiz do ZIP',strip);stripLabel.className='github-source-check';
    const message=inputControl('text','Atualizar código-fonte');message.maxLength=250;const result=node('div','','hosting-stages');const feedback=node('p','','small break-text');feedback.setAttribute('role','status');const reviewHint=node('p','Analise o ZIP para revisar os arquivos antes de publicar.','small muted');
    const history=node('details','','github-disclosure'),historyBody=node('div');history.append(node('summary','Publicações observadas nesta sessão'),historyBody);const refreshHistory=()=>githubRenderPublicationHistory(historyBody,project.repo);refreshHistory();
    const commit=managerButton('Publicar commit','check',async()=>{const j=approvedPreview,at=revision,msg=message.value.trim();if(busy||!active()||!j||!msg||!j.changes.length||info.archived)return;lock(true);try{
      if(!await confirmAction(`Enviar ${j.changes.length} arquivo(s) a ${project.repo}, branch ${j.branch}? Arquivos ausentes no ZIP serão preservados. O GitHub pode iniciar workflows.`,'Publicar commit')||!active()||at!==revision||approvedPreview!==j)return
      approvedPreview=null;githubSourceJobs.set(project.repo,j.id);feedback.textContent='Solicitando publicação…';const started=await api(githubManagerUrl(project,'source-commit'),'POST',{id:j.id,message:msg,confirm:j.branch},{timeoutMs:20000});if(!active())return;githubPublicationHistory=githubRememberPublication(githubPublicationHistory,project.repo,started,Date.now());refreshHistory();await githubJobStatus(project,feedback,j.id,refreshHistory)
    }catch(e){if(active())feedback.textContent=e.message+' Confira o status antes de repetir.'}finally{lock(false)}});commit.classList.remove('outline');commit.disabled=true;
    const status=managerButton('Consultar último envio','activity',async()=>{const id=githubSourceJobs.get(project.repo);if(!id||busy||!active())return;lock(true);try{await githubJobStatus(project,feedback,id,refreshHistory)}catch(e){if(active())feedback.textContent=e.message}finally{lock(false)}});
    function lock(value){busy=value;for(const el of [branch,known,branchSearch,newBranch,file,strip,message,download])el.disabled=value;create.disabled=value||info.archived;preview.disabled=value||info.archived||!file.files[0]||!branch.value.trim();commit.disabled=value||info.archived||!approvedPreview||!approvedPreview.changes.length||!message.value.trim();status.disabled=value||!githubSourceJobs.has(project.repo)}
    function invalidate(){revision++;approvedPreview=null;result.replaceChildren();reviewHint.hidden=false;feedback.textContent='';lock(busy)}
    known.addEventListener('change',()=>{if(known.value)branch.value=known.value;invalidate()});branch.addEventListener('input',()=>{known.value=branch.value;invalidate()});strip.addEventListener('change',invalidate);file.addEventListener('change',()=>{fileNote.textContent=file.files[0]?`${file.files[0].name} · ${(file.files[0].size/1048576).toFixed(2)} MiB`:'Nenhum ZIP selecionado.';invalidate()});message.addEventListener('input',()=>lock(busy))
    function renderReview(j){
      result.replaceChildren();const counts=githubReviewCounts(j),metrics=node('div','','github-review-grid');for(const [title,n] of [['Novos',counts.added],['Alterados',counts.modified],['Iguais',counts.unchanged],['Ignorados',counts.ignored]])metrics.append(githubRepoMetaCard(title,String(n)));result.append(metrics,node('p',`Branch ${j.branch} · base ${j.base.slice(0,12)}`,'small muted break-text'))
      const meta=node('div','','github-fact-grid');for(const [k,label] of [['version','Versão'],['versionCode','versionCode'],['packageId','Pacote']])meta.append(githubRepoMetaCard(label,(j.metadata[k]||[]).join(', ')||'Não identificado'));result.append(meta)
      if(Object.values(j.metadata).some(v=>v.length>1))result.append(node('p','Há mais de um valor de metadados no ZIP. Confira antes de publicar.','small bad'))
      const files=node('details','','github-disclosure');files.open=true;const filter=node('select');filter.setAttribute('aria-label','Filtrar alterações');for(const [k,t] of [['all','Todos os alterados'],['added','Novos'],['modified','Modificados'],['ignored','Ignorados']])filter.add(new Option(t,k));const search=inputControl('search');search.placeholder='Pesquisar caminho';search.setAttribute('aria-label','Pesquisar caminho de arquivo');const list=node('div','','github-review-files'),count=node('p','','small muted');let visible=100;
      const more=managerButton('Mostrar mais','plus',()=>{visible+=100;render()});const render=()=>{const matches=githubReviewFilter(j,filter.value,search.value);list.replaceChildren(...matches.slice(0,visible).map(c=>{const r=node('div','','github-review-file');r.append(node('span',c.operation==='added'?'+':c.operation==='modified'?'~':'–',c.operation==='added'?'good':'muted'),node('span',c.path,'break-text'));return r}));count.textContent=`${Math.min(visible,matches.length)} de ${matches.length} arquivos`;more.hidden=matches.length<=visible};for(const el of [filter,search])el.addEventListener(el===filter?'change':'input',()=>{visible=100;render()});files.append(node('summary','Conferir caminhos dos arquivos'),filter,search,count,list,more);result.append(files);render();reviewHint.hidden=true
    }
    const preview=managerButton('Analisar ZIP','file',async()=>{const selected=file.files[0],target=branch.value.trim(),stripRoot=strip.checked;if(busy||!active()||!selected||!target||info.archived)return;if(selected.size>32*1024*1024){feedback.textContent='Limite de 32 MiB.';return}invalidate();const at=revision;lock(true);feedback.textContent='Enviando e comparando arquivos…';try{const response=await fetch(githubManagerUrl(project,'source-preview',{branch:target,strip:stripRoot?'1':'0'}),{method:'POST',headers:{'Content-Type':'application/zip','X-CSRF-Token':session},body:selected,credentials:'same-origin',signal:AbortSignal.timeout(125000)});const j=await response.json().catch(()=>({}));if(!response.ok)throw new Error(j.error||`HTTP ${response.status}. Confira o limite de upload do painel.`);if(!active()||at!==revision||j.branch!==target)return;renderReview(j);approvedPreview=j;feedback.textContent=j.changes.length?'Prévia pronta. Confira os arquivos e confirme a publicação.':'Nenhuma diferença para publicar.'}catch(e){if(active())feedback.textContent=e.message}finally{lock(false)}});preview.classList.remove('outline');
    upload.append(fieldControl('Arquivo ZIP',file),fileNote,stripLabel,node('p','Limite: 32 MiB descompactados, 8 MiB por arquivo, 3.000 arquivos. Arquivos ausentes serão preservados. A proteção por nomes não detecta todos os segredos embutidos no código.','small muted'),preview)
    review.append(reviewHint,result,fieldControl('Mensagem do commit',message),commit,feedback,status);box.append(history);lock(false)
  }catch(e){if(active())box.textContent=e.message}
}
$('github-repo-source').addEventListener('click',()=>{if(githubRepo)void showGithubSource(githubRepo)})
async function removeGithubItem(project,kind,id,label,refresh){if(!await confirmAction(`Excluir ${label} de ${project.repo}? Esta operação não pode ser desfeita.`,'Excluir'))return;await api(githubManagerUrl(project,'remove'),'POST',{kind,id,confirm:`${kind}:${id}`});await refresh()}
async function showGithubReleases(project,page=1){
  if(githubRepo!==project||!$('github-repo-dialog').open)return;const area=setGithubRepoSection('github-repo-manage');area.textContent='Consultando Releases…';
  try{const data=await api(githubManagerUrl(project,'releases',{page}));if(!area.isConnected)return;area.replaceChildren(node('h3','Releases · página '+page));if(!data.releases.length)area.append(node('p','Nenhuma Release.','small'));const releaseFilter=node('select');releaseFilter.setAttribute('aria-label','Filtrar releases nesta página');for(const [value,label] of [['all','Todas as releases'],['published','Publicadas'],['draft','Rascunhos'],['preview','Pré-Releases']])releaseFilter.add(new Option(label,value));const releaseList=node('div','','hosting-stages');if(data.releases.length)area.append(releaseFilter,releaseList);const empty=node('p','Nenhuma release neste filtro.','small muted');empty.hidden=true;releaseList.append(empty);
    for(const r of data.releases){const card=node('article','','panel github-release-card'),header=node('div','','github-section-heading'),title=node('div','','github-asset-name'),feedback=node('p','','small');feedback.setAttribute('role','status');title.append(node('strong',r.tag||`Release ${r.id}`,'break-text'),node('span',r.draft?'Rascunho':r.prerelease?'Pré-Release':'Publicada','small muted'));header.append(title,githubIconLink(githubManagerUrl(project,'download',{kind:'source',ref:r.tag}),'Baixar código-fonte ZIP'),githubIconButton('Excluir Release '+r.tag,'trash',async()=>{try{await removeGithubItem(project,'release',r.id,r.tag,()=>area.isConnected&&showGithubReleases(project,page))}catch(e){feedback.textContent=e.message}}));card.append(header);
      const details=node('details','','github-disclosure');details.append(node('summary',`${r.assets.length} arquivo(s)`));githubGroupedAssets(details,r.assets,a=>githubAssetRow(a,githubManagerUrl(project,'download',{kind:'asset',id:a.id}),async()=>{try{await removeGithubItem(project,'asset',a.id,a.name,()=>area.isConnected&&showGithubReleases(project,page))}catch(e){feedback.textContent=e.message}}));card.append(details,feedback);card.dataset.releaseState=r.draft?'draft':r.prerelease?'preview':'published';releaseList.append(card)}
    releaseFilter.addEventListener('change',()=>{let count=0;for(const card of releaseList.querySelectorAll('[data-release-state]')){card.hidden=releaseFilter.value!=='all'&&card.dataset.releaseState!==releaseFilter.value;if(!card.hidden)count++}empty.hidden=count>0});
    const nav=node('div','','github-pagination'),prev=managerButton('Anterior','list',()=>showGithubReleases(project,page-1)),next=managerButton('Próxima','list',()=>showGithubReleases(project,page+1));prev.disabled=page<=1;next.disabled=!data.hasNext||page>=100;nav.append(prev,next);area.append(nav)
  }catch(e){if(area.isConnected)area.textContent=e.message}}
$('github-repo-manage').addEventListener('click',()=>{if(githubRepo)void showGithubReleases(githubRepo)})
async function showGithubArtifacts(project,run,panel){let area=panel.querySelector('.github-artifacts');if(!area){area=node('div','','hosting-stages github-artifacts');panel.append(area)}area.textContent='Consultando artefatos…';try{const data=await api(githubManagerUrl(project,'artifacts',{run}));if(!area.isConnected)return;area.replaceChildren(node('h3','Artefatos'));if(!data.artifacts.length)area.append(node('p','Nenhum artefato.','small'));for(const a of data.artifacts){const feedback=node('p','','small');feedback.setAttribute('role','status');area.append(githubAssetRow(a,githubManagerUrl(project,'download',{kind:'artifact',id:a.id}),async()=>{try{await removeGithubItem(project,'artifact',a.id,a.name,()=>area.isConnected&&showGithubArtifacts(project,run,panel))}catch(e){feedback.textContent=e.message}}),feedback)}}catch(e){if(area.isConnected)area.textContent=e.message}}


// MongoDB: explicit JSON types and confirmation, no direct driver or password in browser.
const mongoWriteDialog=$('mongo-write-dialog'),mongoWriteOp=$('mongo-write-op');let mongoWriteDatabase='alsistemas'
function mongoWriteFields(){const op=mongoWriteOp.value;$('mongo-write-id-box').hidden=!['replace','delete'].includes(op);$('mongo-write-data-box').hidden=!['insert','replace','createIndex','dropIndex'].includes(op);$('mongo-write-file-box').hidden=op!=='insert';$('mongo-write-unique-box').hidden=op!=='createIndex';$('mongo-write-data-label').textContent=op==='createIndex'?'Campos do índice JSON (ex.: {"nome":1})':op==='dropIndex'?'Nome exato do índice':op==='replace'?'Documento JSON completo sem _id':'Objeto ou array JSON (até 50 documentos)'}
function openMongoWrite(create){$('mongo-write-form').reset();mongoWriteDatabase=mongoDatabase;$('mongo-write-title').textContent='MongoDB · '+mongoDatabase;$('mongo-write-name').value=create?'':mongoCollection;$('mongo-write-name').readOnly=!create;for(const o of mongoWriteOp.options)o.disabled=create?o.value!=='createCollection':o.value==='createCollection';mongoWriteOp.value=create?'createCollection':'insert';$('mongo-write-feedback').textContent='';mongoWriteFields();mongoWriteDialog.showModal()}
$('mongo-create-collection').addEventListener('click',()=>openMongoWrite(true));$('mongo-write').addEventListener('click',()=>openMongoWrite(false));mongoWriteOp.addEventListener('change',mongoWriteFields);
$('mongo-write-file').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;if(f.size>48000){$('mongo-write-feedback').textContent='Arquivo acima de 48 KB.';return}try{$('mongo-write-data').value=await f.text()}catch{$('mongo-write-feedback').textContent='Falha ao ler o arquivo.'}})
$('mongo-write-form').addEventListener('submit',async e=>{e.preventDefault();const op=mongoWriteOp.value,collection=$('mongo-write-name').value.trim(),feedback=$('mongo-write-feedback'),button=$('mongo-write-submit');if(button.disabled)return;const payload={database:mongoWriteDatabase,collection,operation:op,confirm:op+':'+collection};try{const raw=$('mongo-write-data').value;if(['insert','replace'].includes(op))payload.document=JSON.parse(raw);if(op==='createIndex'){payload.keys=JSON.parse(raw);payload.unique=$('mongo-write-unique').checked}if(op==='dropIndex')payload.index=raw.trim();if(['replace','delete'].includes(op)){payload.idType=$('mongo-write-id-type').value;payload.id=payload.idType==='objectId'?$('mongo-write-id').value.trim():JSON.parse($('mongo-write-id').value)}if(!await confirmAction(`${mongoWriteOp.selectedOptions[0].textContent} em ${mongoWriteDatabase}.${collection}? ${['dropCollection','delete','replace','dropIndex'].includes(op)?'Esta alteração pode causar perda de dados.':''}`,'Confirmar operação'))return;button.disabled=true;const r=await api('/api/mongo/mutate','POST',payload,{timeoutMs:25000});feedback.textContent='Resultado: '+JSON.stringify(r);if(['createCollection','dropCollection'].includes(op))await refreshMongoPage(true);else if(mongoCollection===collection)await loadMongoDetail(['createIndex','dropIndex'].includes(op)?'indexes':'documents',1)}catch(e){feedback.textContent=e.message}finally{button.disabled=false}})

// Vercel: all requests use the private panel session, never a provider token in the browser.
let vcGeneration=0,vcTeamNext=null,vcProjectNext=null,vcProjects=[],vcProject=null,vcView='deployments',vcNext=null,vcDeployment=null,vcDeployGen=0,vcBusy=false,vcActionBusy=false
const vcDialog=$('vercel-deploy-dialog')
function vcRequest(op,params={},payload){const q=new URLSearchParams({...($('vercel-team').value?{teamId:$('vercel-team').value}:{}),...params});return api('/api/vercel/'+op+'?'+q,payload?'POST':'GET',payload,{timeoutMs:25000})}
const vcActive=gen=>gen===vcGeneration&&currentAppRoute==='vercel'
function vcDate(n){return Number.isFinite(n)?new Date(n).toLocaleString('pt-BR'):'—'}
function vcButton(label,ico,handler){const b=node('button','','outline');b.type='button';b.append(iconGraphic(ico),document.createTextNode(' '+label));b.addEventListener('click',handler);return b}
function vcRenderProjects(){const where=$('vercel-projects');where.replaceChildren();const q=$('vercel-filter').value.trim().toLowerCase();const projects=vcProjects.filter(p=>p.name.toLowerCase().includes(q));for(const p of projects){const card=node('div','','panel');card.append(node('strong',p.name),node('p',[p.framework||'Sem framework informado',p.repository].filter(Boolean).join(' · '),'small muted'),vcButton('Abrir projeto','folder',()=>void vcOpenProject(p)));where.append(card)}if(!projects.length)where.append(node('p','Nenhum projeto nesta seleção.','small muted'));$('vercel-next-projects').hidden=!vcProjectNext}
async function vcTeams(gen,more=false){const result=await vcRequest('teams',more?{until:vcTeamNext}:{});if(!vcActive(gen))return;const select=$('vercel-team');if(!more)select.replaceChildren(new Option('Conta pessoal',''));for(const t of result.items)if(![...select.options].some(o=>o.value===t.id))select.add(new Option(t.name,t.id));vcTeamNext=result.next;$('vercel-more-teams').hidden=!vcTeamNext}
async function vcLoadProjects(gen,more=false){const r=await vcRequest('projects',more?{until:vcProjectNext}:{});if(!vcActive(gen))return;vcProjects=more?[...new Map([...vcProjects,...r.items].map(p=>[p.id,p])).values()]:r.items;vcProjectNext=r.next;vcRenderProjects();$('vercel-note').textContent=`${vcProjects.length} projeto(s) carregado(s)${r.next?' · mais disponíveis':''}.`}
function vcCatalog(){vcProject=null;$('vercel-detail').hidden=true;$('vercel-catalog').hidden=false;vcRenderProjects()}
async function vercelRefresh(){const gen=++vcGeneration;vcBusy=true;vcProjects=[];vcProjectNext=null;vcTeamNext=null;vcCatalog();$('vercel-team').replaceChildren(new Option('Conta pessoal',''));$('vercel-more-teams').hidden=true;$('vercel-account').textContent='Consultando conta…';$('vercel-note').textContent='';try{const a=await vcRequest('account');if(!vcActive(gen))return;$('vercel-account').textContent='Conectado · '+(a.username||a.name||'Conta Vercel');try{await vcTeams(gen)}catch(e){if(vcActive(gen))$('vercel-account').textContent+=' · equipes: '+e.message}if(vcActive(gen))await vcLoadProjects(gen)}catch(e){if(vcActive(gen))$('vercel-note').textContent=e.message}finally{if(gen===vcGeneration)vcBusy=false}}
async function vcScope(){const gen=++vcGeneration;vcBusy=true;vcProjects=[];vcProjectNext=null;vcCatalog();$('vercel-note').textContent='Consultando projetos…';try{await vcLoadProjects(gen)}catch(e){if(vcActive(gen))$('vercel-note').textContent=e.message}finally{if(gen===vcGeneration)vcBusy=false}}
async function vcOpenProject(p){const gen=++vcGeneration;vcProject=p;vcView='deployments';$('vercel-detail').hidden=false;$('vercel-catalog').hidden=true;$('vercel-project-title').textContent=p.name;$('vercel-project-meta').replaceChildren();$('vercel-results').replaceChildren();$('vercel-more').hidden=true;$('vercel-detail-note').textContent='Consultando projeto…';try{const info=await vcRequest('project',{projectId:p.id});if(!vcActive(gen))return;vcProject=info;for(const [k,v] of [['Framework',info.framework],['Repositório',info.repository],['Diretório raiz',info.rootDirectory],['Atualizado',vcDate(info.updatedAt)]])appendLine($('vercel-project-meta'),k,v||'—');await vcLoadView('deployments')}catch(e){if(vcActive(gen))$('vercel-detail-note').textContent=e.message}}
async function vcLoadView(view,more=false){if(!vcProject)return;const gen=++vcGeneration;vcView=view;const where=$('vercel-results');if(!more){where.replaceChildren();vcNext=null}$('vercel-more').hidden=true;$('vercel-detail-note').textContent='Consultando…';try{const r=await vcRequest(view,{projectId:vcProject.id,...(more?{until:vcNext}:{})});if(!vcActive(gen))return;for(const x of r.items){const c=node('div','','panel');if(view==='deployments'){c.append(node('strong',x.name||x.id),node('p',`${x.state||'—'} · ${x.target} · ${vcDate(x.createdAt)}`,'small muted'),vcButton('Detalhes','activity',()=>void vcOpenDeployment(x)))}else if(view==='domains'){c.append(node('strong',x.name),node('p',(x.verified?'Verificado':'Não verificado')+(x.gitBranch?' · '+x.gitBranch:'')+(x.redirect?' · Redireciona para '+x.redirect:''),'small muted'))}else{c.append(node('strong',x.key),node('p',[x.type,...x.target,x.gitBranch].filter(Boolean).join(' · '),'small muted'))}where.append(c)}vcNext=r.next||null;$('vercel-more').hidden=!vcNext;$('vercel-detail-note').textContent=(view==='env'?'Somente nomes e metadados. Valores nunca são enviados ao painel. ':'')+(r.truncated?'Lista limitada a 500 variáveis.':!r.items.length?'Nenhum resultado.':'Consulta concluída.')}catch(e){if(vcActive(gen))$('vercel-detail-note').textContent=e.message}}
function vcRenderDeployment(d){const meta=$('vercel-deploy-meta');meta.replaceChildren();for(const [k,v] of [['Estado',d.state],['Ambiente',d.target],['Criado',vcDate(d.createdAt)],['URL',d.url],['ID',d.id]])appendLine(meta,k,v||'—');$('vercel-cancel').hidden=d.target!=='preview'||!['QUEUED','BUILDING','INITIALIZING'].includes(d.state);$('vercel-redeploy').hidden=d.target!=='preview'}
async function vcOpenDeployment(d){vcDeployment=d;const gen=++vcDeployGen;$('vercel-deploy-title').textContent=d.name||'Deploy';$('vercel-deploy-note').textContent='Consultando…';$('vercel-log-output').textContent='';$('vercel-log-output').hidden=true;$('vercel-log-warning').hidden=true;vcRenderDeployment(d);if(!vcDialog.open)vcDialog.showModal();try{const detail=await vcRequest('deployment',{deploymentId:d.id});if(vcDialog.open&&gen===vcDeployGen){vcDeployment=detail;vcRenderDeployment(detail);$('vercel-deploy-note').textContent='Consulta concluída.'}}catch(e){if(vcDialog.open&&gen===vcDeployGen)$('vercel-deploy-note').textContent=e.message}}
async function vcAction(op){if(vcActionBusy||!vcDeployment||!vcProject)return;vcActionBusy=true;const gen=vcDeployGen,d=vcDeployment,projectId=vcProject.id;try{if(!await confirmAction(op==='cancel'?'Cancelar este deploy em execução?':'Criar um novo deploy de Preview a partir deste deploy? Não publica em produção.',op==='cancel'?'Cancelar deploy':'Redeploy Preview')||!vcDialog.open||gen!==vcDeployGen)return;$('vercel-deploy-note').textContent='Enviando solicitação…';const r=await vcRequest(op,{projectId,deploymentId:d.id},{confirm:op==='cancel'?'CANCELAR':'PREVIEW'});if(vcDialog.open&&gen===vcDeployGen)$('vercel-deploy-note').textContent='Solicitação aceita. Atualize para confirmar o estado.'+(r.id?' ID: '+r.id:'')}catch(e){if(vcDialog.open&&gen===vcDeployGen)$('vercel-deploy-note').textContent=e.message}finally{vcActionBusy=false}}
$('vercel-config').addEventListener('click',()=>{navigateApp('apis');openProvider('vercel')});$('vercel-refresh').addEventListener('click',()=>void vercelRefresh());$('vercel-team').addEventListener('change',()=>void vcScope());$('vercel-filter').addEventListener('input',vcRenderProjects);$('vercel-more-teams').addEventListener('click',async()=>{if(vcBusy||!vcTeamNext)return;vcBusy=true;const gen=vcGeneration;try{await vcTeams(gen,true)}catch(e){if(vcActive(gen))$('vercel-note').textContent=e.message}finally{if(gen===vcGeneration)vcBusy=false}});$('vercel-next-projects').addEventListener('click',async()=>{if(vcBusy||!vcProjectNext)return;vcBusy=true;const gen=vcGeneration;try{await vcLoadProjects(gen,true)}catch(e){if(vcActive(gen))$('vercel-note').textContent=e.message}finally{if(gen===vcGeneration)vcBusy=false}});$('vercel-back').addEventListener('click',()=>{vcGeneration++;vcBusy=false;vcCatalog()});$('vercel-detail-refresh').addEventListener('click',()=>{if(vcProject)void vcOpenProject(vcProject)});for(const [id,v] of [['vercel-deploys','deployments'],['vercel-domains','domains'],['vercel-env','env']])$(id).addEventListener('click',()=>void vcLoadView(v));$('vercel-more').addEventListener('click',()=>{if(vcNext)void vcLoadView(vcView,true)});$('vercel-deploy-refresh').addEventListener('click',()=>{if(vcDeployment&&!vcActionBusy)void vcOpenDeployment(vcDeployment)});$('vercel-cancel').addEventListener('click',()=>void vcAction('cancel'));$('vercel-redeploy').addEventListener('click',()=>void vcAction('redeploy'));$('vercel-logs').addEventListener('click',async()=>{if(!vcDeployment||vcActionBusy)return;const gen=vcDeployGen;$('vercel-logs').disabled=true;$('vercel-deploy-note').textContent='Consultando logs…';try{const r=await vcRequest('events',{deploymentId:vcDeployment.id});if(vcDialog.open&&gen===vcDeployGen){$('vercel-log-output').textContent=r.items.map(e=>`${vcDate(e.createdAt)} ${e.text}`).join('\n')||'Nenhum evento retornado.';$('vercel-log-warning').hidden=false;$('vercel-log-output').hidden=false;$('vercel-deploy-note').textContent='Até 200 eventos recentes.'}}catch(e){if(vcDialog.open&&gen===vcDeployGen)$('vercel-deploy-note').textContent=e.message}finally{$('vercel-logs').disabled=false}});vcDialog.addEventListener('close',()=>{vcDeployGen++;vcDeployment=null;$('vercel-log-output').textContent='';$('vercel-log-output').hidden=true})

// Central de Sincronização: metadados de dispositivos, sessão administrativa e token de uso único na tela.
let syncGeneration=0, syncBusy=false, syncHistoryGeneration=0, syncBackupGeneration=0, syncBackupBusy=false
function syncQrClear(){window.AlSyncQr?.clear($('sync-token-qr'));$('sync-token-qr-note').textContent='';$('sync-copy-note').textContent=''}
function syncClear(){syncQrClear();syncGeneration++;syncHistoryGeneration++;syncBackupGeneration++;$('sync-backup-items').replaceChildren();$('sync-backup-note').textContent='';$('sync-history-items').replaceChildren();$('sync-history-note').textContent='';$('sync-token').value='';$('sync-token-expiry').textContent='';for(const name of ['sync-app-dialog','sync-device-dialog','sync-token-dialog','sync-history-dialog','sync-backup-dialog'])if($(name).open)$(name).close();for(const name of ['sync-summary','sync-apps','sync-devices','sync-app-select'])$(name).replaceChildren();$('sync-enroll-open').disabled=true;$('sync-note').textContent=''}
function syncActive(session){return !!csrf&&csrf===session&&currentAppRoute==='sync'}
async function syncRefresh(){const gen=++syncGeneration,session=csrf;$('sync-note').textContent='Consultando Atlas…';$('sync-enroll-open').disabled=true;try{const r=await api('/api/sync/admin/overview','GET',undefined,{timeoutMs:15000});if(gen!==syncGeneration||!syncActive(session))return;const summary=$('sync-summary'),apps=$('sync-apps'),devices=$('sync-devices'),select=$('sync-app-select');for(const elem of [summary,apps,devices,select])elem.replaceChildren();for(const [label,value] of [['Aplicativos',r.applications.length],['Dispositivos',r.devices.length],['Comunicação recente (10 min)',r.devices.filter(d=>d.status==='recente').length],['Alertas ativos',r.devices.reduce((n,d)=>n+(d.alerts||[]).length,0)],['Pendências informadas',r.devices.filter(d=>!d.revokedAt&&d.report).reduce((n,d)=>n+d.report.pending,0)]])appendLine(summary,label,String(value));for(const a of r.applications){appendLine(apps,a.name,a._id);appendLine(apps,'Revisão das preferências',String(a.settingsRevision||0));appendLine(apps,'Última alteração',a.settingsUpdatedAt?new Date(a.settingsUpdatedAt).toLocaleString('pt-BR'):'Ainda não sincronizadas');appendLine(apps,'Backups',String(a.backupCount||0));const b=node('button','Gerenciar backups','outline');b.type='button';b.onclick=()=>void syncBackups(a);apps.append(b);select.add(new Option(a.name,a._id))}if(!r.applications.length)apps.append(node('p','Nenhum aplicativo cadastrado.','small muted'));$('sync-enroll-open').disabled=!r.applications.length;syncMethod();for(const d of r.devices){const c=node('div','','panel');c.append(node('strong',d.label),node('p',`${d.appId} · ${d.status}`,'small muted'));appendLine(c,'Último relatório',d.lastSeen?new Date(d.lastSeen).toLocaleString('pt-BR'):'Ainda não recebido');if(d.report){for(const [k,v] of [['Versão',d.report.appVersion],['Estado informado',d.report.state],['Enviados',d.report.sent],['Recebidos',d.report.received],['Pendentes',d.report.pending]])appendLine(c,k,String(v))}if(d.telemetry&&!d.revokedAt){const t=d.telemetry,net={wifi:'Wi-Fi',mobile:'Rede móvel',ethernet:'Ethernet',other:'Outra',unknown:'Desconhecida',offline:'Offline'};appendLine(c,'Bateria',t.batteryPercent===null?'Não informada':`${t.batteryPercent}%${t.batteryPercent<=15?' · baixa':''}`);appendLine(c,'Carregamento',t.charging===null?'Não informado':t.charging?'Carregando':'Não carregando');appendLine(c,'Temperatura da bateria',t.batteryTemperatureC===null?'Não informada':`${t.batteryTemperatureC} °C`);appendLine(c,'Rede informada',net[t.network]||'Desconhecida');appendLine(c,'Amostra de telemetria',new Date(t.serverTime).toLocaleString('pt-BR'))}else{appendLine(c,'Telemetria','Não disponível ou desativada')}const alertLabels={no_recent_report:'Sem relatório dentro do limite de alerta',low_battery:'Bateria baixa (amostra recente)',sync_error:'Última sincronização com erro'};for(const alert of d.alerts||[])appendLine(c,'Alerta',alertLabels[alert]||alert);const h=node('button','Histórico','outline');h.type='button';h.onclick=()=>void syncHistory(d);c.append(h);if(!d.revokedAt){const b=node('button','Revogar vínculo','outline');b.type='button';b.onclick=()=>void syncMutation('revoke',{deviceId:d._id,confirm:'REVOGAR'},null,`Revogar a credencial de ${d.label}?`);c.append(b)}devices.append(c)}if(!r.devices.length)devices.append(node('p','Nenhum dispositivo vinculado.','small muted'));$('sync-note').textContent='Atlas consultado. Contadores são declarados pelo aplicativo. Preferências autorizadas possuem revisão própria. Indicadores opcionais: última amostra e histórico técnico autorizado, sem histórico de rede ou localização.'}catch(e){if(gen===syncGeneration&&syncActive(session)){for(const name of ['sync-summary','sync-apps','sync-devices','sync-app-select'])$(name).replaceChildren();$('sync-note').textContent=e.message}}}
async function syncMutation(op,payload,dialog,confirmation){if(syncBusy)return;syncBusy=true;const session=csrf;try{if(confirmation&&!await confirmAction(confirmation,'Confirmar'))return;if(!syncActive(session))return;const r=await api('/api/sync/admin/'+op,'POST',payload,{timeoutMs:20000});if(!syncActive(session))return;if(dialog?.open)dialog.close();if(op==='devices'||op==='invites'){$('sync-token-title').textContent=op==='invites'?'Convite temporário de uso único':'Credencial técnica individual';$('sync-token-description').textContent=op==='invites'?'No mesmo celular, copie o código e volte ao Sentinela para colar. Em outro aparelho, use o QR quando disponível. Não compartilhe o convite.':'Credencial técnica para outros clientes. Não cole no campo de convite do Sentinela. Proteja este segredo.';$('sync-token-label').textContent=op==='invites'?'Código do convite':'Credencial técnica';$('sync-token-copy').textContent=op==='invites'?'Copiar código do convite':'Copiar credencial técnica';$('sync-token').value=r.code||r.token;$('sync-token-expiry').textContent='Expira em '+new Date(r.expiresAt).toLocaleString('pt-BR');syncQrClear();if(op==='invites'&&payload.appId==='uai-sentinela'){try{if(window.AlSyncQr?.draw($('sync-token-qr'),r.code))$('sync-token-qr-note').textContent='Leia no Sentinela em AL Sistemas → Ler QR Code do convite. Não compartilhe este QR.';else $('sync-token-qr-note').textContent='QR indisponível. Use Copiar código do convite.'}catch{syncQrClear();$('sync-token-qr-note').textContent='QR indisponível. Use Copiar código do convite.'}}$('sync-token-dialog').showModal()}await syncRefresh()}catch(e){if(syncActive(session))notice(e.message,true)}finally{syncBusy=false}}
$('sync-refresh').onclick=()=>void syncRefresh()
$('sync-app-form').onsubmit=e=>{e.preventDefault();void syncMutation('applications',Object.fromEntries(new FormData(e.target)),$('sync-app-dialog'))}
function syncMethod(){const sentinela=$('sync-app-select').value==='uai-sentinela',mode=$('sync-mode');if(sentinela)mode.value='invites';$('sync-method-wrap').hidden=sentinela;mode.disabled=sentinela;$('sync-generate').textContent=sentinela?'Gerar convite / QR Code':mode.value==='devices'?'Gerar credencial técnica':'Gerar convite';$('sync-method-note').textContent=sentinela?'Sentinela: apenas convite temporário. A credencial de 90 dias é criada automaticamente ao confirmar no celular.':''}
$('sync-app-select').addEventListener('change',syncMethod);$('sync-mode').addEventListener('change',syncMethod);$('sync-enroll-open').addEventListener('click',()=>{$('sync-mode').value='invites';syncMethod()});
$('sync-device-form').onsubmit=e=>{e.preventDefault();const {mode,...fields}=Object.fromEntries(new FormData(e.target));void syncMutation(fields.appId==='uai-sentinela'?'invites':mode||'invites',{...fields,confirm:'VINCULAR'},$('sync-device-dialog'))}
$('sync-token-copy').addEventListener('click',async()=>{const field=$('sync-token'),value=field.value,dialog=$('sync-token-dialog');if(!dialog.open||!value)return;try{await navigator.clipboard.writeText(value);if(dialog.open&&field.value===value)$('sync-copy-note').textContent='Copiado. Cole no aplicativo autorizado e limpe a área de transferência.'}catch{if(dialog.open&&field.value===value){field.focus();field.select();$('sync-copy-note').textContent='Cópia automática indisponível. Use Copiar no menu do navegador.'}}})
$('sync-token-dialog').addEventListener('close',()=>{syncQrClear();$('sync-token').value='';$('sync-token-expiry').textContent=''})

async function syncHistory(d){const gen=++syncHistoryGeneration,session=csrf,dialog=$('sync-history-dialog'),items=$('sync-history-items'),note=$('sync-history-note');items.replaceChildren();note.textContent='Consultando…';if(!dialog.open)dialog.showModal();try{const r=await api('/api/sync/admin/history?deviceId='+encodeURIComponent(d._id),'GET',undefined,{timeoutMs:15000});if(!dialog.open||gen!==syncHistoryGeneration||!syncActive(session))return;note.textContent=r.label+' · até '+r.limit+' relatórios novos, sem duplicatas';for(const e of r.items){const c=node('div','','panel');c.append(node('strong',new Date(e.serverTime).toLocaleString('pt-BR')));appendLine(c,'Sequência',String(e.sequence));appendLine(c,'Estado',e.state);appendLine(c,'Versão',e.appVersion);appendLine(c,'Enviados / recebidos / pendentes',`${e.sent} / ${e.received} / ${e.pending}`);items.append(c)}if(!r.items.length)items.append(node('p','Nenhum relatório histórico desde a atualização.','small muted'))}catch(e){if(dialog.open&&gen===syncHistoryGeneration&&syncActive(session))note.textContent=e.message}}
$('sync-history-dialog').addEventListener('close',()=>{syncHistoryGeneration++;$('sync-history-items').replaceChildren();$('sync-history-note').textContent=''})

// Backups de preferências: administração explícita, sem exportar conteúdo ou credenciais.
async function syncBackups(app){
 const gen=++syncBackupGeneration,session=csrf,dialog=$('sync-backup-dialog'),items=$('sync-backup-items'),note=$('sync-backup-note'),create=$('sync-backup-create');
 const active=()=>dialog.open&&gen===syncBackupGeneration&&syncActive(session);
 items.replaceChildren();note.textContent='Consultando backups…';create.disabled=true;create.onclick=null;if(!dialog.open)dialog.showModal();
 try{
  const r=await api('/api/sync/admin/backups?appId='+encodeURIComponent(app._id),'GET',undefined,{timeoutMs:15000});if(!active())return;
  note.textContent=`${app.name} · ${r.items.length}/${r.limit} backups · ${r.bytes} bytes de preferências (estimativa JSON, sem metadados) · revisão atual ${r.settingsRevision}`;
  const mutate=async(op,payload,message)=>{if(syncBackupBusy||!active())return;syncBackupBusy=true;try{if(!await confirmAction(message,'Confirmar')||!active())return;await api('/api/sync/admin/backups/'+op,'POST',{appId:app._id,...payload},{timeoutMs:20000});if(active()){await syncBackups(app);await syncRefresh()}}catch(e){if(active())note.textContent=e.message+' · Feche e reabra para atualizar.'}finally{syncBackupBusy=false}};
  create.disabled=r.items.length>=r.limit;create.onclick=()=>void mutate('create',{baseRevision:r.settingsRevision,confirm:'BACKUP'},'Salvar uma cópia das preferências atuais?');
  for(const b of r.items){const c=node('div','','panel');c.append(node('strong',new Date(b.createdAt).toLocaleString('pt-BR')));appendLine(c,'Revisão de origem',String(b.sourceRevision));appendLine(c,'Tamanho JSON',`${b.bytes} bytes`);const restore=node('button','Restaurar','outline'),del=node('button','Excluir','outline');restore.type=del.type='button';restore.onclick=()=>void mutate('restore',{backupId:b.id,baseRevision:r.settingsRevision,confirm:'RESTAURAR'},'Substituir as preferências compartilhadas deste aplicativo pelo backup? Os dispositivos autorizados receberão a nova revisão quando sincronizarem.');del.onclick=()=>void mutate('delete',{backupId:b.id,backupRevision:r.revision,confirm:'EXCLUIR'},'Excluir definitivamente este backup?');c.append(restore,del);items.append(c)}
  if(!r.items.length)items.append(node('p','Nenhum backup criado.','small muted'));
 }catch(e){if(active())note.textContent=e.message}
}
$('sync-backup-dialog').addEventListener('close',()=>{syncBackupGeneration++;$('sync-backup-items').replaceChildren();$('sync-backup-note').textContent='';$('sync-backup-create').onclick=null;$('sync-backup-create').disabled=true});

// Aparelhos: visualização administrativa dos vínculos existentes, sem nova coleta.
// Independent, read-only overview; do not poll Atlas with the host metrics timer.
let overviewDevicesGeneration = 0
function overviewDevicesClear() {
  overviewDevicesGeneration++
  for (const id of ['overview-devices-stats','overview-devices-distribution','overview-devices-alerts']) $(id).replaceChildren()
  $('overview-devices-status').textContent = 'Aguardando consulta ao Atlas.'
  $('overview-devices-refresh').disabled = false
}
function overviewDevicesSummary(data) {
  if (!Array.isArray(data?.devices) || !Array.isArray(data?.applications)) throw new Error('Resposta de sincronização inválida.')
  const rows=data.devices, active=rows.filter(devicesActiveLink)
  const recent=active.filter(d=>d.status==='recente').length
  const late=active.filter(d=>d.status==='sem comunicação').length
  const waiting=active.filter(d=>d.status==='aguardando').length
  const reports=active.filter(d=>Number.isSafeInteger(d.report?.pending)&&d.report.pending>=0)
  const counts={low_battery:0,no_recent_report:0,sync_error:0,other:0}
  for(const d of active) for(const a of new Set(Array.isArray(d.alerts)?d.alerts:[])) {
    if(['low_battery','no_recent_report','sync_error'].includes(a))counts[a]++
    else counts.other++
  }
  return {total:rows.length,apps:data.applications.length,active:active.length,recent,late,waiting,inactive:rows.length-active.length,
    pending:reports.length?reports.reduce((n,d)=>n+d.report.pending,0):null,reportCount:reports.length,
    counts,alerts:Object.values(counts).reduce((n,v)=>n+v,0)}
}
function overviewDevicesRender(data) {
  const s=overviewDevicesSummary(data), stats=$('overview-devices-stats'), dist=$('overview-devices-distribution'), alerts=$('overview-devices-alerts')
  for(const [label,value] of [['Aplicativos listados',s.apps],['Vínculos listados',s.total],['Recentes (10 min)',s.recent],['Alertas ativos',s.alerts],['Pendências informadas',s.pending??'—'],['Vínculos com contador',s.reportCount]]) {
    const card=node('div','','stat');card.append(node('span',label,'small muted'),node('strong',String(value)));stats.append(card)
  }
  for(const [label,count] of [['Recentes',s.recent],['Atrasados',s.late],['Sem primeiro relatório',s.waiting],['Inativos ou pendentes',s.inactive]]) {
    const row=node('div','','overview-device-bar');const meter=node('progress','');meter.max=Math.max(s.total,1);meter.value=count;meter.setAttribute('aria-label',label+': '+count+' de '+s.total);row.append(node('span',label,'small'),meter,node('strong',String(count),'small'));dist.append(row)
  }
  for(const [key,label] of [['low_battery','Bateria baixa'],['no_recent_report','Relatório atrasado'],['sync_error','Erro de sincronização'],['other','Outros alertas']]) if(s.counts[key]) appendLine(alerts,label,String(s.counts[key]))
  if(!s.alerts)alerts.append(node('p',s.active?'Nenhum alerta nos vínculos ativos listados.':'Nenhum vínculo ativo listado.','small muted'))
  $('overview-devices-status').textContent='Consulta: '+new Date().toLocaleString('pt-BR')+'. Até 100 aplicativos e 200 vínculos por consulta. Comunicação recente não significa online. Pendências são declaradas pelos clientes; podem estar desatualizadas.'+(s.total>=200||s.apps>=100?' Limite atingido; o resumo pode ser parcial.':'')
}
async function overviewDevicesRefresh() {
  if(!csrf||currentAppRoute!=='overview')return
  overviewDevicesClear()
  const generation=overviewDevicesGeneration,session=csrf,button=$('overview-devices-refresh')
  const current=()=>generation===overviewDevicesGeneration&&!!csrf&&csrf===session&&currentAppRoute==='overview'
  button.disabled=true;$('overview-devices-status').textContent='Consultando sincronização no Atlas…'
  try {
    const data=await api('/api/sync/admin/overview','GET',undefined,{timeoutMs:15000})
    if(current())overviewDevicesRender(data)
  } catch(error) {
    if(current()){overviewDevicesClear();$('overview-devices-status').textContent='Resumo indisponível. Confira a conexão Atlas em Sincronização ou tente novamente.'}
  } finally {if(current())button.disabled=false}
}
$('overview-devices-refresh').addEventListener('click',()=>void overviewDevicesRefresh())

let devicesSnapshot = null
let devicesDetailGeneration = 0
let devicesSearchOpen = false
let devicesSnapshotAt = null
function devicesSearchVisibility(visible) {
  $('devices-filters').hidden = !visible
  $('devices-search-toggle').setAttribute('aria-expanded',String(visible))
}
function devicesClear({preserveFilters=false}={}) {
  devicesGeneration++
  devicesCloseDetail()
  devicesSnapshot = null
  devicesSnapshotAt = null
  $('devices-refresh').disabled = false
  for (const id of ['devices-summary','devices-list','devices-detail']) $(id).replaceChildren()
  $('devices-note').textContent = ''
  $('devices-count').textContent = ''
  if (!preserveFilters) {
    $('devices-query').value = ''
    $('devices-filter').value = 'all'
    devicesSearchOpen = false
  }
  const dialog=$('devices-filter-dialog'); if(dialog.open) dialog.close()
  devicesSearchVisibility(false)
  $('devices-search-toggle').disabled = true
  $('devices-filter-open').disabled = true
  $('devices-filter-open').setAttribute('aria-pressed','false')
  $('devices-list').hidden = false
}
function devicesActiveLink(d) {
  return !d.revokedAt && !d.pairingPending && ['recente','sem comunicação','aguardando'].includes(d.status)
}
function devicesSearchText(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
}
function devicesCloseDetail() {
  devicesDetailGeneration++
  const dialog=$('devices-detail-dialog')
  if(dialog.open)dialog.close()
  devicesResetDetail()
}
function devicesResetDetail() {
  $('devices-detail').replaceChildren()
  $('devices-detail-title').textContent='Detalhes do vínculo'
  $('devices-detail-subtitle').textContent=''
}
function devicesOpen(d, appName, initialCategory='info') {
  if (!devicesSnapshot || !devicesSnapshot.devices.includes(d) || currentAppRoute !== 'devices' || !csrf) return
  const dialog=$('devices-detail-dialog'), detail=$('devices-detail'), generation=++devicesDetailGeneration, session=csrf
  const active=()=>generation===devicesDetailGeneration && csrf===session && currentAppRoute==='devices' && dialog.open
  detail.replaceChildren()
  $('devices-detail-title').textContent=d.label
  $('devices-detail-subtitle').textContent=appName+' · '+d.status
  const categories=node('div','','device-category-grid'), panels=node('div','','device-category-panels')
  categories.setAttribute('role','group');categories.setAttribute('aria-label','Categorias do aparelho')
  detail.append(categories,panels)
  const tabs=[]
  const selectCategory=entry=>{for(const tab of tabs){const selected=tab===entry;tab.panel.hidden=!selected;tab.button.setAttribute('aria-pressed',String(selected))}}
  const section = (label,short,iconName) => {
    const c=node('section','','device-detail-section'), button=node('button','','outline device-category');button.type='button'
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');icon.setAttribute('class','icon');icon.setAttribute('aria-hidden','true')
    const use=document.createElementNS('http://www.w3.org/2000/svg','use');use.setAttribute('href','#i-'+iconName);icon.append(use)
    c.id='device-category-'+tabs.length;button.setAttribute('aria-controls',c.id);button.append(icon,node('span',short))
    c.append(node('h3',label));panels.append(c);categories.append(button)
    const entry={button,panel:c,key:iconName};tabs.push(entry);button.onclick=()=>{if(active())selectCategory(entry)};selectCategory(tabs[0]);return c
  }
  const info=section('Informações do vínculo','Informações','info')
  appendLine(info,'Aplicativo cadastrado',d.appId);appendLine(info,'Cadastro',devicesDate(d.createdAt));appendLine(info,'Validade da credencial',devicesDate(d.expiresAt));appendLine(info,'Último relatório',devicesDate(d.lastSeen))
  const allowed=devicesActiveLink(d)
  const t=allowed?d.telemetry:null, r=allowed?d.report:null
  const battery=section('Bateria','Bateria','battery')
  const nets={wifi:'Wi-Fi',mobile:'Rede móvel',ethernet:'Ethernet',other:'Outra',unknown:'Desconhecida',offline:'Offline'}
  if(t){appendLine(battery,'Carga',Number.isInteger(t.batteryPercent)?`${t.batteryPercent}%`:'Não informada');appendLine(battery,'Temperatura',Number.isFinite(t.batteryTemperatureC)?`${t.batteryTemperatureC} °C`:'Não informada');appendLine(battery,'Carregamento',typeof t.charging==='boolean'?(t.charging?'Carregando':'Não carregando'):'Não informado');appendLine(battery,'Amostra recebida',devicesDate(t.serverTime))}
  else battery.append(node('p','Telemetria indisponível ou não autorizada.','small muted'))
  const connection=section('Conexão informada','Conexão','network')
  if(t){appendLine(connection,'Conexão',nets[t.network]||'Não informada');appendLine(connection,'Amostra recebida',devicesDate(t.serverTime))}
  else connection.append(node('p','Telemetria indisponível ou não autorizada.','small muted'))
  connection.append(node('p','Rede declarada na última amostra; não comprova conectividade atual.','small muted'))
  const sync=section('Sincronização','Sincronização','updates')
  if(r){for(const [k,v] of [['Versão do aplicativo',r.appVersion],['Estado informado',r.state],['Sequência',r.sequence],['Enviados',r.sent],['Recebidos',r.received],['Pendentes',r.pending]])appendLine(sync,k,String(v??'Não informado'))}
  else sync.append(node('p','Relatório atual indisponível.','small muted'))
  const alerts=section('Alertas','Alertas','alert')
  for(const a of allowed?(d.alerts||[]):[]) {
    const [label,description]=devicesAlertInfo(a,d.alertPreferences), item=node('div','','device-alert-item');
    item.append(iconGraphic('alert'),node('div','', 'device-alert-body'));
    item.children[1].append(node('strong',label),node('p',description,'small muted'));alerts.append(item)
  }
  if(!allowed)alerts.append(node('p','Alertas indisponíveis para vínculo inativo.','small muted'))
  else if(!d.alerts?.length)alerts.append(node('p','Nenhum alerta ativo informado.','small muted'))
  alerts.append(node('p','Alertas calculados na última consulta; sem notificações em tempo real.','small muted'))
  if(allowed){
    const prefs={lowBattery:true,lateReport:true,syncError:true,batteryThreshold:15,lateMinutes:10,...d.alertPreferences}
    const settings=node('details','','device-integration-guide');settings.append(node('summary','Configurar alertas'),node('p','Preferências do painel por vínculo; não alteram o aplicativo.','small muted'))
    const switches={};for(const [key,label] of [['lowBattery','Bateria baixa'],['lateReport','Relatório atrasado'],['syncError','Erro de sincronização']]){const line=node('label',''),input=node('input','');input.type='checkbox';input.checked=prefs[key];switches[key]=input;line.append(input,node('span',label));settings.append(line)}
    const threshold=node('input','');threshold.type='number';threshold.min=5;threshold.max=50;threshold.step=1;threshold.value=String(prefs.batteryThreshold);threshold.setAttribute('aria-label','Limite de bateria (%)');const batteryLabel=node('label','Limite de bateria (%)');batteryLabel.append(threshold);settings.append(batteryLabel)
    const late=node('select','');for(const v of [10,30,60,120,240,480,1440,2880]){const o=node('option',v+' min');o.value=String(v);late.append(o)}late.value=String(prefs.lateMinutes);late.setAttribute('aria-label','Atraso para aviso');const lateLabel=node('label','Atraso para aviso');lateLabel.append(late);settings.append(lateLabel)
    const save=node('button','Salvar alertas','outline'),status=node('p','','small muted');save.type='button';status.setAttribute('role','status');settings.append(save,status);alerts.append(settings)
    save.onclick=async()=>{if(!active()||save.disabled)return;const batteryThreshold=Number(threshold.value),lateMinutes=Number(late.value);if(!Number.isInteger(batteryThreshold)||batteryThreshold<5||batteryThreshold>50||![10,30,60,120,240,480,1440,2880].includes(lateMinutes)){status.textContent='Revise os limites.';return}save.disabled=true;try{await api('/api/sync/admin/alert-preferences','POST',{deviceId:d._id,lowBattery:switches.lowBattery.checked,lateReport:switches.lateReport.checked,syncError:switches.syncError.checked,batteryThreshold,lateMinutes});if(!active())return;devicesCloseDetail();await devicesRefresh();if(csrf===session&&currentAppRoute==='devices'&&devicesSnapshot)$('devices-note').textContent+=' · Preferências de alertas salvas.'}catch(e){if(active())status.textContent=e.message}finally{if(active())save.disabled=false}}
  }
  const diagnostic=section('Diagnóstico de sincronização','Diagnóstico','activity')
  const diagnosis=devicesDiagnosis(d), diagnosisSnapshot=node('div')
  for(const [label,value] of diagnosis)appendLine(diagnosisSnapshot,label,value)
  diagnostic.append(diagnosisSnapshot)
  diagnostic.append(node('p','Análise do último relatório disponível. Não executa testes remotos nem comprova conectividade em tempo real.','small muted'))
  const diagnose=node('button','Atualizar diagnóstico','outline'), diagnosticStatus=node('p','','small muted'), diagnosticResult=node('div');diagnose.type='button';diagnosticStatus.setAttribute('role','status');diagnostic.append(diagnose,diagnosticStatus,diagnosticResult)
  diagnose.onclick=async()=>{
    if(!active()||diagnose.disabled)return
    diagnose.disabled=true;diagnosticResult.replaceChildren();diagnosticStatus.textContent='Consultando servidor…'
    try{
      const result=await api('/api/sync/admin/diagnosis?deviceId='+encodeURIComponent(d._id),'GET',undefined,{timeoutMs:15000})
      if(!active())return
      diagnosticStatus.textContent='Consulta concluída em '+devicesDate(result.checkedAt)+'. Não é um teste ao vivo.'
      devicesRenderDiagnosis(diagnosticResult,result);diagnosisSnapshot.hidden=true
    }catch(e){if(active())diagnosticStatus.textContent='Não foi possível consultar o diagnóstico. '+e.message}
    finally{if(active())diagnose.disabled=false}
  }
  const resources=section('Memória e armazenamento','Recursos','disk')
  const location=section('Localização compartilhada','Localização','pin')
  const applications=section('Aplicativos compartilhados','Aplicativos','grid')
  const sampleLoader=(panel,category,render)=>{
    if(!allowed){panel.append(node('p','Dados indisponíveis para vínculo inativo.','small muted'));return}
    const load=node('button',({location:'Consultar localização',resources:'Consultar recursos',applications:'Consultar aplicativos',batteryDetails:'Consultar detalhes da bateria',networkDetails:'Consultar detalhes de rede',healthHistory:'Consultar histórico de recursos',syncPolicy:'Consultar compartilhamento e intervalo'})[category],'outline'), status=node('p','','small muted'), result=node('div');load.type='button';status.setAttribute('role','status');panel.append(load,status,result)
    load.onclick=async()=>{if(!active()||load.disabled)return;load.disabled=true;result.replaceChildren();status.textContent='Consultando…';try{const response=await api('/api/sync/admin/device-sample?deviceId='+encodeURIComponent(d._id)+'&category='+category,'GET',undefined,{timeoutMs:15000});if(!active())return;const sample=response.sample;status.textContent=sample?'Última amostra autorizada. Não é uma leitura ao vivo.':'Nenhuma amostra disponível ou autorizada.';if(sample)render(result,sample)}catch(e){if(active())status.textContent='Não foi possível consultar. '+e.message}finally{if(active())load.disabled=false}}
  }
  sampleLoader(connection,'networkDetails',(panel,m)=>{
    const yesNo=v=>v===true?'Sim':v===false?'Não':'Não informado'
    const speed=v=>Number.isSafeInteger(v)&&v>=0?(v/1000).toLocaleString('pt-BR',{maximumFractionDigits:3})+' Mbps':'Não informado'
    for(const [label,value] of [['Tipo de conexão',nets[m.transport]??'Não informado'],['Internet validada pelo sistema',yesNo(m.validated)],['Rede tarifada',yesNo(m.metered)],['Nível de sinal',Number.isInteger(m.signalLevel)?m.signalLevel+' / 4':'Não informado'],['Estimativa de download',speed(m.downstreamKbps)],['Estimativa de upload',speed(m.upstreamKbps)],['Recebido em',devicesDate(m.serverTime)]])appendLine(panel,label,value)
    panel.append(node('p','Estimativas declaradas pelo sistema, não são teste de velocidade. Não inclui nome da rede, endereços ou operadora.','small muted'))
  })
  const fmtBytes=v=>Number.isSafeInteger(v)&&v>=0?`${(v/1073741824).toLocaleString('pt-BR',{maximumFractionDigits:2})} GiB`:'Não informado'
  sampleLoader(resources,'resources',(panel,m)=>{
    for(const [label,total,available] of [['RAM',m.ramTotalBytes,m.ramAvailableBytes],['Armazenamento',m.storageTotalBytes,m.storageAvailableBytes]]){
      appendLine(panel,label+' total',fmtBytes(total));appendLine(panel,label+' disponível',fmtBytes(available))
      if(Number.isSafeInteger(total)&&total>0&&Number.isSafeInteger(available)&&available>=0&&available<=total){const meter=node('progress','');meter.max=total;meter.value=total-available;meter.setAttribute('aria-label',label+' em uso');panel.append(meter);appendLine(panel,label+' em uso',Math.round(100*(total-available)/total)+'%')}
    }
    appendLine(panel,'Núcleos lógicos',String(m.cpuCores??'Não informado'));appendLine(panel,'Processador',m.cpuModel??'Não informado');appendLine(panel,'Recebido em',devicesDate(m.serverTime))
  })
  location.append(node('p','Amostra compartilhada voluntariamente no aparelho; não inicia rastreamento. Disponível por até 24 horas após a medição.','small muted'))
  sampleLoader(location,'location',(panel,m)=>{
    if(!Number.isFinite(m.latitude)||Math.abs(m.latitude)>90||!Number.isFinite(m.longitude)||Math.abs(m.longitude)>180)return
    appendLine(panel,'Latitude',String(m.latitude));appendLine(panel,'Longitude',String(m.longitude));appendLine(panel,'Precisão',Number.isFinite(m.accuracyM)?`${m.accuracyM} m`:'Não informada');appendLine(panel,'Medição declarada',devicesDate(m.measuredAt));appendLine(panel,'Recebida em',devicesDate(m.serverTime))
    const link=node('a','Abrir no OpenStreetMap','outline');link.href='https://www.openstreetmap.org/?mlat='+encodeURIComponent(m.latitude)+'&mlon='+encodeURIComponent(m.longitude)+'#map=16/'+m.latitude+'/'+m.longitude;link.target='_blank';link.rel='noopener noreferrer';panel.append(node('p','O link envia as coordenadas ao serviço externo somente se você o abrir.','small muted'),link)
  })
  applications.append(node('p','Somente aplicativos selecionados e autorizados no aparelho. A lista pode ser parcial. Não inclui conteúdo nem histórico de uso.','small muted'))
  sampleLoader(applications,'applications',(panel,m)=>{
    appendLine(panel,'Aplicativos compartilhados',String(m.items.length));appendLine(panel,'Recebido em',devicesDate(m.serverTime));if(m.truncated)panel.append(node('p','Lista parcial: limite de tamanho ou quantidade atingido.','small muted'))
    const query=node('input','');query.type='search';query.placeholder='Pesquisar nome, pacote ou versão';query.setAttribute('aria-label','Pesquisar aplicativos');const list=node('div'),count=node('p','','small muted');panel.append(query,count,list)
    const render=()=>{list.replaceChildren();const term=String(query.value??'').trim().toLocaleLowerCase('pt-BR');const items=m.items.filter(a=>[a.label,a.packageName,a.versionName].some(v=>String(v??'').toLocaleLowerCase('pt-BR').includes(term)));count.textContent=items.length+' de '+m.items.length+' aplicativos';for(const a of items){const item=node('div','','device-history-item');item.append(node('strong',a.label??a.packageName));appendLine(item,'Pacote',a.packageName);appendLine(item,'Versão',a.versionName??'Não informada');appendLine(item,'Código da versão',String(a.versionCode??'Não informado'));list.append(item)}if(!items.length)list.append(node('p','Nenhum aplicativo nesta seleção.','small muted'))};query.oninput=render;render()
  })
  sampleLoader(battery,'batteryDetails',(panel,m)=>{
    const fmt=(v,div,unit)=>Number.isSafeInteger(v)?(v/div).toLocaleString('pt-BR',{maximumFractionDigits:3})+' '+unit:'Não informado'
    const health={good:'Boa',overheat:'Superaquecimento',dead:'Falha grave',overvoltage:'Sobretensão',failure:'Falha',cold:'Fria',unknown:'Desconhecida'},source={none:'Desconectada',ac:'Carregador',usb:'USB',wireless:'Sem fio',dock:'Base',other:'Outra',unknown:'Desconhecida'},state={charging:'Carregando',discharging:'Descarregando',full:'Cheia',not_charging:'Não carregando',unknown:'Desconhecido'}
    for(const [label,value] of [['Tensão',fmt(m.voltageMv,1000,'V')],['Corrente instantânea',fmt(m.currentUa,1000,'mA')],['Carga restante estimada pelo sistema',fmt(m.chargeCounterUah,1000,'mAh')],['Estado de saúde informado',health[m.health]??'Não informado'],['Fonte',source[m.source]??'Não informada'],['Estado',state[m.status]??'Não informado'],['Tecnologia',m.technology??'Não informada'],['Recebido em',devicesDate(m.serverTime)]])appendLine(panel,label,value)
    panel.append(node('p','Corrente positiva indica entrada líquida de carga; negativa indica descarga. A carga restante não é a capacidade nominal. O estado de saúde não mede desgaste percentual.','small muted'))
  })
  const sharing=section('Compartilhamento e segurança','Segurança','shield')
  sharing.append(node('p','A telemetria depende da autorização no aparelho. O painel não altera permissões Android nem inicia coleta. Gerencie credenciais em Sincronização.','small muted'))
  sampleLoader(sharing,'syncPolicy',(panel,m)=>{
    appendLine(panel,'Intervalo declarado',m.intervalMinutes===null?'Manual ou não informado':m.intervalMinutes+' min');appendLine(panel,'Recebido em',devicesDate(m.serverTime))
    for(const [key,label] of [['telemetry','Telemetria básica'],['resources','Recursos'],['location','Localização'],['applications','Aplicativos'],['batteryDetails','Bateria detalhada'],['networkDetails','Rede detalhada'],['healthHistory','Histórico de recursos']])appendLine(panel,label,m.shared?.[key]===true?'Compartilhado no último relatório':'Não compartilhado no último relatório')
    panel.append(node('p','Não representa permissões Android atuais. Para mudar o intervalo ou retirar autorizações, use as configurações locais do aplicativo.','small muted'))
  })
  const guide=node('details','','device-integration-guide');guide.append(node('summary','Integração com aplicativos'),node('p','O protocolo 1 aceita pareamento autorizado, relatórios e extensões opcionais de bateria, rede, recursos, localização compartilhada, inventário selecionado, detalhes de bateria e rede e histórico opcional de recursos. O cliente Android deve confirmar consentimento separado no aparelho. Não há comandos remotos.','small muted'));sharing.append(guide)
  const history=section('Histórico de sincronização','Histórico','clock')
  if(allowed&&d._id){
    const load=node('button','Consultar histórico','outline'), status=node('p','','small muted'), items=node('div');load.type='button';history.append(load,status,items)
    status.setAttribute('role','status')
    load.onclick=async()=>{if(!active()||load.disabled)return;load.disabled=true;items.replaceChildren();status.textContent='Consultando…';try{const result=await api('/api/sync/admin/history?deviceId='+encodeURIComponent(d._id),'GET',undefined,{timeoutMs:15000});if(!active())return;status.textContent='Até '+result.limit+' relatórios; contadores declarados pelo aplicativo.';devicesHistoryChart(items,result.items);for(const e of result.items){const item=node('div','','device-history-item');item.append(node('strong',devicesDate(e.serverTime)));appendLine(item,'Estado',String(e.state));appendLine(item,'Sequência',String(e.sequence));appendLine(item,'Enviados / recebidos / pendentes',`${e.sent} / ${e.received} / ${e.pending}`);items.append(item)}if(!result.items.length)items.append(node('p','Nenhum relatório histórico.','small muted'))}catch(error){if(active())status.textContent='Não foi possível consultar o histórico. '+error.message}finally{if(active())load.disabled=false}}
  }else history.append(node('p','Histórico indisponível nesta visualização para vínculo inativo.','small muted'))
  history.append(node('p','Histórico de recursos: até 50 amostras dos últimos 7 dias, com autorização independente. Não inclui localização, aplicativos ou rede.','small muted'))
  sampleLoader(history,'healthHistory',(panel,m)=>devicesHealthChart(panel,m.items))
  selectCategory(tabs.find(tab=>tab.key===initialCategory)||tabs[0])
  if(!dialog.open)dialog.showModal()
  dialog.querySelector?.('.modal-x')?.focus()
}
function devicesHistoryChart(where,items) {
  const samples=items.filter(e=>Number.isSafeInteger(e.pending)&&e.pending>=0).slice(0,10).reverse()
  if(!samples.length)return
  const chart=node('section','','device-history-chart');chart.append(node('h4','Pendências nos últimos relatórios válidos'),node('p','Até 10 amostras em ordem de recebimento. Não representa o total acumulado.','small muted'))
  const max=Math.max(1,...samples.map(e=>e.pending))
  for(const e of samples){const row=node('div','','overview-device-bar'),meter=node('progress','');meter.max=max;meter.value=e.pending;meter.setAttribute('aria-label','Sequência '+e.sequence+': '+e.pending+' pendências');row.append(node('span','#'+e.sequence,'small'),meter,node('strong',String(e.pending),'small'));chart.append(row)}
  where.append(chart)
}
function devicesHealthChart(where,items) {
  if(!Array.isArray(items)||!items.length){where.append(node('p','Nenhuma amostra de recursos no período.','small muted'));return}
  const fields=[['batteryPercent','Carga da bateria','%',0,100],['batteryTemperatureC','Temperatura da bateria',' °C',-30,100],['ramUsedPercent','RAM em uso','%',0,100],['storageUsedPercent','Armazenamento em uso','%',0,100]]
  for(const [key,label,unit,min,max] of fields){
    const samples=items.filter(e=>Number.isFinite(e[key])&&e[key]>=min&&e[key]<=max).slice(-10)
    if(!samples.length)continue
    const chart=node('section','','device-history-chart');chart.append(node('h4',label),node('p','Até 10 amostras válidas mais recentes · escala '+min+' a '+max+unit,'small muted'))
    for(const e of samples){const row=node('div','','device-health-row'),meter=node('progress','');meter.max=max-min;meter.value=e[key]-min;const stamp=devicesDate(e.serverTime);meter.setAttribute('aria-label',label+' '+stamp+': '+e[key]+unit);row.append(node('span',stamp,'small'),meter,node('strong',String(e[key])+unit,'small'));chart.append(row)}
    where.append(chart)
  }
  const list=node('details','','device-integration-guide');list.append(node('summary','Todas as '+items.length+' amostras disponíveis'))
  for(const e of items.slice().reverse()){const row=node('div','','device-history-item');row.append(node('strong',devicesDate(e.serverTime)));for(const [key,label,unit] of fields)if(Number.isFinite(e[key]))appendLine(row,label,String(e[key])+unit);list.append(row)}
  where.append(list)
}
function devicesRenderDiagnosis(where,result) {
  const links={active:'Ativo',revoked:'Revogado',expired:'Expirado',pairing_pending:'Pareamento pendente'}
  const communication={recent:'Relatório recente',late:'Relatório fora da janela de 10 min',waiting:'Aguardando primeiro relatório',unavailable:'Indisponível'}
  appendLine(where,'Vínculo',links[result.link]||'Não informado')
  appendLine(where,'Protocolo do servidor',String(result.protocol??'Não informado'))
  appendLine(where,'Comunicação',communication[result.communication]||'Não informada')
  if(result.link==='active'){
    appendLine(where,'Último relatório',devicesDate(result.lastSeen))
    appendLine(where,'Tempo desde o relatório',Number.isFinite(result.ageSeconds)?Math.floor(result.ageSeconds/60)+' min':'Não informado')
    appendLine(where,'Intervalo declarado',result.intervalMinutes===null?'Manual ou não informado':result.intervalMinutes+' min')
    if(result.appVersion!==null)appendLine(where,'Versão declarada',String(result.appVersion))
    if(result.sequence!==null)appendLine(where,'Sequência',String(result.sequence))
    if(result.pending!==null)appendLine(where,'Pendências',String(result.pending))
    if(result.reportState!==null)appendLine(where,'Estado informado',({idle:'Ocioso',syncing:'Sincronizando',ok:'Concluído',error:'Erro',offline:'Offline'})[result.reportState]||'Não informado')
  }
  const labels={link:['Vínculo','Confira a validade e o pareamento em Sincronização.'],report:['Recebimento','Confira o envio local; a janela de 10 min não indica presença online.'],interval:['Intervalo declarado','O tempo informado foi ultrapassado; o Android pode adiar a execução.'],sync:['Estado do relatório','Consulte o estado e os logs locais no aplicativo.'],pending:['Fila declarada','Confira as pendências no aplicativo.'],clock:['Horário','Verifique o relógio do servidor.']}
  for(const item of result.checks||[]){
    if(!Object.hasOwn(labels,item.code))continue
    const [label,advice]=labels[item.code], entry=node('div','','device-alert-item device-diagnostic-item'), body=node('div','','device-alert-body')
    entry.setAttribute('data-check-status',item.status)
    entry.append(iconGraphic(item.status==='ok'?'check':item.status==='waiting'?'clock':'alert'),body)
    body.append(node('strong',label+' — '+({ok:'OK',waiting:'Aguardando',warning:'Verificar'}[item.status]||'Não informado')))
    if(item.status!=='ok')body.append(node('p',advice,'small muted'))
    where.append(entry)
  }
}
function devicesDiagnosis(d) {
  if(!devicesActiveLink(d))return [['Vínculo','Inativo ou pendente'],['Orientação','Confira o pareamento e a validade em Sincronização.']]
  const result=[['Comunicação',d.status==='recente'?'Relatório recente':d.status==='sem comunicação'?'Relatório atrasado':'Aguardando primeiro relatório']]
  const r=d.report
  if(!r){result.push(['Relatório','Não disponível'],['Orientação','Confira no aparelho se o cliente está conectado e autorizado.']);return result}
  const states={idle:'Ocioso',syncing:'Sincronizando',ok:'Concluído',error:'Erro informado pelo aplicativo',offline:'Offline informado pelo aplicativo'}
  result.push(['Estado informado',states[r.state]||'Não informado'],['Pendências',Number.isInteger(r.pending)?String(r.pending):'Não informado'])
  let advice='Confira os próximos relatórios do aplicativo.'
  if(r.state==='error')advice='Consulte o histórico e os logs locais do aplicativo.'
  else if(d.status==='sem comunicação'||r.state==='offline')advice='Confira a conexão e o envio de relatórios no aparelho.'
  else if(Number.isInteger(r.pending)&&r.pending>0)advice='Há pendências declaradas; confira a fila local do aplicativo.'
  else if(r.state==='ok'&&r.pending===0)advice='O último relatório informa conclusão sem pendências.'
  result.push(['Orientação',advice]);return result
}
function devicesDate(value) {
  const date = value ? new Date(value) : null
  return date && Number.isFinite(date.getTime()) ? date.toLocaleString('pt-BR') : 'Não informado'
}
function devicesAlertInfo(code,prefs) {
  const names={no_recent_report:['Sem relatório recente',`O último relatório foi recebido há mais de ${prefs?.lateMinutes??10} minutos; não significa que o aparelho esteja desligado.`],low_battery:['Bateria baixa',`A última amostra recente declarou carga de até ${prefs?.batteryThreshold??15}%.`],sync_error:['Erro de sincronização','O último relatório declarou erro. Consulte o diagnóstico e os logs locais.']}
  return Object.hasOwn(names,code)?names[code]:['Alerta de sincronização','Aviso não reconhecido por esta versão do painel.']
}
function devicesStatusTone(d) {
  if(!devicesActiveLink(d))return ['expirado','revogado'].includes(d.status)?'inactive':'waiting'
  return d.status==='recente'?'recent':d.status==='sem comunicação'?'late':'waiting'
}
function devicesRender(data) {
  if (!data) return
  devicesSnapshot = data
  const summary = $('devices-summary'), list = $('devices-list')
  const rows = data.devices, apps = new Map(data.applications.map(a => [a._id,a.name]))
  summary.replaceChildren(); list.replaceChildren()
  const recent = rows.filter(d => devicesActiveLink(d)&&d.status === 'recente').length
  const alerts = rows.reduce((total,d) => total + (devicesActiveLink(d)?(d.alerts || []).length:0),0)
  const filter=$('devices-filter').value || 'all'
  for (const [label,value,glyph,key] of [['Vínculos listados',rows.length,'smartphone','all'],['Recentes (10 min)',recent,'activity','recente'],['Alertas',alerts,'bell','alerts']]) {
    const stat = node('button','','stat device-summary-stat device-summary-action');stat.type='button';stat.disabled=!rows.length;stat.setAttribute('aria-pressed',String(filter===key));stat.setAttribute('aria-label',label+': '+value+'; filtrar vínculos');stat.setAttribute('data-device-filter',key);
    if(key==='alerts'&&value>0)stat.setAttribute('data-alert','true');
    stat.append(iconGraphic(glyph),node('div',label),node('strong',String(value)));stat.onclick=()=>{if(!devicesSnapshot||stat.disabled)return;$('devices-filter').value=filter===key?'all':key;devicesRender(devicesSnapshot);summary.querySelector?.('[data-device-filter="'+key+'"]')?.focus()};summary.append(stat)
  }
  const statuses = {recente:'Recente','sem comunicação':'Sem comunicação',aguardando:'Aguardando relatório','pareamento pendente':'Pareamento pendente',expirado:'Expirado',revogado:'Revogado'}
  const nets = {wifi:'Wi-Fi',mobile:'Rede móvel',ethernet:'Ethernet',other:'Outra',unknown:'Desconhecida',offline:'Offline'}
  const query=devicesSearchText($('devices-query').value)
  const visible=rows.filter(d=>(!query||devicesSearchText(`${d.label} ${apps.get(d.appId)||''} ${d.appId}`).includes(query))&&(filter==='all'||(filter==='alerts'?devicesActiveLink(d)&&(d.alerts||[]).length>0:(filter==='recente'?devicesActiveLink(d)&&d.status===filter:d.status===filter))))
  $('devices-count').textContent=rows.length?`${visible.length} de ${rows.length} vínculos${filter!=='all'?' · '+(statuses[filter]||'Com alertas'):''}${rows.length>=200?' · Limite da consulta':''}`:''
  $('devices-search-toggle').disabled=!rows.length
  $('devices-filter-open').disabled=!rows.length
  $('devices-filter-open').setAttribute('aria-pressed',String(filter!=='all'))
  devicesSearchVisibility(devicesSearchOpen && rows.length>0)
  for (const d of visible) {
    const card = node('article','','panel device-card device-card-compact'), header=node('div','','device-card-heading'), identity=node('div','','device-identity')
    const glyph=node('span','','device-card-glyph');glyph.append(iconGraphic('smartphone'))
    const status=node('span',statuses[d.status]||'Indeterminado','pill device-status');status.setAttribute('data-tone',devicesStatusTone(d));
    identity.append(node('h3',d.label),node('p',apps.get(d.appId)||d.appId,'small muted'),status)
    const open=node('button','','outline icon-button device-detail-button');open.type='button';open.title='Ver detalhes';open.setAttribute('aria-label','Ver detalhes de '+d.label);open.setAttribute('aria-haspopup','dialog');open.append(iconGraphic('chevron'));open.onclick=()=>devicesOpen(d,apps.get(d.appId)||d.appId)
    header.append(glyph,identity,open);card.append(header)
    const allowed=devicesActiveLink(d),t=allowed?d.telemetry:null
    if(allowed){
      const metrics=node('div','','device-metrics')
      for(const [label,value,glyph] of [['Bateria',Number.isInteger(t?.batteryPercent)?`${t.batteryPercent}%`:'—','battery'],['Rede',nets[t?.network]||'—','network'],['Alertas',String((d.alerts||[]).length),'bell']]){
        const metric=node('button','','device-metric outline device-metric-action');metric.type='button';metric.setAttribute('aria-label',label+': '+value+'; abrir detalhes');metric.setAttribute('aria-haspopup','dialog');
        if(label==='Alertas'&&Number(value)>0)metric.setAttribute('data-alert','true');
        metric.append(iconGraphic(glyph),node('strong',value),node('span',label,'small muted'));metric.onclick=()=>devicesOpen(d,apps.get(d.appId)||d.appId,label==='Alertas'?'alert':glyph);metrics.append(metric)
      }
      card.append(metrics)
      if(t&&t.serverTime!==d.lastSeen)card.append(node('p','Última amostra: '+devicesDate(t.serverTime),'small muted device-sample-time'))
    }
    card.append(node('p',(t?.serverTime&&t.serverTime===d.lastSeen?'Relatório e amostra: ':'Último relatório: ')+devicesDate(d.lastSeen),'small muted device-last-report'))
    list.append(card)
  }
  if(rows.length&&!visible.length){const empty=node('div','','panel devices-empty'),reset=node('button','Limpar pesquisa e filtro','outline');reset.type='button';reset.onclick=()=>{$('devices-query').value='';$('devices-filter').value='all';devicesRender(devicesSnapshot)};empty.append(node('p','Nenhum vínculo corresponde aos filtros.','muted'),reset);list.append(empty)}
  if(!rows.length) {
    const empty=node('div','','panel devices-empty'), manage=node('button','Gerenciar vínculos');manage.type='button';manage.onclick=()=>activateTab('sync')
    empty.append(iconGraphic('smartphone'),node('strong','Nenhum aparelho vinculado'),node('p','Cadastre um aplicativo e vincule um dispositivo.','small muted'),manage);list.append(empty)
  }
}
async function devicesRefresh() {
  const previous=devicesSnapshot; const session=csrf; devicesClear({preserveFilters:true}); const generation=devicesGeneration
  const active=()=>!!session && csrf===session && generation===devicesGeneration && currentAppRoute==='devices'
  if(!active()) return
  $('devices-refresh').disabled=true
  $('devices-note').textContent='Consultando Atlas…'
  try {
    const data=await api('/api/sync/admin/overview','GET',undefined,{timeoutMs:15000})
    if(!active()) return
    devicesSnapshotAt=new Date().toISOString()
    devicesRender(data)
    const previousAlerts=new Set((previous?.devices||[]).flatMap(d=>(d.alerts||[]).map(a=>d._id+':'+a)))
    const added=previous?data.devices.filter(devicesActiveLink).reduce((n,d)=>n+(d.alerts||[]).filter(a=>!previousAlerts.has(d._id+':'+a)).length,0):0
    $('devices-note').textContent='Consulta: '+devicesDate(devicesSnapshotAt)+' · Dados declarados'+(added?' · '+added+' novo(s) alerta(s) desde a consulta anterior.':'')
  } catch(error) {
    if(!active()) return
    devicesClear({preserveFilters:true}); $('devices-note').textContent='Não foi possível consultar os aparelhos. '+error.message+' Tente atualizar ou confira a conexão Atlas em Sincronização.'
  } finally {if(active())$('devices-refresh').disabled=false}
}
$('devices-detail-dialog').addEventListener('close',()=>{if(!$('devices-detail-dialog').open){devicesDetailGeneration++;devicesResetDetail()}})
$('devices-refresh').addEventListener('click',()=>void devicesRefresh())
$('devices-query').addEventListener('input',()=>devicesRender(devicesSnapshot))
$('devices-filter').addEventListener('change',()=>devicesRender(devicesSnapshot))
$('devices-search-toggle').addEventListener('click',()=>{
  if(!devicesSnapshot?.devices.length||$('devices-search-toggle').disabled)return
  devicesSearchOpen=!devicesSearchOpen
  if(!devicesSearchOpen)$('devices-query').value=''
  devicesRender(devicesSnapshot)
  if(devicesSearchOpen)$('devices-query').focus()
})
$('devices-filter-reset').addEventListener('click',()=>{$('devices-filter').value='all';devicesRender(devicesSnapshot)})
