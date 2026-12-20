import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../services/api.js';

const STATES = ['Open', 'Assigned', 'InProgress', 'Submitted', 'Completed'];

export default function ContractWorkspacePage() {
  const { id } = useParams();
  const { user, refresh } = useAuth();
  const toast = useToast();

  const [detail, setDetail] = useState(null);
  const [messages, setMessages] = useState([]);
  const [readOnly, setReadOnly] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatType, setChatType] = useState('USER_TEXT');
  const [chatLink, setChatLink] = useState('');
  const [deliverableUrl, setDeliverableUrl] = useState('');
  const [deliverableNotes, setDeliverableNotes] = useState('');
  const [feedback, setFeedback] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [rebuttal, setRebuttal] = useState('');
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const lastTsRef = useRef(null);

  async function loadDetail() {
    const res = await api(`/contracts/${id}`);
    setDetail(res);
  }

  async function pollMessages(incremental = true) {
    const qs = incremental && lastTsRef.current ? `?after=${encodeURIComponent(lastTsRef.current)}` : '';
    const res = await api(`/contracts/${id}/messages${qs}`);
    setReadOnly(Boolean(res.readOnly));
    if (res.messages?.length) {
      lastTsRef.current = res.messages[res.messages.length - 1].created_at;
      setMessages((cur) => {
        if (!incremental) return res.messages;
        const seen = new Set(cur.map((m) => m.id));
        return [...cur, ...res.messages.filter((m) => !seen.has(m.id))];
      });
    } else if (!incremental) {
      setMessages([]);
    }
  }

  useEffect(() => {
    lastTsRef.current = null;
    loadDetail().catch((e) => toast(e.message, 'error'));
    pollMessages(false).catch(() => {});
    const interval = setInterval(() => {
      pollMessages(true).catch(() => {});
    }, 3000);
    return () => clearInterval(interval);
  }, [id]);

  if (!detail) return <div className="ss-card text-sm text-slate-400">Loading contract workspace...</div>;
  const { contract, dispute, reviews } = detail;
  const isRequester = user?.id === contract.requester_id;
  const isProvider = user?.id === contract.provider_id;
  const isAdmin = user?.role === 'ADMIN';

  async function runAction(path, body, msg) {
    try {
      await api(path, { method: 'POST', body });
      await loadDetail();
      await pollMessages(true);
      await refresh();
      toast(msg, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function sendMessage(e) {
    e.preventDefault();
    if (!chatInput.trim()) return;
    try {
      await api(`/contracts/${id}/messages`, {
        method: 'POST',
        body: { messageType: chatType, content: chatInput, externalUrl: chatLink || undefined },
      });
      setChatInput('');
      setChatLink('');
      await pollMessages(true);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/dashboard" className="text-xs text-slate-400 hover:text-sky-300">&larr; Back to Dashboard</Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="ss-badge bg-sky-500/15 text-sky-300">{contract.status}</span>
            <span className="ss-badge bg-slate-700/60 text-slate-200">{contract.category} · Tier {contract.effort_tier}</span>
            <span className="ss-badge bg-emerald-500/15 text-emerald-300">{contract.escrow_amount} Tokens Escrow</span>
          </div>
          <p className="mb-1 mt-3 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Contract workspace</p>
          <h1 className="mt-1 text-2xl font-extrabold text-[#19233b]">{contract.title}</h1>
        </div>
        <div className="ss-card px-4 py-3 text-xs text-slate-300">
          <p><strong>Payout:</strong> {contract.provider_payout} Tokens <span className="text-slate-500">(burn fee: {contract.burn_fee})</span></p>
          <p className="mt-1"><strong>Revisions:</strong> {contract.revision_count}/2</p>
          {contract.deadline_at && <p className="mt-1"><strong>Deadline:</strong> {new Date(contract.deadline_at).toLocaleString()}</p>}
          {contract.auto_release_at && <p className="mt-1 text-emerald-300"><strong>Auto-release:</strong> {new Date(contract.auto_release_at).toLocaleString()}</p>}
        </div>
      </div>

      {/* Status Timeline */}
      <div className="ss-card flex flex-wrap items-center gap-2">
        {STATES.map((s, idx) => (
          <div key={s} className="flex items-center gap-2">
            <span className={`ss-badge ${contract.status === s ? 'bg-gradient-to-r from-sky-500 to-emerald-500 text-white' : 'bg-[#182233] text-slate-400'}`}>
              {s}
            </span>
            {idx < STATES.length - 1 && <span className="text-slate-600">→</span>}
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* Left: Specs & Workflow Actions */}
        <div className="space-y-5">
          <section className="ss-card space-y-2 text-sm">
            <h2 className="text-lg font-bold">Acceptance Criteria</h2>
            <p className="whitespace-pre-wrap text-slate-300">{contract.acceptance_criteria}</p>
            <p className="text-xs text-slate-400">
              Requester: <Link to={`/users/${contract.requester_id}`}>{contract.requester_name}</Link> ({contract.requester_completion_rate}%) ·
              Provider: <Link to={`/users/${contract.provider_id}`}>{contract.provider_name}</Link> ({contract.provider_completion_rate}%)
            </p>
          </section>

          {isProvider && contract.status === 'Assigned' && (
            <section className="ss-card">
              <button type="button" onClick={() => runAction(`/contracts/${id}/start`, {}, 'Work started!')} className="ss-btn-primary">
                Start Work
              </button>
            </section>
          )}

          {isProvider && contract.status === 'InProgress' && (
            <section className="ss-card space-y-3">
              <h2 className="text-lg font-bold">Submit Deliverable</h2>
              <input className="ss-input" placeholder="External link (GitHub / Figma / Drive)" value={deliverableUrl} onChange={(e) => setDeliverableUrl(e.target.value)} />
              <textarea className="ss-input min-h-24" placeholder="Deliverable summary notes (10+ chars)" value={deliverableNotes} onChange={(e) => setDeliverableNotes(e.target.value)} />
              <button
                type="button"
                onClick={() => runAction(`/contracts/${id}/submit`, { deliverableUrl, deliverableNotes }, 'Deliverable submitted! 48h auto-release started.')}
                className="ss-btn-emerald"
              >
                Submit Deliverable
              </button>
            </section>
          )}

          {contract.deliverable_notes && (
            <section className="ss-card space-y-2 text-sm">
              <h2 className="text-lg font-bold">Submitted Deliverable</h2>
              <p className="whitespace-pre-wrap text-slate-300">{contract.deliverable_notes}</p>
              {contract.deliverable_url && <a href={contract.deliverable_url} target="_blank" rel="noreferrer" className="text-xs">{contract.deliverable_url}</a>}
              {isRequester && contract.status === 'Submitted' && (
                <div className="space-y-3 border-t border-[#243249] pt-3">
                  <button type="button" onClick={() => runAction(`/contracts/${id}/approve`, {}, 'Approved! Tokens released.')} className="ss-btn-emerald">
                    Approve &amp; Release {contract.provider_payout} Tokens
                  </button>
                  {contract.revision_count < 2 && (
                    <div className="flex gap-2">
                      <input className="ss-input text-xs" placeholder="Mandatory revision feedback (+24h deadline)" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
                      <button type="button" onClick={() => runAction(`/contracts/${id}/revision`, { feedback }, 'Revision requested (+24h).')} className="ss-btn-ghost shrink-0 text-xs">
                        Request Revision
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Escape hatches */}
          {(isRequester || isProvider) && ['Assigned', 'InProgress'].includes(contract.status) && (
            <section className="ss-card flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400">Need to exit cleanly? Two-party mutual cancel refunds 100% with no penalty.</p>
              <button type="button" onClick={() => runAction(`/contracts/${id}/cancel-mutual`, {}, 'Mutual cancellation updated.')} className="ss-btn-ghost text-xs">
                {contract.cancel_requested_by && contract.cancel_requested_by !== user?.id ? 'Confirm Mutual Cancel' : 'Request Mutual Cancel'}
              </button>
            </section>
          )}

          {(isRequester || isProvider) && ['Assigned', 'InProgress', 'Submitted'].includes(contract.status) && (
            <section className="ss-card space-y-2">
              <h3 className="text-sm font-bold text-rose-300">Raise Dispute</h3>
              <div className="flex gap-2">
                <input className="ss-input text-xs" placeholder="Explain issue (15+ chars)" value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} />
                <button type="button" onClick={() => runAction(`/contracts/${id}/dispute`, { reason: disputeReason }, 'Dispute raised for Admin review.')} className="ss-btn-danger shrink-0 text-xs">
                  Dispute
                </button>
              </div>
            </section>
          )}

          {dispute && (
            <section className="ss-card space-y-3 border-rose-500/30">
              <h2 className="text-lg font-bold text-rose-300">Dispute Record</h2>
              <p className="text-sm text-slate-300"><strong>Reason:</strong> {dispute.reason}</p>
              {dispute.rebuttal && <p className="text-sm text-emerald-300"><strong>Rebuttal:</strong> {dispute.rebuttal}</p>}
              {dispute.ai_result?.brief && (
                <div className="rounded-xl bg-sky-500/10 p-3 text-xs text-sky-200">
                  <strong>AI Evidence Summary ({dispute.ai_result.suggestedOutcome}):</strong> {dispute.ai_result.brief}
                </div>
              )}
              {(isRequester || isProvider) && dispute.raised_by !== user?.id && !dispute.rebuttal && contract.status === 'Disputed' && (
                <div className="flex gap-2">
                  <input className="ss-input text-xs" placeholder="Submit your rebuttal (15+ chars)" value={rebuttal} onChange={(e) => setRebuttal(e.target.value)} />
                  <button type="button" onClick={() => runAction(`/contracts/${id}/dispute/rebuttal`, { rebuttal }, 'Rebuttal submitted.')} className="ss-btn-primary shrink-0 text-xs">Send Rebuttal</button>
                </div>
              )}
              {isAdmin && contract.status === 'Disputed' && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => runAction(`/api/admin/contracts/${id}/resolve`.replace('/api', ''), { outcome: 'FullRelease' }, 'Resolved: FullRelease')} className="ss-btn-emerald text-xs">FullRelease</button>
                  <button type="button" onClick={() => runAction(`/admin/contracts/${id}/resolve`, { outcome: 'SplitEscrow' }, 'Resolved: SplitEscrow')} className="ss-btn-primary text-xs">SplitEscrow (50/50)</button>
                  <button type="button" onClick={() => runAction(`/admin/contracts/${id}/resolve`, { outcome: 'FullRefund' }, 'Resolved: FullRefund')} className="ss-btn-danger text-xs">FullRefund</button>
                </div>
              )}
            </section>
          )}

          {contract.status === 'Completed' && (isRequester || isProvider) && !reviews.some((r) => r.reviewer_id === user?.id) && (
            <section className="ss-card space-y-3">
              <h2 className="text-lg font-bold">Leave a Review</h2>
              <div className="flex gap-2">
                <select className="ss-input w-24" value={rating} onChange={(e) => setRating(Number(e.target.value))}>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
                </select>
                <input className="ss-input flex-1" placeholder="Write feedback..." value={reviewText} onChange={(e) => setReviewText(e.target.value)} />
                <button type="button" onClick={() => runAction(`/contracts/${id}/reviews`, { rating, comment: reviewText }, 'Review posted!')} className="ss-btn-emerald text-xs">Post</button>
              </div>
            </section>
          )}
        </div>

        {/* Right: Contract-Scoped Audit Chat (3s REST polling) */}
        <aside className="ss-card flex h-[560px] flex-col">
          <div className="mb-3 flex items-center justify-between border-b border-[#243249] pb-3">
            <div>
              <h2 className="text-base font-bold">Audit Chat</h2>
              <p className="text-[11px] text-slate-400">Polling every 3s · Scoped to contract</p>
            </div>
            {readOnly && <span className="ss-badge bg-slate-700/80 text-slate-300">Read-Only</span>}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
            {messages.map((m) => (
              <div
                key={m.id}
                className={
                  m.message_type === 'SYSTEM_EVENT'
                    ? 'rounded-lg border border-sky-400/20 bg-sky-500/10 px-3 py-2 text-center text-xs text-sky-200'
                    : m.sender_id === user?.id
                      ? 'ml-6 rounded-xl bg-emerald-500/15 p-3 text-xs text-emerald-50 ring-1 ring-emerald-500/25'
                      : 'mr-6 rounded-xl bg-[#182233] p-3 text-xs text-slate-200 ring-1 ring-[#243249]'
                }
              >
                {m.message_type !== 'SYSTEM_EVENT' && (
                  <p className="mb-1 text-[10px] font-semibold text-slate-400">{m.sender_name}</p>
                )}
                <p className={m.message_type === 'CODE_SNIPPET' ? 'whitespace-pre-wrap font-mono text-[11px]' : 'whitespace-pre-wrap'}>
                  {m.content}
                </p>
                {m.external_url && (
                  <a href={m.external_url} target="_blank" rel="noreferrer" className="mt-1 block break-all text-[11px]">
                    {m.external_url}
                  </a>
                )}
              </div>
            ))}
          </div>

          {!readOnly ? (
            <form onSubmit={sendMessage} className="mt-3 space-y-2 border-t border-[#243249] pt-3">
              <div className="flex gap-2">
                <select className="ss-input w-36 py-1.5 text-xs" value={chatType} onChange={(e) => setChatType(e.target.value)}>
                  <option value="USER_TEXT">Text</option>
                  <option value="CODE_SNIPPET">Code Snippet</option>
                </select>
                <input className="ss-input py-1.5 text-xs" placeholder="Optional link (GitHub/Figma/Drive)" value={chatLink} onChange={(e) => setChatLink(e.target.value)} />
              </div>
              <div className="flex gap-2">
                <input className="ss-input flex-1 text-xs" placeholder="Write message or paste code..." value={chatInput} onChange={(e) => setChatInput(e.target.value)} />
                <button type="submit" className="ss-btn-primary px-3.5 py-2 text-xs">Send</button>
              </div>
            </form>
          ) : (
            <p className="mt-3 border-t border-[#243249] pt-3 text-center text-xs text-slate-400">
              Audit chat is locked to read-only ({contract.status}).
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
