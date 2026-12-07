/** Só executado sobre registros descriptografados no navegador; nunca compara no MongoDB. */
export function loginIdentity(entry) {
    let site = '';
    try {
        const parsed = new URL(entry.url || '');
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:')
            site = parsed.hostname.toLowerCase() + (parsed.port ? ':' + parsed.port : '');
    }
    catch { /* entradas antigas podem ter URL desconhecida */ }
    if (!site)
        site = 'title:' + entry.title.trim().toLocaleLowerCase('pt-BR');
    const user = (entry.loginUsername || entry.email || entry.accountName || '').trim().toLocaleLowerCase('pt-BR');
    // Sem usuário ou e-mail não se presume a mesma conta; possíveis duplicatas exigem revisão manual.
    return user ? site + '\u0001' + user : '';
}
/** Informações da UI sem a senha, hashes ou identificadores da chave secreta. */
export function summarizeReusedPasswords(group) {
    const identities = new Set();
    const sites = new Set();
    for (const item of group) {
        const identity = loginIdentity(item);
        if (identity)
            identities.add(identity);
        let site = '';
        try {
            const u = new URL(item.url || '');
            if (u.protocol === 'https:' || u.protocol === 'http:')
                site = u.hostname.replace(/^www\./i, '');
        }
        catch { /* registros antigos podem não ter URL */ }
        sites.add(site || item.service?.trim() || item.title.trim() || 'Site não informado');
    }
    const names = [...sites].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return { records: group.length, accounts: identities.size, sites: names.length, preview: names.slice(0, 3), hiddenSites: Math.max(0, names.length - 3) };
}
export function auditPasswords(items) {
    const passwords = items.filter(item => item.category === 'login');
    const byAccount = new Map();
    const bySecret = new Map();
    for (const item of passwords) {
        const identity = loginIdentity(item);
        if (identity)
            byAccount.set(identity, [...(byAccount.get(identity) || []), item]);
        if (item.secret)
            bySecret.set(item.secret, [...(bySecret.get(item.secret) || []), item]);
    }
    const duplicateGroups = [...byAccount.entries()].filter(([, entries]) => entries.length > 1)
        .map(([identity, entries]) => ({ identity, entries, kind: new Set(entries.map(e => e.secret)).size === 1 ? 'identical' : 'conflict' }));
    // Não mostra valores de senhas e não trata senha reutilizada como duplicata para exclusão.
    const reusedGroups = [...bySecret.values()].filter(group => new Set(group.map(loginIdentity).filter(Boolean)).size > 1)
        .sort((a, b) => b.length - a.length);
    return { total: passwords.length, duplicateGroups, reusedGroups,
        identicalGroups: duplicateGroups.filter(group => group.kind === 'identical').length,
        conflictGroups: duplicateGroups.filter(group => group.kind === 'conflict').length };
}
