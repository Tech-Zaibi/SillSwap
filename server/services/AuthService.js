import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User } from '../../src/domain/models/User.js';
import { SIGNUP_BONUS } from '../../src/domain/constants.js';
import { AuthError, NotFoundError, UnauthorizedError, ValidationError } from '../../src/domain/errors.js';
import { validateRegister, assertValid } from '../../src/utils/validators.js';
import { env } from '../config/env.js';
import { newId, nowIso } from '../db/database.js';

export function sanitizeUserRecord(rec) {
  if (!rec) return null;
  const {
    passwordHash: _pw,
    verificationCode: _vc,
    verificationExpiresAt: _ve,
    ...safe
  } = rec;
  return safe;
}

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

export class AuthService {
  constructor(db, userRepo, walletService, notificationService) {
    this.db = db;
    this.userRepo = userRepo;
    this.walletService = walletService;
    this.notificationService = notificationService;
  }

  signToken(user) {
    return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
  }

  verifyToken(token) {
    return jwt.verify(token, env.jwtSecret);
  }

  async register({ name, email, password, skills = [], university = '', department = '' }) {
    assertValid(
      validateRegister({
        name,
        email,
        password,
        studentOnly: env.studentOnly,
        allowedStudentDomains: env.allowedStudentDomains,
      })
    );
    const cleanEmail = email.trim().toLowerCase();
    const existing = await this.userRepo.findByEmail(cleanEmail);
    if (existing) {
      throw new ValidationError(undefined, { email: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const verificationCode = generateOtp();
    const verificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const domainUser = new User({
      id: newId('u'),
      name: name.trim(),
      email: cleanEmail,
      passwordHash,
      skills: Array.isArray(skills) ? skills : [],
      university: (university || '').trim(),
      department: (department || '').trim(),
      emailVerified: false,
      createdAt: nowIso(),
    });

    let createdRecord;
    let pendingNotification;
    await this.db.transaction(async (tx) => {
      createdRecord = await this.userRepo.create(
        {
          ...domainUser.toRecord(),
          verificationCode,
          verificationExpiresAt,
        },
        tx
      );
      pendingNotification = await this.notificationService.createInTx(
        tx,
        createdRecord.id,
        `Verify your student email to unlock posting, applying, and your ${SIGNUP_BONUS} welcome Skill Tokens.`,
        '/dashboard'
      );
    });
    this.notificationService.publish(pendingNotification);

    const response = {
      user: sanitizeUserRecord(createdRecord),
      token: this.signToken(createdRecord),
    };
    if (env.nodeEnv !== 'production') {
      response.devVerificationCode = verificationCode;
    }
    return response;
  }

  async verifyEmail(userId, code) {
    const cleanCode = String(code || '').trim();
    if (!cleanCode) {
      throw new ValidationError(undefined, { code: 'Enter the 6-digit verification code.' });
    }

    let updatedRecord;
    let welcomeNotification;

    await this.db.transaction(async (tx) => {
      const rec = await this.userRepo.findById(userId, tx, { forUpdate: true });
      if (!rec) throw new NotFoundError('User not found.');
      if (rec.emailVerified) {
        updatedRecord = rec;
        return;
      }
      if (!rec.verificationCode || rec.verificationCode !== cleanCode) {
        throw new ValidationError(undefined, { code: 'The verification code is incorrect.' });
      }
      if (rec.verificationExpiresAt && rec.verificationExpiresAt < nowIso()) {
        throw new ValidationError(undefined, { code: 'This code has expired. Request a new one.' });
      }

      const domainUser = User.fromRecord(rec);
      domainUser.wallet.deposit(SIGNUP_BONUS);
      await this.userRepo.markEmailVerified(userId, tx);
      await this.userRepo.updateWallet(userId, domainUser.wallet.toJSON(), tx);
      await this.walletService.log(userId, 'bonus', SIGNUP_BONUS, null, 'Welcome bonus', tx);
      welcomeNotification = await this.notificationService.createInTx(
        tx,
        userId,
        `Student email verified! We added ${SIGNUP_BONUS} Skill Tokens to your wallet.`,
        '/wallet'
      );
      updatedRecord = await this.userRepo.findById(userId, tx);
    });

    if (welcomeNotification) this.notificationService.publish(welcomeNotification);
    return { user: sanitizeUserRecord(updatedRecord) };
  }

  async resendVerification(userId) {
    const rec = await this.userRepo.findById(userId);
    if (!rec) throw new NotFoundError('User not found.');
    if (rec.emailVerified) {
      return { ok: true, alreadyVerified: true };
    }
    const code = generateOtp();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    await this.userRepo.setVerificationCode(userId, code, expiresAt);
    return {
      ok: true,
      ...(env.nodeEnv !== 'production' ? { devVerificationCode: code } : {}),
    };
  }

  async login(email, password) {
    const cleanEmail = (email || '').trim().toLowerCase();
    const rec = await this.userRepo.findByEmail(cleanEmail);
    if (!rec || !(await bcrypt.compare(password || '', rec.passwordHash))) {
      throw new AuthError('Email or password is incorrect.');
    }
    if (rec.suspended) {
      throw new AuthError('This account is suspended. Contact an administrator.');
    }
    return { user: sanitizeUserRecord(rec), token: this.signToken(rec) };
  }

  async loginAs(userId) {
    if (!env.enableDemoLogin) {
      throw new UnauthorizedError('Demo account switching is disabled.');
    }
    const rec = await this.userRepo.findById(userId);
    if (!rec) throw new NotFoundError('User not found.');
    return { user: sanitizeUserRecord(rec), token: this.signToken(rec) };
  }

  async getUser(id) {
    const rec = await this.userRepo.findById(id);
    if (!rec) throw new NotFoundError('That user does not exist.');
    return sanitizeUserRecord(rec);
  }

  async getPublicUser(id) {
    const rec = await this.userRepo.findById(id);
    if (!rec) throw new NotFoundError('That user does not exist.');
    return User.fromRecord(rec).toPublic();
  }

  async listUsersForActor(actor) {
    const all = await this.userRepo.listAll();
    if (actor?.role === 'admin') {
      return all.map(sanitizeUserRecord);
    }
    if (env.enableDemoLogin) {
      return all.map((r) => User.fromRecord(r).toPublic());
    }
    throw new UnauthorizedError('Administrator access required.');
  }

  async updateProfile(userId, { name, bio = '', university, department, skills = [], avatar }) {
    assertValid(!name || name.trim().length < 2 ? { name: 'Enter your full name.' } : {});
    const existing = await this.userRepo.findById(userId);
    if (!existing) throw new NotFoundError('User not found.');
    const updated = await this.userRepo.updateProfile(userId, {
      name: name.trim(),
      bio: (bio || '').trim(),
      university: university !== undefined ? String(university || '').trim() : existing.university,
      department: department !== undefined ? String(department || '').trim() : existing.department,
      skills: Array.isArray(skills) ? skills : existing.skills,
      avatar,
    });
    return sanitizeUserRecord(updated);
  }

  async updateAvatarFile(userId, file, uploadsDir) {
    if (!file) throw new ValidationError(undefined, { avatar: 'Choose an image file.' });
    const existing = await this.userRepo.findById(userId);
    if (!existing) throw new NotFoundError('User not found.');

    const avatarUrl = `/api/files/avatars/${encodeURIComponent(file.filename)}`;
    const updated = await this.userRepo.updateProfile(userId, {
      name: existing.name,
      bio: existing.bio,
      university: existing.university,
      department: existing.department,
      skills: existing.skills,
      avatar: avatarUrl,
    });

    if (existing.avatar && existing.avatar.startsWith('/api/files/avatars/')) {
      const oldName = decodeURIComponent(existing.avatar.replace('/api/files/avatars/', ''));
      const oldPath = path.join(uploadsDir, 'avatars', path.basename(oldName));
      await fs.unlink(oldPath).catch(() => {});
    }

    return sanitizeUserRecord(updated);
  }
}
