import { isValidEmail, normalizeEmail } from './email-catalog.js';
export const MAX_RECOVERY_FILE_BYTES = 32_768;
export const MAX_SECURITY_ACCOUNTS = 20;
/** Reconhece registros antigos (um único email) e novos (lista cifrada). */
export function securityAccountEmails(item) {
    return item.securityAccountEmails?.length ? [...item.securityAccountEmails] : item.email ? [item.email] : [];
}
/** Não descarta duplicatas/endereços inválidos em silêncio: evita associação à conta errada. */
export function normalizeSecurityAccounts(accounts) {
    if (!Array.isArray(accounts) || accounts.length > MAX_SECURITY_ACCOUNTS)
        throw new Error(`Limite de ${MAX_SECURITY_ACCOUNTS} contas por pergunta.`);
    const unique = new Set();
    const result = [];
    for (const value of accounts) {
        if (typeof value !== 'string')
            throw new Error('E-mail de conta inválido.');
        if (!value.trim())
            continue;
        if (!isValidEmail(value))
            throw new Error('E-mail de conta inválido.');
        const email = normalizeEmail(value);
        if (unique.has(email))
            throw new Error('O mesmo e-mail foi informado mais de uma vez.');
        unique.add(email);
        result.push(email);
    }
    return result;
}
const utf8 = new TextEncoder();
export function parseRecoveryCodes(text, provider) {
    if (utf8.encode(text).length > MAX_RECOVERY_FILE_BYTES || text.includes('\0'))
        throw new Error('Arquivo de recuperação excede 32 KiB ou é inválido.');
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    if (lines.length > 1500)
        throw new Error('Arquivo de recuperação contém linhas demais.');
    const seen = new Set();
    const codes = [];
    let ignored = 0;
    for (const raw of lines) {
        const line = raw.trim();
        if (!line)
            continue;
        // Entradas de texto de terceiros podem conter títulos/datas. Só formatos de código entram.
        const valid = provider === 'google' ? /^\d{4}[ -]?\d{4}$/.test(line) :
            provider === 'microsoft' ? /^[A-Za-z0-9]{5}(?:[ -]?[A-Za-z0-9]{5}){4}$/.test(line) :
                provider === 'github' ? /^[A-Za-z0-9]{4,12}(?:-[A-Za-z0-9]{4,12}){0,2}$/.test(line) :
                    (/^[A-Za-z0-9_+./-]{4,128}$/.test(line) || /^(?=.*[0-9])[A-Za-z0-9_+./-][A-Za-z0-9_+./ -]{2,126}[A-Za-z0-9_+./-]$/.test(line)) && !line.includes('://') && !line.includes('@');
        if (!valid || line.length > 128) {
            ignored++;
            continue;
        }
        if (seen.has(line)) {
            ignored++;
            continue;
        }
        if (codes.length >= 100)
            throw new Error('Limite de 100 códigos por conjunto.');
        seen.add(line);
        codes.push({ value: line, status: 'available' });
    }
    if (!codes.length)
        throw new Error('Nenhum código compatível encontrado. Confira o provedor ou use o formato Outros.');
    return { codes, ignored };
}
export function validatedRecoveryCodes(codes) {
    return Array.isArray(codes) && codes.length > 0 && codes.length <= 100 && codes.every(c => c && typeof c === 'object' &&
        typeof c.value === 'string' && c.value.length >= 4 && c.value.length <= 128 &&
        ['available', 'used', 'revoked'].includes(c.status));
}
export function createSecurityRecord(args) {
    if (!args.title.trim() || args.title.trim().length > 120 || args.service.length > 60 || args.notes && args.notes.length > 1500)
        throw new Error('Título, serviço ou observações inválidos.');
    if (args.category === 'recovery' && !validatedRecoveryCodes(args.codes))
        throw new Error('Informe um conjunto válido de códigos.');
    if (args.category === 'security_question' && (!args.question?.trim() || args.question.length > 250 || !args.answer?.length || args.answer.length > 8000))
        throw new Error('Preencha a pergunta e sua resposta.');
    const accountEmails = args.category === 'security_question' ? normalizeSecurityAccounts(args.accountEmails ?? (args.email ? [args.email] : [])) : [];
    if (args.category === 'recovery' && args.email && !isValidEmail(args.email))
        throw new Error('E-mail associado inválido.');
    const primaryEmail = args.category === 'security_question' ? (accountEmails[0] ?? '') : args.email;
    const value = { id: args.id ?? crypto.randomUUID(), title: args.title.trim(), category: args.category,
        account: '', service: args.service.trim(),
        ...(primaryEmail ? { email: primaryEmail } : {}), ...(accountEmails.length ? { securityAccountEmails: accountEmails } : {}), ...(args.accountName?.trim() ? { accountName: args.accountName.trim() } : {}),
        secret: args.category === 'security_question' ? (args.answer ?? '') : '', url: '', notes: args.notes ?? '', updatedAt: new Date().toISOString(),
        ...(args.category === 'recovery' ? { recoveryCodes: args.codes?.map(c => ({ ...c })) } : { securityQuestion: args.question?.trim() }) };
    if (utf8.encode(JSON.stringify(value)).length > 12_000)
        throw new Error('Conjunto muito grande: excede 12 KiB por registro. Divida os códigos em vários conjuntos.');
    return value;
}
export function markRecoveryCode(item, index, status) {
    if (item.category !== 'recovery' || !validatedRecoveryCodes(item.recoveryCodes) || !Number.isInteger(index) || index < 0 || index >= item.recoveryCodes.length)
        throw new Error('Código não encontrado.');
    if (!['available', 'used', 'revoked'].includes(status))
        throw new Error('Status inválido.');
    return { ...item, recoveryCodes: item.recoveryCodes.map((entry, i) => i === index ? { ...entry, status } : entry), updatedAt: new Date().toISOString() };
}
