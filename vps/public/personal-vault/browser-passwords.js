import { isValidEmail, normalizeEmail } from './email-catalog.js';
import { loginIdentity } from './password-audit.js';
/** Importação CSV de gerenciadores de senhas. Dados lidos apenas no cliente, sem rede. */
export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_CSV_ROWS = 2500;
const norm = (value) => value.trim().toLocaleLowerCase('pt-BR');
const normalizeHead = (text) => text.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[\s_-]+/g, '');
/** CSV RFC 4180: vírgulas, ponto e vírgula, CRLF, aspas duplicadas e campos multilinha. */
export function readCsv(text, delimiter = ',') {
    if (text.includes('\0'))
        throw new Error('Arquivo CSV inválido (caractere NUL).');
    const matrix = [];
    let cells = [], field = '', quoted = false, afterQuote = false;
    const value = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < value.length; i++) {
        const c = value[i];
        if (quoted) {
            if (c === '"') {
                if (value[i + 1] === '"') {
                    field += '"';
                    i++;
                }
                else {
                    quoted = false;
                    afterQuote = true;
                }
            }
            else
                field += c;
            continue;
        }
        if (afterQuote) {
            if (c === delimiter) {
                cells.push(field);
                field = '';
                afterQuote = false;
                continue;
            }
            if (c === '\n' || c === '\r') {
                cells.push(field);
                field = '';
                matrix.push(cells);
                cells = [];
                afterQuote = false;
                if (c === '\r' && value[i + 1] === '\n')
                    i++;
                if (matrix.length > MAX_CSV_ROWS + 1)
                    throw new Error(`CSV excede ${MAX_CSV_ROWS} linhas de dados.`);
                continue;
            }
            if (c === ' ' || c === '\t')
                continue;
            throw new Error('CSV malformado: conteúdo após fechar aspas.');
        }
        if (c === '"') {
            if (field.trim())
                throw new Error('CSV malformado: aspas inesperadas.');
            field = '';
            quoted = true;
        }
        else if (c === delimiter) {
            cells.push(field);
            field = '';
        }
        else if (c === '\n' || c === '\r') {
            cells.push(field);
            field = '';
            matrix.push(cells);
            cells = [];
            if (c === '\r' && value[i + 1] === '\n')
                i++;
            if (matrix.length > MAX_CSV_ROWS + 1)
                throw new Error(`CSV excede ${MAX_CSV_ROWS} linhas de dados.`);
        }
        else
            field += c;
        if (field.length > 12000)
            throw new Error('Campo CSV excede o limite de tamanho.');
    }
    if (quoted)
        throw new Error('CSV malformado: aspas não fechadas.');
    if (cells.length || field || afterQuote) {
        cells.push(field);
        matrix.push(cells);
    }
    if (matrix.length > MAX_CSV_ROWS + 1) throw new Error(`CSV excede ${MAX_CSV_ROWS} linhas de dados.`);
    return matrix;
}
const aliases = {
    title: ['name', 'title', 'nome', 'site', 'sitename', 'hostname'],
    url: ['url', 'website', 'origin', 'siteurl', 'hostname', 'loginuri'],
    username: ['username', 'user', 'login', 'usuario', 'userid', 'loginusername'],
    password: ['password', 'pass', 'senha', 'loginpassword'],
    notes: ['note', 'notes', 'observacoes', 'comments', 'comment'],
};
function pick(names, options) { return names.findIndex(n => options.includes(n)); }
function siteName(url) {
    try {
        const host = new URL(url).hostname.replace(/^www\./i, '');
        return host.slice(0, 60);
    }
    catch {
        return '';
    }
}
export function parseBrowserPasswords(text) {
    if (new TextEncoder().encode(text).length > MAX_CSV_BYTES)
        throw new Error('Arquivo CSV maior que 2 MiB.');
    if (text.includes('\0'))
        throw new Error('Arquivo CSV inválido.');
    // Detecta separador no cabeçalho; dados do conteúdo não influenciam a decisão.
    const headerLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
    const count = delimiter => { try { return readCsv(headerLine, delimiter)[0]?.length || 0; } catch { return 0; } };
    const commas = count(',');
    const semis = count(';');
    const delimiter = semis > commas ? ';' : ',';
    const matrix = readCsv(text, delimiter);
    if (matrix.length < 2)
        throw new Error('CSV não contém cabeçalho e credenciais.');
    const heads = matrix[0].map(normalizeHead);
    const indexes = { title: pick(heads, aliases.title), url: pick(heads, aliases.url), username: pick(heads, aliases.username), password: pick(heads, aliases.password), notes: pick(heads, aliases.notes) };
    if (indexes.password < 0 || (indexes.username < 0 && indexes.url < 0)) {
        throw new Error('Formato CSV não reconhecido: esperado password e username ou url. Exporte as senhas do navegador.');
    }
    const rows = [];
    let ignored = 0;
    for (let idx = 1; idx < matrix.length; idx++) {
        const cells = matrix[idx];
        if (cells.every(c => !c.trim()))
            continue;
        if (cells.length !== heads.length) {
            ignored++;
            continue;
        }
        const get = (at) => at < 0 ? '' : (cells[at] || '').trim();
        const password = indexes.password < 0 ? '' : (cells[indexes.password] || ''); // preservar espaços da senha
        const username = get(indexes.username), url = get(indexes.url);
        const title = get(indexes.title), notes = get(indexes.notes);
        if (!password.length || password.length > 8000 || username.length > 254 || url.length > 1500 || notes.length > 1500 ||
            (!title && !url) || (/\0/.test(password))) {
            ignored++;
            continue;
        }
        if (url) {
            try {
                const u = new URL(url);
                if (!['http:', 'https:'].includes(u.protocol)) {
                    ignored++;
                    continue;
                }
            }
            catch {
                ignored++;
                continue;
            }
        }
        const service = (siteName(url) || title || 'Outros').slice(0, 60);
        rows.push({ sourceRow: idx + 1, title: (title || service).slice(0, 120), url, loginUsername: username,
            email: isValidEmail(username) ? normalizeEmail(username) : '', password, notes, service });
    }
    if (!rows.length)
        throw new Error('Nenhuma senha válida encontrada no arquivo.');
    return { rows, ignored, columns: matrix[0] };
}
/** Identifica possível duplicação por site e usuário, mesmo com caminhos de login diferentes.
 * Senhas são comparadas somente localmente para distinguir cópia idêntica de conflito.
 */
export function findBrowserDuplicate(entry, existing) {
    const identity = loginIdentity({ ...entry, email: '', accountName: undefined });
    if (!identity)
        return null;
    return existing.find(item => item.category === 'login' && loginIdentity(item) === identity) || null;
}
export function browserDuplicateStatus(entry, existing) {
    const old = findBrowserDuplicate(entry, existing);
    return !old ? 'new' : old.secret === entry.password ? 'identical' : 'conflict';
}
export function browserPasswordReused(entry, existing) {
    const identity = loginIdentity({ ...entry, accountName: undefined });
    return existing.some(old => old.category === 'login' && old.secret === entry.password &&
        !!identity && !!loginIdentity(old) && loginIdentity(old) !== identity);
}
export function planBrowserImport(rows, existing, replace) {
    const operations = [];
    const now = new Date().toISOString();
    let skipped = 0, replaced = 0;
    for (const row of rows) {
        if (!row.password || row.password.length > 8000 || row.title.trim().length > 120 ||
            row.loginUsername.length > 254 || row.url.length > 1500 || row.notes.length > 1500 ||
            (row.email && !isValidEmail(row.email)))
            throw new Error('Registro CSV inválido.');
        const duplicate = findBrowserDuplicate(row, [...existing, ...operations.map(op => op.item)]);
        if (duplicate && (!replace || duplicate.secret === row.password)) {
            skipped++;
            continue;
        }
        if (duplicate && operations.some(op => op.item.id === duplicate.id)) {
            skipped++;
            continue;
        }
        const item = duplicate ? { ...duplicate, secret: row.password, loginUsername: row.loginUsername,
            email: row.email || duplicate.email, url: row.url || duplicate.url, updatedAt: now } :
            { id: crypto.randomUUID(), title: row.title, category: 'login', account: '', project: '',
                service: row.service, email: row.email || undefined, loginUsername: row.loginUsername,
                secret: row.password, url: row.url, notes: row.notes, updatedAt: now };
        if (new TextEncoder().encode(JSON.stringify(item)).length > 12000)
            throw new Error('Registro excede 12 KiB.');
        operations.push({ type: duplicate ? 'update' : 'create', item });
        if (duplicate)
            replaced++;
    }
    const created = operations.filter(op => op.type === 'create').length;
    if (existing.length + created > 500)
        throw new Error(`Capacidade insuficiente: ${500 - existing.length} vagas disponíveis.`);
    return { operations, created, replaced, skipped };
}
