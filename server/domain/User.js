import { InsufficientTokensException, ValidationError } from './errors.js';

/**
 * Encapsulation: private balance fields (#available, #locked).
 * Composed inside User (Composition over Inheritance).
 */
export class TokenWallet {
  #available;
  #locked;

  constructor(available = 0, locked = 0) {
    this.#available = Number(available) || 0;
    this.#locked = Number(locked) || 0;
  }

  get available() { return this.#available; }
  get locked() { return this.#locked; }
  get total() { return this.#available + this.#locked; }

  #assertPositive(amount) {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new ValidationError('Amount must be a positive whole number of tokens.');
    }
  }

  assertCanSpend(amount) {
    this.#assertPositive(amount);
    if (amount > this.#available) {
      throw new InsufficientTokensException(amount, this.#available);
    }
  }

  toJSON() {
    return {
      available: this.#available,
      locked: this.#locked,
      total: this.total,
    };
  }
}

/**
 * Composed inside User: holds skills, verified badges, bio, and completion rate.
 */
export class SkillProfile {
  constructor({ skills = [], badges = [], bio = '', completionRate = 100 } = {}) {
    this.skills = Array.isArray(skills) ? [...skills] : [];
    this.badges = Array.isArray(badges) ? [...badges] : [];
    this.bio = bio || '';
    this.completionRate = Number(completionRate ?? 100);
  }

  hasBadge(code) {
    return this.badges.some((b) => b.code === code);
  }

  toJSON() {
    return {
      skills: this.skills,
      badges: this.badges,
      bio: this.bio,
      completionRate: this.completionRate,
    };
  }
}

/**
 * Composed inside User: tracks mock project enrollments.
 */
export class Enrollments {
  constructor(items = []) {
    this.items = Array.isArray(items) ? [...items] : [];
  }

  findByProject(projectId) {
    return this.items.find((e) => e.projectId === projectId) || null;
  }

  get completedCount() {
    return this.items.filter((e) => e.status === 'Completed').length;
  }

  toJSON() {
    return [...this.items];
  }
}

/**
 * Single User model using Composition over Inheritance:
 * User composes TokenWallet, SkillProfile, and Enrollments.
 * Every standard USER can act as both Requester and Provider; ADMIN unlocks moderation.
 */
export class User {
  #wallet;
  #skillProfile;
  #enrollments;

  constructor(record) {
    this.id = record.id;
    this.role = record.role === 'ADMIN' ? 'ADMIN' : 'USER';
    this.fullName = record.full_name ?? record.fullName ?? '';
    this.email = record.email;
    this.enrollmentId = record.enrollment_id ?? record.enrollmentId ?? '';
    this.batch = record.batch ?? '';
    this.avatarUrl = record.avatar_url ?? record.avatarUrl ?? null;
    this.emailVerified = Boolean(record.email_verified ?? record.emailVerified ?? false);
    this.suspended = Boolean(record.suspended ?? false);
    this.lastMintAt = record.last_mint_at ?? record.lastMintAt ?? null;
    this.showcaseUnlocked = Boolean(record.showcase_unlocked ?? record.showcaseUnlocked ?? false);
    this.showcaseProjectIds = record.showcase_project_ids ?? record.showcaseProjectIds ?? [];
    this.createdAt = record.created_at ?? record.createdAt ?? null;

    // Composition over Inheritance
    this.#wallet = new TokenWallet(record.available_tokens ?? record.available ?? 0, record.locked_tokens ?? record.locked ?? 0);
    this.#skillProfile = new SkillProfile({
      skills: record.skills || [],
      badges: record.badges || [],
      bio: record.bio || '',
      completionRate: record.completion_rate ?? record.completionRate ?? 100,
    });
    this.#enrollments = new Enrollments(record.enrollments || []);
  }

  get wallet() { return this.#wallet; }
  get skillProfile() { return this.#skillProfile; }
  get enrollments() { return this.#enrollments; }

  get isAdmin() { return this.role === 'ADMIN'; }

  getPermissions() {
    if (this.isAdmin) {
      return ['browse', 'admin:disputes', 'admin:appeals', 'admin:reviews', 'admin:users', 'chat:audit'];
    }
    return ['browse', 'request', 'offer', 'contract', 'enroll', 'review', 'spend'];
  }

  can(permission) {
    if (this.suspended) return false;
    if (!this.isAdmin && !this.emailVerified && permission !== 'browse') return false;
    return this.getPermissions().includes(permission);
  }

  toPublicJSON() {
    return {
      id: this.id,
      role: this.role,
      fullName: this.fullName,
      enrollmentId: this.enrollmentId,
      batch: this.batch,
      avatarUrl: this.avatarUrl,
      showcaseUnlocked: this.showcaseUnlocked,
      showcaseProjectIds: this.showcaseProjectIds,
      createdAt: this.createdAt,
      ...this.#skillProfile.toJSON(),
    };
  }

  toSelfJSON() {
    return {
      ...this.toPublicJSON(),
      email: this.email,
      emailVerified: this.emailVerified,
      suspended: this.suspended,
      lastMintAt: this.lastMintAt,
      wallet: this.#wallet.toJSON(),
      enrollments: this.#enrollments.toJSON(),
    };
  }
}
