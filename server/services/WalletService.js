import { newId, nowIso } from '../db/database.js';

export class WalletService {
  constructor(transactionRepo) {
    this.transactionRepo = transactionRepo;
  }

  async log(userId, type, amount, taskId = null, note = '', tx = null) {
    await this.transactionRepo.create(
      { id: newId('tx'), userId, type, amount, taskId, note, createdAt: nowIso() },
      tx
    );
  }

  async getTransactions(userId) {
    return this.transactionRepo.listByUser(userId);
  }

  async getWalletSummary(userId) {
    return this.transactionRepo.summaryByUser(userId);
  }
}
