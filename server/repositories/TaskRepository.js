import { BaseRepository, toIso } from './BaseRepository.js';

export class TaskRepository extends BaseRepository {
  async #hydrate(rows, tx) {
    if (!rows.length) return [];
    const c = this.client(tx);
    const ids = rows.map((r) => r.id);
    const ph = ids.map((_, i) => `$${i + 1}`).join(', ');

    const [apps, history, submissions, disputes] = await Promise.all([
      c.query(
        `SELECT a.*, u.name AS provider_name, u.university AS provider_university
         FROM applications a
         JOIN users u ON u.id = a.provider_id
         WHERE a.task_id IN (${ph})
         ORDER BY a.created_at ASC`,
        ids
      ),
      c.query(
        `SELECT * FROM task_history
         WHERE task_id IN (${ph})
         ORDER BY id ASC`,
        ids
      ),
      c.query(
        `SELECT * FROM submissions
         WHERE task_id IN (${ph})
         ORDER BY round_no DESC, submitted_at DESC`,
        ids
      ),
      c.query(
        `SELECT * FROM disputes
         WHERE task_id IN (${ph})
         ORDER BY created_at DESC`,
        ids
      ),
    ]);

    const applicantIds = [...new Set(apps.map((a) => a.provider_id))];
    const ratingByProvider = new Map();
    const completedByProvider = new Map();
    if (applicantIds.length) {
      const appPh = applicantIds.map((_, i) => `$${i + 1}`).join(', ');
      const [ratingRows, completedRows] = await Promise.all([
        c.query(
          `SELECT reviewee_id AS provider_id, COUNT(*) AS count, AVG(rating) AS average
           FROM task_reviews
           WHERE reviewee_id IN (${appPh})
           GROUP BY reviewee_id`,
          applicantIds
        ),
        c.query(
          `SELECT provider_id, COUNT(*) AS count
           FROM tasks
           WHERE status = 'Completed' AND provider_id IN (${appPh})
           GROUP BY provider_id`,
          applicantIds
        ),
      ]);
      for (const r of ratingRows) {
        ratingByProvider.set(r.provider_id, {
          average: Math.round(Number(r.average) * 10) / 10,
          count: Number(r.count),
        });
      }
      for (const r of completedRows) {
        completedByProvider.set(r.provider_id, Number(r.count));
      }
    }

    const latestSubByTask = new Map();
    for (const s of submissions) {
      if (!latestSubByTask.has(s.task_id)) latestSubByTask.set(s.task_id, s);
    }

    const latestSubIds = [...latestSubByTask.values()].map((s) => s.id);
    const filesBySub = new Map();
    if (latestSubIds.length) {
      const subPh = latestSubIds.map((_, i) => `$${i + 1}`).join(', ');
      const fileRows = await c.query(
        `SELECT * FROM submission_files WHERE submission_id IN (${subPh})`,
        latestSubIds
      );
      for (const f of fileRows) {
        if (!filesBySub.has(f.submission_id)) filesBySub.set(f.submission_id, []);
        filesBySub.get(f.submission_id).push({
          id: f.id,
          name: f.name,
          size: Number(f.size),
          type: f.mime_type,
        });
      }
    }

    const appsByTask = new Map();
    for (const a of apps) {
      if (!appsByTask.has(a.task_id)) appsByTask.set(a.task_id, []);
      const rating = ratingByProvider.get(a.provider_id) || { average: 0, count: 0 };
      appsByTask.get(a.task_id).push({
        id: a.id,
        providerId: a.provider_id,
        providerName: a.provider_name,
        providerUniversity: a.provider_university || '',
        providerRating: rating.average,
        providerReviewCount: rating.count,
        providerCompletedCount: completedByProvider.get(a.provider_id) || 0,
        message: a.message,
        status: a.status,
        createdAt: toIso(a.created_at),
      });
    }

    const historyByTask = new Map();
    for (const h of history) {
      if (!historyByTask.has(h.task_id)) historyByTask.set(h.task_id, []);
      historyByTask.get(h.task_id).push({
        status: h.status,
        note: h.note,
        at: toIso(h.created_at),
      });
    }

    const latestDisputeByTask = new Map();
    for (const d of disputes) {
      if (!latestDisputeByTask.has(d.task_id)) latestDisputeByTask.set(d.task_id, d);
    }

    return rows.map((t) => {
      const sub = latestSubByTask.get(t.id);
      const dispute = latestDisputeByTask.get(t.id);
      return {
        id: t.id,
        title: t.title,
        description: t.description,
        category: t.category,
        deliverables: t.deliverables,
        acceptanceCriteria: t.acceptance_criteria || '',
        estimatedHours: Number(t.estimated_hours || 1),
        reward: Number(t.reward),
        escrowReserved: Boolean(t.escrow_reserved),
        deadline: t.deadline,
        acceptedAt: toIso(t.accepted_at),
        startedAt: toIso(t.started_at),
        reviewDeadlineAt: toIso(t.review_deadline_at),
        reviewRemindedAt: toIso(t.review_reminded_at),
        reviewEscalatedAt: toIso(t.review_escalated_at),
        requesterId: t.requester_id,
        requesterName: t.requester_name,
        providerId: t.provider_id || null,
        providerName: t.provider_name || null,
        status: t.status,
        applications: appsByTask.get(t.id) || [],
        submission: sub
          ? {
              id: sub.id,
              roundNo: Number(sub.round_no),
              text: sub.text,
              link: sub.link || '',
              files: filesBySub.get(sub.id) || [],
              submittedAt: toIso(sub.submitted_at),
            }
          : null,
        revisionCount: Number(t.revision_count),
        revisionNote: t.revision_note || null,
        disputeReason: dispute?.reason || null,
        disputeEvidenceLink: dispute?.evidence_link || '',
        disputedBy: dispute?.raised_by || null,
        disputeRebuttal: dispute?.rebuttal || null,
        disputeRebuttalEvidenceLink: dispute?.rebuttal_evidence_link || '',
        disputeRebuttalBy: dispute?.rebuttal_by || null,
        disputeRebuttalAt: toIso(dispute?.rebuttal_at),
        disputeRebuttalDeadlineAt: toIso(dispute?.rebuttal_deadline_at),
        resolution: dispute?.resolution || null,
        providerShare: dispute?.provider_share !== null && dispute?.provider_share !== undefined ? Number(dispute.provider_share) : null,
        resolutionNote: dispute?.resolution_note || null,
        reviewed: Boolean(t.reviewed),
        createdAt: toIso(t.created_at),
        history: historyByTask.get(t.id) || [],
      };
    });
  }

  async findById(id, tx, { forUpdate = false } = {}) {
    const c = this.client(tx);
    const lockSql = forUpdate ? ' FOR UPDATE OF t' : '';
    const row = await c.one(
      `SELECT t.*, req.name AS requester_name, prov.name AS provider_name
       FROM tasks t
       JOIN users req ON req.id = t.requester_id
       LEFT JOIN users prov ON prov.id = t.provider_id
       WHERE t.id = $1${lockSql}`,
      [id]
    );
    if (!row) return null;
    const [hydrated] = await this.#hydrate([row], c);
    return hydrated;
  }

  async create(task, tx) {
    const c = this.client(tx);
    await c.query(
      `INSERT INTO tasks (id, requester_id, provider_id, title, description, category, deliverables, acceptance_criteria, estimated_hours, reward, escrow_reserved, deadline, status, revision_count, revision_note, reviewed, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        task.id,
        task.requesterId,
        null,
        task.title,
        task.description,
        task.category,
        task.deliverables,
        task.acceptanceCriteria,
        task.estimatedHours,
        task.reward,
        c.bool(true),
        task.deadline,
        task.status,
        0,
        null,
        c.bool(false),
        task.createdAt,
      ]
    );
    await c.query(
      'INSERT INTO task_history (task_id, status, note, created_at) VALUES ($1, $2, $3, $4)',
      [task.id, task.status, 'Task posted', task.createdAt]
    );
    return this.findById(task.id, c);
  }

  async updateOpenTask(taskId, { title, description, category, deliverables, acceptanceCriteria, estimatedHours, reward, deadline }, at, tx) {
    const c = this.client(tx);
    await c.query(
      `UPDATE tasks
       SET title = $1, description = $2, category = $3, deliverables = $4,
           acceptance_criteria = $5, estimated_hours = $6, reward = $7, escrow_reserved = $8
       WHERE id = $9`,
      [title, description, category, deliverables, acceptanceCriteria, estimatedHours, reward, c.bool(true), taskId]
    );
    await c.query(
      'INSERT INTO task_history (task_id, status, note, created_at) VALUES ($1, $2, $3, $4)',
      [taskId, 'Open', 'Task details updated', at]
    );
    return this.findById(taskId, c);
  }

  async listPaged({ search = '', category = '', minReward = '', maxReward = '', sort = 'newest', status = 'Open', skills = [], limit, offset = 0 } = {}, tx) {
    const c = this.client(tx);
    const conditions = [];
    const params = [];
    const pushParam = (val) => {
      params.push(val);
      return `$${params.length}`;
    };

    if (status) {
      conditions.push(`t.status = ${pushParam(status)}`);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      const p = pushParam(`%${q}%`);
      conditions.push(`(LOWER(t.title) LIKE ${p} OR LOWER(t.description) LIKE ${p} OR LOWER(t.category) LIKE ${p})`);
    }
    if (category) {
      conditions.push(`t.category = ${pushParam(category)}`);
    }
    if (minReward !== '' && minReward !== undefined && minReward !== null) {
      conditions.push(`t.reward >= ${pushParam(Number(minReward))}`);
    }
    if (maxReward !== '' && maxReward !== undefined && maxReward !== null) {
      conditions.push(`t.reward <= ${pushParam(Number(maxReward))}`);
    }
    if (Array.isArray(skills) && skills.length > 0) {
      const skillClauses = skills.map((s) => {
        const p = pushParam(`%${s.trim().toLowerCase()}%`);
        return `(LOWER(t.title) LIKE ${p} OR LOWER(t.description) LIKE ${p} OR LOWER(t.category) LIKE ${p})`;
      });
      conditions.push(`(${skillClauses.join(' OR ')})`);
    }

    const orderBy = {
      newest: 't.created_at DESC, t.id DESC',
      rewardHigh: 't.reward DESC, t.created_at DESC',
      rewardLow: 't.reward ASC, t.created_at DESC',
      deadline: 't.deadline ASC, t.created_at DESC',
    }[sort] || 't.created_at DESC, t.id DESC';

    const whereSql = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = await c.one(`SELECT COUNT(*) AS total FROM tasks t ${whereSql}`, params);
    const total = Number(countRow?.total || 0);

    let limitSql = '';
    const queryParams = [...params];
    if (limit !== undefined && limit !== null && Number(limit) > 0) {
      queryParams.push(Number(limit));
      limitSql += ` LIMIT $${queryParams.length}`;
      queryParams.push(Math.max(0, Number(offset || 0)));
      limitSql += ` OFFSET $${queryParams.length}`;
    }

    const rows = await c.query(
      `SELECT t.*, req.name AS requester_name, prov.name AS provider_name
       FROM tasks t
       JOIN users req ON req.id = t.requester_id
       LEFT JOIN users prov ON prov.id = t.provider_id
       ${whereSql}
       ORDER BY ${orderBy}${limitSql}`,
      queryParams
    );
    const tasks = await this.#hydrate(rows, c);
    return { tasks, total };
  }

  async list(filters = {}, tx) {
    const { tasks } = await this.listPaged(filters, tx);
    return tasks;
  }

  async listAll(tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT t.*, req.name AS requester_name, prov.name AS provider_name
       FROM tasks t
       JOIN users req ON req.id = t.requester_id
       LEFT JOIN users prov ON prov.id = t.provider_id
       ORDER BY t.created_at DESC, t.id DESC`
    );
    return this.#hydrate(rows, c);
  }

  async listForUser(userId, tx) {
    const c = this.client(tx);
    const rows = await c.query(
      `SELECT DISTINCT t.*, req.name AS requester_name, prov.name AS provider_name
       FROM tasks t
       JOIN users req ON req.id = t.requester_id
       LEFT JOIN users prov ON prov.id = t.provider_id
       LEFT JOIN applications a ON a.task_id = t.id
       WHERE t.requester_id = $1 OR t.provider_id = $2 OR a.provider_id = $3
       ORDER BY t.created_at DESC, t.id DESC`,
      [userId, userId, userId]
    );
    return this.#hydrate(rows, c);
  }

  async listDueStartTaskIds(cutoff) {
    return this.client().query(
      "SELECT id FROM tasks WHERE status = 'Assigned' AND accepted_at <= $1",
      [cutoff]
    ).then((rows) => rows.map((row) => row.id));
  }

  async listDueReviewTaskIds(now, escalationCutoff) {
    return this.client().query(
      `SELECT id FROM tasks
       WHERE status = 'Submitted' AND review_deadline_at <= $1
         AND (review_reminded_at IS NULL OR (review_reminded_at <= $2 AND review_escalated_at IS NULL))`,
      [now, escalationCutoff]
    ).then((rows) => rows.map((row) => row.id));
  }

  async addApplication({ id, taskId, providerId, message, createdAt }, tx) {
    const c = this.client(tx);
    await c.query(
      `INSERT INTO applications (id, task_id, provider_id, message, status, created_at)
       VALUES ($1, $2, $3, $4, 'pending', $5)`,
      [id, taskId, providerId, message, createdAt]
    );
  }

  async removeApplication(taskId, providerId, tx) {
    const c = this.client(tx);
    await c.query(
      "DELETE FROM applications WHERE task_id = $1 AND provider_id = $2 AND status = 'pending'",
      [taskId, providerId]
    );
  }

  async acceptApplication(taskId, acceptedAppId, providerId, nextStatus, note, at, tx) {
    const c = this.client(tx);
    await c.query('UPDATE tasks SET provider_id = $1, status = $2, accepted_at = $3, escrow_reserved = $4 WHERE id = $5', [
      providerId, nextStatus, at, c.bool(true), taskId,
    ]);
    await c.query("UPDATE applications SET status = CASE WHEN id = $1 THEN 'accepted' ELSE 'rejected' END WHERE task_id = $2", [
      acceptedAppId,
      taskId,
    ]);
    await c.query('INSERT INTO task_history (task_id, status, note, created_at) VALUES ($1, $2, $3, $4)', [
      taskId,
      nextStatus,
      note,
      at,
    ]);
  }

  async updateStatus(taskId, nextStatus, note, at, tx, { revisionCount, revisionNote, reviewed, startedAt, reviewDeadlineAt, reviewRemindedAt, reviewEscalatedAt } = {}) {
    const c = this.client(tx);
    const sets = ['status = $1'];
    const params = [nextStatus];
    const addSet = (col, val) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (revisionCount !== undefined) addSet('revision_count', revisionCount);
    if (revisionNote !== undefined) addSet('revision_note', revisionNote);
    if (reviewed !== undefined) addSet('reviewed', c.bool(reviewed));
    if (startedAt !== undefined) addSet('started_at', startedAt);
    if (reviewDeadlineAt !== undefined) addSet('review_deadline_at', reviewDeadlineAt);
    if (reviewRemindedAt !== undefined) addSet('review_reminded_at', reviewRemindedAt);
    if (reviewEscalatedAt !== undefined) addSet('review_escalated_at', reviewEscalatedAt);

    params.push(taskId);
    await c.query(`UPDATE tasks SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    await c.query('INSERT INTO task_history (task_id, status, note, created_at) VALUES ($1, $2, $3, $4)', [
      taskId,
      nextStatus,
      note,
      at,
    ]);
  }

  async markReviewed(taskId, tx) {
    const c = this.client(tx);
    await c.query('UPDATE tasks SET reviewed = $1 WHERE id = $2', [c.bool(true), taskId]);
  }

  async saveSubmission({ id, taskId, roundNo, text, link, files, submittedAt }, tx) {
    const c = this.client(tx);
    await c.query(
      'INSERT INTO submissions (id, task_id, round_no, text, link, submitted_at) VALUES ($1, $2, $3, $4, $5, $6)',
      [id, taskId, roundNo, text, link, submittedAt]
    );
    for (const f of files) {
      await c.query(
        'INSERT INTO submission_files (id, submission_id, name, size, mime_type, storage_path) VALUES ($1, $2, $3, $4, $5, $6)',
        [f.id, id, f.name, f.size, f.type, f.storagePath]
      );
    }
  }

  async findFileById(fileId, tx) {
    const c = this.client(tx);
    return c.one(
      `SELECT sf.*, s.task_id, t.requester_id, t.provider_id
       FROM submission_files sf
       JOIN submissions s ON s.id = sf.submission_id
       JOIN tasks t ON t.id = s.task_id
       WHERE sf.id = $1`,
      [fileId]
    );
  }

  async listSubmissionFilesForTask(taskId, tx) {
    const c = this.client(tx);
    return c.query(
      `SELECT sf.*
       FROM submission_files sf
       JOIN submissions s ON s.id = sf.submission_id
       WHERE s.task_id = $1`,
      [taskId]
    );
  }

  async createDispute({ id, taskId, raisedBy, reason, evidenceLink, rebuttalDeadlineAt, createdAt }, tx) {
    const c = this.client(tx);
    await c.query(
      'INSERT INTO disputes (id, task_id, raised_by, reason, evidence_link, rebuttal_deadline_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, taskId, raisedBy, reason, evidenceLink || null, rebuttalDeadlineAt, createdAt]
    );
  }

  async addDisputeRebuttal(taskId, { rebuttal, evidenceLink, rebuttalBy, rebuttalAt }, tx) {
    const c = this.client(tx);
    await c.query(
      'UPDATE disputes SET rebuttal = $1, rebuttal_evidence_link = $2, rebuttal_by = $3, rebuttal_at = $4 WHERE task_id = $5 AND resolution IS NULL',
      [rebuttal, evidenceLink || null, rebuttalBy, rebuttalAt, taskId]
    );
  }

  async resolveDispute(taskId, { resolution, providerShare = null, resolutionNote = '', resolvedBy, resolvedAt }, tx) {
    const c = this.client(tx);
    await c.query(
      'UPDATE disputes SET resolution = $1, provider_share = $2, resolution_note = $3, resolved_by = $4, resolved_at = $5 WHERE task_id = $6 AND resolution IS NULL',
      [resolution, providerShare, resolutionNote, resolvedBy, resolvedAt, taskId]
    );
  }

  async getStatusCounts(tx) {
    const c = this.client(tx);
    const rows = await c.query('SELECT status, COUNT(*) AS count FROM tasks GROUP BY status');
    const counts = {};
    for (const r of rows) counts[r.status] = Number(r.count);
    return counts;
  }
}
