-- SkillSwap Realistic Bahria University Seed Data
-- Demo password for student accounts: password123
-- Demo password for admin account:   admin123

DO $$
DECLARE
  v_admin UUID := '00000000-0000-4000-8000-000000000001';
  v_saad UUID := '00000000-0000-4000-8000-000000000002';
  v_shahzeb UUID := '00000000-0000-4000-8000-000000000003';
  v_ayesha UUID := '00000000-0000-4000-8000-000000000004';
  v_bilal UUID := '00000000-0000-4000-8000-000000000005';
  v_hina UUID := '00000000-0000-4000-8000-000000000006';

  v_badge_backend UUID := '10000000-0000-4000-8000-000000000001';
  v_badge_frontend UUID := '10000000-0000-4000-8000-000000000002';
  v_badge_db UUID := '10000000-0000-4000-8000-000000000003';
  v_badge_uiux UUID := '10000000-0000-4000-8000-000000000004';

  v_proj_backend UUID := '20000000-0000-4000-8000-000000000001';
  v_proj_frontend UUID := '20000000-0000-4000-8000-000000000002';
  v_proj_db UUID := '20000000-0000-4000-8000-000000000003';
  v_proj_uiux UUID := '20000000-0000-4000-8000-000000000004';

  v_enr_saad_db UUID := '30000000-0000-4000-8000-000000000001';
  v_enr_shahzeb_be UUID := '30000000-0000-4000-8000-000000000002';
  v_sub_shahzeb UUID := '31000000-0000-4000-8000-000000000001';

  v_list_req1 UUID := '40000000-0000-4000-8000-000000000001';
  v_list_req2 UUID := '40000000-0000-4000-8000-000000000002';
  v_list_offer1 UUID := '40000000-0000-4000-8000-000000000003';
  v_list_offer2 UUID := '40000000-0000-4000-8000-000000000004';
  v_list_viva UUID := '40000000-0000-4000-8000-000000000005';

  v_contract_active UUID := '50000000-0000-4000-8000-000000000001';
  v_contract_done UUID := '50000000-0000-4000-8000-000000000002';

  -- Bcrypt hashes ($2b$10$...) generated deterministically for local dev
  v_student_hash TEXT := '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
  v_admin_hash TEXT := '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';
BEGIN
  IF EXISTS (SELECT 1 FROM users) THEN
    RETURN;
  END IF;

  -- Note: seed users also get valid bcrypt hashes synced by server/db/init.js if run via npm run db:seed.
  INSERT INTO users (id, role, full_name, email, password_hash, enrollment_id, batch, bio, skills, available_tokens, locked_tokens, completion_rate, email_verified)
  VALUES
    (v_admin, 'ADMIN', 'SkillSwap Admin', 'admin@student.bahria.edu.pk', v_admin_hash, 'BU-ADMIN-001', 'Faculty', 'Platform administrator for Bahria University SEL-311.', ARRAY['Administration'], 0, 0, 100.00, TRUE),
    (v_saad, 'USER', 'Saad Ali Bajwa', '02-131232-078@student.bahria.edu.pk', v_student_hash, '02-131232-078', 'Fall 2023', 'Backend and PostgreSQL engineer focusing on clean API architecture.', ARRAY['Node.js', 'PostgreSQL', 'Express', 'REST APIs'], 24, 6, 98.00, TRUE),
    (v_shahzeb, 'USER', 'M. Shahzeb Qamar', '02-131232-066@student.bahria.edu.pk', v_student_hash, '02-131232-066', 'Fall 2023', 'Frontend developer crafting responsive React and Tailwind dashboards.', ARRAY['React', 'Tailwind CSS', 'JavaScript', 'UI/UX'], 28, 0, 100.00, TRUE),
    (v_ayesha, 'USER', 'Ayesha Siddiqui', '02-131232-041@student.bahria.edu.pk', v_student_hash, '02-131232-041', 'Fall 2023', 'UI/UX designer focused on accessibility and design systems.', ARRAY['Figma', 'UI/UX', 'Wireframing'], 22, 0, 96.00, TRUE),
    (v_bilal, 'USER', 'Bilal Mahmood', '02-131232-019@student.bahria.edu.pk', v_student_hash, '02-131232-019', 'Spring 2024', 'Database enthusiast learning indexing, views, and transactions.', ARRAY['SQL', 'PostgreSQL', 'ERD'], 18, 0, 94.00, TRUE),
    (v_hina, 'USER', 'Hina Tariq', '02-131232-052@student.bahria.edu.pk', v_student_hash, '02-131232-052', 'Fall 2022', 'Senior student mentoring mock vivas and full-stack code reviews.', ARRAY['Node.js', 'React', 'System Design', 'PostgreSQL'], 35, 0, 100.00, TRUE);

  INSERT INTO skill_badges (id, code, name, category, description, icon)
  VALUES
    (v_badge_backend, 'BACKEND_ARCHITECT', 'Verified Backend Builder', 'Backend', 'Completed the RESTful API & Auth Mock Project track.', 'server'),
    (v_badge_frontend, 'FRONTEND_CRAFT', 'Verified Frontend Specialist', 'Frontend', 'Completed the Interactive React Dashboard track.', 'layout'),
    (v_badge_db, 'DB_GUARDIAN', 'Verified Database Engineer', 'Database', 'Completed the Normalized PostgreSQL Ledger track.', 'database'),
    (v_badge_uiux, 'UIUX_SYSTEMS', 'Verified UI/UX Designer', 'UI/UX', 'Completed the Campus App Design System track.', 'palette');

  INSERT INTO mock_projects (id, slug, title, track_type, category, difficulty, token_payout, estimated_hours, description, milestones, rubric, reflection_questions, badge_id)
  VALUES
    (
      v_proj_backend, 'express-auth-api', 'Build a Layered Express & JWT Auth API', 'CODING', 'Backend', 'Starter', 12, 4,
      'Create a clean Controller -> Service -> Repository Node.js/Express API with bcrypt hashing, JWT auth, RBAC middleware, and centralized error handling.',
      '["Set up Express project with Controller-Service-Repository folders", "Implement bcrypt register/login + JWT middleware", "Add typed error handling and at least 5 unit/integration tests", "Push >= 3 distinct commits across time with README setup notes"]'::jsonb,
      '["Layer separation (Controller/Service/Repository)", "Security (hashing, env secrets, input validation)", "Error handling & test coverage", "README clarity & commit hygiene"]'::jsonb,
      '["Why did you separate controllers from services?", "How do you prevent credential leaks and invalid input crashes?", "What trade-off did you make in your authentication design?"]'::jsonb,
      v_badge_backend
    ),
    (
      v_proj_frontend, 'react-analytics-dashboard', 'Craft a Responsive React & Tailwind Dashboard', 'CODING', 'Frontend', 'Intermediate', 15, 6,
      'Build a responsive dark-mode dashboard with client-side filtering, loading/error states, accessible forms, and reusable UI components.',
      '["Design reusable card, badge, modal, and table primitives", "Implement search, filtering, and pagination state", "Handle empty, loading, and API error states gracefully", "Verify responsive layouts on mobile and desktop"]'::jsonb,
      '["Component reusability & prop design", "State management & error boundaries", "Accessibility (labels, focus, contrast)", "Responsive CSS polish"]'::jsonb,
      '["How did you structure reusable components to avoid duplication?", "How do you prevent stale async responses from overwriting UI state?", "Which accessibility improvement mattered most?"]'::jsonb,
      v_badge_frontend
    ),
    (
      v_proj_db, 'postgres-escrow-ledger', 'Design a Normalized PostgreSQL Escrow Ledger', 'DATABASE', 'Database', 'Capstone', 18, 8,
      'Author a normalized PostgreSQL schema with CHECK constraints, foreign keys, indexes, and a transactional double-entry ledger preventing negative balances and double-spending.',
      '["Design 3NF schema with foreign keys and CHECK constraints", "Implement SELECT ... FOR UPDATE balance lock function", "Write composite indexes for hot query paths", "Document concurrency & rollback test results"]'::jsonb,
      '["Normalization & referential integrity", "Transactional safety (FOR UPDATE & atomicity)", "Check constraints & idempotency keys", "Index selection & query performance"]'::jsonb,
      '["How does SELECT ... FOR UPDATE prevent concurrent double-spending?", "Why use an append-only ledger table alongside cached wallet columns?", "Which constraint saved you from an invalid state during testing?"]'::jsonb,
      v_badge_db
    ),
    (
      v_proj_uiux, 'campus-mobile-design-system', 'Design a Campus Micro-Service UI/UX System', 'DESIGN', 'UI/UX', 'Starter', 10, 4,
      'Submit 2-4 exported PNG screens (dashboard, contract workspace, mobile view) and a clear design rationale explaining typography, hierarchy, and escrow trust cues.',
      '["Define color tokens, typography scale, and spacing grid", "Export 2-4 crisp PNG screens covering key flows", "Document trust cues for escrow & timer states", "Write a concise design rationale referencing usability heuristics"]'::jsonb,
      '["Visual hierarchy & dark-mode contrast", "Consistency of design tokens", "Clarity of escrow/status affordances", "Depth of written design rationale"]'::jsonb,
      '["How do your visual cues communicate escrow safety?", "Why did you choose this contrast ratio and palette?", "What would you iterate on after student usability testing?"]'::jsonb,
      v_badge_uiux
    );

  INSERT INTO project_enrollments (id, user_id, project_id, status, completed_milestones, paid_out, completed_at)
  VALUES
    (v_enr_saad_db, v_saad, v_proj_db, 'Completed', '["Design 3NF schema with foreign keys and CHECK constraints", "Implement SELECT ... FOR UPDATE balance lock function", "Write composite indexes for hot query paths", "Document concurrency & rollback test results"]'::jsonb, TRUE, NOW() - INTERVAL '10 days'),
    (v_enr_shahzeb_be, v_shahzeb, v_proj_backend, 'Submitted', '["Set up Express project with Controller-Service-Repository folders", "Implement bcrypt register/login + JWT middleware"]'::jsonb, FALSE, NULL);

  INSERT INTO user_badges (user_id, badge_id, awarded_at)
  VALUES (v_saad, v_badge_db, NOW() - INTERVAL '10 days');

  INSERT INTO project_submissions (id, enrollment_id, user_id, project_id, repo_url, reflection_answers, commit_count, distinct_commit_days, status, peer_review_deadline)
  VALUES (
    v_sub_shahzeb, v_enr_shahzeb_be, v_shahzeb, v_proj_backend,
    'https://github.com/Tech-Zaibi/SillSwap',
    '["Controllers handle HTTP only while services own business logic.", "We hash passwords with bcrypt and validate inputs before calling repositories.", "Stateless JWTs simplify horizontal scaling."]'::jsonb,
    5, 3, 'Awaiting_Peer_Review', NOW() + INTERVAL '36 hours'
  );

  INSERT INTO listings (id, listing_type, owner_id, title, description, category, acceptance_criteria, effort_tier, price_tokens, is_mock_viva, status, urgent_until, featured_until)
  VALUES
    (v_list_req1, 'REQUEST', v_saad, 'Debug responsive navbar wrapping on mobile viewports', 'Need a quick CSS/Tailwind pass to keep nav actions aligned cleanly below 768px.', 'Frontend', 'No horizontal overflow at 375px width; accessible focus states preserved.', 2, 6, FALSE, 'Active', NOW() + INTERVAL '10 hours', NULL),
    (v_list_req2, 'REQUEST', v_bilal, 'Review my PostgreSQL normalization for Library schema', 'Looking for feedback on 3NF decomposition and foreign key indexes before submission.', 'Database', 'Written notes covering 3NF anomalies and at least 3 index recommendations.', 1, 4, FALSE, 'Active', NULL, NULL),
    (v_list_offer1, 'OFFER', v_shahzeb, 'Tailwind Dark-Mode Component Polish (1 hr)', 'I will restyle up to 3 React components into a clean dark charcoal & crystal blue aesthetic.', 'Frontend', 'Consistent spacing, hover transitions, and mobile responsiveness.', 2, 8, FALSE, 'Active', NULL, NOW() + INTERVAL '40 hours'),
    (v_list_offer2, 'OFFER', v_ayesha, 'Figma Wireframe & UX Heuristic Critique', 'Actionable usability feedback on your campus app screens with annotated notes.', 'UI/UX', 'Minimum 6 prioritized UX improvements covering hierarchy and contrast.', 1, 5, FALSE, 'Active', NULL, NULL),
    (v_list_viva, 'OFFER', v_hina, 'Boss-Level Mock Viva Arena: Full-Stack Defense', '1-on-1 45-minute mock defense covering OOP patterns, SQL transactions, and API security.', 'Backend', 'Structured rubric scorecard plus 5 follow-up viva questions.', 2, 10, TRUE, 'Active', NULL, NOW() + INTERVAL '48 hours');

  INSERT INTO contracts (id, listing_id, requester_id, provider_id, status, effort_tier, escrow_amount, burn_fee, provider_payout, deadline_hours, deadline_at, assigned_at)
  VALUES
    (v_contract_active, v_list_req1, v_saad, v_shahzeb, 'InProgress', 2, 6, 1, 5, 48, NOW() + INTERVAL '32 hours', NOW() - INTERVAL '16 hours'),
    (v_contract_done, v_list_offer2, v_bilal, v_ayesha, 'Completed', 1, 5, 0, 5, 24, NOW() - INTERVAL '35 days', NOW() - INTERVAL '36 days');

  INSERT INTO contract_messages (contract_id, sender_id, message_type, content, external_url, created_at)
  VALUES
    (v_contract_active, NULL, 'SYSTEM_EVENT', 'Contract assigned. 6 tokens locked in escrow (48h deadline).', NULL, NOW() - INTERVAL '16 hours'),
    (v_contract_active, v_saad, 'USER_TEXT', 'Thanks for picking this up! The issue shows up right around 640px–760px.', NULL, NOW() - INTERVAL '15 hours'),
    (v_contract_active, v_shahzeb, 'CODE_SNIPPET', E'```jsx\n<div className="flex flex-wrap items-center gap-3 lg:flex-nowrap">\n```', NULL, NOW() - INTERVAL '14 hours'),
    (v_contract_done, NULL, 'SYSTEM_EVENT', 'Contract completed. 5 tokens released to provider.', NULL, NOW() - INTERVAL '34 days');

  INSERT INTO reviews (contract_id, reviewer_id, reviewee_id, rating, comment)
  VALUES (v_contract_done, v_bilal, v_ayesha, 5, 'Clear, practical UX notes that saved us hours during polish.');

  INSERT INTO ledger_entries (user_id, entry_type, amount, balance_after, locked_after, reference_type, reference_id, description, idempotency_key)
  VALUES
    (v_saad, 'GRANT', 12, 12, 0, 'SIGNUP', v_saad::text, 'Verified Bahria student starter grant', 'seed-grant-saad'),
    (v_saad, 'MINT_PROJECT', 18, 30, 0, 'MOCK_PROJECT', v_proj_db::text, 'Completed Capstone: Design a Normalized PostgreSQL Escrow Ledger', 'seed-mint-saad-db'),
    (v_saad, 'LOCK', -6, 24, 6, 'CONTRACT', v_contract_active::text, 'Escrow locked for responsive navbar debug', 'seed-lock-active'),
    (v_shahzeb, 'GRANT', 12, 12, 0, 'SIGNUP', v_shahzeb::text, 'Verified Bahria student starter grant', 'seed-grant-shahzeb'),
    (v_shahzeb, 'REVIEW_REWARD', 16, 28, 0, 'SEED', 'seed-reviews', 'Peer review & completed contracts summary', 'seed-review-shahzeb'),
    (v_ayesha, 'GRANT', 17, 17, 0, 'SIGNUP', v_ayesha::text, 'Verified Bahria student starter grant', 'seed-grant-ayesha'),
    (v_ayesha, 'RELEASE', 5, 22, 0, 'CONTRACT', v_contract_done::text, 'Escrow payout for Figma critique', 'seed-release-done'),
    (v_bilal, 'GRANT', 23, 23, 0, 'SIGNUP', v_bilal::text, 'Verified Bahria student starter grant', 'seed-grant-bilal'),
    (v_bilal, 'LOCK', -5, 18, 0, 'CONTRACT', v_contract_done::text, 'Escrow locked for Figma critique', 'seed-lock-done'),
    (v_hina, 'GRANT', 35, 35, 0, 'SIGNUP', v_hina::text, 'Senior mentor starter balance', 'seed-grant-hina');

  INSERT INTO user_streaks (user_id, current_streak, longest_streak, shield_count, last_active_week)
  VALUES
    (v_saad, 4, 6, 1, TO_CHAR(NOW(), 'IYYY-"W"IW')),
    (v_shahzeb, 3, 5, 0, TO_CHAR(NOW(), 'IYYY-"W"IW')),
    (v_ayesha, 2, 4, 1, TO_CHAR(NOW(), 'IYYY-"W"IW')),
    (v_bilal, 1, 2, 0, TO_CHAR(NOW(), 'IYYY-"W"IW')),
    (v_hina, 5, 8, 2, TO_CHAR(NOW(), 'IYYY-"W"IW'));

  INSERT INTO notifications (user_id, title, body, link)
  VALUES
    (v_saad, 'Active contract in progress', 'M. Shahzeb Qamar shared a code snippet on your navbar task.', '/contracts/' || v_contract_active::text),
    (v_hina, 'Peer review available (+2 Tokens)', 'A Backend Mock Project submission is awaiting review.', '/projects');
END $$;
