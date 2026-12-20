import { getPool } from '../db/pool.js';
import { ValidationError } from '../domain/errors.js';

export class ContactQueryService {
  constructor(pool = null) {
    this.pool = pool;
  }

  #db() {
    return this.pool || getPool();
  }

  async submit({ name, email, subject, message, problem } = {}) {
    const fields = {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const rawMessage = typeof problem === 'string' ? problem : message;
    const cleanMessage = typeof rawMessage === 'string' ? rawMessage.trim() : '';
    const cleanSubject = typeof subject === 'string' && subject.trim() ? subject.trim() : 'Contact / Query';

    if (!cleanName) fields.name = 'Enter your name.';
    else if (cleanName.length > 80) fields.name = 'Name must be 80 characters or fewer.';
    if (cleanEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      fields.email = 'Enter a valid email address.';
    }
    if (cleanSubject.length > 200) fields.subject = 'Subject must be 200 characters or fewer.';
    if (cleanMessage.length < 10) fields.problem = 'Describe your problem in at least 10 characters.';
    else if (cleanMessage.length > 1000) fields.problem = 'Problem must be 1000 characters or fewer.';

    if (Object.keys(fields).length) {
      throw new ValidationError('Please fix the highlighted fields.', fields);
    }

    const { rows } = await this.#db().query(
      `INSERT INTO contact_queries (name, email, subject, message)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [cleanName, cleanEmail, cleanSubject, cleanMessage]
    );
    return rows[0];
  }
}