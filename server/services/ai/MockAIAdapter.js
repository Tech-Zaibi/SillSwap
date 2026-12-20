import { IAIEvaluationService } from './IAIEvaluationService.js';

/**
 * Deterministic local fallback adapter for development/testing when no external
 * GEMINI_API_KEY / GROQ_API_KEY is configured.
 */
export class MockAIAdapter extends IAIEvaluationService {
  get providerName() {
    return 'mock';
  }

  async evaluateSubmission(context) {
    const reflections = context.reflectionAnswers || [];
    const hasEnoughReflection = reflections.length >= 3 && reflections.every((a) => String(a || '').trim().length >= 15);
    const commitOk = context.trackKind === 'DESIGN' || (context.commitCount ?? 0) >= 3;
    const passed = hasEnoughReflection && commitOk;
    return {
      passed,
      score: passed ? 84 : 42,
      summary: passed
        ? 'Mock Pre-Audit passed: deliverables, reflection depth, and track requirements look solid.'
        : 'Mock Pre-Audit flagged missing commits or insufficient reflection detail.',
      strengths: hasEnoughReflection ? ['Clear 3-question architectural reflection'] : [],
      issues: [
        ...(!commitOk ? ['Fewer than 3 distinct commits detected.'] : []),
        ...(!hasEnoughReflection ? ['Reflection answers need more detail.'] : []),
      ],
    };
  }

  async checkPeerReviewAuthenticity(context) {
    const text = String(context.comment || '');
    const specific = text.length >= 35 && /file|function|schema|query|layout|commit|test|route|component|sql|contrast/i.test(text);
    return {
      authentic: specific,
      score: specific ? 88 : 35,
      flagged: !specific,
      reason: specific
        ? 'Review cites concrete technical/rubric details.'
        : 'Review appears generic or lacks specific file/concept references.',
    };
  }

  async scopeTask(rawDraft) {
    const text = String(rawDraft || '').trim();
    const isLarge = text.length > 180 || /full|dashboard|schema|auth|api|refactor/i.test(text);
    const isMed = text.length > 80 || /bug|css|responsive|query|endpoint|component/i.test(text);
    const effortTier = isLarge ? 3 : isMed ? 2 : 1;
    const recommendedTokens = effortTier === 3 ? 12 : effortTier === 2 ? 8 : 4;
    return {
      title: text.slice(0, 72) || 'Scoped Micro-Task',
      acceptanceCriteria: `1. Deliver the requested outcome clearly.\n2. Provide a working link or snippet in contract chat.\n3. Verify edge cases matching: ${text.slice(0, 140)}`,
      effortTier,
      recommendedTokens,
      summary: `Estimated as Effort Tier ${effortTier} (~${effortTier === 1 ? '30 min' : effortTier === 2 ? '1 hr' : '2 hrs'}).`,
    };
  }

  async summarizeDispute(context) {
    const count = (context.messages || []).length;
    return {
      brief: `Dispute involves ${count} audit chat message(s). Both parties should be evaluated against the original acceptance criteria.`,
      timelineHighlights: (context.messages || []).slice(-5).map((m) => `${m.message_type}: ${String(m.content).slice(0, 90)}`),
      suggestedOutcome: context.deliverableUrl ? 'SplitEscrow' : 'FullRefund',
      rationale: context.deliverableUrl
        ? 'A deliverable link was provided; review completeness for partial or full payout.'
        : 'No deliverable link recorded; refund may be appropriate if work was not submitted.',
    };
  }
}
