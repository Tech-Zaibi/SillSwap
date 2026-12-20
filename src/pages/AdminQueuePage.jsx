import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../services/api.js';

export default function AdminQueuePage() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('disputes');

  async function load() {
    setData(await api('/admin/overview'));
  }

  useEffect(() => { load().catch((e) => toast(e.message, 'error')); }, []);

  async function resolveDispute(contractId, outcome) {
    try {
      await api(`/admin/contracts/${contractId}/resolve`, { method: 'POST', body: { outcome } });
      await load();
      toast(`Dispute resolved: ${outcome}`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function approveSubmission(submissionId) {
    try {
      await api(`/admin/submissions/${submissionId}/approve`, { method: 'POST' });
      await load();
      toast('Submission approved and tokens minted!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function toggleSuspend(userId, suspended) {
    try {
      await api(`/admin/users/${userId}/suspend`, { method: 'PATCH', body: { suspended: !suspended } });
      await load();
      toast(suspended ? 'User reactivated.' : 'User suspended.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function setQueryStatus(queryId, status) {
    try {
      await api(`/admin/queries/${queryId}`, { method: 'PATCH', body: { status } });
      await load();
      toast(status === 'Resolved' ? 'Contact query resolved.' : 'Contact query reopened.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  if (!data) return <div className="ss-card text-sm text-slate-400">Loading Admin Queue...</div>;

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Administrator moderation</p>
        <h1 className="text-3xl font-extrabold text-[#19233b]">Admin Queue</h1>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="ss-card"><p className="text-xs text-slate-400">Students</p><p className="text-2xl font-bold">{data.stats.users}</p></div>
        <div className="ss-card"><p className="text-xs text-slate-400">Open Disputes</p><p className="text-2xl font-bold text-rose-400">{data.stats.open_disputes}</p></div>
        <div className="ss-card"><p className="text-xs text-slate-400">AI Appeals</p><p className="text-2xl font-bold text-sky-400">{data.stats.pending_appeals}</p></div>
        <div className="ss-card"><p className="text-xs text-slate-400">Flagged Reviews</p><p className="text-2xl font-bold text-amber-400">{data.stats.flagged_reviews}</p></div>
        <div className="ss-card"><p className="text-xs text-slate-400">Open Contact Queries</p><p className="text-2xl font-bold text-[#0b6f65]">{data.stats.open_queries}</p></div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ['disputes', `Disputes (${data.disputes.length})`],
          ['appeals', `AI Appeals (${data.appeals.length})`],
          ['flagged', `Flagged Reviews (${data.flaggedReviews.length})`],
          ['users', `Users (${data.users.length})`],
          ['queries', `Contact Queries (${data.queries.length})`],
        ].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={tab === k ? 'ss-btn-primary py-2 text-xs' : 'ss-btn-ghost py-2 text-xs'}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'disputes' && (
        <div className="space-y-4">
          {data.disputes.map((d) => (
            <div key={d.id} className="ss-card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link to={`/contracts/${d.contract_id}`} className="text-base font-bold text-white hover:text-sky-300">{d.title}</Link>
                <span className="ss-badge bg-emerald-500/15 text-emerald-300">{d.escrow_amount} Tokens Escrow</span>
              </div>
              <p className="text-xs text-slate-400">{d.requester_name} vs {d.provider_name}</p>
              <p className="text-sm text-slate-300"><strong>Reason:</strong> {d.reason}</p>
              {d.rebuttal && <p className="text-sm text-emerald-300"><strong>Rebuttal:</strong> {d.rebuttal}</p>}
              {d.ai_result?.brief && (
                <div className="rounded-xl bg-sky-500/10 p-3 text-xs text-sky-200">
                  <strong>AI Brief ({d.ai_result.suggestedOutcome}):</strong> {d.ai_result.brief}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => resolveDispute(d.contract_id, 'FullRelease')} className="ss-btn-emerald text-xs">FullRelease</button>
                <button type="button" onClick={() => resolveDispute(d.contract_id, 'SplitEscrow')} className="ss-btn-primary text-xs">SplitEscrow (50/50)</button>
                <button type="button" onClick={() => resolveDispute(d.contract_id, 'FullRefund')} className="ss-btn-danger text-xs">FullRefund</button>
              </div>
            </div>
          ))}
          {data.disputes.length === 0 && <div className="ss-card text-sm text-slate-400">No open disputes.</div>}
        </div>
      )}

      {tab === 'appeals' && (
        <div className="space-y-4">
          {data.appeals.map((a) => (
            <div key={a.id} className="ss-card flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="ss-badge bg-sky-500/15 text-sky-300">{a.status}</span>
                <p className="text-sm font-bold text-white">{a.audit_type} — {a.student_name || 'Student'}</p>
                {a.contest_reason && <p className="text-xs text-slate-300">Appeal: {a.contest_reason}</p>}
                {a.error_message && <p className="text-xs text-rose-300">Error: {a.error_message}</p>}
              </div>
              {a.target_type === 'SUBMISSION' && (
                <button type="button" onClick={() => approveSubmission(a.target_id)} className="ss-btn-emerald text-xs">
                  Approve &amp; Mint Tokens
                </button>
              )}
            </div>
          ))}
          {data.appeals.length === 0 && <div className="ss-card text-sm text-slate-400">No pending AI appeals.</div>}
        </div>
      )}

      {tab === 'flagged' && (
        <div className="space-y-3">
          {data.flaggedReviews.map((r) => (
            <div key={r.id} className="ss-card space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-white">{r.reviewer_name}</p>
                <span className="ss-badge bg-amber-500/15 text-amber-300">{r.authenticity_status}</span>
              </div>
              <p className="text-xs text-slate-300">{r.comment}</p>
            </div>
          ))}
          {data.flaggedReviews.length === 0 && <div className="ss-card text-sm text-slate-400">No flagged peer reviews.</div>}
        </div>
      )}

      {tab === 'users' && (
        <div className="ss-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#243249] text-slate-400">
              <tr><th className="p-2">Name</th><th className="p-2">Email</th><th className="p-2">Tokens</th><th className="p-2">Rate</th><th className="p-2">Action</th></tr>
            </thead>
            <tbody>
              {data.users.map((u) => (
                <tr key={u.id} className="border-b border-[#1c283b]">
                  <td className="p-2 font-semibold text-white">{u.full_name}</td>
                  <td className="p-2 text-slate-400">{u.email}</td>
                  <td className="p-2 text-emerald-400">{u.available_tokens} ({u.locked_tokens} locked)</td>
                  <td className="p-2">{u.completion_rate}%</td>
                  <td className="p-2">
                    {u.role === 'USER' && (
                      <button type="button" onClick={() => toggleSuspend(u.id, u.suspended)} className="ss-btn-ghost px-2.5 py-1 text-xs">
                        {u.suspended ? 'Reactivate' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'queries' && (
        <section className="space-y-4" aria-label="Contact queries">
          {data.queries.map((query) => (
            <article key={query.id} className="ss-card space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[#0e8a7d]">{query.subject}</p>
                  <h2 className="mb-1 text-lg font-bold text-[#19233b]">{query.name}</h2>
                  <a className="text-sm" href={`mailto:${query.email}`}>{query.email}</a>
                </div>
                <button
                  type="button"
                  onClick={() => setQueryStatus(query.id, query.status === 'Open' ? 'Resolved' : 'Open')}
                  className={query.status === 'Open' ? 'ss-btn-primary text-xs' : 'ss-btn-ghost text-xs'}
                >
                  {query.status === 'Open' ? 'Mark resolved' : 'Reopen query'}
                </button>
              </div>
              <p className="mb-0 whitespace-pre-wrap text-sm leading-6 text-[#5b667a]">{query.message}</p>
              <p className="mb-0 text-xs text-[#667085]">
                {query.status} · {new Date(query.created_at).toLocaleString()}
                {query.resolved_at && ` · Resolved ${new Date(query.resolved_at).toLocaleString()}`}
              </p>
            </article>
          ))}
          {data.queries.length === 0 && <div className="ss-card text-sm text-slate-400">No contact queries yet.</div>}
        </section>
      )}
    </div>
  );
}
