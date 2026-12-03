/** Identidade visual pública da instalação, fora dos registros cifrados. */
export const DEFAULT_VAULT_NAME = 'Meu Cofre';
export const DEFAULT_VAULT_DESCRIPTION = 'Suas credenciais organizadas';
export const DEFAULT_ACCENT_COLOR = '#137461';
export const BRAND_IMAGE_MAX_BYTES = 64_000;
function validText(value, max) {
    return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max &&
        !/[\x00-\x1f\x7f<>]/.test(value);
}
/** Verificação de formato e tamanho antes do decode. O servidor também valida bytes/magic. */
function validImageField(input) {
    if (input === null)
        return true;
    return typeof input === 'string' && input.length <= 90_000 &&
        /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(input);
}
export function validateInstanceBrand(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error('Identidade do cofre inválida.');
    const candidate = value;
    if (!validText(candidate.vaultName, 48) || !validText(candidate.vaultDescription, 100)) {
        throw new Error('Informe nome (até 48 caracteres) e descrição (até 100), sem caracteres de controle.');
    }
    const color = candidate.accentColor ?? DEFAULT_ACCENT_COLOR;
    if (typeof color !== 'string' || !/^#[\da-fA-F]{6}$/.test(color)) {
        throw new Error('Escolha uma cor hexadecimal válida.');
    }
    if ((candidate.logoImage !== undefined && !validImageField(candidate.logoImage)) ||
        (candidate.iconImage !== undefined && !validImageField(candidate.iconImage))) {
        throw new Error('Imagem inválida. Use PNG ou WebP convertido e menor que 64 KB.');
    }
    return {
        vaultName: candidate.vaultName.trim(),
        vaultDescription: candidate.vaultDescription.trim(),
        accentColor: color.toLowerCase(),
        ...(candidate.logoImage !== undefined ? { logoImage: candidate.logoImage } : {}),
        ...(candidate.iconImage !== undefined ? { iconImage: candidate.iconImage } : {}),
    };
}
/** Leitura tolerante: instalações 0.10.0 não têm os campos visuais novos. */
export function readInstanceBrand(source) {
    try {
        return validateInstanceBrand({
            vaultName: source?.vaultName || DEFAULT_VAULT_NAME,
            vaultDescription: source?.vaultDescription || DEFAULT_VAULT_DESCRIPTION,
            accentColor: source?.accentColor || DEFAULT_ACCENT_COLOR,
            ...(source?.logoImage ? { logoImage: source.logoImage } : {}),
            ...(source?.iconImage ? { iconImage: source.iconImage } : {}),
        });
    }
    catch {
        return { vaultName: DEFAULT_VAULT_NAME, vaultDescription: DEFAULT_VAULT_DESCRIPTION, accentColor: DEFAULT_ACCENT_COLOR };
    }
}
export function publicInstanceBrand(source) {
    const value = readInstanceBrand(source);
    return { vaultName: value.vaultName, vaultDescription: value.vaultDescription, accentColor: value.accentColor,
        hasLogo: typeof source?.logoImage === 'string' && validImageField(source.logoImage),
        hasIcon: typeof source?.iconImage === 'string' && validImageField(source.iconImage) };
}
/** Escolhe texto legível para o fundo da cor escolhida. */
export function accentForeground(hex) {
    const normalized = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : DEFAULT_ACCENT_COLOR;
    const channel = (index) => {
        const c = parseInt(normalized.slice(index, index + 2), 16) / 255;
        return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    };
    const luminance = .2126 * channel(1) + .7152 * channel(3) + .0722 * channel(5);
    // Contraste entre claro e escuro calculado pelo WCAG relativo.
    return (1.05 / (luminance + .05)) >= ((luminance + .05) / .05) ? '#ffffff' : '#10252d';
}
