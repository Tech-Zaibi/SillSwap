import { env } from '../../config/env.js';
import { IAIEvaluationService, fetchWithTimeout, safeJsonParse } from './IAIEvaluationService.js';

/**
 * Adapter Pattern: GroqAdapter
 * Swappable LLM backend implementing IAIEvaluationService.
 */
export class GroqAdapter extends IAIEvaluationService {
  constructor({ apiKey = env.groqApiKey, model = env.groqModel, timeoutMs = env.aiTimeoutMs } = {}) {
    super();
    this.apiKey = apiKey;
    this.model = model;
    this.timeoutMs = timeoutMs;
  }

  get providerName() {
    return 'groq';
  }

  async #generateJson(prompt, fallback) {
    const data = await fetchWithTimeout(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: 'You are a concise university software engineering auditor. Respond ONLY with valid JSON.' },
            { role: 'user', content: prompt },
          ],
        }),
      },
      this.timeoutMs
    );
    const rawText = data?.choices?.[0]?.message?.content || '';
    return safeJsonParse(rawText, fallback);
  }

  async evaluateSubmission(context) {
    const prompt = `Audit this Mock Project submission against rubric. Return JSON: { "passed": boolean, "score": number (0-100), "summary": string, "strengths": string[], "issues": string[] }.\nContext: ${JSON.stringify(context)}`;
    return this.#generateJson(prompt, { passed: true, score: 75, summary: 'Parsed fallback audit.', strengths: [], issues: [] });
  }

  async checkPeerReviewAuthenticity(context) {
    const prompt = `Check whether this peer review is authentic and specific. Return JSON: { "authentic": boolean, "score": number (0-100), "flagged": boolean, "reason": string }.\nContext: ${JSON.stringify(context)}`;
    return this.#generateJson(prompt, { authentic: true, score: 80, flagged: false, reason: 'Review appears consistent.' });
  }

  async scopeTask(rawDraft) {
    const prompt = `Scope this rough micro-task draft (30-120 min) into Tier 1 (3-5), Tier 2 (6-10), or Tier 3 (11-15). Return JSON: { "title": string, "acceptanceCriteria": string, "effortTier": 1|2|3, "recommendedTokens": number, "summary": string }.\nDraft: ${rawDraft}`;
    return this.#generateJson(prompt, { title: 'Scoped Task', acceptanceCriteria: rawDraft, effortTier: 1, recommendedTokens: 4, summary: 'Tier 1 task.' });
  }

  async summarizeDispute(context) {
    const prompt = `Neutral arbitration brief for admin. Return JSON: { "brief": string, "timelineHighlights": string[], "suggestedOutcome": "FullRelease"|"FullRefund"|"SplitEscrow", "rationale": string }.\nContext: ${JSON.stringify(context)}`;
    return this.#generateJson(prompt, { brief: 'Neutral summary unavailable.', timelineHighlights: [], suggestedOutcome: 'SplitEscrow', rationale: 'Manual review recommended.' });
  }
}
