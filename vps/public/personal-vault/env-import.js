const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const MAX_ENV_SIZE = 128 * 1024;
export const MAX_ENV_ENTRIES = 150;
/** Identificação conservadora: prefixos conhecidos, nunca adivinha credenciais. */
export function detectService(name) {
    const n = name.trim().toUpperCase().replace(/^(?:NEXT_PUBLIC_|VITE_|PUBLIC_|REACT_APP_)/, '');
    if (/^(MONGO|MONGODB|ATLAS)_/.test(n))
        return 'MongoDB';
    if (/^GITHUB_|^GH_TOKEN$/.test(n))
        return 'GitHub';
    if (/^GITLAB_/.test(n))
        return 'GitLab';
    if (/^BITBUCKET_/.test(n))
        return 'Bitbucket';
    if (/^(HF_|HUGGINGFACE_)/.test(n))
        return 'Hugging Face';
    if (/^CLOUDINARY_/.test(n))
        return 'Cloudinary';
    if (/^(CF_|CLOUDFLARE_)/.test(n))
        return 'Cloudflare / R2';
    if (/^RENDER_/.test(n))
        return 'Render';
    if (/^VERCEL_/.test(n))
        return 'Vercel';
    if (/^GEMINI_/.test(n))
        return 'Gemini';
    if (/^GOOGLE_MAPS_/.test(n))
        return 'Google Maps';
    if (/^OPENROUTER_/.test(n))
        return 'OpenRouter';
    if (/^ANTHROPIC_/.test(n))
        return 'Anthropic';
    if (/^OPENAI_/.test(n))
        return 'OpenAI';
    if (/^API_NINJAS_/.test(n))
        return 'API Ninjas';
    if (/^API_FOOTBALL_/.test(n))
        return 'API Football';
    if (/^ELEVENLABS_/.test(n))
        return 'ElevenLabs';
    if (/^GEOAPIFY_/.test(n))
        return 'Geoapify';
    if (/^(ORS_|OPENROUTESERVICE_)/.test(n))
        return 'OpenRouteService';
    if (/^OPEN_METEO_/.test(n))
        return 'Open-Meteo';
    if (/^AWS_/.test(n))
        return 'AWS';
    if (/^FIREBASE_/.test(n))
        return 'Firebase';
    if (/^SUPABASE_/.test(n))
        return 'Supabase';
    if (/^NEON_/.test(n))
        return 'Neon';
    if (/^UPSTASH_/.test(n))
        return 'Upstash';
    if (/^TURSO_/.test(n))
        return 'Turso';
    if (/^STRIPE_/.test(n))
        return 'Stripe';
    if (/^TWILIO_/.test(n))
        return 'Twilio';
    if (/^RESEND_/.test(n))
        return 'Resend';
    if (/^SENDGRID_/.test(n))
        return 'SendGrid';
    if (/^SENTRY_/.test(n))
        return 'Sentry';
    if (/^TELEGRAM_/.test(n))
        return 'Telegram';
    if (/^DISCORD_/.test(n))
        return 'Discord';
    return 'Outros';
}
export function detectCategory(name) {
    const n = name.toUpperCase();
    if (/(^|_)(PASSWORD|PASS|URI|DATABASE_URL|CONNECTION_STRING)(_|$)/.test(n) || n.endsWith('_DB_URL'))
        return 'login';
    if (/(^|_)(TOKEN|SECRET|PRIVATE_KEY)(_|$)/.test(n))
        return 'token';
    if (/(^|_)(API_KEY|KEY|ACCESS_KEY_ID)(_|$)/.test(n))
        return 'api';
    // Parâmetros ENV comuns não são notas pessoais; mantê-los como Configuração.
    return 'config';
}
function projectFromComment(line) {
    const content = line.replace(/^\s*#\s*/, '').trim();
    const explicit = /^(?:projeto|project)\s*:\s*(.+)$/i.exec(content);
    const backup = /^(.+?)\s*[—–-]\s*backup\b/i.exec(content);
    const label = (explicit?.[1] ?? backup?.[1] ?? '').trim();
    return label.length <= 60 ? label : '';
}
function readValue(raw) {
    const text = raw.trim();
    if (!text)
        return '';
    if (text[0] === '"' || text[0] === "'") {
        const quote = text[0];
        let escaped = false;
        for (let i = 1; i < text.length; i++) {
            if (text[i] === quote && !escaped) {
                const trailing = text.slice(i + 1).trim();
                if (trailing && !trailing.startsWith('#'))
                    return null;
                const body = text.slice(1, i);
                // remove somente escape da aspa e barra; não transforma \n em quebra real
                return quote === '"' ? body.replace(/\\(["\\])/g, '$1') : body.replace(/\\(['])/g, '$1');
            }
            if (text[i] === '\\' && !escaped)
                escaped = true;
            else
                escaped = false;
        }
        return null;
    }
    return text.replace(/\s+#.*$/, '').trim();
}
export function parseEnvText(content) {
    if (new TextEncoder().encode(content).length > MAX_ENV_SIZE)
        throw new Error('Arquivo muito grande (máximo 128 KiB).');
    if (content.includes('\0'))
        throw new Error('Arquivo de texto inválido.');
    const entries = [];
    const names = new Set();
    let projectHint = '';
    let skippedLines = 0;
    let duplicateNames = 0;
    for (const original of content.replace(/^\uFEFF/, '').split(/\r?\n/)) {
        const line = original.trim();
        if (!line)
            continue;
        if (line.startsWith('#') || line.startsWith('//')) {
            if (!projectHint && line.startsWith('#'))
                projectHint = projectFromComment(line);
            continue;
        }
        const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
        if (!match || !NAME.test(match[1])) {
            skippedLines++;
            continue;
        }
        const value = readValue(match[2]);
        if (value === null || !value.trim() || value.length > 8000) {
            skippedLines++;
            continue;
        }
        const name = match[1];
        if (names.has(name.toUpperCase())) {
            duplicateNames++;
            continue;
        }
        if (entries.length >= MAX_ENV_ENTRIES)
            throw new Error(`Máximo de ${MAX_ENV_ENTRIES} variáveis por importação.`);
        names.add(name.toUpperCase());
        entries.push({ name, value, service: detectService(name), category: detectCategory(name) });
    }
    if (!entries.length)
        throw new Error('Nenhuma variável NOME=valor válida encontrada.');
    return { entries, projectHint, skippedLines, duplicateNames };
}
export function isDuplicateEnv(name, project, existing) {
    const norm = (s) => s.trim().toLocaleLowerCase('pt-BR');
    return existing.some(item => norm(item.title) === norm(name) && norm(item.project || item.account || '') === norm(project));
}
