-- SkillSwap PostgreSQL 16 Schema
-- Bahria University SEL-311 Software Construction (Fall 2026)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. CAMPUS IDENTITY & BADGES
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role VARCHAR(10) NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  enrollment_id VARCHAR(40) NOT NULL DEFAULT '',
  batch VARCHAR(30) NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  skills TEXT[] NOT NULL DEFAULT '{}',
  available_tokens INTEGER NOT NULL DEFAULT 0 CHECK (available_tokens >= 0),
  locked_tokens INTEGER NOT NULL DEFAULT 0 CHECK (locked_tokens >= 0),
  completion_rate NUMERIC(5,2) NOT NULL DEFAULT 100.00 CHECK (completion_rate BETWEEN 0 AND 100),
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  otp_code VARCHAR(10),
  otp_expires_at TIMESTAMPTZ,
  suspended BOOLEAN NOT NULL DEFAULT FALSE,
  last_mint_at TIMESTAMPTZ,
  showcase_project_ids TEXT[] NOT NULL DEFAULT '{}',
  showcase_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS skill_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  category VARCHAR(20) NOT NULL CHECK (category IN ('Backend', 'Frontend', 'Database', 'UI/UX')),
  description TEXT NOT NULL,
  icon VARCHAR(40) NOT NULL DEFAULT 'shield',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_badges (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id UUID NOT NULL REFERENCES skill_badges(id) ON DELETE CASCADE,
  source_submission_id UUID,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, badge_id)
);

-- ============================================================
-- 2. MODULE A: PROJECT-BASED LEARNING (MOCK PROJECTS)
-- ============================================================

CREATE TABLE IF NOT EXISTS mock_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(80) NOT NULL UNIQUE,
  title VARCHAR(160) NOT NULL,
  track_type VARCHAR(20) NOT NULL CHECK (track_type IN ('CODING', 'DESIGN', 'DATABASE')),
  category VARCHAR(20) NOT NULL CHECK (category IN ('Backend', 'Frontend', 'Database', 'UI/UX')),
  difficulty VARCHAR(20) NOT NULL CHECK (difficulty IN ('Starter', 'Intermediate', 'Capstone')),
  token_payout INTEGER NOT NULL CHECK (token_payout > 0),
  estimated_hours INTEGER NOT NULL DEFAULT 4 CHECK (estimated_hours > 0),
  description TEXT NOT NULL,
  milestones JSONB NOT NULL DEFAULT '[]',
  rubric JSONB NOT NULL DEFAULT '[]',
  reflection_questions JSONB NOT NULL DEFAULT '[]',
  badge_id UUID REFERENCES skill_badges(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS project_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES mock_projects(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'Enrolled' CHECK (status IN ('Enrolled', 'Submitted', 'Completed')),
  completed_milestones JSONB NOT NULL DEFAULT '[]',
  paid_out BOOLEAN NOT NULL DEFAULT FALSE,
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  UNIQUE (user_id, project_id)
);

CREATE TABLE IF NOT EXISTS project_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES project_enrollments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES mock_projects(id) ON DELETE CASCADE,
  repo_url TEXT,
  screenshot_urls JSONB NOT NULL DEFAULT '[]',
  design_rationale TEXT,
  reflection_answers JSONB NOT NULL DEFAULT '[]',
  commit_count INTEGER NOT NULL DEFAULT 0,
  distinct_commit_days INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(40) NOT NULL DEFAULT 'Pending_AI_Audit' CHECK (
    status IN (
      'Pending_AI_Audit',
      'AI_Rejected',
      'AI_UNAVAILABLE_PENDING_MANUAL_CHECK',
      'Awaiting_Peer_Review',
      'Under_Manual_Review',
      'Approved',
      'Verified_By_AI_Fallback'
    )
  ),
  peer_review_deadline TIMESTAMPTZ,
  tokens_awarded INTEGER NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS peer_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL REFERENCES project_submissions(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rubric_scores JSONB NOT NULL DEFAULT '{}',
  comment TEXT NOT NULL,
  decision VARCHAR(20) NOT NULL CHECK (decision IN ('Approve', 'RequestChanges')),
  authenticity_status VARCHAR(40) NOT NULL DEFAULT 'Pending_AI_Audit' CHECK (
    authenticity_status IN (
      'Pending_AI_Audit',
      'Verified',
      'Flagged',
      'AI_UNAVAILABLE_PENDING_MANUAL_CHECK',
      'Under_Manual_Review',
      'Approved',
      'Rejected'
    )
  ),
  reward_paid BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (submission_id, reviewer_id)
);

-- ============================================================
-- 3. MODULE B: PEER SKILLSWAP MARKETPLACE & ESCROW
-- ============================================================

CREATE TABLE IF NOT EXISTS listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_type VARCHAR(10) NOT NULL CHECK (listing_type IN ('REQUEST', 'OFFER')),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  category VARCHAR(20) NOT NULL CHECK (category IN ('Backend', 'Frontend', 'Database', 'UI/UX')),
  acceptance_criteria TEXT NOT NULL,
  effort_tier INTEGER NOT NULL CHECK (effort_tier IN (1, 2, 3)),
  price_tokens INTEGER NOT NULL CHECK (
    (is_mock_viva = TRUE AND price_tokens BETWEEN 8 AND 12) OR
    (effort_tier = 1 AND price_tokens BETWEEN 3 AND 5) OR
    (effort_tier = 2 AND price_tokens BETWEEN 6 AND 10) OR
    (effort_tier = 3 AND price_tokens BETWEEN 11 AND 15)
  ),
  is_mock_viva BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(15) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Fulfilled', 'Closed')),
  urgent_until TIMESTAMPTZ,
  featured_until TIMESTAMPTZ,
  ai_scoped BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS listing_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  applicant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, applicant_id)
);

CREATE TABLE IF NOT EXISTS contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  requester_id UUID NOT NULL REFERENCES users(id),
  provider_id UUID NOT NULL REFERENCES users(id),
  status VARCHAR(20) NOT NULL DEFAULT 'Open' CHECK (
    status IN ('Open', 'Assigned', 'InProgress', 'Submitted', 'Completed', 'Disputed', 'Cancelled', 'Expired')
  ),
  effort_tier INTEGER NOT NULL CHECK (effort_tier IN (1, 2, 3)),
  escrow_amount INTEGER NOT NULL CHECK (escrow_amount > 0),
  burn_fee INTEGER NOT NULL DEFAULT 0 CHECK (burn_fee >= 0),
  provider_payout INTEGER NOT NULL DEFAULT 0 CHECK (provider_payout >= 0),
  deadline_hours INTEGER NOT NULL CHECK (deadline_hours IN (24, 48, 72)),
  deadline_at TIMESTAMPTZ,
  auto_release_at TIMESTAMPTZ,
  revision_count INTEGER NOT NULL DEFAULT 0 CHECK (revision_count BETWEEN 0 AND 2),
  deliverable_url TEXT,
  deliverable_notes TEXT,
  cancel_requested_by UUID REFERENCES users(id),
  cancel_expires_at TIMESTAMPTZ,
  assigned_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (requester_id <> provider_id)
);

-- ============================================================
-- 4. MODULE C: CONTRACT-SCOPED AUDIT CHAT
-- ============================================================

CREATE TABLE IF NOT EXISTS contract_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES users(id) ON DELETE SET NULL,
  message_type VARCHAR(20) NOT NULL CHECK (message_type IN ('USER_TEXT', 'CODE_SNIPPET', 'SYSTEM_EVENT')),
  content TEXT NOT NULL,
  external_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 5. DOUBLE-ENTRY TRANSACTIONAL SKILL TOKEN LEDGER
-- ============================================================

CREATE TABLE IF NOT EXISTS ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_type VARCHAR(20) NOT NULL CHECK (
    entry_type IN (
      'GRANT',
      'MINT_PROJECT',
      'REVIEW_REWARD',
      'LOCK',
      'RELEASE',
      'REFUND',
      'BURN',
      'FLARE_BURN',
      'BOOST_BURN',
      'SHIELD_BURN',
      'SHOWCASE_BURN'
    )
  ),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  locked_after INTEGER NOT NULL CHECK (locked_after >= 0),
  reference_type VARCHAR(40),
  reference_id TEXT,
  description TEXT NOT NULL,
  idempotency_key VARCHAR(120) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 6. REVIEWS, ANTI-COLLUSION, GAMIFICATION, AI, DISPUTES
-- ============================================================

CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES users(id),
  reviewee_id UUID NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (contract_id, reviewer_id),
  CHECK (reviewer_id <> reviewee_id)
);

CREATE TABLE IF NOT EXISTS pairwise_interactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  interaction_type VARCHAR(20) NOT NULL CHECK (interaction_type IN ('CONTRACT', 'PEER_REVIEW')),
  reference_id TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (user_a < user_b)
);

CREATE TABLE IF NOT EXISTS user_streaks (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  longest_streak INTEGER NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
  shield_count INTEGER NOT NULL DEFAULT 0 CHECK (shield_count >= 0),
  last_active_week VARCHAR(12),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gamification_unlocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unlock_type VARCHAR(25) NOT NULL CHECK (
    unlock_type IN ('STREAK_SHIELD', 'URGENT_FLARE', 'OFFER_BOOST', 'SHOWCASE_UNLOCK', 'MOCK_VIVA')
  ),
  target_id TEXT,
  tokens_burned INTEGER NOT NULL DEFAULT 0 CHECK (tokens_burned >= 0),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(140) NOT NULL,
  body TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '/dashboard',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_type VARCHAR(30) NOT NULL CHECK (
    audit_type IN ('SUBMISSION_PRE_AUDIT', 'PEER_REVIEW_CHECK', 'TASK_SCOPER', 'DISPUTE_SUMMARY')
  ),
  target_type VARCHAR(30) NOT NULL,
  target_id TEXT NOT NULL,
  provider VARCHAR(20) NOT NULL DEFAULT 'gemini',
  status VARCHAR(40) NOT NULL DEFAULT 'Pending_AI_Audit' CHECK (
    status IN ('Pending_AI_Audit', 'Completed', 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK', 'Under_Manual_Review')
  ),
  input_summary JSONB NOT NULL DEFAULT '{}',
  result JSONB,
  score NUMERIC(5,2),
  error_message TEXT,
  contested_by UUID REFERENCES users(id),
  contest_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contract_id UUID NOT NULL UNIQUE REFERENCES contracts(id) ON DELETE CASCADE,
  raised_by UUID NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  evidence_url TEXT,
  rebuttal TEXT,
  rebuttal_by UUID REFERENCES users(id),
  rebuttal_at TIMESTAMPTZ,
  ai_summary_audit_id UUID REFERENCES ai_audits(id) ON DELETE SET NULL,
  outcome VARCHAR(20) CHECK (outcome IN ('FullRelease', 'FullRefund', 'SplitEscrow')),
  admin_note TEXT,
  resolved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- Preserve existing Contact Query feature from main
CREATE TABLE IF NOT EXISTS contact_queries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Resolved')),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE contact_queries ADD COLUMN IF NOT EXISTS status VARCHAR(12) NOT NULL DEFAULT 'Open';
ALTER TABLE contact_queries ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_unique ON users(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_project_enrollments_user ON project_enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_project_submissions_status ON project_submissions(status, peer_review_deadline);
CREATE INDEX IF NOT EXISTS idx_peer_reviews_submission ON peer_reviews(submission_id);
CREATE INDEX IF NOT EXISTS idx_listings_type_status ON listings(listing_type, status);
CREATE INDEX IF NOT EXISTS idx_listings_category ON listings(category);
CREATE INDEX IF NOT EXISTS idx_listings_boosted ON listings(featured_until DESC, urgent_until DESC);
CREATE INDEX IF NOT EXISTS idx_listing_applications_owner ON listing_applications(listing_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contracts_status_deadline ON contracts(status, deadline_at);
CREATE INDEX IF NOT EXISTS idx_contracts_auto_release ON contracts(status, auto_release_at);
CREATE INDEX IF NOT EXISTS idx_contracts_participants ON contracts(requester_id, provider_id);
CREATE INDEX IF NOT EXISTS idx_contract_messages_contract ON contract_messages(contract_id, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_user ON ledger_entries(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pairwise_lookup ON pairwise_interactions(user_a, user_b, interaction_type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_audits_target ON ai_audits(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_ai_audits_status ON ai_audits(status);
CREATE INDEX IF NOT EXISTS idx_contact_queries_status ON contact_queries(status, created_at DESC);
