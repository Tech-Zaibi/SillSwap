import { AuthService } from '../services/AuthService.js';

describe('AuthService registration', () => {
  it('rejects an enrollment ID that does not match the university email', async () => {
    const auth = new AuthService({});

    await expect(auth.register({
      fullName: 'Test Student',
      email: '02-131232-078@student.bahria.edu.pk',
      password: 'password123',
      enrollmentId: '02-131232-066',
    })).rejects.toMatchObject({
      name: 'ValidationError',
      fields: { enrollmentId: expect.any(String) },
    });
  });

  it('returns an email validation error if another signup wins the unique-email race', async () => {
    const duplicateEmailError = Object.assign(new Error('duplicate key'), {
      code: '23505',
      constraint: 'idx_users_email_lower_unique',
    });
    const client = {
      async query(sql) {
        if (sql.startsWith('INSERT INTO users')) throw duplicateEmailError;
        return { rows: [] };
      },
      release() {},
    };
    const pool = {
      async query() {
        return { rows: [] };
      },
      async connect() {
        return client;
      },
    };
    const auth = new AuthService({ pool });

    await expect(auth.register({
      fullName: 'Test Student',
      email: 'student@student.bahria.edu.pk',
      password: 'password123',
      enrollmentId: 'student',
    })).rejects.toMatchObject({
      name: 'ValidationError',
      fields: { email: 'Email already registered.' },
    });
  });
});
