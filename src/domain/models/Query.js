import { ValidationError } from '../errors.js';

export class Query {
  static validate({ name, email, problem } = {}) {
    const fields = {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    const cleanProblem = typeof problem === 'string' ? problem.trim() : '';

    if (!cleanName) fields.name = 'Enter your name.';
    else if (cleanName.length > 80) fields.name = 'Name must be 80 characters or fewer.';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      fields.email = 'Enter a valid email address.';
    }

    if (!cleanProblem) fields.problem = 'Describe your problem.';
    else if (cleanProblem.length < 10) fields.problem = 'Describe your problem in at least 10 characters.';
    else if (cleanProblem.length > 1000) fields.problem = 'Problem must be 1000 characters or fewer.';

    return fields;
  }

  constructor(record) {
    const fields = Query.validate(record);
    if (Object.keys(fields).length) throw new ValidationError(undefined, fields);

    this.id = record.id;
    this.name = record.name.trim();
    this.email = record.email.trim().toLowerCase();
    this.problem = record.problem.trim();
    this.userId = record.userId || null;
    this.status = record.status || 'Open';
    this.createdAt = record.createdAt;
    this.resolvedAt = record.resolvedAt || null;
  }

  toRecord() {
    return {
      id: this.id,
      name: this.name,
      email: this.email,
      problem: this.problem,
      userId: this.userId,
      status: this.status,
      createdAt: this.createdAt,
      resolvedAt: this.resolvedAt,
    };
  }
}
