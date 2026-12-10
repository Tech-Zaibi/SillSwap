import { User } from '../../src/domain/models/User.js';
import { NotFoundError, UnauthorizedError, ValidationError } from '../../src/domain/errors.js';
import { STATUS } from '../../src/domain/taskStatus.js';

export class AdminService {
  constructor(userRepo, taskRepo, transactionRepo, notificationService, queryRepo) {
    this.userRepo = userRepo;
    this.taskRepo = taskRepo;
    this.transactionRepo = transactionRepo;
    this.notificationService = notificationService;
    this.queryRepo = queryRepo;
  }

  async #requireAdmin(adminId) {
    const rec = await this.userRepo.findById(adminId);
    if (!rec || !User.fromRecord(rec).can('manageUsers')) {
      throw new UnauthorizedError('Administrator access required.');
    }
  }

  async getStats(adminId) {
    await this.#requireAdmin(adminId);
    const [users, counts, walletTotals, openQueries] = await Promise.all([
      this.userRepo.listAll(),
      this.taskRepo.getStatusCounts(),
      this.userRepo.getGlobalWalletTotals(),
      this.queryRepo.countOpen(),
    ]);
    const members = users.filter((u) => u.role === 'user');
    return {
      users: members.length,
      suspended: members.filter((u) => u.suspended).length,
      openTasks: counts[STATUS.OPEN] || 0,
      activeTasks: (counts[STATUS.ASSIGNED] || 0) + (counts[STATUS.IN_PROGRESS] || 0) + (counts[STATUS.SUBMITTED] || 0),
      disputes: counts[STATUS.DISPUTED] || 0,
      openQueries,
      tokensInEscrow: walletTotals.locked,
      tokensTotal: walletTotals.total,
    };
  }

  async setSuspended(adminId, userId, suspended) {
    await this.#requireAdmin(adminId);
    const target = await this.userRepo.findById(userId);
    if (!target) throw new NotFoundError('User not found.');
    if (target.role === 'admin') {
      throw new ValidationError('Administrator accounts cannot be suspended.');
    }
    await this.userRepo.setSuspended(userId, Boolean(suspended));
    await this.notificationService.notify(
      userId,
      suspended ? 'Your account was suspended by an administrator.' : 'Your account was reactivated.'
    );
  }

  async listAllTasks(adminId) {
    await this.#requireAdmin(adminId);
    return this.taskRepo.listAll();
  }

  async listAllTransactions(adminId) {
    await this.#requireAdmin(adminId);
    return this.transactionRepo.listAll();
  }
}
