import { ValidationError } from './errors.js';

const GITHUB_URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(\/?.*)?$/;
const PNG_URL_RE = /^https?:\/\/.+\.(png)(\?.*)?$/i;

/**
 * Inheritance & Polymorphism:
 * Abstract base class MockProjectTrack extended by CodingProject,
 * DesignProject, and DatabaseProject with overridden validation/audit methods.
 *
 * File: server/domain/MockProjectTrack.js
 */
export class MockProjectTrack {
  constructor(record) {
    if (new.target === MockProjectTrack) {
      throw new TypeError('MockProjectTrack is abstract and cannot be instantiated directly.');
    }
    this.id = record.id;
    this.slug = record.slug;
    this.title = record.title;
    this.trackType = record.track_type ?? record.trackType;
    this.category = record.category;
    this.difficulty = record.difficulty;
    this.tokenPayout = Number(record.token_payout ?? record.tokenPayout);
    this.milestones = record.milestones || [];
    this.rubric = record.rubric || [];
    this.reflectionQuestions = record.reflection_questions ?? record.reflectionQuestions ?? [];
  }

  validateReflection(reflectionAnswers) {
    if (!Array.isArray(reflectionAnswers) || reflectionAnswers.length < 3) {
      throw new ValidationError('All 3 architectural reflection answers are required.', {
        reflectionAnswers: 'Answer all 3 reflection questions (at least 15 characters each).',
      });
    }
    const invalid = reflectionAnswers.some((ans) => typeof ans !== 'string' || ans.trim().length < 15);
    if (invalid) {
      throw new ValidationError('Each reflection answer must be at least 15 characters.', {
        reflectionAnswers: 'Provide thoughtful answers (15+ characters each).',
      });
    }
  }

  /**
   * Overridden polymorphically by subclasses.
   */
  validateSubmission(_payload) {
    throw new Error('validateSubmission() must be implemented by subclass.');
  }

  /**
   * Overridden polymorphically by subclasses.
   */
  buildAuditPromptContext(_payload) {
    throw new Error('buildAuditPromptContext() must be implemented by subclass.');
  }
}

export class CodingProject extends MockProjectTrack {
  validateSubmission(payload) {
    this.validateReflection(payload.reflectionAnswers);
    if (!payload.repoUrl || !GITHUB_URL_RE.test(payload.repoUrl.trim())) {
      throw new ValidationError('Provide a valid GitHub repository URL.', {
        repoUrl: 'Expected format: https://github.com/<owner>/<repo>',
      });
    }
  }

  buildAuditPromptContext(payload) {
    return {
      trackKind: 'CODING',
      category: this.category,
      title: this.title,
      rubric: this.rubric,
      repoUrl: payload.repoUrl,
      commitCount: payload.commitCount ?? 0,
      distinctCommitDays: payload.distinctCommitDays ?? 0,
      repoContext: payload.repoContext || '',
      reflectionAnswers: payload.reflectionAnswers,
    };
  }
}

export class DesignProject extends MockProjectTrack {
  validateSubmission(payload) {
    this.validateReflection(payload.reflectionAnswers);
    const urls = Array.isArray(payload.screenshotUrls) ? payload.screenshotUrls.filter(Boolean) : [];
    if (urls.length < 2 || urls.length > 4) {
      throw new ValidationError('UI/UX submissions require 2 to 4 exported PNG screenshot URLs.', {
        screenshotUrls: 'Attach between 2 and 4 PNG image URLs.',
      });
    }
    const nonPng = urls.find((u) => !PNG_URL_RE.test(u.trim()));
    if (nonPng) {
      throw new ValidationError('All design screenshots must be valid PNG URLs.', {
        screenshotUrls: `Expected a .png URL, got: ${nonPng}`,
      });
    }
    if (!payload.designRationale || payload.designRationale.trim().length < 40) {
      throw new ValidationError('Provide a written design rationale (at least 40 characters).', {
        designRationale: 'Explain hierarchy, contrast, and usability decisions (40+ chars).',
      });
    }
  }

  buildAuditPromptContext(payload) {
    return {
      trackKind: 'DESIGN',
      category: this.category,
      title: this.title,
      rubric: this.rubric,
      screenshotUrls: payload.screenshotUrls,
      designRationale: payload.designRationale,
      reflectionAnswers: payload.reflectionAnswers,
    };
  }
}

export class DatabaseProject extends MockProjectTrack {
  validateSubmission(payload) {
    this.validateReflection(payload.reflectionAnswers);
    if (!payload.repoUrl || !GITHUB_URL_RE.test(payload.repoUrl.trim())) {
      throw new ValidationError('Database submissions require a valid GitHub repository URL containing SQL/schema files.', {
        repoUrl: 'Expected format: https://github.com/<owner>/<repo>',
      });
    }
  }

  buildAuditPromptContext(payload) {
    return {
      trackKind: 'DATABASE',
      category: this.category,
      title: this.title,
      rubric: this.rubric,
      repoUrl: payload.repoUrl,
      commitCount: payload.commitCount ?? 0,
      distinctCommitDays: payload.distinctCommitDays ?? 0,
      repoContext: payload.repoContext || '',
      reflectionAnswers: payload.reflectionAnswers,
      databaseChecklist: ['3NF normalization', 'Foreign keys & CHECK constraints', 'Indexes', 'SELECT ... FOR UPDATE safety'],
    };
  }
}

export function createTrackInstance(record) {
  const type = (record.track_type ?? record.trackType ?? 'CODING').toUpperCase();
  if (type === 'DESIGN') return new DesignProject(record);
  if (type === 'DATABASE') return new DatabaseProject(record);
  return new CodingProject(record);
}
