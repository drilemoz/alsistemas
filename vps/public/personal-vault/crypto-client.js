'use client';
import { normalizeCatalog } from './email-catalog.js';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ITERATIONS = 600_000;
function random(n) { return crypto.getRandomValues(new Uint8Array(n)); }
function b64(bytes) {
    let s = '';
    for (const b of bytes)
        s += String.fromCharCode(b);
    return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function bytes(value) {
    const input = value.replaceAll('-', '+').replaceAll('_', '/');
    const raw = atob(input.padEnd(Math.ceil(input.length / 4) * 4, '='));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function arrayBuffer(value) {
    const b = new Uint8Array(value.length);
    b.set(value);
    return b.buffer;
}
async function passwordKey(password, salt) {
    const raw = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: arrayBuffer(bytes(salt)), iterations: ITERATIONS, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function recoveryKey(code, salt) {
    if (!/^DV1-[A-Za-z0-9_-]{43}$/.test(code))
        throw new Error('Código de recuperação inválido.');
    const raw = bytes(code.slice(4));
    if (raw.length !== 32)
        throw new Error('Código de recuperação inválido.');
    const material = await crypto.subtle.importKey('raw', arrayBuffer(raw), 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', salt: arrayBuffer(bytes(salt)), info: encoder.encode('drilemoz-vault-recovery-v1'), hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrapRaw(data, key, salt) {
    const iv = random(12);
    const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: arrayBuffer(iv) }, key, arrayBuffer(data)));
    return { salt, iv: b64(iv), data: b64(encrypted) };
}
async function unwrapRaw(wrapped, key) {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: arrayBuffer(bytes(wrapped.iv)) }, key, arrayBuffer(bytes(wrapped.data))));
}
export function generateRecoveryCode() { return `DV1-${b64(random(32))}`; }
export async function recoveryVerifier(code) {
    if (!/^DV1-[A-Za-z0-9_-]{43}$/.test(code))
        throw new Error('Código de recuperação inválido.');
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(`drilemoz-recover-v1:${code}`)));
    return [...digest].map(x => x.toString(16).padStart(2, '0')).join('');
}
export async function createVault(passphrase, code) {
    if (passphrase.length < 10 || passphrase.length > 256)
        throw new Error('A senha do cofre deve ter entre 10 e 256 caracteres.');
    const dek = random(32);
    const pwSalt = b64(random(16)), rcSalt = b64(random(16));
    const password = await wrapRaw(dek, await passwordKey(passphrase, pwSalt), pwSalt);
    const recovery = await wrapRaw(dek, await recoveryKey(code, rcSalt), rcSalt);
    const key = await crypto.subtle.importKey('raw', arrayBuffer(dek), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    dek.fill(0);
    return { key, envelope: { version: 1, password, recovery } };
}
export async function unlockVault(envelope, passphrase) {
    try {
        const dek = await unwrapRaw(envelope.password, await passwordKey(passphrase, envelope.password.salt));
        const key = await crypto.subtle.importKey('raw', arrayBuffer(dek), 'AES-GCM', false, ['encrypt', 'decrypt']);
        dek.fill(0);
        return key;
    }
    catch {
        throw new Error('Senha do cofre incorreta ou dados danificados.');
    }
}
export async function unlockRecovery(envelope, code) {
    try {
        const dek = await unwrapRaw(envelope.recovery, await recoveryKey(code, envelope.recovery.salt));
        const key = await crypto.subtle.importKey('raw', arrayBuffer(dek), 'AES-GCM', false, ['encrypt', 'decrypt']);
        dek.fill(0);
        return key;
    }
    catch {
        throw new Error('Código de recuperação incorreto ou dados danificados.');
    }
}
/** Atualiza apenas o embrulho da chave do cofre usando o código de recuperação.
 * Mantém a chave de dados e o embrulho de recuperação existentes (backup v1 compatível).
 */
export async function rewrapVaultWithRecovery(envelope, code, newPassword) {
    if (newPassword.length < 10 || newPassword.length > 256)
        throw new Error('A senha deve ter entre 10 e 256 caracteres.');
    let raw;
    try {
        raw = await unwrapRaw(envelope.recovery, await recoveryKey(code, envelope.recovery.salt));
    }
    catch {
        throw new Error('Código de recuperação incorreto ou dados danificados.');
    }
    try {
        const salt = b64(random(16));
        const password = await wrapRaw(raw, await passwordKey(newPassword, salt), salt);
        return { version: 1, password, recovery: envelope.recovery };
    }
    finally {
        raw.fill(0);
    }
}
export async function encryptItem(key, item) {
    const iv = random(12);
    const plaintext = encoder.encode(JSON.stringify(item));
    if (plaintext.length > 12_000)
        throw new Error('Registro excede o limite máximo de tamanho permitido.');
    const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: arrayBuffer(iv) }, key, arrayBuffer(plaintext)));
    return { id: item.id, iv: b64(iv), data: b64(encrypted) };
}
export async function decryptItem(key, sealed) {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: arrayBuffer(bytes(sealed.iv)) }, key, arrayBuffer(bytes(sealed.data)));
    const value = JSON.parse(decoder.decode(plain));
    if (!value || typeof value !== 'object' || value.id !== sealed.id)
        throw new Error('Registro inválido.');
    return value;
}
export const defaultOnlineSettings = {
    version: 1, theme: 'light', view: 'compact', autoLockMinutes: 10, projects: [], emails: [],
};
/** Valida o conteúdo depois da autenticação AES-GCM, sem executar código. */
export function validateOnlineSettings(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new Error('Preferências inválidas.');
    const raw = data;
    if (raw.version !== 1 || !['dark', 'light', 'system'].includes(String(raw.theme)) ||
        !['compact', 'cards', 'table'].includes(String(raw.view)) ||
        (raw.viewSelection !== undefined && raw.viewSelection !== 'explicit') ||
        ![1, 5, 10, 15, 30].includes(Number(raw.autoLockMinutes)) ||
        !Array.isArray(raw.projects) || raw.projects.length > 40 ||
        !raw.projects.every((s) => typeof s === 'string' && s.length <= 60 && s.trim().length > 0)) {
        throw new Error('Preferências inválidas.');
    }
    const emails = normalizeCatalog(raw.emails ?? []);
    const unique = [...new Set(raw.projects.map(s => s.trim()))];
    if (unique.length !== raw.projects.length)
        throw new Error('Projetos duplicados nas preferências.');
    return { version: 1, theme: raw.theme,
        view: raw.view,
        ...(raw.viewSelection === 'explicit' ? { viewSelection: 'explicit' } : {}),
        autoLockMinutes: raw.autoLockMinutes, projects: unique, emails };
}
export async function encryptOnlineSettings(key, settings) {
    const normalized = validateOnlineSettings(settings);
    const plaintext = encoder.encode(JSON.stringify(normalized));
    if (plaintext.length > 12_000)
        throw new Error('Preferências muito grandes: reduza o catálogo de e-mails.');
    const iv = random(12);
    const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: arrayBuffer(iv) }, key, arrayBuffer(plaintext)));
    return { iv: b64(iv), data: b64(ciphertext) };
}
export async function decryptOnlineSettings(key, settings) {
    try {
        const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: arrayBuffer(bytes(settings.iv)) }, key, arrayBuffer(bytes(settings.data)));
        return validateOnlineSettings(JSON.parse(decoder.decode(raw)));
    }
    catch {
        throw new Error('Não foi possível descriptografar as configurações. Dados antigos permanecem no servidor.');
    }
}
