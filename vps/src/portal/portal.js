'use strict';
const byId = id => document.getElementById(id);
function element(tag, text, className) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}
function renderProject(project) {
  const item = element('article', '', 'project-card');
  const initials = project.name.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0] || '').join('').toUpperCase();
  const mark = element('span', Array.from(initials).slice(0, 3).join('') || 'AL', 'project-icon');
  mark.setAttribute('aria-hidden', 'true');
  item.append(mark, element('h3', project.name), element('p', project.description));
  if (project.url) {
    const link = element('a', 'Acessar projeto', 'project-link');
    link.href = project.url;
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', `Acessar projeto ${project.name}`);
    const arrow = element('span', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    link.append(arrow);
    item.append(link);
  } else {
    item.append(element('span', 'Link ainda não publicado', 'project-note'));
  }
  return item;
}
async function load() {
  const list = byId('projects');
  const retry = byId('retry');
  const count = byId('project-count');
  retry.disabled = true;
  list.setAttribute('aria-busy', 'true');
  list.replaceChildren(element('p', 'Carregando projetos…', 'empty'));
  count.hidden = true;
  byId('feedback').textContent = '';
  try {
    const response = await fetch('/api/content', {cache: 'no-store'});
    if (!response.ok) throw Error();
    const data = await response.json();
    byId('headline').textContent = data.headline;
    byId('description').textContent = data.description;
    list.replaceChildren(...data.projects.map(renderProject));
    count.textContent = `${data.projects.length} ${data.projects.length === 1 ? 'projeto' : 'projetos'}`;
    count.hidden = false;
    if (!data.projects.length) list.append(element('p', 'Nenhum projeto publicado até o momento.', 'empty'));
    if (data.contact) {
      const link = element('a', data.contact);
      link.href = 'mailto:' + data.contact;
      byId('contact').replaceChildren(link);
    } else {
      byId('contact').textContent = 'Informações de contato serão publicadas aqui.';
    }
    retry.hidden = true;
  } catch {
    list.replaceChildren(element('p', 'Conteúdo indisponível no momento.', 'empty'));
    byId('feedback').textContent = 'Não foi possível carregar os projetos. Tente novamente.';
    retry.hidden = false;
  } finally {
    retry.disabled = false;
    list.setAttribute('aria-busy', 'false');
  }
}
byId('retry').addEventListener('click', load);
load();
