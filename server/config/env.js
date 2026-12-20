import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : 'skillswap-dev-only-change-in-env');

if (nodeEnv === 'production' && (!jwtSecret || jwtSecret === 'skillswap-dev-only-change-in-env')) {
  throw new Error('FATAL: JWT_SECRET must be set to a strong secret in production.');
}

export const env = {
  nodeEnv,
  port: Number(process.env.PORT || 3001),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',

  // PostgreSQL (required)
  databaseUrl: process.env.DATABASE_URL || '',
  pgPoolMax: Number(process.env.PG_POOL_MAX || 20),

  // Auth & Campus Identity
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
  allowedEmailDomain: (process.env.ALLOWED_EMAIL_DOMAIN || 'student.bahria.edu.pk').trim().toLowerCase(),
  devMockOtp: process.env.DEV_MOCK_OTP !== 'false' && nodeEnv !== 'production',
  pairwiseCooldownDays: Number(process.env.PAIRWISE_COOLDOWN_DAYS || 30),

  // Module A: Mock Projects
  githubApiUrl: (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, ''),
  mockProjectCooldownHours: Number(process.env.MOCK_PROJECT_COOLDOWN_HOURS || 72),
  mockProjectTokenCeiling: Number(process.env.MOCK_PROJECT_TOKEN_CEILING || 50),
  mockProjectAiFallbackHours: Number(process.env.MOCK_PROJECT_AI_FALLBACK_HOURS || 48),

  // Module B: Escrow Timers
  autoReleaseHours: Number(process.env.AUTO_RELEASE_HOURS || 48),
  revisionExtensionHours: Number(process.env.REVISION_EXTENSION_HOURS || 24),
  mutualCancelWindowHours: Number(process.env.MUTUAL_CANCEL_WINDOW_HOURS || 24),
  expiryCompletionPenaltyPct: Number(process.env.EXPIRY_COMPLETION_PENALTY_PCT || 10),

  // Module D: AI Auditor
  aiProvider: (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase(),
  aiTimeoutMs: Number(process.env.AI_TIMEOUT_MS || 5000),
  aiMaxContextChars: Number(process.env.AI_MAX_CONTEXT_CHARS || 12000),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
};
