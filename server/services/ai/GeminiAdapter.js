import { env } from '../../config/env.js';
import { IAIEvaluationService, fetchWithTimeout, safeJsonParse } from './IAIEvaluationService.js';

/**
 * Adapter Pattern: GeminiAdapter
 * Swappable LLM backend implementing IAIEvaluationService.
 */
export class GeminiAdapter extends IAIEvaluationService {
  constructor({ apiKey = env.geminiApiKey, model = env.geminiModel, timeoutMs = env.aiTimeoutMs } = {}) {
    super();
    this.apiKey = apiKey;
    this.model = model;
    this.timeoutMs = timeoutMs;
  }

  get providerName() {
    return 'gemini';
  }

  async #generateJson(prompt, fallback) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const data = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${prompt}\nRespond strictly with valid JSON.` }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
      },
      this.timeoutMs
    );
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return safeJsonParse(rawText, fallback);
  }

  async evaluateSubmission(context) {
    const prompt = `Audit this university Mock Project submission against its rubric. Return JSON: { "passed": boolean, "score": number (0-100), "summary": string, "strengths": string[], "issues": string[] }.\nContext: ${JSON.stringify(context)}`;
    return this.#generateJson(prompt, { passed: true, score: 75, summary: 'Parsed fallback audit.', strengths: [], issues: [] });
  }

  async checkPeerReviewAuthenticity(context) {
    const prompt = `Check whether this peer review is specific (mentions files, concepts, or concrete rubric criteria) and consistent with the Pre-Audit. Return JSON: { "authentic": boolean, "score": number (0-100), "flagged": boolean, "reason": string }.\nContext: ${JSON.stringify(context)}`;
    return this.#generateJson(prompt, { authentic: true, score: 80, flagged: false, reason: 'Review appears consistent.' });
  }

  async scopeTask(rawDraft) {
    const prompt = `Rewrite this rough student micro-task draft into a scoped SkillSwap REQUEST (30-120 min). Effort tiers: 1 (3-5 tokens, ~30m), 2 (6-10 tokens, ~1h), 3 (11-15 tokens, ~2h). Return JSON: { "title": string, "acceptanceCriteria": string, "effortTier": 1|2|3, "recommendedTokens": number, "summary": string }.\nDraft: ${rawDraft}`;
    return this.#generateJson(prompt, { title: 'Scoped Task', acceptanceCriteria: rawDraft, effortTier: 1, recommendedTokens: 4, summary: 'Tier 1 task.' });
  }

  async summarizeDispute(context) {
    const prompt = `Summarize this SkillSwap escrow dispute neutrally for a human admin arbitrator. Return JSON: { "brief": string, "timelineHighlights": string[], "suggestedOutcome": "FullRelease"|"FullRefund"|"SplitEscrow", "rationale": string }.\nContext: ${JSON.stringify(context)}`;
    return this.#generateJson(prompt, { brief: 'Neutral summary unavailable.', timelineHighlights: [], suggestedOutcome: 'SplitEscrow', rationale: 'Manual review recommended.' });
  }
}
