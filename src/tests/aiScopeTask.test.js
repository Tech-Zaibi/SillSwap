import { AIAuditorService } from '../../server/services/ai/AIAuditorService.js';

describe('AIAuditorService scopeTask', () => {
  it('keeps provider token estimates inside the selected tier', async () => {
    const service = new AIAuditorService({
      adapter: {
        scopeTask: async () => ({
          title: 'Build a dashboard',
          acceptanceCriteria: 'Responsive, accessible dashboard with filters and cards.',
          effortTier: 2,
          recommendedTokens: 8500,
          summary: 'A practical dashboard feature.',
        }),
      },
    });

    await expect(service.scopeTask('Create a student project dashboard with filters.')).resolves.toMatchObject({
      effortTier: 2,
      recommendedTokens: 10,
      title: 'Build a dashboard',
    });
  });

  it('defaults malformed tier and missing token output to a valid suggestion', async () => {
    const service = new AIAuditorService({
      adapter: {
        scopeTask: async () => ({
          title: 'Scoped task title',
          acceptanceCriteria: 'The result can be checked against the stated requirements.',
          effortTier: 9,
          recommendedTokens: 'not-a-number',
        }),
      },
    });

    await expect(service.scopeTask('Create a small feature for students.')).resolves.toMatchObject({
      effortTier: 2,
      recommendedTokens: 8,
      summary: 'Scoped to Tier 2 (6–10 tokens).',
    });
  });
});