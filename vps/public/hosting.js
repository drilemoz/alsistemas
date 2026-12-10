'use strict'
const hpForm = $('create')
let hpZones = [], hpNext = null, hpZoneRequest = 0, hpHintRequest = 0, hpWizard = 0
let hpName = '', hpStatus = null, hpTimer = null, hpRequest = 0
let hpInspection = null
let hpChecklistData = null, hpCorrectionTarget = null, hpCorrectionFromGuide = false
let hpNodeRequest = 0, hpNodeBusy = false
let hpUploading = false, hpCreating = false, hpView = 'wizard', hpPublishScroll = 0
let hpPlan = null, hpFile = null, hpRelease = null, hpProject = null, hpBusyDns = false, hpRetrying = false
const hpDialog = $('project-dialog')
const hpSuggested = 'Crie o projeto e publique os arquivos nesta mesma janela.'
const hpApi = (name, section = '') => '/api/projects/' + encodeURIComponent(name) + '/hosting' + section
const hpNote = (text, bad = false) => dnWhen('task-note', text, bad)
const hpFields = hpForm.elements
const hpSlug = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'').replace(/^[^a-z]+/,'').slice(0,40)
function hpAddress() {
  const mode = hpFields.mode.value
  return mode === 'subdomain' ? (hpFields.subdomain.value.trim().toLowerCase() && hpFields.zone.value
    ? hpFields.subdomain.value.trim().toLowerCase() + '.' + hpFields.zone.value : '')
    : mode === 'existing' ? hpFields.existing.value.trim().toLowerCase() : ''
}
function hpPreview() {
  const mode = hpFields.mode.value, host = hpAddress()
  $('hosting-subfields').hidden = mode !== 'subdomain'
  $('hosting-more-zones').hidden = mode !== 'subdomain' || hpNext === null
  $('hosting-existing').hidden = mode !== 'existing'
  $('hosting-ip-field').hidden = mode === 'none'
  $('hosting-ip-note').hidden = mode === 'none' || !$('hosting-ip-note').textContent
  hpFields.publicIp.required = mode !== 'none'
  hpFields.subdomain.required = hpFields.zone.required = mode === 'subdomain'
  hpFields.existing.required = mode === 'existing'
  $('hosting-preview').hidden = !host
  $('hosting-preview-host').textContent = host || ''
}
async function hpSuggest() {
  if (hpFields.mode.value === 'none') return
  const request = ++hpHintRequest
  const current = hpAddress()
  const zone = hpFields.mode.value === 'subdomain' ? hpFields.zone.value : (hpZones.find(item=>item.name === current)?.name || '')
  try {
    const hint = await api('/api/hosting/ipv4' + (zone ? '?zone=' + encodeURIComponent(zone) : ''))
    if (request !== hpHintRequest || !hpDialog.open) return
    if (hint.ip && (!hpFields.publicIp.value || hpFields.publicIp.dataset.suggestion === 'yes')) {
      hpFields.publicIp.value = hint.ip
      hpFields.publicIp.dataset.suggestion = 'yes'
      $('hosting-ip-note').textContent = hint.source === 'config' ? 'IPv4 configurado na VPS. Confirme antes de criar.'
        : 'Sugerido pelo registro A do domínio principal. Confirme se é o IPv4 fixo da VPS.'
    } else if (!hint.ip && hpFields.publicIp.dataset.suggestion === 'yes') {
      hpFields.publicIp.value = ''
      $('hosting-ip-note').textContent = ''
    }
  } catch { /* permite preencher o IP confirmado manualmente */ }
  hpPreview()
}
async function hpLoadZones(skip = 0) {
  const request = ++hpZoneRequest
  const more = $('hosting-more-zones')
  more.disabled = true
  if (!skip) hpNote('Consultando os domínios da conta Spaceship…')
  try {
    const result = await api('/api/domains?skip=' + skip, 'GET', undefined, {timeoutMs:12000})
    if (request !== hpZoneRequest || !hpDialog.open) return
    hpZones = [...new Map([...hpZones,...result.items].map(item => [item.name,item])).values()]
    hpNext = result.next
    const current = hpFields.zone.value
    hpFields.zone.replaceChildren(new Option('Selecione',''),...hpZones.map(item=>new Option(item.unicodeName || item.name,item.name)))
    hpFields.zone.value = current || (hpZones.length === 1 ? hpZones[0].name : '')
    $('hosting-domain-hints').replaceChildren(...hpZones.map(item=>new Option(item.name,item.name)))
    hpNote(hpZones.length ? hpSuggested : 'Nenhum domínio na conta. Use um endereço existente ou crie sem domínio.')
  } catch (error) {
    if (request !== hpZoneRequest || !hpDialog.open) return
    hpNote('Não foi possível listar a Spaceship. ' + error.message,true)
  } finally {
    if (request === hpZoneRequest && hpDialog.open) {
      more.disabled = false
      hpPreview()
      void hpSuggest()
    }
  }
}
function resetManagedWizard() {
  hpForm.reset()
  hpPlan = null
  hpCreating = false
  hpUploading = false
  hpWizard++
  hpZoneRequest++
  hpHintRequest++
  hpZones = []
  hpNext = null
  hpFields.zone.replaceChildren(new Option('Selecione',''))
  $('hosting-domain-hints').replaceChildren()
  delete hpFields.name.dataset.edited
  delete hpFields.subdomain.dataset.edited
  delete hpFields.publicIp.dataset.suggestion
  $('hosting-ip-note').textContent = ''
  $('hosting-create-button').disabled = false
  hpNote(hpSuggested)
  hpPreview()
  hpSetView('wizard')
}
hpFields.displayName.addEventListener('input', () => {
  const slug = hpSlug(hpFields.displayName.value)
  if (!hpFields.name.dataset.edited) hpFields.name.value = slug
  if (!hpFields.subdomain.dataset.edited) hpFields.subdomain.value = slug
  hpPreview()
})
for (const input of [hpFields.name,hpFields.subdomain]) input.addEventListener('input',() => {
  input.dataset.edited = 'yes'
  hpPreview()
})
hpFields.existing.addEventListener('input',hpPreview)
hpFields.existing.addEventListener('change',() => void hpSuggest())
hpFields.publicIp.addEventListener('input',() => {
  delete hpFields.publicIp.dataset.suggestion
  hpHintRequest++
  $('hosting-ip-note').textContent = ''
  hpPreview()
})
hpFields.mode.addEventListener('change',() => {
  hpHintRequest++
  hpPreview()
  if (hpFields.mode.value === 'none') return hpNote(hpSuggested)
  if (!hpZones.length) void hpLoadZones()
  else void hpSuggest()
})
hpFields.zone.addEventListener('change',() => { hpPreview(); void hpSuggest() })
$('hosting-more-zones').addEventListener('click',() => { if (hpNext !== null) void hpLoadZones(hpNext) })

function hpFeedback(id, title = '', style = '', detail = '') {
  const target = $(id)
  target.hidden = !title
  target.dataset.state = style
  target.replaceChildren()
  if (!title) return
  target.append(node('strong',title,'break-text'))
  if (detail) target.append(node('small',detail,'break-text'))
}
// Reuse the site's standard modal shell; only one technical section is visible.
const hpToolDialog = $('hosting-tool-dialog')
const hpToolSections = new Map([...hpToolDialog.querySelectorAll('[data-hosting-tool]')].map(section=>[section.dataset.hostingTool,section]))
function hpOpenTool(key) {
  if (!hpDialog.open || hpView !== 'publish' || hpUploading || (hpNodeBusy && key!=='deployment') || !hpToolSections.has(key)) return false
  const active = hpToolSections.get(key)
  if(key!=='correction') { hpAutoCorrection=false; hpAutoAwaitConfirm=false }
  if (key !== 'config') hpClearToolSecret()
  for (const section of hpToolSections.values()) section.hidden = section !== active
  $('hosting-tool-title').textContent = active.dataset.title
  $('hosting-tool-project').textContent = hpProject?.displayName || hpName
  if (!hpToolDialog.open) hpToolDialog.showModal()
  $('hosting-tool-scroll').scrollTop = 0
  $('hosting-tool-title').focus({preventScroll:true})
  return true
}
for (const button of document.querySelectorAll('[data-hosting-tool-open]')) {
  button.addEventListener('click',()=>hpOpenTool(button.dataset.hostingToolOpen))
}
// Clear unsaved credentials synchronously when leaving a tool; never move them to the overview.
function hpClearToolSecret() { $('hosting-node-config-value').value = '' }
hpToolDialog.addEventListener('close',()=>{ if(!hpToolDialog.open) { hpClearToolSecret(); hpAutoCorrection=false; hpAutoAwaitConfirm=false } })
hpToolDialog.addEventListener('cancel',hpClearToolSecret)
for (const button of hpToolDialog.querySelectorAll('[data-close]')) button.addEventListener('click',hpClearToolSecret)
function hpSetView(view) {
  if (view !== 'publish' && hpToolDialog.open) { hpClearToolSecret(); hpToolDialog.close() }
  const detail = view === 'dns' || view === 'zip-help'
  hpView = view
  $('hosting-domain-details').hidden = view !== 'dns'
  $('hosting-zip-help').hidden = view !== 'zip-help'
  $('hosting-detail-back').hidden = !detail
  $(view === 'dns' ? 'hosting-domain-feedback-slot' : 'hosting-publish-feedback-slot').append($('hosting-status-feedback'))
  $('hosting-wizard').hidden = view !== 'wizard'
  if (view === 'wizard') $('hosting-more-zones').disabled = false
  $('hosting-review').hidden = view !== 'review'
  $('hosting-publish').hidden = view !== 'publish'
  $('hosting-review-back').hidden = view !== 'review'
  $('hosting-create-button').hidden = view !== 'wizard'
  $('hosting-create-confirm').hidden = view !== 'review'
  $('hosting-close').hidden = view === 'review' || detail
  $('hosting-close').textContent = view === 'publish' ? 'Fechar' : 'Cancelar'
  $('project-title').textContent = view === 'dns' ? 'DNS e HTTPS' : view === 'zip-help' ? 'Como preparar o ZIP' : view === 'publish' ? (hpProject?.displayName || hpName) : view === 'review' ? 'Revisar projeto' : 'Novo projeto'
  $('hosting-site').hidden = view !== 'publish' && view !== 'dns'
  $('hosting-scroll').scrollTop = 0
  hpControls()
  if (hpDialog.open) $('project-title').focus({preventScroll:true})
}
const hpInPublication = () => ['publish','dns','zip-help'].includes(hpView)
function hpOpenDetail(view) {
  if (hpView !== 'publish' || hpUploading) return
  hpPublishScroll = $('hosting-scroll').scrollTop
  hpSetView(view)
}
function hpBackToPublish() {
  hpSetView('publish')
  $('hosting-scroll').scrollTop = hpPublishScroll
  if(hpView==='publish') { const menu=document.querySelector('#hosting-publish [data-hosting-tool-open=menu]'); if(menu&&!menu.disabled) menu.focus({preventScroll:true}) }
}
$('hosting-domain-open').addEventListener('click', () => hpOpenDetail('dns'))
$('hosting-zip-help-open').addEventListener('click', () => hpOpenDetail('zip-help'))
$('hosting-detail-back').addEventListener('click', hpBackToPublish)
function hpControls() {
  const busy = hpCreating || hpUploading
  if ((hpNodeBusy && !hpGuideActive) || hpUploading) hpGuideInvalidate()
  for (const button of document.querySelectorAll('[data-hosting-tool-open]')) button.disabled=hpAutoRunning()||hpNodeBusy||hpUploading
  $('hosting-guide-refresh').disabled=hpNodeBusy||hpUploading
  $('hosting-guide-next').disabled=hpNodeBusy||hpUploading
  hpDialog.querySelector('.modal-x').disabled = busy
  $('hosting-close').disabled = busy
  $('hosting-review-back').disabled = busy
  $('hosting-create-confirm').disabled = busy
  $('hosting-create-confirm').textContent = hpCreating ? 'Criando…' : 'Criar projeto'
  const submit = $('hosting-upload-submit')
  submit.hidden = hpView !== 'publish' || !hpFile || hpInspection?.publishable !== true
  submit.disabled = hpAutoRunning() || hpUploading || hpNodeBusy || hpInspection?.publishable !== true
  $('hosting-inspect-zip').hidden = hpView !== 'publish' || !hpFile
  $('hosting-inspect-zip').disabled = hpUploading || hpNodeBusy
  $('hosting-node-prepare').hidden = hpView !== 'publish' || !hpFile || !['nextjs','vite','nodejs'].includes(hpInspection?.technology) || hpInspection?.publishable !== false
  // The automatic Portal flow does not need a separate preparation action.
  if(hpAutoEligible()) { $('hosting-node-prepare').hidden=true; $('hosting-inspect-zip').hidden=true }
  $('hosting-node-prepare').disabled = hpAutoRunning() || hpUploading || hpNodeBusy || hpInspection?.preflight?.blockedFiles>0
  $('hosting-node-candidate').disabled = hpUploading || hpNodeBusy
  $('hosting-node-runtime-check').disabled = hpUploading || hpNodeBusy
  $('hosting-node-logs-check').disabled = hpUploading || hpNodeBusy
  $('hosting-node-deps-check').disabled = hpUploading || hpNodeBusy
  $('hosting-node-deps-start').disabled = hpUploading || hpNodeBusy
  for(const id of ['hosting-node-connectivity-check','hosting-node-build-check','hosting-node-build-start','hosting-node-build-logs','hosting-node-process-check','hosting-node-process-start','hosting-node-process-stop','hosting-node-process-restart','hosting-node-process-logs','hosting-node-proxy-check','hosting-node-proxy-publish','hosting-node-proxy-restore','hosting-node-config-check','hosting-node-config-save','hosting-node-config-remove','hosting-node-config-key','hosting-node-config-value']) $(id).disabled=hpUploading || hpNodeBusy
  $('hosting-node-check').disabled = hpUploading || hpNodeBusy
  $('hosting-node-check').textContent = hpNodeBusy ? 'Verificando…' : 'Verificar ambiente'
  submit.textContent = hpUploading ? 'Publicando…' : 'Publicar ZIP'
  $('hosting-selection').hidden = !hpFile
  $('hosting-file').disabled = hpAutoRunning() || hpUploading || hpNodeBusy
  $('hosting-open-upload').disabled = hpAutoRunning() || hpUploading || hpNodeBusy
  $('hosting-clear-file').disabled = hpAutoRunning() || hpUploading || hpNodeBusy
  $('hosting-domain-open').disabled = hpUploading
  $('hosting-zip-help-open').disabled = hpUploading
  $('hosting-open-upload').querySelector('span').textContent = hpFile ? 'Trocar ZIP' : hpRelease ? 'Publicar outro ZIP' : 'Adicionar ZIP'
  const link = $('hosting-open-site')
  const {plan,dns,tls,enabled} = hpStatus || {}
  const hasSite = hpView === 'publish' && !!hpRelease && !!plan?.domain && dns?.state === 'confirmed' && enabled !== false
  let url
  if (hasSite && dnFqdn.test(plan.domain)) {
    url = new URL((tls?.state === 'active' ? 'https://' : 'http://') + plan.domain)
    const version = Date.parse(hpRelease.publishedAt)
    if (Number.isFinite(version)) url.searchParams.set('v',String(version))
  }
  link.hidden = !url || !!hpFile || hpUploading
  if (url) link.href = url.href
  else link.removeAttribute('href')
  link.textContent = tls?.state === 'active' ? 'Ver site' : 'Ver site via HTTP'
  hpAutoPaint()
}
hpDialog.addEventListener('cancel',event => {
  if (hpCreating || hpUploading) event.preventDefault()
  else if (hpView === 'review') { event.preventDefault(); hpSetView('wizard') }
  else if (hpView === 'dns' || hpView === 'zip-help') { event.preventDefault(); hpBackToPublish() }
})
hpDialog.addEventListener('close',() => {
  if (hpDialog.open) return
  if (hpToolDialog.open) hpToolDialog.close()
  hpClearToolSecret()
  hpWizard++
  hpRequest++
  clearTimeout(hpAutoTimer)
  hpZoneRequest++
  hpHintRequest++
  clearTimeout(hpTimer)
  hpInspection = null
  hpResetNode()
  hpFile = null
  hpPlan = null
  hpCreating = hpUploading = false
})

function hpReviewRow(label,value) {
  const row = node('div','','hosting-review-row')
  row.append(node('dt',label,'muted'),node('dd',value,'break-text'))
  return row
}
hpForm.addEventListener('submit',event => {
  event.preventDefault()
  if (hpView !== 'wizard' || !hpDialog.open) return
  const formValue = Object.fromEntries(new FormData(hpForm))
  const {displayName,name,type,mode} = formValue
  const host = mode === 'none' ? '' : hpAddress()
  if (!displayName.trim()) { hpNote('Informe um nome de exibição.',true); return }
  if (mode === 'subdomain' && (!host || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(formValue.subdomain.trim().toLowerCase()))) {
    hpNote('Informe um único nome de subdomínio, sem pontos.',true)
    return
  }
  const zone = mode === 'subdomain' ? formValue.zone : ''
  const publicIp = mode === 'none' ? '' : formValue.publicIp.trim()
  hpZoneRequest++
  hpHintRequest++
  hpPlan = {displayName:displayName.trim(),name,type,mode,host,zone,publicIp}
  $('hosting-review-data').replaceChildren(
    hpReviewRow('Projeto',hpPlan.displayName),hpReviewRow('Pasta','/var/www/projetos/' + name),hpReviewRow('Tipo',type === 'php' ? 'PHP 8.3' : 'Estático'),
    hpReviewRow('Endereço',host || 'Sem domínio'),...(publicIp ? [hpReviewRow('IPv4 da VPS',publicIp)] : []))
  $('hosting-review-note').textContent = mode === 'subdomain' ? 'O painel tentará criar apenas o registro A deste subdomínio na Spaceship.'
    : mode === 'existing' ? 'O DNS existente não será alterado.' : ''
  hpFeedback('hosting-create-feedback')
  hpSetView('review')
})
$('hosting-review-back').addEventListener('click',() => {
  if (!hpCreating) { hpSetView('wizard'); hpPreview() }
})
$('hosting-create-confirm').addEventListener('click',async () => {
  if (!hpDialog.open || hpView !== 'review' || !hpPlan || hpCreating) return
  const session = hpWizard
  const plan = hpPlan
  hpCreating = true
  hpControls()
  hpFeedback('hosting-create-feedback','Preparando o projeto…','working')
  try {
    const result = await api('/api/hosting/projects','POST',plan,{timeoutMs:85000})
    if (session !== hpWizard || !hpDialog.open) return
    hpCreating = false
    navigateApp('project/' + result.name, { keepPopup:'project-dialog' })
    openManagedHosting({name:result.name,displayName:result.displayName || plan.displayName,domain:result.domain})
    void loadProjectCatalog({force:true})
  } catch (error) {
    if (session === hpWizard && hpDialog.open)
      hpFeedback('hosting-create-feedback','Não foi possível criar o projeto','failed',error.message)
  } finally {
    if (session === hpWizard && hpDialog.open) { hpCreating = false; hpControls() }
  }
})
function hpShort(state, fallback = 'Pendente') {
  return {ok:'Publicado',confirmed:'Confirmado',active:'Ativo',working:'Em andamento',failed:'Atenção',pending:'Pendente',manual:'Manual',skipped:'Não se aplica'}[state] || fallback
}
function hpSummary(label,state) {
  const tile = node('div','','hosting-status-tile')
  const ok = ['ok','active','confirmed'].includes(state)
  tile.append(node('small',label,'muted'),node('strong',hpShort(state),ok ? 'good' : state === 'failed' ? 'bad' : ''))
  return tile
}
function hpFileCount(count) {
  return count + (count === 1 ? ' arquivo publicado' : ' arquivos publicados')
}
function hpPaintStatus() {
  const {plan,dns,tls,working,enabled} = hpStatus || {}
  const domain = plan?.domain || hpProject?.domain || ''
  $('hosting-site').textContent = domain || 'Sem endereço público'
  $('hosting-stages').replaceChildren(hpSummary('Arquivos',hpRelease ? 'ok' : 'pending'),
    hpSummary('DNS',dns?.state || (!domain ? 'skipped' : undefined)),
    hpSummary('HTTPS',tls?.state || (!domain ? 'skipped' : undefined)))
  const connection = $('hosting-connection')
  connection.textContent = !domain ? 'Projeto sem domínio. Os arquivos ficam salvos na VPS.'
    : enabled === false ? 'Site desativado no Nginx.'
    : hpRelease && dns?.state !== 'confirmed' ? 'O ZIP foi publicado. O endereço ficará disponível quando o DNS for confirmado.'
    : hpRelease && tls?.state !== 'active' ? 'HTTPS ainda não está pronto. Se o endereço estiver disponível, você pode abrir por HTTP.'
    : ''
  connection.hidden = !connection.textContent
  const timestamp = Date.parse(hpRelease?.publishedAt)
  $('hosting-release-info').textContent = hpRelease ? hpFileCount(hpRelease.files) +
    (Number.isFinite(timestamp) ? ' · ' + new Date(timestamp).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}) : '')
    : 'Nenhum ZIP publicado ainda.'
  $('hosting-domain-open').hidden = !domain
  $('hosting-domain-info').replaceChildren()
  if (domain) {
    const rows = [
      ['DNS',dns?.state === 'manual' ? dns.message + (plan?.publicIp ? ' ' + domain + ' → ' + plan.publicIp : '') : dns?.message],
      ['HTTPS',tls?.message]
    ]
    if (rows.every(row => !row[1])) $('hosting-domain-info').append(node('small','Aguardando a consulta do projeto.','muted'))
    for (const [label,message] of rows) if (message) $('hosting-domain-info').append(node('p',label + ' · ' + message,'small muted break-text'))
  }
  $('hosting-dns').disabled = !plan?.domain || hpBusyDns
  const retry = $('hosting-retry')
  retry.hidden = !!(dns?.state === 'confirmed' && tls?.state === 'active')
  retry.disabled = !plan?.domain || !!working || enabled === false || hpRetrying
  hpControls()
  hpPaintChecklist(); hpAutoPaint()
}
async function hpRefresh() {
  const request = ++hpRequest
  const name = hpName
  clearTimeout(hpTimer)
  try {
    const result = await api(hpApi(name))
    if (request !== hpRequest || !hpDialog.open || !hpInPublication()) return
    hpStatus = result
    if (result.release && (!hpRelease || Date.parse(result.release.publishedAt) >= Date.parse(hpRelease.publishedAt))) hpRelease = result.release
    hpFeedback('hosting-status-feedback')
    hpPaintStatus()
    if (result.working) hpTimer = setTimeout(hpRefresh,3500)
  } catch (error) {
    if (request !== hpRequest || !hpDialog.open || !hpInPublication()) return
    hpFeedback('hosting-status-feedback','Não foi possível consultar o site','failed',error.message)
    if (hpStatus?.working) hpTimer = setTimeout(hpRefresh,6500)
  }
}
function openManagedHosting(project) {
  if (hpToolDialog.open) hpToolDialog.close()
  hpClearToolSecret()
  hpWizard++
  hpRequest++
  clearTimeout(hpTimer)
  clearTimeout(hpAutoTimer); hpAutoState=null; hpAutoCandidate=null; hpAutoSubmitting=false; hpAutoCorrection=false; hpAutoAwaitConfirm=false
  $('hosting-auto-status').hidden=true; $('hosting-auto-start').hidden=true; hpAutoReport=null; hpAutoConnectionLost=false
  hpName = project.name
  hpProject = project
  hpStatus = null
  hpInspection = null
  hpResetNode()
  hpFile = null
  hpRelease = project.release || null
  hpUploading = hpBusyDns = hpRetrying = false
  $('hosting-file').value = ''
  $('hosting-file-name').textContent = ''
  $('hosting-file-note').textContent = 'Até 128 MiB.'
  $('hosting-upload-progress').hidden = true
  hpPublishScroll = 0
  $('hosting-retry-review').hidden = true
  $('hosting-dns-results').hidden = true
  $('hosting-dns-results').replaceChildren()
  hpFeedback('hosting-upload-result')
  hpFeedback('hosting-status-feedback')
  hpSetView('publish')
  hpPaintStatus()
  if (!hpDialog.open) hpDialog.showModal()
  void hpRefresh()
  void hpAutoPoll()
}
$('hosting-retry').addEventListener('click',() => {
  if (!hpStatus?.plan?.domain || hpRetrying) return
  $('hosting-retry-note').textContent = hpStatus.plan.mode === 'subdomain'
    ? 'O painel vai conferir o registro A de ' + hpStatus.plan.domain + ' e tentar o HTTPS novamente. Outros registros não mudam.'
    : 'O painel vai verificar o endereço e tentar o HTTPS novamente. Não vai alterar o DNS.'
  $('hosting-retry-review').hidden = false
  $('hosting-retry-confirm').focus()
})
$('hosting-retry-cancel').addEventListener('click',() => { $('hosting-retry-review').hidden = true; $('hosting-retry').focus() })
$('hosting-retry-confirm').addEventListener('click',async () => {
  if (hpRetrying || !hpStatus?.plan?.domain) return
  const session = hpWizard
  hpRetrying = true
  $('hosting-retry-review').hidden = true
  hpPaintStatus()
  try { await api(hpApi(hpName,'/retry'),'POST',{}); if (session === hpWizard && hpDialog.open) void hpRefresh() }
  catch (error) {
    if (session === hpWizard && hpDialog.open) hpFeedback('hosting-status-feedback','Não foi possível retomar','failed',error.message)
  } finally {
    if (session === hpWizard && hpDialog.open) { hpRetrying = false; hpPaintStatus() }
  }
})
function hpDnsRow(source, expected) {
  const row = node('div','','hosting-dns-row')
  const actual = Array.isArray(source.values) ? source.values : []
  const match = expected.length > 0 && actual.length === expected.length && expected.every(value=>actual.includes(value))
  const info = node('span')
  info.append(node('strong',source.label,'break-text'))
  if (actual.length) info.append(node('small',actual.join(' · ') + (Number.isInteger(source.ttl) ? ' · TTL ' + source.ttl + ' s' : ''),'muted break-text'))
  const label = source.state === 'answered' ? (match ? 'Confirmado' : expected.length ? 'Diferente' : 'Respondido')
    : ({not_found:'Não encontrado',empty:'Sem registro',unavailable:'Sem resposta'})[source.state] || 'Sem resposta'
  row.append(info,node('small',label,'pill ' + (match ? 'good' : 'muted')))
  return row
}
$('hosting-dns').addEventListener('click',async () => {
  if (hpBusyDns || !hpStatus?.plan?.domain) return
  const session = hpWizard
  const target = $('hosting-dns-results')
  target.hidden = false
  target.replaceChildren(node('small','Consultando DNS público…','muted'))
  hpBusyDns = true
  hpPaintStatus()
  try {
    const result = await api(hpApi(hpName,'/dns'),'GET',undefined,{timeoutMs:24000})
    if (session !== hpWizard || !hpDialog.open) return
    target.replaceChildren(node('strong','Resultado · DNS ' + result.type),
      ...result.sources.map(source=>hpDnsRow(source,result.expected || [])),
      node('small','Consulta de ' + new Date(result.checkedAt).toLocaleString('pt-BR') + '. Amostra dos resolvedores consultados.','muted'))
  } catch (error) {
    if (session === hpWizard && hpDialog.open) target.replaceChildren(node('p',error.message,'small bad break-text'))
  } finally {
    if (session === hpWizard && hpDialog.open) { hpBusyDns = false; hpPaintStatus() }
  }
})
function hpChooseFile(file) {
  if (hpUploading || hpNodeBusy || !file) return
  hpInspection = null
  hpResetNode()
  hpFile = null
  $('hosting-upload-progress').hidden = true
  if (!/\.zip$/i.test(file.name) || file.size < 22 || file.size > 128*1024*1024) {
    $('hosting-file-note').textContent = 'Até 128 MiB.'
    hpFeedback('hosting-upload-result','Arquivo não selecionado','failed','Escolha um ZIP válido de até 128 MiB.')
    hpControls()
    return
  }
  hpFile = file
  $('hosting-file-name').textContent = file.name
  $('hosting-file-size').textContent = projectReadableSize(file.size)
  $('hosting-file-note').textContent = 'O ZIP será analisado automaticamente, sem publicar.'
  hpFeedback('hosting-upload-result')
  hpControls()
}
$('hosting-open-upload').addEventListener('click',() => { if (!hpUploading && !hpNodeBusy) $('hosting-file').click() })
$('hosting-file').addEventListener('change',event => {
  hpChooseFile(event.currentTarget.files[0])
  event.currentTarget.value = ''
  if(hpFile) void hpInspectZip()
})
$('hosting-clear-file').addEventListener('click',() => {
  if(hpUploading || hpNodeBusy) return
  hpInspection = null
  hpResetNode()
  hpFile = null
  $('hosting-file-note').textContent = 'Até 128 MiB.'
  hpFeedback('hosting-upload-result')
  hpControls()
  $('hosting-open-upload').focus()
})
// BEGIN deployment guide model (pure, no network or mutations).
function hpDeploymentSteps(data, selection) {
  const rows=[]
  const add=(name,state,detail,target)=>rows.push({name,state,detail,target})
  const c=data.candidate, d=data.dependencies, b=data.build, p=data.process, x=data.proxy, cfg=data.config, e=data.environment
  const missing=selection && !selection.prepared
  if(selection?.static) { add('ZIP selecionado','review','ZIP compatível com publicação HTML/PHP. Use a publicação tradicional; não é necessário Node.js.','hosting-upload-submit'); return rows }
  const reason=(r,fallback)=>r?.reasons?.[0] || fallback
  if (missing) add('ZIP selecionado',selection.unsupported?'blocked':'pending',selection.unsupported?'ZIP incompatível. Revise os avisos da análise e substitua o arquivo.':selection.inspected?'Prepare o código deste ZIP; o candidato anterior pode ser diferente.':'Analise o ZIP selecionado antes de preparar.',selection.unsupported?'hosting-open-upload':'hosting-'+(selection.inspected?'node-prepare':'inspect-zip'))
  else if (!c) add('Código-fonte','unknown','Não foi possível consultar o candidato.','hosting-node-candidate')
  else if(c.state==='prepared') add('Código-fonte','ok',(c.technology||'Node.js')+' · Node '+c.runtimeMajor,'hosting-node-candidate')
  else if(c.state==='blocked') add('Código-fonte','blocked',(c.blockers?.join(' ') || 'Revise o ZIP na origem.')+(!c.lockfiles?.includes('package-lock.json')?' Para Node.js, use o instalador administrativo após preparar o código. Alternativa: gere na origem (npm install --package-lock-only --ignore-scripts).':''),['nextjs','nodejs'].includes(c.technology)&&!c.lockfiles?.length?'hosting-node-candidate':'hosting-open-upload')
  else add('Código-fonte','pending','Adicione e analise um ZIP de código-fonte.','hosting-open-upload')
  if(e) {
    const ram=e.memory?.availableMiB, disk=e.storage?.freeMiB
    const enough=Number.isFinite(ram)&&Number.isFinite(disk)&&ram>=1024&&disk>=3072
    add('Recursos (referência)',enough?'ok':'warning',`RAM livre: ${ram ?? '?'} MiB · disco livre: ${disk ?? '?'} MiB. Referência: 1024 / 3072 MiB; não garante build.`,'hosting-node-check')
  } else add('Recursos (referência)','unknown','Consulta indisponível.','hosting-node-check')
  if(missing || c?.state!=='prepared') return rows
  add('Runtime independente',d?.runtimeReady===true?'ok':d?.runtimeReady===false?'blocked':'unknown',d?.runtimeReady?'Runtime Node '+c.runtimeMajor+' disponível.':'Confira o inventário e importe uma distribuição oficial assinada, se necessário.','hosting-node-runtime-check')
  const installed=d?.state==='installed'&&d.buildCompatible===true&&d.runtimeReady===true
  add('Dependências',installed?'ok':!d?'unknown':d.state==='running'?'working':d.canInstall?'pending':'blocked',installed?'npm ci concluído para o candidato.':d?.state==='running'?'Instalação em andamento.':reason(d,'Consulte a instalação ou os logs.'),'hosting-node-deps-check')
  if(Number.isInteger(d?.jobsUsed)&&Number.isInteger(d?.jobsLimit)) add('Registros de tarefas',d.jobsUsed>=d.jobsLimit?'blocked':'review',`${d.jobsUsed} / ${d.jobsLimit} registros. Limpeza requer manutenção administrativa.`, 'hosting-node-deps-check')
  const built=b?.state==='built'&&installed
  add('Variáveis de ambiente',cfg?'review':'unknown',cfg?`${cfg.variables?.length ?? 0} variável(is). Revise as exigidas pelo projeto antes do build e da execução.`:'Consulta indisponível. Confira a configuração.','hosting-node-config-check')
  add('Compilação',built?'ok':!b?'unknown':b.state==='running'?'working':b.canBuild?'pending':'blocked',built?'Build do candidato atual concluído.':b?.state==='running'?'Compilação em andamento.':reason(b,'Consulte o build e seus logs.'),'hosting-node-build-check')
  add('Rede',p?.networkReady===true?(p.networkMode==='isolated'?'review':'ok'):p?.networkReady===false?'blocked':'unknown',p?.networkReady===true?(p.networkMode==='isolated'?'Isolada: APIs externas não funcionarão. Revise se o projeto precisa de internet.':'Perfil externo provisionado; conexão real não confirmada.'):reason(p,'Consulte o perfil administrativo de rede.'),'hosting-node-process-check')
  const running=p?.state==='running'&&p.stale===false&&p.networkReady===true
  add('Execução privada',running?'ok':!p?'unknown':p.state==='transitioning'?'working':p.canStart?'pending':'blocked',running?'Processo ativo; saúde HTTP ainda não confirmada.':p?.stale?'Prévia desatualizada. Consulte antes de reiniciar.':reason(p,'Consulte o processo.'),'hosting-node-process-check')
  add('HTTPS e domínio',x?.httpsConfigured===true?'ok':x?'pending':'unknown',x?.httpsConfigured?'HTTPS configurado; DNS público não confirmado nesta consulta.':'Configure o domínio e o HTTPS existentes no assistente.','hosting-domain-open')
  add('Publicação',x?.published?(x.processState==='running'&&running?'ok':'warning'):!x?'unknown':x.canPublish?'pending':'blocked',x?.published?'Proxy configurado; disponibilidade externa não verificada.':reason(x,'Consulte a publicação; exposição por domínio somente Next.js.'),'hosting-node-proxy-check')
  if(x?.published) add('Recuperação',x.recoveryRegistered&&x.supervisorActive?'ok':'warning',x.recoveryRegistered&&x.supervisorActive?'Supervisor registrado e timer ativo; reboot real não confirmado.':'Consulte o registro de recuperação e o timer.','hosting-node-proxy-check')
  return rows
}
function hpDeploymentNext(rows,data,selection) {
  // Never suggest replacing a published candidate merely because transient build units disappeared after reboot.
  if(data.proxy?.published) return {target:'hosting-node-proxy-check',label:'Revisar publicação existente'}
  if(selection && !selection.prepared) return rows[0]
  return rows.find(r=>['pending','blocked','unknown','working'].includes(r.state)&&r.name!=='Recursos (referência)'&&r.name!=='Variáveis de ambiente') || rows.find(r=>r.state==='review'||r.state==='warning') || null
}
// END deployment guide model.
// BEGIN ZIP checklist model
function hpZipChecks(result,data={},status={}) {
  if(!result) return []
  const rows=[], add=(name,state,detail,target,help='')=>rows.push({name,state,detail,target,help})
  const tech=({nextjs:'Next.js',vite:'Vite',nodejs:'Node.js',static:'HTML estático',php:'PHP'})[result.technology]
  const nodeProject=['nextjs','vite','nodejs'].includes(result.technology)&&!result.publishable
  add('Estrutura do ZIP',tech?'ok':'blocked',tech?'Formato reconhecido: '+tech:(result.warnings||[]).join(' ')||'Formato incompatível.','hosting-open-upload','Corrija a estrutura ou escolha outro ZIP. Não remova proteções de segurança.')
  if(nodeProject) {
    const major=/^(22|24)(?:\.[xX*])?$/.exec(result.node||'')?.[1]
    const pre=result.preflight
    const lockState=data.selectedPrepared&&data.candidate?.state==='prepared'?'valid':pre?.lockState||(!result.lockfiles?.length?'missing':'unknown')
    add('package.json','ok','Manifesto encontrado e lido.','hosting-node-candidate')
    add('Versão Node solicitada',major?'ok':result.node?'review':'blocked',result.node||'engines.node não declarado.','hosting-open-upload','No projeto de origem, confira a versão Node suportada. O instalador direto aceita Node.js com engines.node 22.x ou 24.x.')
    add('package-lock.json',lockState==='valid'?'ok':lockState==='unknown'?'unknown':'blocked',lockState==='valid'?'Versão 3 e política npm verificadas.':lockState==='unknown'?'Encontrado, mas validade não confirmada.':lockState==='invalid'?'Lockfile inválido, divergente ou incompatível com npm ci.':'Não encontrado no ZIP.','hosting-node-prepare',lockState==='missing'&&['nextjs','nodejs'].includes(result.technology)?'Use Corrigir pendências e publicar: o instalador administrativo gera o lockfile no servidor. Alternativamente, na origem confiável, execute npm install --package-lock-only --ignore-scripts, revise o arquivo e reenvie o ZIP.':'Na origem confiável, gere e revise um package-lock.json compatível com npm ci e reenvie o ZIP. Não misture gerenciadores.')
    add('Dependências do manifesto',pre?.manifestCompatible===true?'ok':pre?.manifestCompatible===false?'blocked':'unknown',pre?.manifestCompatible===true?'Versões do registro npm verificadas.':pre?.manifestCompatible===false?'Dependências externas, workspaces ou overrides incompatíveis.':'Política npm ainda não verificada.','hosting-open-upload','Revise package.json na origem. Use dependências do registro npm e remova apenas configurações incompatíveis; não desative a proteção.')
    add('Arquivos privados',!Number.isInteger(pre?.blockedFiles)?'unknown':pre.blockedFiles?'blocked':'ok',!Number.isInteger(pre?.blockedFiles)?'Ainda não verificados.':pre.blockedFiles?pre.blockedFiles+' arquivo(s) impedem a preparação: '+(pre.blockedNames||[]).join(', '):(pre.ignoredFiles||0)+' arquivo(s) auxiliares serão ignorados.','hosting-open-upload','Não envie .env real, .npmrc, chaves ou certificados. Cadastre valores nas variáveis de ambiente do painel. Auxiliares ignorados: '+((pre?.ignoredNames||[]).join(', ')||'nenhum')+'.')
    if(result.technology==='vite') add('Publicação por domínio','blocked','Vite usa o fluxo de artefato estático.','hosting-open-upload','Compile e publique o ZIP estático com index.html. A prévia Vite não é um servidor de produção.')
    for(const key of result.technology==='vite'?['build']:result.technology==='nodejs'?['start']:['build','start']) {
      const exists=result.scripts?.[key]
      add('Script '+key,exists===true?'ok':exists===false?'blocked':'unknown',exists===true?'Declarado no manifesto.':exists===false?'Não declarado ou vazio.':'Não informado pela API.','hosting-open-upload','Revise scripts.'+key+' no package.json da origem; use o comando apropriado ao framework, depois reenvie o ZIP.')
    }
    const runtime=data.runtime?.runtimes?.find(r=>String(r.major)===major)
    add('Runtime independente',runtime?.ready===true?'ok':runtime?.ready===false?'blocked':'unknown',runtime?.ready?'Node '+major+' localizado (inclui npm).':runtime?.ready===false?'Node '+major+' independente não instalado.':'Ainda não confirmado.','hosting-node-runtime-check','Use Publicar aplicação: o instalador administrativo provisiona o Node solicitado sem substituir o Node do painel. Se a chave confiável NodeSource faltar, a etapa mostrará o motivo.')
    const ram=data.environment?.memory?.availableMiB,disk=data.environment?.storage?.freeMiB
    add('RAM disponível',!Number.isFinite(ram)?'unknown':ram>=1024?'ok':'blocked',Number.isFinite(ram)?ram+' MiB livres (referência: 1024 MiB).':'Não consultada.','hosting-node-check','Libere memória de tarefas não essenciais antes de compilar. Não interrompa o Nginx, MariaDB ou o portal de notícias. O executor revalida os recursos.')
    add('Espaço livre',!Number.isFinite(disk)?'unknown':disk>=3072?'ok':'blocked',Number.isFinite(disk)?disk+' MiB livres (referência: 3072 MiB).':'Não consultado.','hosting-node-check','Confira o armazenamento e remova apenas arquivos ou backups que já não sejam necessários.')
    const c=data.candidate,prepared=data.selectedPrepared===true&&['prepared','blocked'].includes(c?.state)
    add('Código em área privada',prepared?'ok':'pending',prepared?'ZIP guardado fora de public/.':'Prepare este ZIP antes de instalar.','hosting-node-prepare','Publicar aplicação prepara o ZIP automaticamente, antes de instalar dependências. A preparação avulsa apenas guarda o código.')
  }
  if(status?.plan?.domain) {
    add('DNS',status.dns?.state==='confirmed'?'ok':status.dns?.state?'blocked':'unknown',status.dns?.state==='confirmed'?'Confirmado.':'Confira o registro A do domínio.','hosting-domain-open')
    add('HTTPS',status.tls?.state==='active'?'ok':status.tls?.state?'blocked':'unknown',status.tls?.state==='active'?'Certificado ativo.':'Certificado não confirmado.','hosting-domain-open')
  }
  return rows
}
function hpDirectCommand(name,domain) {
  if(!/^[a-z][a-z0-9-]{1,39}$/.test(name||'')||name.includes('--')||['alsistemas','iguatamaonline','iguatama-teste'].includes(name)||!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain||'')) return null
  return 'sudo python3 /usr/local/libexec/node_deploy_cli.py --project '+name+' --domain '+domain+' --external'
}
function hpDirectEligible(result) {
  return ['nextjs','nodejs'].includes(result?.technology) && /^(22|24)(?:\.[xX*])?$/.test(result.node||'') && (result.technology==='nodejs'||result.scripts?.build===true) && result.scripts?.start===true && result.preflight?.manifestCompatible===true && result.preflight?.blockedFiles===0 && ['valid','missing'].includes(result.preflight?.lockState)
}
// END ZIP checklist model
function hpCheckList(rows,fromGuide=false) {
  const list=node('div','','hosting-guide-list hosting-check-list')
  const labels={ok:'Confirmado',pending:'Pendente',blocked:'Corrigir',working:'Em andamento',unknown:'Não verificado',review:'Revisar',warning:'Atenção'}
  for(const row of rows) {
    const item=node('div','','hosting-guide-row'), head=node('div','','hosting-check-head'), info=node('div','','hosting-check-info')
    item.dataset.state=row.state
    const marker=node('span',row.state==='ok'?'✓':['blocked','pending','warning'].includes(row.state)?'!':'–','hosting-check-marker'); marker.setAttribute('aria-hidden','true')
    info.append(node('strong',row.name,'break-text'),node('small',row.state==='ok'?row.detail:row.state==='blocked'?'Pendente':labels[row.state]||'Não verificado','hosting-guide-state break-text'))
    head.append(marker,info)
    if(row.state!=='ok') {
      const fix=node('button',['blocked','pending','warning'].includes(row.state)?'Corrigir':row.state==='unknown'?'Verificar':'Revisar','outline button-small hosting-fix-button')
      fix.type='button'; fix.addEventListener('click',()=>hpShowCorrection(row,fromGuide)); head.append(fix)
    }
    item.append(head)
    list.append(item)
  }
  return list
}
function hpPaintChecklist() {
  const target=$('hosting-checklist')
  target.hidden=!hpInspection||!hpFile
  target.replaceChildren()
  $('hosting-checklist-details').hidden=target.hidden
  if(target.hidden) { $('hosting-tools-label').textContent='Diagnóstico e ferramentas'; return }
  const rows=hpZipChecks(hpInspection,hpChecklistData||{},hpStatus||{})
  const count=rows.filter(r=>r.state==='ok').length
  const issues=rows.filter(r=>r.state==='blocked'||r.state==='pending').length
  $('hosting-checklist-summary').textContent=`Requisitos · ${count}/${rows.length} OK · ${issues} pendência(s)`
  $('hosting-tools-label').textContent=`Diagnóstico e ferramentas · ${issues} pendência(s)`
  target.append(hpCheckList(rows))
  if(hpChecklistData?.environment?.checkedAt) target.append(node('small','Consulta do ambiente: '+new Date(hpChecklistData.environment.checkedAt).toLocaleString('pt-BR'),'muted break-text'))
}
function hpShowCorrection(row,fromGuide) {
  if(!hpOpenTool('correction')) return
  hpAutoCorrection=false; hpCorrectionTarget=row.target; hpCorrectionFromGuide=fromGuide
  $('hosting-tool-title').textContent=row.name
  const instructions={
    'hosting-node-deps-check':'Consulte as dependências. Se o runtime e o lockfile estiverem prontos, use Instalar dependências; se falhar, abra os logs de instalação.',
    'hosting-node-config-check':'Abra as variáveis, cadastre as exigidas pelo projeto e salve. Não coloque senhas em nomes NEXT_PUBLIC_ ou VITE_.',
    'hosting-node-build-check':'Consulte a compilação. Instale primeiro as dependências; depois use Compilar projeto. Se falhar, consulte os logs de compilação.',
    'hosting-node-process-check':'Consulte o processo. Depois do build, inicie a aplicação. Se precisar de APIs externas, o perfil de rede deve ser provisionado pelo administrador.',
    'hosting-node-proxy-check':'Consulte a publicação. Com processo ativo e HTTPS configurado, confirme a publicação. Caso já exista, revise antes de restaurar.',
    'hosting-domain-open':'Abra DNS e HTTPS, teste o DNS e use Retomar DNS e HTTPS se necessário.',
    'hosting-node-candidate':'Consulte a preparação do código. Se não houver candidato, selecione o ZIP e prepare-o.',
    'hosting-open-upload':'Corrija o projeto de origem e selecione novamente o ZIP.',
    'hosting-node-prepare':'Prepare o código em área privada. Isso não executa nem publica o site.',
    'hosting-inspect-zip':'Analise o ZIP sem publicar para identificar os requisitos.',
    'hosting-upload-submit':'Publique somente quando a análise confirmar que o ZIP é HTML/PHP compatível.'}
  const content=$('hosting-correction-content'); content.replaceChildren(node('strong','O que foi identificado'),node('p',row.detail,'break-text'),node('strong','Como proceder'),node('p',row.help||instructions[row.target]||'Abra a ferramenta indicada, consulte o estado atual e siga as ações disponíveis. Depois, volte e atualize o diagnóstico.','break-text'))
  if(hpAutoEligible() && ['hosting-node-prepare','hosting-node-runtime-check','hosting-node-deps-check','hosting-node-candidate','hosting-node-build-check','hosting-node-process-check','hosting-node-proxy-check'].includes(row.target)) {
    hpAutoConfirm(); return
  }
  const action=$('hosting-correction-action'),target=$(row.target)
  action.hidden=!target||target.hidden||target.disabled; action.textContent=target?.textContent.trim()||'Abrir ferramenta'
}
$('hosting-correction-back').addEventListener('click',()=>{if(hpCorrectionFromGuide) hpOpenTool('guide'); else if(!hpAutoCorrection) hpOpenTool('menu'); else hpToolDialog.close()})
$('hosting-correction-action').addEventListener('click',()=>{
  if(hpAutoCorrection) { void hpAutoStart(); return }
  const target=$(hpCorrectionTarget); if(!target||target.hidden||target.disabled||hpNodeBusy||hpUploading) return
  const section=target.closest('[data-hosting-tool]')
  if(section) hpOpenTool(section.dataset.hostingTool)
  else {hpToolDialog.close(); if(hpCorrectionTarget==='hosting-domain-open') {hpOpenDetail('dns');return}}
  target.scrollIntoView({block:'center'});target.focus({preventScroll:true})
  // A deliberate correction click executes the selected fixed UI action.
  target.click()
})
let hpAutoState=null, hpAutoTimer=null, hpAutoSubmitting=false, hpAutoCandidate=null, hpAutoCorrection=false, hpAutoAwaitConfirm=false
let hpAutoReport=null, hpAutoConnectionLost=false
let hpGuideActive=false, hpGuideNext=null, hpGuidePreparedFile=null, hpGuidePreparedHash=null
function hpGuideInvalidate() {
  hpGuideNext=null
  $('hosting-guide-next').hidden=true
  const target=$('hosting-guide-result')
  if(!target.hidden) target.replaceChildren(node('small','Estado alterado. Atualize o diagnóstico antes de avançar.','muted'))
}
async function hpGuideRefresh() {
  if(hpAutoRunning() || hpNodeBusy || hpUploading || hpView!=='publish' || !hpDialog.open) return
  const session=hpWizard, request=++hpNodeRequest, name=hpName, file=hpFile
  const valid=()=>session===hpWizard&&request===hpNodeRequest&&hpDialog.open
  const target=$('hosting-guide-result'), data={}
  const isNode=hpInspection?.publishable===false&&['nextjs','vite','nodejs'].includes(hpInspection?.technology)
  const selection=file?{prepared:hpGuidePreparedFile===file,inspected:isNode,static:hpInspection?.publishable===true,unsupported:hpInspection?.publishable===false&&!isNode}:null
  hpGuideActive=true; hpNodeBusy=true; hpGuideNext=null; $('hosting-guide-next').hidden=true; hpControls()
  target.hidden=false
  const query=async(key,path,label)=>{
    if(!valid()) return
    target.replaceChildren(node('small','Consultando '+label+'…','muted'))
    try { const result=await api(hpApi(name,path),'GET',undefined,{timeoutMs:50000}); if(valid()) data[key]=result }
    catch { if(valid()) data[key]=null }
  }
  try {
    await query('candidate','/node-prepare','código-fonte')
    if(selection?.prepared && (!hpGuidePreparedHash||data.candidate?.sha256!==hpGuidePreparedHash)) selection.prepared=false
    await query('environment','/node-environment'+(hpInspection?.node?'?node='+encodeURIComponent(hpInspection.node):''),'recursos da VPS')
    if(isNode||['nextjs','nodejs'].includes(data.candidate?.technology)) await query('runtime','/node-runtime','runtime independente')
    if(data.candidate?.state==='prepared'&&(!selection||selection.prepared)) {
      for(const [key,path,label] of [['dependencies','/node-dependencies','dependências'],['config','/node-config','variáveis'],['build','/node-build','compilação'],['process','/node-process','processo e rede'],['proxy','/node-proxy','publicação']]) await query(key,path,label)
      const previous=data.candidate.sha256
      await query('candidate','/node-prepare','identidade do candidato')
      if(!valid()) return
      if(!previous||data.candidate?.sha256!==previous) { hpChecklistData=null; hpPaintChecklist(); hpGuideInvalidate(); return }
    } else { await query('proxy','/node-proxy','publicação existente') }
    if(!valid()) return
    hpChecklistData={...data,selectedPrepared:!!selection?.prepared}; hpAutoCandidate=data.candidate||hpAutoCandidate; hpPaintChecklist(); hpAutoPaint()
    const rows=hpDeploymentSteps(data,selection)
    const list=hpCheckList(rows,true)
    const next=hpDeploymentNext(rows,data,selection)
    hpGuideNext=next?.target||null
    const message=data.proxy?.published?'Já existe uma publicação. Revise-a antes de substituir o candidato.':next?'Próxima ação sugerida: '+(next.name||next.label||'revisar publicação')+'.':'Nenhuma próxima ação indicada. Confira a publicação externamente.'
    target.replaceChildren(node('strong',message,'break-text'),list,node('small','Consulta: '+new Date().toLocaleString('pt-BR')+'. Retrato momentâneo; as ações revalidam os requisitos.','muted break-text'))
    $('hosting-guide-next').hidden=!hpGuideNext
  } finally { if(valid()) { hpGuideActive=false; hpNodeBusy=false; hpControls(); hpPaintChecklist() } }
}
$('hosting-guide-refresh').addEventListener('click',hpGuideRefresh)
$('hosting-guide-next').addEventListener('click',()=>{
  if(!hpGuideNext||hpNodeBusy||hpUploading||hpView!=='publish') return
  const target=$(hpGuideNext)
  if(!target||target.hidden||target.disabled) { hpGuideInvalidate(); return }
  const section=target.closest('[data-hosting-tool]')
  if(section) { if(!hpOpenTool(section.dataset.hostingTool)) return }
  else if(hpToolDialog.open) { hpClearToolSecret(); hpToolDialog.close() }
  target.scrollIntoView({block:'center'}); target.focus({preventScroll:true})
})

function hpResetNode() {
  hpChecklistData=null; hpCorrectionTarget=null; hpPaintChecklist()
  hpGuideActive=false; hpGuidePreparedFile=null; hpGuidePreparedHash=null; hpGuideInvalidate(); $('hosting-guide-result').hidden=true
  hpNodeRequest++
  hpNodeBusy = false
  $('hosting-node-connectivity-result').hidden=true; $('hosting-node-connectivity-result').replaceChildren()
  $('hosting-node-config-key').value=''; $('hosting-node-config-value').value=''
  $('hosting-node-config-editor').hidden=true
  $('hosting-node-config-result').hidden=true; $('hosting-node-config-result').replaceChildren()
  $('hosting-node-proxy-publish').hidden=true
  $('hosting-node-proxy-restore').hidden=true
  $('hosting-node-proxy-result').hidden=true; $('hosting-node-proxy-result').replaceChildren()
  $('hosting-node-build-start').hidden=true
  for(const id of ['start','stop','restart']) $('hosting-node-process-'+id).hidden=true
  for(const id of ['hosting-node-process-result','hosting-node-process-log-result']) { $(id).hidden=true; $(id).replaceChildren() }
  for(const id of ['hosting-node-build-result','hosting-node-build-log-result']) { $(id).hidden=true; $(id).replaceChildren() }
  $('hosting-node-deps-start').hidden = true
  $('hosting-node-deps-result').hidden = true
  $('hosting-node-deps-result').replaceChildren()
  for(const id of ['hosting-node-runtime-result','hosting-node-logs-result']) { $(id).hidden=true; $(id).replaceChildren() }
  const candidate = $('hosting-node-candidate-result')
  candidate.hidden = true
  candidate.replaceChildren()
  const target = $('hosting-node-result')
  target.hidden = true
  target.replaceChildren()
}
async function hpCheckNode() {
  if (hpNodeBusy || hpUploading || hpView !== 'publish' || !hpDialog.open) return
  const request = ++hpNodeRequest, session = hpWizard, name = hpName
  const valid = () => request === hpNodeRequest && session === hpWizard && hpDialog.open
  const target = $('hosting-node-result')
  hpNodeBusy = true
  hpControls()
  target.hidden = false
  target.replaceChildren(node('p','Consultando versões e recursos…','small muted'))
  try {
    const requirement = hpInspection?.node
    const result = await api(hpApi(name,'/node-environment') + (requirement ? '?node='+encodeURIComponent(requirement) : ''),'GET',undefined,{timeoutMs:10000})
    if (!valid()) return
    const version = item => item?.version || (item?.state === 'missing' ? 'Não instalado' : 'Indisponível')
    const size = value => Number.isFinite(value) ? projectReadableSize(value*1024*1024) : 'Não identificado'
    const label = ({compatible:'Compatível',incompatible:'Incompatível',unknown:'Não confirmado',unspecified:'Sem exigência informada'})[result.compatibility]
    target.replaceChildren()
    const rows = node('dl','','hosting-review-data')
    for (const [key,value] of [['Node.js do painel',version(result.node)],['npm do sistema',version(result.npm)],['Node solicitado',result.requirement || 'Analise um ZIP para comparar'],['Compatibilidade do Node do sistema',label || 'Não confirmada'],['RAM disponível',size(result.memory.availableMiB)+' / '+size(result.memory.totalMiB)],['Swap livre',size(result.memory.swapFreeMiB)+' / '+size(result.memory.swapTotalMiB)],['Disco livre dos projetos',size(result.storage.freeMiB)],['CPU / arquitetura',result.cpus+' · '+result.architecture]]) rows.append(hpReviewRow(key,value))
    target.append(rows)
    const summary = node('div','','hosting-feedback')
    summary.dataset.state = result.state === 'preflight-ok' ? 'success' : 'failed'
    summary.append(node('strong',result.state === 'preflight-ok' ? 'Verificações iniciais concluídas' : 'Atenção antes da compilação'))
    for (const reason of result.reasons || []) summary.append(node('small',reason,'break-text'))
    summary.append(node('small','Node e npm do sistema não são o runtime independente do projeto. Consulte Runtimes independentes para confirmar a disponibilidade real de instalação.','break-text'))
    summary.append(node('small','Referência: '+size(result.guidance.availableMemoryMiB)+' de RAM disponível e '+size(result.guidance.freeDiskMiB)+' de disco. Não garante compilação ou autorização de deploy.'))
    target.append(summary,node('small','Consulta: '+new Date(result.checkedAt).toLocaleString('pt-BR'),'muted'))
  } catch (error) {
    if (valid()) target.replaceChildren(node('p',error.message,'small break-text'))
  } finally {
    if (valid()) { hpNodeBusy = false; hpControls() }
  }
}
$('hosting-node-check').addEventListener('click',hpCheckNode)
function hpUpload(name,file,progress,valid,inspect = false, prepare = false) {
  return new Promise((resolve,reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST',hpApi(name,prepare ? '/node-prepare' : inspect ? '/inspect' : '/upload'))
    xhr.timeout = 3600000 // Até 1 hora para conexões móveis; o proxy limita inatividade.
    xhr.setRequestHeader('Content-Type','application/zip')
    xhr.setRequestHeader('X-CSRF-Token',csrf)
    const started = performance.now()
    const operation = prepare ? 'Enviando para preparação' : inspect ? 'Enviando para análise' : 'Enviando para publicação'
    const paint = loaded => {
      if (!valid()) return
      const total = file.size
      const bytes = Math.min(total,Math.max(0,loaded))
      const elapsed = Math.max(0,(performance.now()-started)/1000)
      const speed = elapsed >= 0.25 ? bytes/elapsed : 0
      const remaining = speed > 0 ? Math.ceil((total-bytes)/speed) : null
      const percent = Math.min(100,Math.floor(100*bytes/total))
      progress.value = percent
      const duration = seconds => Math.floor(seconds/60)+' min '+Math.floor(seconds%60)+' s'
      hpFeedback('hosting-upload-result',operation+' · '+percent+'%','working',
        projectReadableSize(bytes)+' de '+projectReadableSize(total)+' · '+(speed>0?projectReadableSize(speed)+'/s':'Calculando velocidade…')+' · Tempo: '+duration(elapsed)+(remaining!==null?' · Restante estimado: '+duration(remaining):''))
    }
    paint(0)
    xhr.upload.onprogress = event => paint(event.loaded)
    xhr.upload.onload = () => {
      if (!valid()) return
      progress.removeAttribute('value')
      hpFeedback('hosting-upload-result',prepare ? 'Preparando código em área privada…' : inspect ? 'Verificando integridade do ZIP…' : 'Validando e publicando na VPS…','working','Envio 100% · '+projectReadableSize(file.size)+' enviados. '+(inspect?'O servidor está lendo e descompactando o conteúdo para testar a integridade (CRC).':'Aguardando a verificação e extração no servidor.'))
    }
    xhr.onabort = () => reject(new Error('Envio interrompido. Confira o status antes de reenviar.'))
    xhr.onerror = () => reject(new Error('Conexão interrompida. Confira o status antes de reenviar.'))
    xhr.ontimeout = () => reject(new Error('O envio excedeu o tempo limite. Confira o status antes de reenviar.'))
    xhr.onload = () => {
      let response = {}
      try { response = JSON.parse(xhr.responseText) } catch { /* erro HTTP fora do painel */ }
      if (xhr.status >= 200 && xhr.status < 300 && response.ok && (prepare ? ['blocked','prepared'].includes(response.state) : inspect ? typeof response.publishable === 'boolean' : Number.isInteger(response.files))) resolve(response)
      else reject(new Error(response.error || (xhr.status===413?'O proxy recusou o tamanho do ZIP. Confira se a atualização do Nginx foi aplicada.':'Upload não concluído (HTTP ' + xhr.status + ').')))
    }
    xhr.send(file)
  })
}
async function hpInspectZip() {
  if (hpUploading || hpNodeBusy || !hpFile || hpView !== 'publish' || !hpDialog.open) return
  const session = hpWizard, file = hpFile, name = hpName
  const valid = () => session === hpWizard && hpDialog.open && hpView === 'publish'
  const progress = $('hosting-upload-progress')
  hpUploading = true
  hpInspection = null
  hpResetNode()
  hpControls()
  progress.value = 0
  progress.hidden = false
  hpFeedback('hosting-upload-result','Enviando ZIP para análise…','working')
  try {
    const result = await hpUpload(name,file,progress,valid,true)
    if (!valid()) return
    hpInspection = result
    const label = ({nextjs:'Next.js',vite:'Vite',nodejs:'Node.js',static:'HTML estático',php:'PHP',unknown:'Formato incompatível'})[result.technology] || 'ZIP'
    const isNode=['nextjs','vite','nodejs'].includes(result.technology)&&!result.publishable
    hpFeedback('hosting-upload-result',label + ' · ' + (result.publishable ? 'Compatível' : isNode ? 'Código reconhecido' : 'ZIP incompatível'),result.publishable||isNode?'success':'failed',result.publishable?(result.zipVerified?'Integridade verificada · '+hpFileCount(result.files)+' · '+projectReadableSize(result.expandedBytes)+' descompactados. Pronto para publicar.':'Pronto para publicação HTML/PHP.'):isNode?(hpAutoEligible()?'ZIP reconhecido. Use Publicar aplicação para resolver as pendências automaticamente.':(result.preflight?.blockedNames?.length?'ZIP bloqueado: '+result.preflight.blockedNames.join(', '):'Confira o diagnóstico para identificar o bloqueio.')):'Revise a lista de verificações.')
    hpChecklistData={}
    hpPaintChecklist()
    $('hosting-file-note').textContent=result.publishable?'A publicação substituirá public/ e guardará a versão anterior.':isNode?'O código Node.js será preparado fora da pasta pública.':'Troque o ZIP após corrigir as pendências.' 
  } catch (error) {
    if (valid()) { hpFeedback('hosting-upload-result','Não foi possível analisar','failed',error.message); hpInspection={technology:'unknown',publishable:false,warnings:[error.message]}; hpChecklistData=null; hpPaintChecklist() }
  } finally {
    if (valid()) { progress.hidden = true; hpUploading = false; hpControls() }
  }
  if(valid()) hpAutoPaint()
  if(valid() && hpInspection && !hpInspection.publishable && ['nextjs','vite','nodejs'].includes(hpInspection.technology)) void hpGuideRefresh()
}
$('hosting-inspect-zip').addEventListener('click',hpInspectZip)

function hpPaintCandidate(result) {
  const target = $('hosting-node-candidate-result')
  target.hidden = false
  if (result.state === 'empty') { target.replaceChildren(node('p','Nenhum candidato Node.js preparado.','small muted')); return }
  const details = node('div','','hosting-feedback')
  details.dataset.state = result.state === 'prepared' ? 'success' : 'failed'
  details.append(node('strong',result.state === 'prepared' ? 'Código preparado (sem instalação)' : 'Código guardado · pendências'))
  details.append(node('small','Node: '+(result.runtimeMajor || result.node || 'Não definido')+' · '+result.files+' arquivos · '+result.skipped+' ignorados.','break-text'))
  for (const reason of result.blockers || []) details.append(node('small',reason,'break-text'))
  details.append(node('small','Consulte dependências para verificar a instalação. Site público preservado.','break-text'))
  target.replaceChildren(details)
}
$('hosting-node-prepare').addEventListener('click',async()=>{
  if (hpUploading || hpNodeBusy || !hpFile || hpView !== 'publish' || !hpDialog.open || hpInspection?.publishable !== false || !['nextjs','vite','nodejs'].includes(hpInspection?.technology)) return
  const session=hpWizard, name=hpName, file=hpFile, progress=$('hosting-upload-progress')
  const valid=()=>session===hpWizard && hpDialog.open && hpView==='publish'
  hpUploading=true; hpControls(); progress.value=0; progress.hidden=false
  hpFeedback('hosting-upload-result','Enviando candidato Node.js…','working')
  try {
    const result=await hpUpload(name,file,progress,valid,false,true)
    if (valid()) { hpGuidePreparedFile=file; hpGuidePreparedHash=result.sha256; $('hosting-node-deps-start').hidden=true; $('hosting-node-deps-result').hidden=true; hpPaintCandidate(result); hpChecklistData={...hpChecklistData,candidate:result,selectedPrepared:true}; hpPaintChecklist(); hpFeedback('hosting-upload-result','Código guardado em área privada','success','O site atual não foi alterado. Use Publicar aplicação quando disponível.') }
  } catch(error) { if(valid()) hpFeedback('hosting-upload-result','Não foi possível preparar','failed',error.message) }
  finally { if(valid()) { progress.hidden=true; hpUploading=false; hpControls() } }
  if(valid() && hpGuidePreparedFile===file) { hpAutoCandidate=hpChecklistData?.candidate; hpAutoPaint(); void hpGuideRefresh() }
})
$('hosting-node-candidate').addEventListener('click',async()=>{
  if(hpUploading || hpNodeBusy || hpView!=='publish' || !hpDialog.open) return
  const session=hpWizard, request=++hpNodeRequest, name=hpName
  const valid=()=>session===hpWizard && request===hpNodeRequest && hpDialog.open
  hpNodeBusy=true; hpControls()
  try { const result=await api(hpApi(name,'/node-prepare'),'GET',undefined,{timeoutMs:50000}); if(valid()) hpPaintCandidate(result) }
  catch(error) { if(valid()) { const target=$('hosting-node-candidate-result'); target.hidden=false; target.replaceChildren(node('p',error.message,'small break-text')) } }
  finally { if(valid()) { hpNodeBusy=false; hpControls() } }
})

async function hpDependencies(start=false) {
  if(hpUploading || hpNodeBusy || hpView!=='publish' || !hpDialog.open) return
  if(start && $('hosting-node-deps-start').hidden) return
  const session=hpWizard, request=++hpNodeRequest, name=hpName
  const valid=()=>session===hpWizard && request===hpNodeRequest && hpDialog.open
  const target=$('hosting-node-deps-result')
  hpNodeBusy=true; hpControls(); $('hosting-node-deps-start').hidden=true
  target.hidden=false; target.replaceChildren(node('p',start?'Solicitando instalação…':'Consultando dependências…','small muted'))
  try {
    const result=await api(hpApi(name,'/node-dependencies'),start?'POST':'GET',start?{}:undefined,{timeoutMs:50000})
    if(!valid()) return
    const labels={empty:'Sem instalação',queued:'Instalação solicitada',running:'Instalando dependências',installed:'Dependências instaladas (sem scripts)',failed:'Instalação falhou',unknown:'Estado não confirmado'}
    const detail=node('div','','hosting-feedback'); detail.dataset.state=result.state==='installed'?'success':result.state==='failed'?'failed':'working'
    detail.append(node('strong',labels[result.state] || 'Estado indisponível'))
    if(result.runtimeMajor) detail.append(node('small','Node '+result.runtimeMajor+' · '+(result.runtimeReady?'Runtime localizado':'Runtime ausente'),'break-text'))
    for(const reason of result.reasons || []) detail.append(node('small',reason,'break-text'))
    detail.append(node('small','Sem publicação. Consulte novamente para acompanhar.','break-text'))
    target.replaceChildren(detail); $('hosting-node-deps-start').hidden=!result.canInstall
  } catch(error) { if(valid()) target.replaceChildren(node('p',error.message,'small break-text')) }
  finally { if(valid()) { hpNodeBusy=false; hpControls() } }
}
async function hpNodeDetails(logs=false) {
  if(hpUploading || hpNodeBusy || hpView!=='publish' || !hpDialog.open) return
  const session=hpWizard, request=++hpNodeRequest, name=hpName
  const valid=()=>session===hpWizard && request===hpNodeRequest && hpDialog.open
  const target=$(logs?'hosting-node-logs-result':'hosting-node-runtime-result')
  hpNodeBusy=true; hpControls(); target.hidden=false; target.replaceChildren(node('p','Consultando…','small muted'))
  try {
    const result=await api(hpApi(name,logs?'/node-dependencies-logs':'/node-runtime'),'GET',undefined,{timeoutMs:15000})
    if(!valid()) return
    const detail=node('div','','hosting-feedback')
    if(logs) {
      detail.append(node('strong','Últimas mensagens da instalação'))
      if(result.lines?.length) { const pre=node('pre',result.lines.join('\n'),'small break-text'); pre.style.whiteSpace='pre-wrap'; pre.style.overflowWrap='anywhere'; pre.style.maxHeight='240px'; pre.style.overflowY='auto'; detail.append(pre) }
      else detail.append(node('small',result.state==='unavailable'?'Journal indisponível.':'Nenhuma mensagem disponível para o candidato atual.','break-text'))
    } else {
      detail.append(node('strong','Runtimes separados do painel'))
      for(const item of result.runtimes || []) detail.append(node('small','Node '+item.major+' · '+(item.ready?(item.version || 'Localizado')+(item.verifiedImport?' · importação assinada':' · origem não registrada'):'Não instalado'),'break-text'))
      detail.append(node('small','Importação administrativa de pacote oficial assinado. Consulte HOSPEDAGEM-2.0.87.md.','break-text'))
    }
    target.replaceChildren(detail)
  } catch(error) { if(valid()) target.replaceChildren(node('p',error.message,'small break-text')) }
  finally { if(valid()) { hpNodeBusy=false; hpControls() } }
}
async function hpBuild(mode='status') {
  if(hpUploading || hpNodeBusy || hpView!=='publish' || !hpDialog.open) return
  const start=mode==='start', logs=mode==='logs'
  if(start && $('hosting-node-build-start').hidden) return
  const session=hpWizard, request=++hpNodeRequest, name=hpName
  const valid=()=>session===hpWizard && request===hpNodeRequest && hpDialog.open
  const target=$(logs?'hosting-node-build-log-result':'hosting-node-build-result')
  hpNodeBusy=true; hpControls(); if(!logs) $('hosting-node-build-start').hidden=true
  target.hidden=false; target.replaceChildren(node('p',start?'Solicitando compilação…':'Consultando…','small muted'))
  try {
    const result=await api(hpApi(name,logs?'/node-build-logs':'/node-build'),start?'POST':'GET',start?{}:undefined,{timeoutMs:50000})
    if(!valid()) return
    const detail=node('div','','hosting-feedback')
    if(logs) {
      detail.append(node('strong','Últimas mensagens da compilação'))
      if(result.lines?.length) { const pre=node('pre',result.lines.join('\n'),'small break-text'); pre.style.whiteSpace='pre-wrap'; pre.style.overflowWrap='anywhere'; pre.style.maxHeight='240px'; pre.style.overflowY='auto'; detail.append(pre) }
      else detail.append(node('small',result.state==='protected'?'Saída desativada para proteger as variáveis de ambiente.':result.state==='unavailable'?'Journal indisponível.':'Nenhuma mensagem disponível.','break-text'))
    } else {
      const labels={empty:'Sem compilação',queued:'Compilação solicitada',running:'Compilando',built:'Compilação concluída',failed:'Compilação falhou',unknown:'Estado não confirmado'}
      detail.dataset.state=result.state==='built'?'success':result.state==='failed'?'failed':'working'
      detail.append(node('strong',labels[result.state]||'Estado indisponível'))
      for(const reason of result.reasons||[]) detail.append(node('small',reason,'break-text'))
      detail.append(node('small','Nenhuma publicação. Consulte novamente para acompanhar.','break-text'))
      $('hosting-node-build-start').hidden=!result.canBuild
    }
    target.replaceChildren(detail)
  } catch(error) { if(valid()) target.replaceChildren(node('p',error.message,'small break-text')) }
  finally { if(valid()) { hpNodeBusy=false; hpControls() } }
}
async function hpProcess(mode='status') {
  if(hpUploading || hpNodeBusy || hpView!=='publish' || !hpDialog.open) return
  const logs=mode==='logs', mutate=['start','stop','restart'].includes(mode)
  if(mutate && $('hosting-node-process-'+mode).hidden) return
  const session=hpWizard, request=++hpNodeRequest, name=hpName
  const valid=()=>session===hpWizard && request===hpNodeRequest && hpDialog.open && hpView==='publish'
  const target=$(logs?'hosting-node-process-log-result':'hosting-node-process-result')
  hpNodeBusy=true; hpControls()
  if(!logs) for(const id of ['start','stop','restart']) $('hosting-node-process-'+id).hidden=true
  target.hidden=false; target.replaceChildren(node('p','Consultando execução…','small muted'))
  try {
    const result=await api(hpApi(name,logs?'/node-process-logs':'/node-process'),mutate?'POST':'GET',mutate?{operation:mode}:undefined,{timeoutMs:50000})
    if(!valid()) return
    const detail=node('div','','hosting-feedback')
    if(logs) {
      detail.append(node('strong','Últimas mensagens da execução'))
      if(result.lines?.length) { const pre=node('pre',result.lines.join('\n'),'small break-text'); pre.style.whiteSpace='pre-wrap'; pre.style.overflowWrap='anywhere'; pre.style.maxHeight='240px'; pre.style.overflowY='auto'; detail.append(pre) }
      else detail.append(node('small',result.state==='protected'?'Saída desativada para proteger as variáveis de ambiente.':result.state==='unavailable'?'Journal indisponível.':'Nenhuma mensagem disponível.','break-text'))
    } else {
      const labels={empty:'Sem prévia',transitioning:'Operação solicitada / em transição',running:'Processo ativo',stopped:'Processo parado',failed:'Falha na execução',unknown:'Estado não confirmado'}
      detail.dataset.state=result.state==='running'?'success':result.state==='failed'?'failed':'working'
      detail.append(node('strong',labels[result.state]||'Estado indisponível'))
      if(result.port!=null) detail.append(node('small','Porta privada: '+result.port,'break-text'))
      if(result.networkMode) detail.append(node('small',result.networkMode==='isolated'?'Rede: isolada (sem internet)':result.networkReady?'Rede: saída IPv4 controlada provisionada (HTTPS e MongoDB público)':'Rede: perfil externo indisponível; início bloqueado.','break-text'))
      if(result.activeNetworkMode && result.activeNetworkMode!==result.networkMode) detail.append(node('small','Modo do processo anterior: '+result.activeNetworkMode,'break-text'))
      if(result.pid>0) detail.append(node('small','PID principal: '+result.pid,'break-text'))
      if(result.memoryBytes!=null) detail.append(node('small','RAM do serviço: '+(result.memoryBytes/1048576).toFixed(1)+' MiB','break-text'))
      if(result.cpuUsageNs!=null) detail.append(node('small','Tempo de CPU acumulado: '+(result.cpuUsageNs/1e9).toFixed(1)+' s','break-text'))
      if(result.tasks!=null) detail.append(node('small','Tarefas: '+result.tasks,'break-text'))
      if(result.logsSuppressed) detail.append(node('small','Logs de saída desativados nesta prévia para proteger as variáveis.','break-text'))
      if(result.stale) detail.append(node('small','Prévia de compilação ou configuração anterior; pare antes de iniciar outra.','break-text'))
      for(const reason of result.reasons||[]) detail.append(node('small',reason,'break-text'))
      detail.append(node('small','Consulte a seção de publicação para verificar a exposição pelo domínio. O teste HTTP inicial aparece nos logs.','break-text'))
      for(const [id,key] of [['start','canStart'],['stop','canStop'],['restart','canRestart']]) $('hosting-node-process-'+id).hidden=!result[key]
    }
    target.replaceChildren(detail)
  } catch(error) { if(valid()) target.replaceChildren(node('p',error.message,'small break-text')) }
  finally { if(valid()) { hpNodeBusy=false; hpControls() } }
}
async function hpConnectivity() {
  if(hpUploading || hpNodeBusy || hpView!=='publish' || !hpDialog.open) return
  const session=hpWizard, request=++hpNodeRequest, name=hpName
  const valid=()=>session===hpWizard && request===hpNodeRequest && hpDialog.open && hpView==='publish'
  const target=$('hosting-node-connectivity-result')
  hpNodeBusy=true; hpControls(); target.hidden=false; target.replaceChildren(node('p','Testando DNS e conexões externas…','small muted'))
  const describe=(result,atlas=false)=>{
    if(result?.state==='reachable') return atlas?'Resposta do protocolo MongoDB recebida; autenticação não testada.':'Conexão TLS confirmada; token não testado.'
    if(result?.state==='not-configured') return 'Cadastre MONGODB_URI nas variáveis de ambiente.'
    if(result?.state==='ambiguous') return 'Há URIs MongoDB diferentes; mantenha somente a configuração correta.'
    if(result?.state==='unsupported') return 'Somente Atlas público, URI SRV ou host único na porta 27017.'
    if(result?.stage==='srv') return 'Não foi possível confirmar os registros SRV públicos do Atlas.'
    if(result?.stage==='dns') return 'DNS indisponível ou endereço não público bloqueado.'
    return 'Conexão não confirmada. Confira rede, TLS e, no Atlas, a lista de acesso IP.'
  }
  try {
    const result=await api(hpApi(name,'/node-connectivity'),'POST',{},{timeoutMs:50000})
    if(!valid()) return
    const detail=node('div','','hosting-feedback')
    detail.dataset.state=result.atlas?.state==='reachable' && result.github?.state==='reachable'?'success':'warning'
    detail.append(node('strong','MongoDB Atlas'),node('small',describe(result.atlas,true),'break-text'))
    if(Number.isInteger(result.atlas?.tested)) detail.append(node('small',result.atlas.reachable+' de '+result.atlas.tested+' destinos responderam.'))
    detail.append(node('strong','GitHub'),node('small',describe(result.github),'break-text'))
    detail.append(node('small','Teste do painel, não da aplicação. Consulte a seção de execução para conferir a política de rede.','break-text'))
    target.replaceChildren(detail)
  } catch { if(valid()) target.replaceChildren(node('p','Não foi possível concluir o diagnóstico.','small break-text')) }
  finally { if(valid()) { hpNodeBusy=false; hpControls() } }
}
$('hosting-node-connectivity-check').addEventListener('click',hpConnectivity)
async function hpConfig(mode='status') {
  if(hpUploading || hpNodeBusy || hpView!=='publish' || !hpDialog.open) return
  const mutate=mode!=='status', key=$('hosting-node-config-key').value.trim(), input=$('hosting-node-config-value')
  if(mutate && !/^[A-Z][A-Z0-9_]{0,63}$/.test(key)) { $('hosting-node-config-key').focus(); return }
  if(mode==='set' && !input.value) { input.focus(); return }
  if(mode==='set' && /^(NEXT_PUBLIC_|VITE_)/.test(key) && !window.confirm('Esta variável poderá aparecer no JavaScript público. Não inclua segredos. Continuar?')) return
  if(mode==='remove' && !window.confirm('Remover a variável '+key+'? O valor não poderá ser recuperado pelo painel.')) return
  const payload=mutate?{operation:mode,key,...(mode==='set'?{value:input.value}:{})}:undefined
  input.value=''
  const session=hpWizard, request=++hpNodeRequest, name=hpName
  const valid=()=>session===hpWizard && request===hpNodeRequest && hpDialog.open && hpView==='publish'
  const target=$('hosting-node-config-result')
  hpNodeBusy=true; hpControls(); target.hidden=false; target.replaceChildren(node('p','Consultando configuração…','small muted'))
  try {
    const result=await api(hpApi(name,'/node-config'),mutate?'POST':'GET',payload,{timeoutMs:50000})
    if(!valid()) return
    const detail=node('div','','hosting-feedback'); detail.dataset.state='success'
    detail.append(node('strong',mutate?'Configuração atualizada':'Variáveis configuradas'))
    for(const item of result.variables||[]) {
      const button=node('button',item.name+' · '+(item.scope==='public-build'?'pública / build':'privada / execução'),'outline')
      button.type='button'; button.addEventListener('click',()=>{ $('hosting-node-config-key').value=item.name; input.value=''; input.focus() }); detail.append(button)
    }
    if(!result.variables?.length) detail.append(node('small','Nenhuma variável configurada.'))
    detail.append(node('small','Mudanças públicas exigem novo build; mudanças privadas exigem nova prévia. Valores não são retornados.','break-text'))
    target.replaceChildren(detail); $('hosting-node-config-editor').hidden=false
    if(mutate) { $('hosting-node-connectivity-result').hidden=true; $('hosting-node-connectivity-result').replaceChildren(); $('hosting-node-build-start').hidden=true; for(const id of ['start','stop','restart']) $('hosting-node-process-'+id).hidden=true; $('hosting-node-proxy-publish').hidden=true; }
  } catch { if(valid()) target.replaceChildren(node('p','Não foi possível consultar ou alterar a configuração. Confira os limites e se a prévia foi parada.','small break-text')) }
  finally { if(valid()) { hpNodeBusy=false; hpControls() } }
}
for(const [id,mode] of [['check','status'],['save','set'],['remove','remove']]) $('hosting-node-config-'+id).addEventListener('click',()=>hpConfig(mode))
async function hpProxy(mode='status') {
  if(hpUploading || hpNodeBusy || hpView!=='publish' || !hpDialog.open) return
  const mutate=mode!=='status'
  if(mutate && $('hosting-node-proxy-'+mode).hidden) return
  if(mode==='publish' && !window.confirm('Publicar o candidato Node.js? O supervisor tenta recuperar publicações novas; caso não consiga, restaura o site original.')) return
  const session=hpWizard, request=++hpNodeRequest, name=hpName
  const valid=()=>session===hpWizard && request===hpNodeRequest && hpDialog.open && hpView==='publish'
  const target=$('hosting-node-proxy-result')
  hpNodeBusy=true; hpControls()
  for(const id of ['publish','restore']) $('hosting-node-proxy-'+id).hidden=true
  target.hidden=false; target.replaceChildren(node('p','Consultando publicação…','small muted'))
  try {
    const result=await api(hpApi(name,'/node-proxy'),mutate?'POST':'GET',mutate?{operation:mode}:undefined,{timeoutMs:160000})
    if(!valid()) return
    const detail=node('div','','hosting-feedback')
    detail.dataset.state=result.published?'success':'working'
    detail.append(node('strong',result.published?(result.recoveryRegistered?'Proxy configurado · recuperação registrada':'Proxy configurado (temporário)'):'Site original / sem proxy'))
    if(result.domain) detail.append(node('small','Domínio: '+result.domain,'break-text'))
    if(result.processState) detail.append(node('small','Processo: '+result.processState,'break-text'))
    if(result.recoveryRegistered && typeof result.supervisorActive==='boolean') detail.append(node('small','Supervisor: '+(result.supervisorActive?'ativo':'não confirmado'),'break-text'))
    if(result.httpStatus) detail.append(node('small','Resposta HTTP da ponte: '+result.httpStatus,'break-text'))
    if(result.warning) detail.append(node('small',result.warning,'break-text'))
    for(const reason of result.reasons||[]) detail.append(node('small',reason,'break-text'))
    detail.append(node('small','Recuperação registrada não garante disponibilidade externa. A rede externa precisa estar válida.','break-text'))
    $('hosting-node-proxy-publish').hidden=!result.canPublish
    $('hosting-node-proxy-restore').hidden=!(result.canRestore||result.published)
    target.replaceChildren(detail)
  } catch(error) { if(valid()) target.replaceChildren(node('p',error.message,'small break-text')) }
  finally { if(valid()) { hpNodeBusy=false; hpControls() } }
}
for(const [id,mode] of [['check','status'],['publish','publish'],['restore','restore']]) $('hosting-node-proxy-'+id).addEventListener('click',()=>hpProxy(mode))
for(const [id,mode] of [['check','status'],['start','start'],['stop','stop'],['restart','restart'],['logs','logs']]) $('hosting-node-process-'+id).addEventListener('click',()=>hpProcess(mode))
$('hosting-node-build-check').addEventListener('click',()=>hpBuild())
$('hosting-node-build-start').addEventListener('click',()=>hpBuild('start'))
$('hosting-node-build-logs').addEventListener('click',()=>hpBuild('logs'))
$('hosting-node-runtime-check').addEventListener('click',()=>hpNodeDetails())
$('hosting-node-logs-check').addEventListener('click',()=>hpNodeDetails(true))
$('hosting-node-deps-check').addEventListener('click',()=>hpDependencies())
$('hosting-node-deps-start').addEventListener('click',()=>hpDependencies(true))

$('hosting-upload-submit').addEventListener('click',async () => {
  if (hpUploading || hpNodeBusy || !hpFile || hpInspection?.publishable !== true || hpView !== 'publish' || !hpDialog.open) return
  const session = hpWizard
  const name = hpName
  const file = hpFile
  const progress = $('hosting-upload-progress')
  const valid = () => session === hpWizard && hpDialog.open && hpView === 'publish'
  hpUploading = true
  hpControls()
  $('hosting-scroll').scrollTop = 0
  progress.value = 0
  progress.hidden = false
  hpFeedback('hosting-upload-result','Enviando ZIP…','working')
  try {
    const result = await hpUpload(name,file,progress,valid)
    projectOverviewCache.delete(name)
    void loadProjectCatalog({force:true})
    if (!valid()) return
    hpRelease = {files:result.files,publishedAt:result.publishedAt || new Date().toISOString()}
    hpInspection = null
    hpResetNode()
    hpFile = null
    $('hosting-file-note').textContent = 'Até 128 MiB. A versão anterior é guardada a cada publicação.'
    hpFeedback('hosting-upload-result','Publicação concluída','success',hpFileCount(result.files) + (result.extracted?' descompactados em public/ · '+projectReadableSize(result.expandedBytes)+' · integridade verificada.':'.'))
  } catch (error) {
    if (valid()) hpFeedback('hosting-upload-result','Não foi possível publicar','failed',error.message)
  } finally {
    if (valid()) {
      progress.hidden = true
      hpUploading = false
      hpPaintStatus()
      void hpRefresh()
    }
  }
})

// Persistent server-side deployment; browser polling never owns the task.
function hpAutoRunning() { return ['queued','running'].includes(hpAutoState?.state) }
function hpAutoDomain() { const d=hpStatus?.plan?.domain||hpProject?.hostingDomain||hpProject?.domain; return typeof d==='string'&&/^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)&&! /\.(local|localhost|internal|home|test|invalid|onion)$/.test(d) ? d : null }
function hpAutoEligible() {
  if(!hpAutoDomain()) return false
  if(hpFile) return hpDirectEligible(hpInspection)
  const c=hpAutoCandidate
  return ['nextjs','nodejs'].includes(c?.technology)&&[22,24].includes(c.runtimeMajor)&&(c.state==='prepared'||c.state==='blocked'&&c.lockfiles?.length===0&&c.blockers?.length===1&&c.blockers[0].startsWith('Falta package-lock.json'))
}
// BEGIN deployment monitor model
const hpDeployStages=['DNS e HTTPS','Runtime, lockfile e rede','Instalação de dependências','Compilação','Inicialização da aplicação','Publicação e verificação HTTPS']
const hpDeployLabels={queued:'Na fila',running:'Em andamento',success:'Publicação verificada localmente',failed:'Implantação interrompida',interrupted:'Execução interrompida',unknown:'Estado não confirmado',empty:'Sem implantação'}
function hpDeployRows(state) {
  const step=Math.max(0,Math.min(6,Number(state?.step)||0))
  const failed=['failed','interrupted'].includes(state?.state)
  return hpDeployStages.map((name,i)=>({name,number:i+1,state:state?.state==='success'||i+1<step?'done':i+1===step?(failed?'failed':state?.state==='running'?'running':'pending'):'pending',started:state?.stageStarted?.[String(i+1)]}))
}
function hpDeployTask(state) {
  if(!['failed','interrupted'].includes(state?.state)) return null
  const legacy=/als-node-(deps|build|preview)-([a-f0-9]{24})\.service/.exec(state.message||'')
  const kind=state.taskKind||legacy?.[1], id=state.taskId||legacy?.[2]
  const path={deps:'/node-dependencies-logs',build:'/node-build-logs',preview:'/node-process-logs'}[kind]
  return path&&/^[a-f0-9]{24}$/.test(id||'')?{kind,id,path}:null
}
function hpDeployMessage(state) {
  const task=hpDeployTask(state)
  if(task&&/Consulte journalctl/.test(state.message||'')) return `${hpDeployStages[(state.step||3)-1]||'Tarefa'}: execução não concluída. Consulte os detalhes abaixo.`
  return state?.message||'Aguardando o servidor.'
}
function hpDeployReportText(state, details, project, domain, candidate, filename, now=new Date()) {
  const lines=['AL Sistemas — relatório de implantação','Gerado: '+now.toISOString(),'Projeto: '+project,'Domínio: '+(domain||'não informado'),'Estado: '+(hpDeployLabels[state?.state]||'Não confirmado'),'Etapa: '+(state?.step||0)+'/6','Mensagem: '+hpDeployMessage(state)]
  if(state?.hint) lines.push('Orientação: '+state.hint)
  if(state?.id) lines.push('Implantação: '+state.id)
  if(state?.sha256) lines.push('SHA-256 original: '+state.sha256)
  if(candidate?.sha256) lines.push('SHA-256 candidato atual: '+candidate.sha256)
  if(candidate?.runtimeMajor) lines.push('Runtime requerido: Node.js '+candidate.runtimeMajor)
  if(filename) lines.push('ZIP selecionado no navegador: '+filename)
  if(Number.isFinite(state?.started)) lines.push('Início: '+new Date(state.started*1000).toISOString())
  if(Number.isFinite(state?.updated)) lines.push('Último registro: '+new Date(state.updated*1000).toISOString())
  lines.push('', 'ETAPAS', ...hpDeployRows(state).map(r=>`${r.number}. ${r.name} — ${{done:'Concluída',running:'Em execução',failed:'Interrompida',pending:'Não confirmada'}[r.state]}${Number.isFinite(r.started)?' | '+new Date(r.started*1000).toISOString():''}`))
  const task=hpDeployTask(state)
  lines.push('', 'DIAGNÓSTICO DO EXECUTOR')
  if(task) lines.push('Tarefa: '+task.kind+' / '+task.id)
  lines.push(details?.note||'Não há diagnóstico de journal associado a esta execução.')
  for(const item of details?.diagnostic||[]) lines.push(item.code+': '+item.message)
  lines.push('', 'Saída bruta, argumentos de processos e variáveis não incluídos. O relatório não confirma acesso HTTPS externo.')
  return lines.join('\n')+'\n'
}
// END deployment monitor model
function hpDeployKey(state) { return [hpWizard,state?.id||'',state?.state||'',hpDeployTask(state)?.id||''].join(':') }
function hpDeployModalActive() { return hpToolDialog.open&&!hpToolSections.get('deployment').hidden }
function hpDeployDuration(start,end) {const n=Math.max(0,Math.floor(end-start));return `${Math.floor(n/60)} min ${n%60} s`}
function hpDeployPaint() {
  if(!hpDeployModalActive()) return
  const state=hpAutoSubmitting?{state:'running',step:0,message:'Guardando ZIP e solicitando implantação…'}:hpAutoState
  const failed=['failed','interrupted'].includes(state?.state)
  const overview=$('hosting-deploy-overview'), rows=$('hosting-deploy-steps'), error=$('hosting-deploy-error'), detail=$('hosting-deploy-error-content')
  overview.dataset.state=failed?'failed':state?.state==='success'?'success':'working'
  overview.replaceChildren(node('strong',hpDeployLabels[state?.state]||'Aguardando implantação'),node('p',`${state?.step||0}/6 · ${failed?(hpDeployStages[(state?.step||0)-1]||'Preparação'):hpDeployMessage(state)}`,'break-text'))
  if(Number.isFinite(state?.started)&&Number.isFinite(state?.updated)) overview.append(node('small','Tempo registrado: '+hpDeployDuration(state.started,state.updated),'muted'))
  if(Number.isFinite(state?.updated)) overview.append(node('small','Atualizado: '+new Date(state.updated*1000).toLocaleString('pt-BR'),'muted'))
  if(hpAutoConnectionLost) overview.append(node('small','Sem conexão de acompanhamento. Último estado confirmado preservado.','break-text'))
  else if(hpAutoRunning()||hpAutoSubmitting) overview.append(node('small','Pode fechar a janela após o envio do ZIP. A tarefa continua no servidor.','muted'))
  const bar=node('progress');bar.max=6;bar.value=hpDeployRows(state).filter(r=>r.state==='done').length;bar.setAttribute('aria-label','Etapas concluídas');overview.append(bar)
  rows.replaceChildren(...hpDeployRows(state).map(r=>{const li=node('li','','hosting-deploy-step');li.dataset.state=r.state;const mark=node('span',r.state==='done'?'✓':r.state==='failed'?'!':String(r.number),'hosting-deploy-marker');mark.setAttribute('aria-hidden','true');const info=node('div');info.append(node('strong',r.name),node('small',{done:'Concluída',running:'Em execução',failed:'Interrompida',pending:'Não confirmada'}[r.state]));li.append(mark,info);return li}))
  error.hidden=!failed;detail.replaceChildren()
  if(failed) {
    detail.append(node('p',hpDeployMessage(state),'break-text'))
    const current=hpAutoReport?.key===hpDeployKey(state)?hpAutoReport:null
    if(current?.loading) detail.append(node('small','Consultando diagnóstico da tarefa…','muted'))
    else if(current) {
      for(const item of current.diagnostic||[]) {const row=node('div','','hosting-deploy-code');row.append(node('strong',item.code),node('small',item.message));detail.append(row)}
      detail.append(node('small',current.note,'muted break-text'))
    } else detail.append(node('small','Diagnóstico do executor ainda não consultado.','muted'))
    if(state.hint) detail.append(node('p',state.hint,'small muted break-text'))
    if(hpDeployTask(state)&&!current) void hpDeployFetchReport()
  }
  $('hosting-deploy-download').disabled=hpAutoSubmitting||!!(failed&&hpAutoReport?.key===hpDeployKey(state)&&hpAutoReport.loading)
  $('hosting-deploy-refresh').hidden=!failed||!hpDeployTask(state)
  $('hosting-deploy-refresh').disabled=!!(hpAutoReport?.key===hpDeployKey(state)&&hpAutoReport.loading)
  $('hosting-deploy-retry').hidden=!failed
  $('hosting-deploy-retry').disabled=!hpAutoEligible()||hpNodeBusy||hpUploading||hpAutoSubmitting
}
async function hpDeployFetchReport(force=false) {
  const state=hpAutoState, task=hpDeployTask(state), key=hpDeployKey(state), name=hpName
  if(!task||(!force&&hpAutoReport?.key===key)||hpAutoReport?.key===key&&hpAutoReport.loading) return
  hpAutoReport={key,loading:true}; hpDeployPaint()
  let result
  try {
    const log=await api(hpApi(name,task.path),'GET',undefined,{timeoutMs:15000})
    if(log.job!==task.id) result={note:'Não foi possível associar o journal à tarefa desta implantação; nenhum log de outra execução foi utilizado.',diagnostic:[]}
    else if(log.state==='protected') result={note:'Saída protegida devido às variáveis da aplicação.',diagnostic:[]}
    else if(log.state==='unavailable') result={note:'Journal indisponível.',diagnostic:[]}
    else {const diagnostic=Array.isArray(log.diagnostic)?log.diagnostic:[];result={diagnostic,note:diagnostic.length?'Códigos identificados no journal da tarefa.':'Nenhum código de erro reconhecido no journal. Consulte os logs técnicos autorizados se necessário.'}}
  } catch {result={diagnostic:[],note:'Não foi possível consultar o journal. Use Atualizar erro para repetir.'}}
  if(key!==hpDeployKey(hpAutoState)||name!==hpName) return
  hpAutoReport={key,...result,loading:false};hpDeployPaint()
}
function hpAutoPaint() {
  const button=$('hosting-auto-start'), out=$('hosting-auto-status'), state=hpAutoState, open=$('hosting-auto-open')
  button.hidden=!(hpAutoEligible()||hpAutoRunning()||hpFile&&['nextjs','nodejs'].includes(hpInspection?.technology)&&hpAutoDomain())||state?.state==='success'&&!hpFile
  button.disabled=!hpAutoEligible()||hpAutoRunning()||hpAutoSubmitting||hpNodeBusy||hpUploading
  button.textContent=hpAutoRunning()?'Implantação em andamento':(['failed','interrupted'].includes(state?.state)?'Retomar implantação':!hpAutoEligible()?'ZIP precisa de correção':hpNodeBusy?'Verificando ambiente…':hpAutoSubmitting?'Enviando ZIP…':'Publicar aplicação')
  out.hidden=!state||state.state==='empty'||hpAutoSubmitting
  open.hidden=out.hidden;open.textContent=['failed','interrupted'].includes(state?.state)?'Ver erro e baixar relatório':state?.state==='success'?'Ver relatório':'Acompanhar implantação'
  open.disabled=hpUploading
  if(!out.hidden) {
    const failed=['failed','interrupted'].includes(state.state)
    out.dataset.state=state.state==='success'?'success':failed?'failed':'working'
    out.replaceChildren(node('strong',hpDeployLabels[state.state]||'Implantação','break-text'),node('small',`${state.step||0}/6 · ${failed?(hpDeployStages[(state.step||0)-1]||'Preparação'):hpDeployMessage(state)}`,'break-text'))
    if(hpAutoConnectionLost) out.append(node('small','Conexão de acompanhamento interrompida.','muted'))
    if(hpAutoRunning()) { const bar=node('progress'); bar.max=6; bar.value=hpDeployRows(state).filter(r=>r.state==='done').length; out.append(bar) }
    if(state.state==='success') {const link=node('a','Abrir aplicação','button-link');link.href='https://'+hpAutoDomain();link.target='_blank';link.rel='noopener noreferrer';out.append(link)}
    if(!hpFile||hpGuidePreparedFile===hpFile) hpFeedback('hosting-upload-result')
  }
  hpDeployPaint()
}
$('hosting-auto-open').addEventListener('click',()=>{if(hpOpenTool('deployment'))hpDeployPaint()})
$('hosting-deploy-refresh').addEventListener('click',()=>void hpDeployFetchReport(true))
$('hosting-deploy-retry').addEventListener('click',()=>hpAutoConfirm())
$('hosting-deploy-download').addEventListener('click',()=>{
  const state=hpAutoState,details=hpAutoReport?.key===hpDeployKey(state)?hpAutoReport:null
  const text=hpDeployReportText(state,details,hpName,hpAutoDomain(),hpAutoCandidate,hpFile?.name)
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),link=document.createElement('a')
  link.href=url;link.download=`implantacao-${hpName}-${new Date().toISOString().slice(0,10)}.txt`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
})
async function hpAutoPoll() {
  clearTimeout(hpAutoTimer)
  if(!hpDialog.open||!hpInPublication()) return
  const session=hpWizard, name=hpName, valid=()=>session===hpWizard&&hpDialog.open&&hpInPublication()
  if(!hpAutoDomain()) { if(!hpStatus) hpAutoTimer=setTimeout(hpAutoPoll,4000); return }
  try {
    const was=hpAutoRunning(), state=await api(hpApi(name,'/node-deploy'),'GET',undefined,{timeoutMs:15000})
    if(!valid()||hpAutoSubmitting) return
    hpAutoConnectionLost=false
    if(!(state.state==='empty'&&hpAutoState?.state==='failed'&&!hpAutoState?.id)) hpAutoState=state; if(state.candidate) {hpAutoCandidate=state.candidate; if(hpGuidePreparedFile===hpFile&&hpFile&&state.sha256===hpGuidePreparedHash&&state.candidate.sha256) hpGuidePreparedHash=state.candidate.sha256}
    hpControls(); hpAutoPaint()
    if(was&&!hpAutoRunning()) { hpFeedback('hosting-upload-result'); void hpRefresh(); if(state.candidate) { hpChecklistData={...hpChecklistData,candidate:state.candidate}; hpPaintChecklist() } }
  } catch(error) { if(valid()) { hpAutoConnectionLost=true; if(!hpAutoState) hpAutoState={state:'unknown',message:'Não foi possível consultar o executor.',step:0}; hpAutoPaint() } }
  if(valid()) hpAutoTimer=setTimeout(hpAutoPoll,hpAutoRunning()?3500:10000)
}
function hpAutoConfirm() {
  if(!hpAutoEligible()||hpAutoRunning()||hpAutoSubmitting||!hpOpenTool('correction')) return
  hpAutoCorrection=true; hpAutoAwaitConfirm=true; hpCorrectionFromGuide=false; hpCorrectionTarget=null
  $('hosting-tool-title').textContent='Publicar aplicação'
  $('hosting-correction-content').replaceChildren(node('p','O painel resolve automaticamente as pendências do ZIP, Node.js, dependências, compilação e HTTPS. Não é necessário preparar o código separadamente.','break-text'),node('p','Se a aplicação exigir credenciais, cadastre-as em Configurações e logs antes de publicar. A aplicação terá acesso externo controlado.','small'),node('p','Apenas confirme ZIP de origem confiável. Os scripts de aplicação não rodam como root.','small'))
  const action=$('hosting-correction-action'); action.hidden=false;action.disabled=false;action.textContent='Confirmar implantação'
}
async function hpAutoStart() {
  if(!hpAutoEligible()||hpAutoRunning()||hpAutoSubmitting||hpUploading||hpNodeBusy) return
  const session=hpWizard,name=hpName,file=hpFile,valid=()=>session===hpWizard&&hpDialog.open
  if(!hpOpenTool('deployment')) return
  hpAutoAwaitConfirm=false; hpAutoSubmitting=true; hpAutoReport=null; hpAutoConnectionLost=false; clearTimeout(hpAutoTimer); hpAutoPaint(); $('hosting-correction-action').disabled=true
  try {
    let candidate=hpAutoCandidate
    if(file && (hpGuidePreparedFile!==file||!hpGuidePreparedHash)) {
      const progress=$('hosting-upload-progress'); hpUploading=true;hpControls();progress.hidden=false;progress.value=0
      hpDeployPaint()
      candidate=await hpUpload(name,file,progress,valid,false,true)
      if(!valid()) return
      hpGuidePreparedFile=file;hpGuidePreparedHash=candidate.sha256;hpAutoCandidate=candidate;hpChecklistData={...hpChecklistData,candidate,selectedPrepared:true};hpPaintChecklist()
    }
    const sha256=file?hpGuidePreparedHash:candidate?.sha256
    if(!sha256) throw new Error('Prepare um candidato válido.')
    const state=await api(hpApi(name,'/node-deploy'),'POST',{sha256},{timeoutMs:50000})
    if(valid()) {hpAutoState=state;hpFeedback('hosting-upload-result');hpAutoPaint()}
  } catch(error) { if(valid()) { hpAutoState={state:'failed',step:0,message:error.message}; hpFeedback('hosting-upload-result') } }
  finally { if(valid()) { hpAutoSubmitting=false;hpUploading=false;$('hosting-upload-progress').hidden=true;$('hosting-correction-action').disabled=false;hpControls();hpAutoPaint();void hpAutoPoll() } }
}
$('hosting-auto-start').addEventListener('click',hpAutoConfirm)

window.addEventListener('online',()=>{ if(hpDialog.open&&hpInPublication()&&!hpAutoSubmitting) void hpAutoPoll() })
