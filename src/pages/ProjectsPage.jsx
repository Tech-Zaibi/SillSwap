import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../services/api.js';

export default function ProjectsPage() {
  const { id } = useParams();
  return id ? <ProjectWorkspace projectId={id} /> : <ProjectCatalog />;
}

function ProjectCatalog() {
  const [projects, setProjects] = useState([]);
  const toast = useToast();

  useEffect(() => {
    api('/projects').then((d) => setProjects(d.projects || [])).catch((e) => toast(e.message, 'error'));
  }, []);

  return (
    <div className="space-y-6">
      <div className="mb-2">
        <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Project-based learning</p>
        <h1 className="text-3xl font-extrabold text-[#19233b]">Mock Project Tracks</h1>
        <p className="max-w-3xl text-sm text-slate-400">
          Complete curated tracks with &ge;3 distinct commits and a 3-question reflection to mint tokens &amp; earn verified skill badges.
        </p>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {projects.map((p) => (
          <Link key={p.id} to={`/projects/${p.id}`} className="ss-card block space-y-3 no-underline transition hover:border-sky-400/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <span className="ss-badge bg-sky-500/15 text-sky-300">{p.category}</span>
                <span className="ss-badge bg-slate-700/60 text-slate-200">{p.difficulty}</span>
                <span className="ss-badge bg-emerald-500/15 text-emerald-300">{p.track_type}</span>
              </div>
              <span className="text-sm font-bold text-emerald-400">+{p.token_payout} Tokens</span>
            </div>
            <h2 className="text-lg font-bold text-white">{p.title}</h2>
            <p className="text-sm text-slate-400">{p.description}</p>
            <div className="flex items-center justify-between border-t border-[#243249] pt-3 text-xs text-slate-400">
              <span>Badge: <strong className="text-sky-300">{p.badge_name}</strong></span>
              <span>{p.enrollment ? `Status: ${p.enrollment.status}` : 'Not enrolled'}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

function ProjectWorkspace({ projectId }) {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [repoUrl, setRepoUrl] = useState('');
  const [githubPat, setGithubPat] = useState(''); // held in memory only — never stored
  const [pngUrls, setPngUrls] = useState('');
  const [designRationale, setDesignRationale] = useState('');
  const [reflections, setReflections] = useState(['', '', '']);
  const [reviewComment, setReviewComment] = useState({});
  const [appealReason, setAppealReason] = useState('');
  const [pollingAuditId, setPollingAuditId] = useState(null);

  async function load() {
    const res = await api(`/projects/${projectId}`);
    setData(res);
  }

  useEffect(() => { load().catch((e) => toast(e.message, 'error')); }, [projectId]);

  // Poll async AI Pre-Audit every 3s while pending
  useEffect(() => {
    if (!pollingAuditId) return undefined;
    const t = setInterval(async () => {
      try {
        const { audit } = await api(`/ai/audits/${pollingAuditId}`);
        if (audit && audit.status !== 'Pending_AI_Audit') {
          setPollingAuditId(null);
          await load();
          toast(`AI Pre-Audit finished: ${audit.status}`, 'info');
        }
      } catch {
        setPollingAuditId(null);
      }
    }, 3000);
    return () => clearInterval(t);
  }, [pollingAuditId]);

  if (!data) return <div className="ss-card text-sm text-slate-400">Loading workspace...</div>;
  const { project, enrollment, submissions, peerReviewQueue } = data;
  const completed = new Set(enrollment?.completed_milestones || []);

  async function enroll() {
    try {
      await api(`/projects/${projectId}/enroll`, { method: 'POST' });
      await load();
      toast('Enrolled in track!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function toggleMilestone(m) {
    if (!enrollment) return;
    const next = new Set(completed);
    if (next.has(m)) next.delete(m);
    else next.add(m);
    await api(`/projects/${projectId}/milestones`, { method: 'PATCH', body: { completedMilestones: [...next] } });
    load();
  }

  async function submit(e) {
    e.preventDefault();
    try {
      const payload = {
        repoUrl: project.track_type === 'DESIGN' ? undefined : repoUrl,
        githubPat: project.track_type === 'DESIGN' ? undefined : githubPat || undefined,
        screenshotUrls: project.track_type === 'DESIGN' ? pngUrls.split('\n').map((s) => s.trim()).filter(Boolean) : [],
        designRationale: project.track_type === 'DESIGN' ? designRationale : undefined,
        reflectionAnswers: reflections,
      };
      const res = await api(`/projects/${projectId}/submit`, { method: 'POST', body: payload });
      setGithubPat(''); // immediately drop transient PAT from client state
      setPollingAuditId(res.auditId);
      await load();
      toast('Submitted! AI Pre-Audit queued (202 Accepted).', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function appeal(auditId) {
    try {
      await api(`/ai/audits/${auditId}/appeal`, { method: 'POST', body: { reason: appealReason } });
      setAppealReason('');
      await load();
      toast('Appeal sent to Admin manual review queue.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function peerReview(submissionId, decision) {
    try {
      await api(`/submissions/${submissionId}/peer-review`, {
        method: 'POST',
        body: { decision, comment: reviewComment[submissionId] || '' },
      });
      await refresh();
      await load();
      toast('Peer review submitted! +2 Skill Tokens rewarded.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/projects" className="text-xs text-slate-400 hover:text-sky-300">&larr; All Mock Projects</Link>
          <h1 className="mt-1 text-2xl font-extrabold">{project.title}</h1>
          <p className="text-sm text-slate-400">{project.description}</p>
        </div>
        {!enrollment && user && (
          <button type="button" onClick={enroll} className="ss-btn-emerald">Enroll (+{project.token_payout} Tokens)</button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Milestones & Submission */}
        <div className="space-y-5">
          <section className="ss-card space-y-3">
            <h2 className="text-lg font-bold">Milestones</h2>
            {(project.milestones || []).map((m) => (
              <label key={m} className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-300">
                <input type="checkbox" className="mt-1 accent-emerald-500" disabled={!enrollment} checked={completed.has(m)} onChange={() => toggleMilestone(m)} />
                <span className={completed.has(m) ? 'line-through text-slate-500' : ''}>{m}</span>
              </label>
            ))}
          </section>

          {enrollment && (
            <form onSubmit={submit} className="ss-card space-y-3.5">
              <h2 className="text-lg font-bold">Submit Deliverable</h2>
              {project.track_type === 'DESIGN' ? (
                <>
                  <textarea className="ss-input min-h-20" placeholder="2–4 exported PNG URLs (one per line)" value={pngUrls} onChange={(e) => setPngUrls(e.target.value)} />
                  <textarea className="ss-input min-h-24" placeholder="Written design rationale (40+ characters)" value={designRationale} onChange={(e) => setDesignRationale(e.target.value)} />
                </>
              ) : (
                <>
                  <input className="ss-input" placeholder="https://github.com/owner/repo" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} required />
                  <input className="ss-input" type="password" placeholder="Optional read-only GitHub PAT (in-memory only, never saved)" value={githubPat} onChange={(e) => setGithubPat(e.target.value)} />
                </>
              )}

              <div className="space-y-2 border-t border-[#243249] pt-3">
                <p className="text-xs font-semibold text-sky-300">Mandatory 3-Question Architectural Reflection</p>
                {(project.reflection_questions || []).map((q, idx) => (
                  <div key={q}>
                    <label className="mb-1 block text-xs text-slate-300">{idx + 1}. {q}</label>
                    <textarea
                      className="ss-input min-h-16 text-xs"
                      value={reflections[idx] || ''}
                      onChange={(e) => setReflections((cur) => cur.map((val, i) => (i === idx ? e.target.value : val)))}
                      required
                    />
                  </div>
                ))}
              </div>
              <button type="submit" className="ss-btn-primary w-full">Submit for Async AI Pre-Audit</button>
            </form>
          )}
        </div>

        {/* Submission Status & Peer Review Bridge */}
        <div className="space-y-5">
          <section className="ss-card space-y-3">
            <h2 className="text-lg font-bold">Your Submissions &amp; AI Audits</h2>
            {submissions.length === 0 ? (
              <p className="text-sm text-slate-400">No submissions yet.</p>
            ) : (
              submissions.map((s) => (
                <div key={s.id} className="space-y-2 rounded-xl border border-[#243249] bg-[#0b0f16]/70 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="ss-badge bg-sky-500/15 text-sky-300">{s.status}</span>
                    {s.audit_score !== null && s.audit_score !== undefined && (
                      <span className="text-xs font-semibold text-emerald-300">AI Score: {s.audit_score}/100</span>
                    )}
                  </div>
                  {s.audit_result?.summary && <p className="text-xs text-slate-300">{s.audit_result.summary}</p>}
                  {(s.status === 'AI_Rejected' || s.status === 'AI_UNAVAILABLE_PENDING_MANUAL_CHECK') && s.audit_id && (
                    <div className="flex gap-2 pt-2">
                      <input className="ss-input text-xs" placeholder="Appeal reason (10+ chars)..." value={appealReason} onChange={(e) => setAppealReason(e.target.value)} />
                      <button type="button" onClick={() => appeal(s.audit_id)} className="ss-btn-ghost shrink-0 px-3 py-1.5 text-xs">
                        Contest AI Decision
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </section>

          <section className="ss-card space-y-3">
            <h2 className="text-lg font-bold">Peer Review Bridge (+2 Tokens)</h2>
            {peerReviewQueue.length === 0 ? (
              <p className="text-sm text-slate-400">No submissions awaiting peer review right now.</p>
            ) : (
              peerReviewQueue.map((item) => (
                <div key={item.id} className="space-y-2 rounded-xl border border-[#243249] bg-[#0b0f16]/70 p-4">
                  <p className="text-sm font-semibold text-white">{item.author_name} ({item.author_enrollment || item.author_batch})</p>
                  {item.repo_url && <a href={item.repo_url} target="_blank" rel="noreferrer" className="text-xs">{item.repo_url}</a>}
                  <textarea
                    className="ss-input min-h-16 text-xs"
                    placeholder="Cite specific files, schema constraints, or UI decisions (20+ chars)..."
                    value={reviewComment[item.id] || ''}
                    onChange={(e) => setReviewComment((c) => ({ ...c, [item.id]: e.target.value }))}
                  />
                  <div className="flex gap-2">
                    <button type="button" onClick={() => peerReview(item.id, 'Approve')} className="ss-btn-emerald px-3 py-1.5 text-xs">Approve</button>
                    <button type="button" onClick={() => peerReview(item.id, 'RequestChanges')} className="ss-btn-danger px-3 py-1.5 text-xs">Request Changes</button>
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
