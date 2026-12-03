import { normalizeSecurityAccounts } from './security-records.js';
import { validateInstanceBrand } from './instance-brand.js';
import { decryptItem, decryptOnlineSettings, unlockRecovery, unlockVault, validateOnlineSettings, defaultOnlineSettings } from './crypto-client.js';
const enc = new TextEncoder();
const dec = new TextDecoder();
export const PORTABLE_BACKUP_FORMAT = 'meu-cofre-portable-backup';
export const PORTABLE_BACKUP_MAX_BYTES = 10_000_000;
export const PORTABLE_BACKUP_ITERATIONS = 600_000;
function random(length) { return crypto.getRandomValues(new Uint8Array(length)); }
function buffer(data) { return Uint8Array.from(data).buffer; }
export function toBase64URL(data) {
    let text = '';
    for (const ch of data)
        text += String.fromCharCode(ch);
    return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function fromBase64URL(text, expectedBytes) {
    if (!/^[A-Za-z0-9_-]+$/.test(text))
        throw new Error('Formato de backup inválido.');
    const v = text.replaceAll('-', '+').replaceAll('_', '/');
    const output = Uint8Array.from(atob(v.padEnd(Math.ceil(v.length / 4) * 4, '=')), c => c.charCodeAt(0));
    if (expectedBytes !== undefined && output.length !== expectedBytes)
        throw new Error('Formato de backup inválido.');
    return output;
}
async function backupKey(password, salt) {
    const raw = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: buffer(salt), iterations: PORTABLE_BACKUP_ITERATIONS, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
function record(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
function itemValid(item) {
    if (!record(item) || typeof item.id !== 'string' || !/^[0-9a-f-]{36}$/.test(item.id) ||
        typeof item.title !== 'string' || !['api', 'login', 'token', 'note', 'config', 'recovery', 'security_question'].includes(String(item.category)) ||
        typeof item.account !== 'string' || typeof item.secret !== 'string' || typeof item.url !== 'string' ||
        typeof item.notes !== 'string' || typeof item.updatedAt !== 'string')
        return false;
    for (const field of ['service', 'email', 'loginUsername', 'accountName', 'project', 'apiExpiresAt', 'securityQuestion']) {
        if (item[field] !== undefined && typeof item[field] !== 'string')
            return false;
    }
    if (item.favorite !== undefined && typeof item.favorite !== 'boolean')
        return false;
    // Estreitar o tipo do valor não confiável antes de indexar.
    // A variável local preserva Array.isArray entre as verificações.
    const accountEmails = item.securityAccountEmails;
    if (accountEmails !== undefined) {
        if (item.category !== 'security_question' || !Array.isArray(accountEmails))
            return false;
        try {
            const normalized = normalizeSecurityAccounts(accountEmails);
            if (normalized.length !== accountEmails.length ||
                normalized.some((email, index) => email !== accountEmails[index]) ||
                (normalized.length > 0 && item.email !== normalized[0]))
                return false;
        }
        catch {
            return false;
        }
    }
    if (item.category === 'security_question' && (typeof item.securityQuestion !== 'string' || !item.securityQuestion.trim() || item.securityQuestion.length > 250 || !item.secret))
        return false;
    if (item.category === 'recovery' && (!Array.isArray(item.recoveryCodes) || !item.recoveryCodes.length || item.recoveryCodes.length > 100 ||
        item.recoveryCodes.some(code => !record(code) || typeof code.value !== 'string' || code.value.trim().length < 4 || code.value.length > 128 ||
            !['available', 'used', 'revoked'].includes(String(code.status)))))
        return false;
    // Acopla à limitação real de armazenamento do Meu Cofre; não truncar.
    return enc.encode(JSON.stringify(item)).length <= 12_000;
}
export function validateBackupItems(value) {
    if (!Array.isArray(value) || value.length > 500)
        throw new Error('Backup excede o limite de 500 registros.');
    const ids = new Set();
    for (const item of value) {
        if (!itemValid(item) || ids.has(item.id))
            throw new Error('Backup contém registros inválidos ou IDs repetidos.');
        ids.add(item.id);
    }
    return value;
}
export function normalizeBackupBrand(value) {
    // null explícito remove logotipo/ícone durante uma restauração exata.
    const brand = validateInstanceBrand(value);
    return { ...brand, logoImage: brand.logoImage ?? null, iconImage: brand.iconImage ?? null };
}
export function validatePortableContent(value) {
    if (!record(value) || value.version !== 2 || typeof value.exportedAt !== 'string' || !Number.isFinite(Date.parse(value.exportedAt)))
        throw new Error('Conteúdo do backup portátil inválido.');
    return { version: 2, exportedAt: value.exportedAt, items: validateBackupItems(value.items),
        settings: validateOnlineSettings(value.settings), brand: normalizeBackupBrand(value.brand) };
}
export function isPortableBackupFile(value) {
    if (!record(value) || value.format !== PORTABLE_BACKUP_FORMAT || value.version !== 2 || !record(value.kdf) || !record(value.cipher))
        return false;
    const kdf = value.kdf, cipher = value.cipher;
    return kdf.name === 'PBKDF2' && kdf.hash === 'SHA-256' && kdf.iterations === PORTABLE_BACKUP_ITERATIONS &&
        typeof kdf.salt === 'string' && /^[A-Za-z0-9_-]{22}$/.test(kdf.salt) &&
        cipher.name === 'AES-256-GCM' && typeof cipher.iv === 'string' && /^[A-Za-z0-9_-]{16}$/.test(cipher.iv) &&
        typeof cipher.data === 'string' && cipher.data.length <= PORTABLE_BACKUP_MAX_BYTES * 1.4 && /^[A-Za-z0-9_-]+$/.test(cipher.data);
}
export function isLegacyBackupFile(value) {
    if (!record(value) || value.format !== 'drilemoz-vault-backup' || value.version !== 1 || !record(value.envelope) || !Array.isArray(value.items) || value.items.length > 500)
        return false;
    const env = value.envelope;
    return env.version === 1 && record(env.password) && record(env.recovery) && value.items.every(r => record(r) && typeof r.id === 'string' && /^[0-9a-f-]{36}$/.test(r.id) &&
        typeof r.iv === 'string' && typeof r.data === 'string' && r.data.length <= 25_000) &&
        (value.settings == null || (record(value.settings) && typeof value.settings.iv === 'string' && typeof value.settings.data === 'string'));
}
export async function encryptPortableBackup(content, password) {
    if (password.length < 12 || password.length > 256)
        throw new Error('Use uma senha exclusiva de backup entre 12 e 256 caracteres.');
    const validated = validatePortableContent(content);
    const plaintext = enc.encode(JSON.stringify(validated));
    if (plaintext.byteLength > 7_000_000)
        throw new Error('Backup demasiado grande (limite interno de 7 MB).');
    const salt = random(16), iv = random(12);
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buffer(iv) }, await backupKey(password, salt), buffer(plaintext)));
    const file = { format: PORTABLE_BACKUP_FORMAT, version: 2,
        kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations: PORTABLE_BACKUP_ITERATIONS, salt: toBase64URL(salt) },
        cipher: { name: 'AES-256-GCM', iv: toBase64URL(iv), data: toBase64URL(data) } };
    if (enc.encode(JSON.stringify(file)).length > PORTABLE_BACKUP_MAX_BYTES)
        throw new Error('Backup excede 10 MB.');
    return file;
}
export async function readBackupFile(value, password) {
    if (isPortableBackupFile(value)) {
        if (!password)
            throw new Error('Informe a senha exclusiva do backup.');
        try {
            const salt = fromBase64URL(value.kdf.salt, 16), iv = fromBase64URL(value.cipher.iv, 12), data = fromBase64URL(value.cipher.data);
            const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buffer(iv) }, await backupKey(password, salt), buffer(data));
            const content = validatePortableContent(JSON.parse(dec.decode(plaintext)));
            return { version: 2, items: content.items, settings: content.settings, brand: content.brand };
        }
        catch {
            throw new Error('Senha do backup incorreta ou arquivo danificado.');
        }
    }
    if (isLegacyBackupFile(value)) {
        const fromKey = password.startsWith('DV1-') ? await unlockRecovery(value.envelope, password) : await unlockVault(value.envelope, password);
        const items = [];
        for (const sealed of value.items) {
            try {
                items.push(await decryptItem(fromKey, sealed));
            }
            catch {
                throw new Error('Backup v1 contém registros danificados ou incompatíveis.');
            }
        }
        const settings = value.settings ? await decryptOnlineSettings(fromKey, value.settings) : { ...defaultOnlineSettings };
        return { version: 1, items: validateBackupItems(items), settings, brand: null };
    }
    throw new Error('Formato de backup não reconhecido ou incompatível.');
}
