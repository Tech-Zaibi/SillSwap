import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');

const nodeEnv = process.env.NODE_ENV || 'development';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : 'skillswap-dev-secret-change-in-production');

if (nodeEnv === 'production' && (!jwtSecret || jwtSecret === 'skillswap-dev-secret-change-in-production')) {
  throw new Error('JWT_SECRET must be configured with a strong secret in production.');
}

const defaultStudentDomains = '.edu,.edu.pk,.ac.uk,.edu.au,.ac.in,.edu.cn,.edu.sg,.ac.nz,.edu.my,.edu.sa,.edu.tr';

export const env = {
  nodeEnv,
  port: Number(process.env.PORT || 3001),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  databaseUrl: process.env.DATABASE_URL || '',
  sqlitePath: process.env.SQLITE_PATH || path.join(ROOT_DIR, 'server/data/skillswap.db'),
  uploadsDir: process.env.UPLOADS_DIR || path.join(ROOT_DIR, 'server/uploads'),
  enableDemoLogin: process.env.ENABLE_DEMO_LOGIN !== 'false' && nodeEnv !== 'production',
  studentOnly: process.env.STUDENT_ONLY !== 'false',
  allowedStudentDomains: (process.env.ALLOWED_STUDENT_DOMAINS || defaultStudentDomains)
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
};
