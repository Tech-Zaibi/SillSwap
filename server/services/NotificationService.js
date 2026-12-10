import { newId, nowIso } from '../db/database.js';

export class NotificationService {
  constructor(notificationRepo, hub) {
    this.notificationRepo = notificationRepo;
    this.hub = hub;
  }

  async createInTx(tx, userId, text, link = '/notifications') {
    return this.notificationRepo.create(
      { id: newId('n'), userId, text, link, createdAt: nowIso() },
      tx
    );
  }

  publish(notifications) {
    const list = Array.isArray(notifications) ? notifications : [notifications];
    for (const item of list) {
      if (item) this.hub.push(item.userId, 'notification', item);
    }
  }

  async notify(userId, text, link = '/notifications') {
    const created = await this.createInTx(null, userId, text, link);
    this.publish(created);
    return created;
  }

  async list(userId) {
    return this.notificationRepo.listByUser(userId);
  }

  async unreadCount(userId) {
    return this.notificationRepo.unreadCount(userId);
  }

  async markRead(id, userId) {
    await this.notificationRepo.markRead(id, userId);
  }

  async markAllRead(userId) {
    await this.notificationRepo.markAllRead(userId);
  }
}
