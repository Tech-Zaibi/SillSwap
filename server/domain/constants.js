/**
 * Shared domain constants for SkillSwap (SEL-311 Complex Engineering Problem).
 */
export const CATEGORIES = ['Backend', 'Frontend', 'Database', 'UI/UX'];

export const EFFORT_TIERS = {
  1: { tier: 1, label: 'Tier 1 (~30 min)', min: 3, max: 5, minFee: 0 },
  2: { tier: 2, label: 'Tier 2 (~1 hr)', min: 6, max: 10, minFee: 1 },
  3: { tier: 3, label: 'Tier 3 (~2 hrs)', min: 11, max: 15, minFee: 1 },
};

export const MOCK_VIVA_MIN_TOKENS = 8;
export const MOCK_VIVA_MAX_TOKENS = 12;

export const ALLOWED_DEADLINE_HOURS = [24, 48, 72];
export const MAX_REVISIONS = 2;
export const PEER_REVIEW_REWARD_TOKENS = 2;
export const SIGNUP_GRANT_TOKENS = 15;

export const TOKEN_SINKS = {
  URGENT_FLARE: { cost: 3, hours: 12, entryType: 'FLARE_BURN' },
  OFFER_BOOST: { cost: 5, hours: 48, entryType: 'BOOST_BURN' },
  STREAK_SHIELD: { cost: 4, entryType: 'SHIELD_BURN' },
  SHOWCASE_UNLOCK: { cost: 6, entryType: 'SHOWCASE_BURN' },
};

export const CONTRACT_STATUS = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'InProgress',
  SUBMITTED: 'Submitted',
  COMPLETED: 'Completed',
  DISPUTED: 'Disputed',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
};

export const TERMINAL_CONTRACT_STATUSES = new Set([
  CONTRACT_STATUS.COMPLETED,
  CONTRACT_STATUS.CANCELLED,
  CONTRACT_STATUS.EXPIRED,
]);

export function calculateEscrowBurnFee(amount, effortTier) {
  const tier = EFFORT_TIERS[effortTier];
  const raw = Math.round(amount * 0.05);
  if (tier && tier.minFee > 0) return Math.max(tier.minFee, raw);
  return raw;
}

export function isBahriaStudentEmail(email, allowedDomain = 'student.bahria.edu.pk') {
  if (typeof email !== 'string') return false;
  const clean = email.trim().toLowerCase();
  const match = clean.match(/^[^\s@]+@([^\s@]+)$/);
  if (!match) return false;
  return match[1] === allowedDomain.trim().toLowerCase();
}
