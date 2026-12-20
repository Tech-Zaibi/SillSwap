import { Query } from '../../src/domain/models/Query.js';
import { NotFoundError, ValidationError } from '../../src/domain/errors.js';
import { newId, nowIso } from '../db/database.js';

export class QueryService {
  constructor(db, queryRepo, userRepo, notificationService) {
    this.db = db;
    this.queryRepo = queryRepo;
    this.userRepo = userRepo;
    this.notificationService = notificationService;
  }

  async submit({ name, email, problem, userId = null }) {
    const query = new Query({
      id: newId('q'),
      name,
      email,
      problem,
      userId,
      status: 'Open',
      createdAt: nowIso(),
      resolvedAt: null,
    }).toRecord();

    const notifications = [];
    await this.db.transaction(async (tx) => {
      await this.queryRepo.create(query, tx);
      const admins = await this.userRepo.listAdmins(tx);
      for (const admin of admins) {
        notifications.push(
          await this.notificationService.createInTx(
            tx,
            admin.id,
            `New query from ${query.name}`,
            '/admin?tab=queries'
          )
        );
      }
    });
    this.notificationService.publish(notifications);
    return query;
  }

  async list() {
    return this.queryRepo.list();
  }

  async setStatus(id, status) {
    if (!['Open', 'Resolved'].includes(status)) {
      throw new ValidationError('Choose Open or Resolved.');
    }

    let updated;
    await this.db.transaction(async (tx) => {
      const existing = await this.queryRepo.findById(id, tx);
      if (!existing) throw new NotFoundError('Query not found.');
      updated = await this.queryRepo.updateStatus(id, status, status === 'Resolved' ? nowIso() : null, tx);
    });
    return updated;
  }

  async getOpenCount() {
    return this.queryRepo.countOpen();
  }
}
