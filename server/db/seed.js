import bcrypt from 'bcryptjs';

const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const ago = (n) => new Date(Date.now() - n * 86400000).toISOString();

export async function seedIfEmpty(db) {
  const existing = await db.one('SELECT COUNT(*) AS count FROM users');
  if (Number(existing?.count || 0) > 0) return false;

  const memberHash = bcrypt.hashSync('password123', 10);
  const adminHash = bcrypt.hashSync('admin123', 10);

  await db.transaction(async (tx) => {
    const users = [
      { id: 'u_admin', role: 'admin', name: 'Admin', email: 'admin@skillswap.com', passwordHash: adminHash, skills: [], bio: '', university: 'SkillSwap Administration', department: '', available: 0, locked: 0, age: 60 },
      { id: 'u_ali', role: 'user', name: 'Ali Raza', email: 'ali@demo.com', passwordHash: memberHash, skills: ['Python', 'Django', 'SQL'], bio: 'Backend student who loves clean APIs.', university: 'NUST', department: 'Computer Science', available: 5, locked: 5, age: 30 },
      { id: 'u_sara', role: 'user', name: 'Sara Khan', email: 'sara@demo.com', passwordHash: memberHash, skills: ['Figma', 'UI/UX', 'Branding'], bio: 'Designer building a portfolio.', university: 'FAST-NUCES', department: 'Software Engineering', available: 7, locked: 0, age: 30 },
      { id: 'u_hamza', role: 'user', name: 'Hamza Malik', email: 'hamza@demo.com', passwordHash: memberHash, skills: ['React', 'JavaScript', 'CSS'], bio: 'Frontend developer.', university: 'LUMS', department: 'Computer Science', available: 6, locked: 4, age: 30 },
      { id: 'u_ayesha', role: 'user', name: 'Ayesha Noor', email: 'ayesha@demo.com', passwordHash: memberHash, skills: ['Excel', 'Data analysis', 'Technical writing'], bio: 'Loves spreadsheets and clear docs.', university: 'IBA Karachi', department: 'Data Science', available: 13, locked: 0, age: 30 },
      { id: 'u_bilal', role: 'user', name: 'Bilal Ahmed', email: 'bilal@demo.com', passwordHash: memberHash, skills: ['Java', 'Spring Boot', 'MySQL'], bio: 'Learning backend engineering.', university: 'UET Lahore', department: 'Computer Engineering', available: 10, locked: 0, age: 30 },
      { id: 'u_zara', role: 'user', name: 'Zara Iqbal', email: 'zara@demo.com', passwordHash: memberHash, skills: ['Photoshop', 'Illustrator', 'Logo design'], bio: 'Graphic designer.', university: 'NCA', department: 'Communication Design', available: 10, locked: 0, age: 30 },
    ];

    for (const u of users) {
      await tx.query(
        'INSERT INTO users (id, role, name, email, password_hash, bio, university, department, avatar, suspended, email_verified, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)',
        [u.id, u.role, u.name, u.email, u.passwordHash, u.bio, u.university, u.department, null, tx.bool(false), tx.bool(true), ago(u.age)]
      );
      await tx.query(
        'INSERT INTO wallets (user_id, available, locked) VALUES ($1, $2, $3)',
        [u.id, u.available, u.locked]
      );
      for (const skill of u.skills) {
        await tx.query('INSERT INTO user_skills (user_id, skill) VALUES ($1, $2)', [u.id, skill]);
      }
    }

    const baseTask = (id, requesterId, title, category, reward, extra = {}) => ({
      id,
      requesterId,
      providerId: extra.providerId || null,
      title,
      category,
      reward,
      description: extra.description || `${title}. Please reply with your experience and how long you think it will take. Clear communication is appreciated.`,
      deliverables: extra.deliverables || 'Working files plus a short note explaining what you did.',
      acceptanceCriteria: extra.acceptanceCriteria || 'The result matches the requested deliverables and is ready for requester review.',
      estimatedHours: extra.estimatedHours || 8,
      deadline: day(extra.days ?? 7),
      status: extra.status || 'Open',
      revisionCount: extra.revisionCount || 0,
      revisionNote: extra.revisionNote || null,
      reviewed: Boolean(extra.reviewed),
      acceptedAt: extra.acceptedAt || null,
      startedAt: extra.startedAt || null,
      reviewDeadlineAt: extra.reviewDeadlineAt || null,
      createdAt: ago(extra.age ?? 1),
      history: extra.history || [{ status: 'Open', note: 'Task posted', at: ago(extra.age ?? 1) }],
    });

    const tasks = [
      baseTask('t_1', 'u_ali', 'Build a Figma prototype for a food delivery app', 'UI/UX design', 3, { days: 6 }),
      baseTask('t_2', 'u_sara', 'Fix a Python script that crashes on empty input', 'Programming', 3, { days: 3, age: 2 }),
      baseTask('t_3', 'u_hamza', 'Design a logo for a student society', 'Graphic design', 4, { days: 8, age: 0 }),
      baseTask('t_4', 'u_ayesha', 'Write SQL queries for a library database', 'Database', 4, { days: 5, age: 3 }),
      baseTask('t_5', 'u_bilal', 'Make a responsive landing page from a mockup', 'Web development', 6, { days: 10, age: 1 }),
      baseTask('t_6', 'u_zara', 'Clean and summarise a messy Excel sheet', 'Data and Excel', 2, { days: 4, age: 2 }),
      baseTask('t_7', 'u_ali', 'Proofread a 5-page project report', 'Writing and docs', 2, { days: 2, age: 0 }),
      baseTask('t_8', 'u_sara', 'Add form validation to a React sign-up page', 'Web development', 3, { days: 5, age: 4 }),
      baseTask('t_9', 'u_hamza', 'Design a business card and poster', 'Graphic design', 2, { days: 9, age: 5 }),
      baseTask('t_10', 'u_bilal', 'Explain and fix a Java NullPointerException', 'Programming', 2, { days: 3, age: 1 }),
      baseTask('t_11', 'u_ali', 'Create a Python script to rename 500 files', 'Programming', 5, {
        days: 4, age: 3, providerId: 'u_sara', status: 'In Progress',
        acceptedAt: ago(2), startedAt: ago(1),
        history: [
          { status: 'Open', note: 'Task posted', at: ago(3) },
          { status: 'Assigned', note: '5 tokens locked in escrow', at: ago(2) },
          { status: 'In Progress', note: 'Provider started work', at: ago(1) },
        ],
      }),
      baseTask('t_12', 'u_hamza', 'Build a React component for a pricing table', 'Web development', 4, {
        days: 2, age: 4, providerId: 'u_bilal', status: 'Submitted',
        acceptedAt: ago(3), startedAt: ago(2), reviewDeadlineAt: new Date(Date.now() + 0.8 * 86400000).toISOString(),
        history: [
          { status: 'Open', note: 'Task posted', at: ago(4) },
          { status: 'Assigned', note: '4 tokens locked in escrow', at: ago(3) },
          { status: 'In Progress', note: 'Provider started work', at: ago(2) },
          { status: 'Submitted', note: 'Work submitted', at: ago(0.2) },
        ],
      }),
      baseTask('t_13', 'u_sara', 'Convert survey results into charts', 'Data and Excel', 3, {
        days: -2, age: 9, providerId: 'u_ayesha', status: 'Completed', reviewed: true,
        history: [
          { status: 'Open', note: 'Task posted', at: ago(9) },
          { status: 'Assigned', note: '3 tokens locked in escrow', at: ago(8) },
          { status: 'In Progress', note: 'Provider started work', at: ago(7) },
          { status: 'Submitted', note: 'Work submitted', at: ago(6) },
          { status: 'Completed', note: '3 tokens released to Ayesha Noor', at: ago(5) },
        ],
      }),
    ];

    for (const t of tasks) {
      await tx.query(
        `INSERT INTO tasks (id, requester_id, provider_id, title, description, category, deliverables, acceptance_criteria, estimated_hours, reward, deadline, status, accepted_at, started_at, review_deadline_at, revision_count, revision_note, reviewed, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
        [t.id, t.requesterId, t.providerId, t.title, t.description, t.category, t.deliverables, t.acceptanceCriteria, t.estimatedHours, t.reward, t.deadline, t.status, t.acceptedAt, t.startedAt, t.reviewDeadlineAt, t.revisionCount, t.revisionNote, tx.bool(t.reviewed), t.createdAt]
      );
      for (const h of t.history) {
        await tx.query(
          'INSERT INTO task_history (task_id, status, note, created_at) VALUES ($1, $2, $3, $4)',
          [t.id, h.status, h.note, h.at]
        );
      }
    }

    for (const t of tasks.filter((task) => task.status === 'Open')) {
      await tx.query(
        'UPDATE wallets SET available = available - $1, locked = locked + $1 WHERE user_id = $2',
        [t.reward, t.requesterId]
      );
    }

    const apps = [
      ['a_1', 't_1', 'u_zara', 'I have designed three mobile app prototypes in Figma.', 'pending', ago(0.5)],
      ['a_2', 't_1', 'u_hamza', 'I can build it in a day and share the Figma file.', 'pending', ago(0.4)],
      ['a_3', 't_11', 'u_sara', 'I have done batch file scripts before.', 'accepted', ago(3)],
      ['a_4', 't_12', 'u_bilal', 'I know React hooks well.', 'accepted', ago(4)],
      ['a_5', 't_13', 'u_ayesha', 'Charts are my specialty.', 'accepted', ago(9)],
    ];
    for (const a of apps) {
      await tx.query(
        'INSERT INTO applications (id, task_id, provider_id, message, status, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
        a
      );
    }

    await tx.query(
      'INSERT INTO submissions (id, task_id, round_no, text, link, submitted_at) VALUES ($1, $2, $3, $4, $5, $6)',
      ['sub_1', 't_12', 1, 'Pricing table with three plans, responsive layout and tests.', 'https://github.com/example/pricing-table', ago(0.2)]
    );
    await tx.query(
      'INSERT INTO submissions (id, task_id, round_no, text, link, submitted_at) VALUES ($1, $2, $3, $4, $5, $6)',
      ['sub_2', 't_13', 1, 'Five charts and a summary sheet.', '', ago(6)]
    );

    const txs = [
      ...tasks.filter((task) => task.status === 'Open').map((task) => [
        `tx_post_${task.id}`, task.requesterId, 'locked', task.reward, task.id, `Escrow for "${task.title}"`, task.createdAt,
      ]),
      ['tx_1', 'u_ali', 'locked', 5, 't_11', 'Escrow for "Create a Python script to rename 500 files"', ago(2)],
      ['tx_2', 'u_hamza', 'locked', 4, 't_12', 'Escrow for "Build a React component for a pricing table"', ago(3)],
      ['tx_3', 'u_ayesha', 'earned', 3, 't_13', 'Completed "Convert survey results into charts"', ago(5)],
      ['tx_4', 'u_sara', 'spent', 3, 't_13', 'Paid for "Convert survey results into charts"', ago(5)],
      ...['u_ali', 'u_sara', 'u_hamza', 'u_ayesha', 'u_bilal', 'u_zara'].map((id, i) => [`tx_b${i}`, id, 'bonus', 10, null, 'Welcome bonus', ago(30)]),
    ];
    for (const item of txs) {
      await tx.query(
        'INSERT INTO transactions (id, user_id, type, amount, task_id, note, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        item
      );
    }

    await tx.query(
      'INSERT INTO reviews (id, task_id, provider_id, reviewer_id, rating, comment, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      ['r_1', 't_13', 'u_ayesha', 'u_sara', 5, 'Fast, clear and exactly what I needed.', ago(4)]
    );
    await tx.query(
      'INSERT INTO task_reviews (id, task_id, reviewer_id, reviewee_id, rating, comment, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      ['r_1', 't_13', 'u_sara', 'u_ayesha', 5, 'Fast, clear and exactly what I needed.', ago(4)]
    );

    await tx.query(
      'INSERT INTO notifications (id, user_id, text, link, is_read, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      ['n_1', 'u_ali', 'Zara Iqbal applied to "Build a Figma prototype for a food delivery app".', '/tasks/t_1', tx.bool(false), ago(0.5)]
    );
    await tx.query(
      'INSERT INTO notifications (id, user_id, text, link, is_read, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
      ['n_2', 'u_hamza', 'Work was submitted for "Build a React component for a pricing table". Please review it.', '/tasks/t_12', tx.bool(false), ago(0.2)]
    );
  });

  return true;
}
