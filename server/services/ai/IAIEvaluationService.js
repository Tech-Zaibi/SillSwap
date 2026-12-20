import { env } from '../../config/env.js';
import { ExternalServiceUnavailableError } from '../../domain/errors.js';

/**
 * Adapter Pattern: IAIEvaluationService
 * Common interface implemented by GeminiAdapter, GroqAdapter, and MockAIAdapter.
 *
 * File: server/services/ai/IAIEvaluationService.js
 */
export class IAIEvaluationService {
  get providerName() {
    return 'unknown';
  }

  async evaluateSubmission(_context) {
    throw new Error('evaluateSubmission() must be implemented by adapter.');
  }

  async checkPeerReviewAuthenticity(_context) {
    throw new Error('checkPeerReviewAuthenticity() must be implemented by adapter.');
  }

  async scopeTask(_rawDraft) {
    throw new Error('scopeTask() must be implemented by adapter.');
  }

  async summarizeDispute(_context) {
    throw new Error('summarizeDispute() must be implemented by adapter.');
  }
}

export async function fetchWithTimeout(url, options, timeoutMs = env.aiTimeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      throw new ExternalServiceUnavailableError(`AI provider returned HTTP ${res.status}`);
    }
    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new ExternalServiceUnavailableError(`AI evaluation timed out after ${timeoutMs}ms.`);
    }
    if (err instanceof ExternalServiceUnavailableError) throw err;
    throw new ExternalServiceUnavailableError(`AI provider unreachable: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

export function safeJsonParse(text, fallback) {
  try {
    const cleaned = String(text || '').replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    return JSON.parse(cleaned);
  } catch {
    return fallback;
  }
}
