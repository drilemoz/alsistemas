// Somente leitura: classifica uma amostra, não autoriza reparos nem presume tendência.
const serviceLabels = { nginx:'Nginx', 'php8.3-fpm':'PHP 8.3-FPM', mariadb:'MariaDB', 'alsistemas-vps':'AL Sistemas VPS' }
const validPercent = n => Number.isFinite(n) && n >= 0 && n <= 100
function usedPercent(total, available) {
  return Number.isFinite(total) && total > 0 && Number.isFinite(available) && available >= 0 && available <= total
    ? 100 * (total - available) / total : null
}
export function resourceAlerts(sample = {}) {
  const alerts = [], unavailable = []
  const push = (id, severity, message, suggestion) => alerts.push({id, severity, message, suggestion})
  function threshold(id, value, warning, critical, label, suggestion) {
    if (!validPercent(value)) { unavailable.push(label); return }
    if (value >= warning) push(id, value >= critical ? 'critical' : 'warning', `${label}: ${Math.round(value)}% em uso.`, suggestion)
  }
  threshold('cpu', sample.cpuPercent, 85, 95, 'CPU (amostra)', 'Confira os processos em execução; uma amostra isolada não comprova sobrecarga contínua.')
  if (sample.ram?.source === 'free') unavailable.push('RAM disponível (apenas RAM livre medida)')
  else threshold('ram', usedPercent(sample.ram?.total, sample.ram?.available), 85, 92, 'RAM', 'Confira os processos e a memória disponível antes de reiniciar serviços.')
  threshold('disk', usedPercent(sample.disk?.total, sample.disk?.free), 85, 95, 'Disco raiz', 'Confira o inventário de backups e arquivos grandes; não exclua arquivos sem verificar.')
  threshold('inodes', usedPercent(sample.disk?.inodes?.total, sample.disk?.inodes?.free), 85, 95, 'Inodes do disco raiz', 'Confira diretórios com muitos arquivos pequenos.')
  if (!(sample.swap?.total === 0 && sample.swap?.free === 0)) threshold('swap', usedPercent(sample.swap?.total, sample.swap?.free), 70, 90, 'Swap', 'Verifique a memória disponível; swap ocupada não comprova paginação ativa.')
  const load = sample.loadAverage?.[1], cpus = sample.cpuCount
  if (Number.isFinite(load) && load >= 0 && Number.isInteger(cpus) && cpus > 0) {
    if (load >= cpus) push('load', load >= 1.5 * cpus ? 'critical' : 'warning', `Carga média de 5 min: ${load.toFixed(2).replace('.', ',')} para ${cpus} vCPU.`, 'Confira processos e espera de E/S; carga média não é percentual de CPU.')
  } else unavailable.push('Carga média')
  for (const [name, label] of Object.entries(serviceLabels)) {
    const state = sample.services?.[name]
    if (state === 'active') continue
    if (['failed','inactive'].includes(state)) push('service:'+name, 'critical', `${label}: ${state === 'failed' ? 'falha' : 'parado'}.`, 'Consulte a página Serviços e confirme a necessidade de reparo.')
    else if (['activating','deactivating','reloading','refreshing','maintenance'].includes(state)) push('service:'+name, 'warning', `${label}: estado transitório ou manutenção.`, 'Aguarde a conclusão e confira novamente.')
    else unavailable.push(label)
  }
  return {alerts:alerts.sort((a,b)=>Number(b.severity==='critical')-Number(a.severity==='critical')), unavailable}
}
