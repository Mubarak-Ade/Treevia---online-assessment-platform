import { bool, cleanEnv, host, num, port, str, url } from 'envalid';

export const env = cleanEnv(process.env, {
    NODE_ENV: str({
        choices: ['development', 'test', 'production'],
        default: 'development',
    }),
    PORT: port({ default: 3001 }),
    DATABASE_URL: str(),
    WEB_ORIGIN: str({ default: 'http://localhost:5173' }),

    // Auth & JWT Configuration
    // Required — there is deliberately no default. A known default secret lets
    // anyone forge access tokens in a deployment where the env var is missing.
    JWT_ACCESS_SECRET: str(),
    JWT_ACCESS_EXPIRES_IN: str({ default: '15m' }),
    REFRESH_TOKEN_EXPIRES_DAYS: num({ default: 7 }),
    COOKIE_SECRET: str({ default: 'dev_cookie_secret_change_in_production' }),

    // Refresh-cookie policy. `none` is required when the web app and API live
    // on different registrable domains (e.g. Vercel + Render); browsers drop a
    // SameSite=None cookie unless it is also Secure.
    COOKIE_SECURE: bool({ default: false }),
    COOKIE_SAME_SITE: str({ choices: ['lax', 'strict', 'none'], default: 'lax' }),

    // Express `trust proxy` setting. Render/Railway/Fly sit behind one reverse
    // proxy, so default to 1 hop; set to 'false' when the API is exposed directly.
    TRUST_PROXY: str({ default: '1' }),

    // SMTP / Mail Configuration
    SMTP_HOST: str({ default: 'localhost' }),
    SMTP_PORT: port({ default: 587 }),
    SMTP_SECURE: bool({ default: false }),
    SMTP_USER: str({ default: '' }),
    SMTP_PASS: str({ default: '' }),
    EMAIL_FROM: str({ default: 'Treevia <noreply@treevia.local>' }),
});

// A short secret is materially easier to brute-force, and a placeholder copied
// from `.env.example` is public. Fail at boot instead of signing forgeable
// production tokens.
if (env.JWT_ACCESS_SECRET.length < 32) {
    throw new Error(
        'JWT_ACCESS_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 48',
    );
}

const PLACEHOLDER_SECRETS = [
    'dev_jwt_access_secret_change_in_production_32_chars_min',
    'your_super_secret_jwt_key_min_32_characters',
];

if (env.isProduction && PLACEHOLDER_SECRETS.includes(env.JWT_ACCESS_SECRET)) {
    throw new Error(
        'JWT_ACCESS_SECRET is still set to a public placeholder. Set a unique random secret in production.',
    );
}

const PLACEHOLDER_COOKIE_SECRETS = [
    'dev_cookie_secret_change_in_production',
    'your_super_secret_cookie_signing_key',
];

if (
    env.isProduction &&
    (PLACEHOLDER_COOKIE_SECRETS.includes(env.COOKIE_SECRET) || env.COOKIE_SECRET.length < 32)
) {
    throw new Error(
        'COOKIE_SECRET must be a unique secret of at least 32 characters in production. Generate one with: openssl rand -base64 48',
    );
}

// Production is HTTPS, so refresh cookies are always Secure there even if the
// explicit env var is omitted. Local/dev can opt in with COOKIE_SECURE=true.
export const cookieSecure = env.COOKIE_SECURE || env.isProduction;

// Browsers silently discard `SameSite=None` cookies that are not `Secure`,
// which would break refresh in a split-origin deployment with no visible cause.
if (env.COOKIE_SAME_SITE === 'none' && !cookieSecure) {
    throw new Error(
        'COOKIE_SAME_SITE=none requires a Secure cookie. Set COOKIE_SECURE=true or run behind HTTPS in production.',
    );
}
