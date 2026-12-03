export const MAX_EMAILS = 120;
export const EMAIL_MAX_LENGTH = 254;
export function normalizeEmail(text) {
    return text.trim().toLocaleLowerCase('en-US');
}
export function isValidEmail(text) {
    const address = text.trim();
    if (!address || address.length > EMAIL_MAX_LENGTH || /[\s\u0000-\u001f\u007f]/.test(address))
        return false;
    // Validação de entrada conservadora; não confirma existência ou titularidade da conta.
    const parts = address.split('@');
    return parts.length === 2 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(parts[0]) &&
        parts[0].length <= 64 && !parts[0].startsWith('.') && !parts[0].endsWith('.') && !parts[0].includes('..') &&
        parts[1].length <= 253 && parts[1].split('.').length >= 2 &&
        parts[1].split('.').every(p => p.length > 0 && p.length <= 63 && /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(p));
}
export function normalizeCatalog(input) {
    if (input.length > MAX_EMAILS)
        throw new Error(`Máximo de ${MAX_EMAILS} e-mails cadastrados.`);
    const seen = new Set();
    return input.map(({ email, label }) => {
        if (typeof email !== 'string' || typeof label !== 'string' || !isValidEmail(email) || label.trim().length > 60)
            throw new Error('Cadastro de e-mail inválido.');
        const normalized = normalizeEmail(email);
        if (seen.has(normalized))
            throw new Error('Endereços de e-mail duplicados.');
        seen.add(normalized);
        return { email: normalized, label: label.trim() };
    });
}
/** Sugestões dos e-mails cadastrados e vinculados a itens, inclusive grupos ENV. */
export function emailOptions(catalog, linked) {
    const result = new Map();
    for (const value of [...catalog.map(e => e.email), ...linked]) {
        if (value && isValidEmail(value))
            result.set(normalizeEmail(value), normalizeEmail(value));
    }
    return [...result.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
