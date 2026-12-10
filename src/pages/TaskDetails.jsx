import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useLoad } from '../hooks/useLoad.js';
import {
  getTask,
  applyToTask,
  withdrawApplication,
  updateTask,
  getTaskMessages,
  postTaskMessage,
} from '../services/taskService.js';
import * as escrow from '../services/escrowService.js';
import { addReview, getReviewForTask } from '../services/reviewService.js';
import { STATUS } from '../domain/taskStatus.js';
import { CATEGORIES, MAX_REVISIONS } from '../domain/constants.js';
import { formatDate, timeAgo, formatBytes } from '../utils/format.js';
import { validateFiles } from '../utils/validators.js';
import { errorMessage } from '../utils/messages.js';
import { Token, StatusBadge, StarInput, StarDisplay } from '../components/Badges.jsx';
import StatusTimeline from '../components/StatusTimeline.jsx';
import { Field } from '../components/Field.jsx';
import { Modal, ConfirmModal, TextModal } from '../components/Modal.jsx';
import SubmissionFiles from '../components/SubmissionFiles.jsx';
import Btn from '../components/ui/Btn.jsx';
import { LoadingState, ErrorState } from '../components/ui/StateMessage.jsx';

const CARD_CLASS = 'rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)] sm:p-6';
const INPUT_CLASS = 'w-full rounded-xl border border-[#dce5e7] bg-[#fbfcfc] px-3.5 py-2.5 text-sm text-[#25324a] outline-none transition focus:border-[#0e8a7d] focus:ring-4 focus:ring-[#0e8a7d]/10';

export default function TaskDetails() {
  const { id } = useParams();
  const { user, tick, refresh } = useAuth();
  const toast = useToast();
  const { data: task, loading, error, reload } = useLoad(() => getTask(id), [id, tick]);
  const { data: reviews = [], reload: reloadReview } = useLoad(() => getReviewForTask(id), [id, tick]);
  const reviewList = Array.isArray(reviews) ? reviews : [];

  const [modal, setModal] = useState(null); // which popup is open
  const [busy, setBusy] = useState(false);
  const [apply, setApply] = useState({ message: '', error: '' });
  const [work, setWork] = useState({ text: '', link: '', files: [], errors: {} });
  const fileInput = useRef(null);
  const [rev, setRev] = useState({ rating: 0, comment: '', error: '' });
  const [chatText, setChatText] = useState('');
  const [chatBusy, setChatBusy] = useState(false);

  const canViewChat = Boolean(
    task &&
      task.providerId &&
      (task.requesterId === user.id || task.providerId === user.id || user.role === 'admin')
  );
  const { data: messages, reload: reloadMessages } = useLoad(
    () => (canViewChat ? getTaskMessages(id) : Promise.resolve([])),
    [id, canViewChat, tick]
  );

  if (loading && !task) return <LoadingState />;
  if (error) return <div className="mx-auto max-w-[1280px] px-4 py-8 sm:px-6 lg:px-8"><ErrorState error={error} /></div>;

  const today = new Date().toISOString().slice(0, 10);
  const isOverdue = task.deadline < today && ![STATUS.COMPLETED, STATUS.CANCELLED].includes(task.status);
  const isRequester = task.requesterId === user.id;
  const isProvider = task.providerId === user.id;
  const isAdmin = user.role === 'admin';
  const canApply = user.role === 'user' && !isRequester && task.status === STATUS.OPEN && !isOverdue;
  const myApplication = task.applications.find((a) => a.providerId === user.id);
  const canCancel =
    isRequester &&
    ([STATUS.OPEN, STATUS.ASSIGNED].includes(task.status) || (task.status === STATUS.IN_PROGRESS && isOverdue));

  async function afterChange(message) {
    toast(message, 'success');
    await refresh(); // update balance + alerts in the navbar
    reload();
    reloadReview();
    reloadMessages();
  }

  async function run(action, message) {
    setBusy(true);
    try {
      await action();
      await afterChange(message);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitApplication(e) {
    e.preventDefault();
    setApply({ ...apply, error: '' });
    try {
      await applyToTask(task.id, user.id, apply.message);
      setApply({ message: '', error: '' });
      await afterChange('Application sent.');
    } catch (err) {
      setApply({ ...apply, error: err.fields?.message || errorMessage(err) });
    }
  }

  async function submitWork(e) {
    e.preventDefault();
    setBusy(true);
    setWork((current) => ({ ...current, errors: {} }));
    try {
      await escrow.submitWork(task.id, user.id, { text: work.text, link: work.link, files: work.files });
      setWork({ text: '', link: '', files: [], errors: {} });
      await afterChange('Work submitted.');
    } catch (err) {
      if (err.fields) setWork((current) => ({ ...current, errors: err.fields }));
      else toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  function addFiles(e) {
    const input = e.currentTarget;
    const picked = [...input.files];
    input.value = '';
    if (!picked.length) return;

    setWork((current) => {
      const files = [...current.files, ...picked];
      const errors = validateFiles(files);
      if (errors.files) return { ...current, errors: { ...current.errors, ...errors } };
      return { ...current, files, errors: { ...current.errors, files: '' } };
    });
  }

  const removeFile = (index) => setWork((current) => ({
    ...current,
    files: current.files.filter((_, i) => i !== index),
    errors: { ...current.errors, files: '' },
  }));

  async function submitReview(e) {
    e.preventDefault();
    setRev({ ...rev, error: '' });
    try {
      await addReview(task.id, user.id, { rating: rev.rating, comment: rev.comment });
      await afterChange('Review posted.');
    } catch (err) {
      setRev({ ...rev, error: err.fields?.rating || errorMessage(err) });
    }
  }

  async function sendChat(e) {
    e.preventDefault();
    if (!chatText.trim()) return;
    setChatBusy(true);
    try {
      await postTaskMessage(task.id, chatText);
      setChatText('');
      reloadMessages();
    } catch (err) {
      toast(err.fields?.text || errorMessage(err), 'error');
    } finally {
      setChatBusy(false);
    }
  }

  const pending = task.applications.filter((a) => a.status === 'pending');
  const myReview = reviewList.find((item) => item.reviewerId === user.id);
  const canRebut =
    task.status === STATUS.DISPUTED &&
    (isRequester || isProvider) &&
    user.id !== task.disputedBy &&
    !task.disputeRebuttal &&
    (!task.disputeRebuttalDeadlineAt || Date.now() <= new Date(task.disputeRebuttalDeadlineAt).getTime());

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#eef5f3] px-3 py-1 text-xs font-semibold text-[#0a6b61]">{task.category}</span>
            <StatusBadge status={task.status} />
            {isOverdue && (
              <span className="rounded-full bg-[#fff0ec] px-3 py-1 text-xs font-bold text-[#b8402c]">Past deadline</span>
            )}
          </div>
          <h1 className="mb-0 font-['Bricolage_Grotesque'] text-3xl font-extrabold tracking-tight text-[#19233b] sm:text-4xl">{task.title}</h1>
        </div>
        <Link to={isAdmin ? '/admin' : '/my-tasks'} className="inline-flex cursor-pointer items-center rounded-xl border border-[#dce5e7] bg-white px-4 py-2.5 text-sm font-semibold text-[#344054] no-underline shadow-sm transition hover:border-[#0e8a7d] hover:bg-[#f1f8f6] hover:text-[#0a6b61]">
          Back
        </Link>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <main className="space-y-5">
          <section className={CARD_CLASS}>
            <StatusTimeline status={task.status} />
            <h2 className="mb-2 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Description</h2>
            <p className="mb-6 whitespace-pre-wrap leading-7 text-[#475467]">{task.description}</p>
            <h2 className="mb-2 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">{isProvider ? 'What you will deliver' : 'What you will receive'}</h2>
            <p className="mb-0 whitespace-pre-wrap leading-7 text-[#475467]">{task.deliverables}</p>
            <h2 className="mb-2 mt-6 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Acceptance criteria</h2>
            <p className="mb-3 whitespace-pre-wrap leading-7 text-[#475467]">{task.acceptanceCriteria}</p>
            <p className="mb-0 text-sm text-[#667085]">Estimated effort: {task.estimatedHours} hour{task.estimatedHours === 1 ? '' : 's'}</p>
          </section>

          {/* ---------- Provider actions ---------- */}
          {isProvider && task.status === STATUS.ASSIGNED && (
            <section className={CARD_CLASS}>
              <h2 className="mb-2 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">You were selected</h2>
              <p className="mb-3 leading-6 text-[#667085]">{task.reward} tokens were reserved when the task was posted and will be yours when {task.requesterName} approves your work.</p>
              <p className="mb-5 text-sm font-semibold text-[#8b554a]">Start within 24 hours of selection or the task will be cancelled and refunded.</p>
              <Btn onClick={() => run(() => escrow.startWork(task.id, user.id), 'Work started.')}>Start working</Btn>
            </section>
          )}
          {isProvider && task.status === STATUS.IN_PROGRESS && (
            <form className={CARD_CLASS} onSubmit={submitWork} noValidate>
              <h2 className="mb-4 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Submit your work</h2>
              {task.revisionCount > 0 && task.revisionNote && <div className="mb-4 rounded-xl border border-[#f1dfb6] bg-[#fff9e9] px-4 py-3 text-sm text-[#755a1b]"><strong>Requested changes:</strong> {task.revisionNote}</div>}
              <Field label="What are you delivering?" id="text" error={work.errors.text}>
                <textarea id="text" className={`${INPUT_CLASS} min-h-32 resize-y leading-6 ${work.errors.text ? 'border-[#c8442b] focus:border-[#c8442b] focus:ring-[#c8442b]/10' : ''}`} value={work.text} disabled={busy} onChange={(e) => setWork({ ...work, text: e.target.value })} aria-invalid={Boolean(work.errors.text)} />
              </Field>
              <Field label="Link to the files (optional)" id="link" hint="Google Drive, GitHub, Figma and similar.">
                <input id="link" className={INPUT_CLASS} value={work.link} disabled={busy} onChange={(e) => setWork({ ...work, link: e.target.value })} />
              </Field>
              <Field label="Attach files (optional)" error={work.errors.files} hint="Up to 30 files, 25 MB each, and 100 MB total.">
                <div className="flex flex-wrap gap-3">
                  <Btn type="button" variant="ghost" size="sm" disabled={busy} onClick={() => fileInput.current.click()}>Add files</Btn>
                </div>
                <input ref={fileInput} type="file" multiple onChange={addFiles} disabled={busy} hidden />
                {work.files.length > 0 && (
                  <ul className="m-0 list-none divide-y divide-[#edf1f2] rounded-xl border border-[#e1e8e9] p-0">
                    {work.files.map((f, i) => (
                      <li key={`${f.webkitRelativePath || f.name}-${f.size}-${f.lastModified}-${i}`} className="flex flex-wrap items-center gap-3 p-3">
                        <span className="min-w-0 flex-1 break-all text-sm font-medium text-[#344054]">{f.webkitRelativePath || f.name}</span>
                        <span className="text-xs text-[#7b8494]">{formatBytes(f.size)}</span>
                        <Btn type="button" variant="ghost" size="sm" disabled={busy} onClick={() => removeFile(i)} aria-label={`Remove ${f.name}`}>Remove</Btn>
                      </li>
                    ))}
                  </ul>
                )}
              </Field>
              <div className="flex flex-wrap gap-3">
                <Btn type="submit" disabled={busy}>Submit work</Btn>
                <Btn type="button" variant="ghost" onClick={() => setModal('dispute')}>Raise a dispute</Btn>
              </div>
            </form>
          )}
          {isProvider && task.status === STATUS.SUBMITTED && (
            <div className="rounded-xl border border-[#d7e3fb] bg-[#eff4ff] px-4 py-3 text-sm leading-6 text-[#405487]">
              <p className="mb-3">Your work was submitted. Waiting for {task.requesterName} to review it within 24 hours.</p>
              <Btn size="sm" variant="ghost" onClick={() => setModal('dispute')}>Raise a dispute</Btn>
            </div>
          )}

          {/* ---------- Submitted work ---------- */}
          {task.submission && [STATUS.SUBMITTED, STATUS.COMPLETED, STATUS.DISPUTED].includes(task.status) && (isRequester || isProvider || isAdmin) && (
            <section className={CARD_CLASS}>
              <h2 className="mb-3 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Submitted work</h2>
              <p className="whitespace-pre-wrap leading-7 text-[#475467]">{task.submission.text}</p>
              {task.submission.link && <p><a className="font-semibold text-[#0a6b61] underline decoration-[#b4d9d3] underline-offset-2 hover:decoration-[#0a6b61]" href={task.submission.link} target="_blank" rel="noreferrer">Open the link</a></p>}
              <SubmissionFiles files={task.submission.files || []} />
              <p className="mb-4 text-xs text-[#7b8494]">Submitted {timeAgo(task.submission.submittedAt)}</p>
              {task.status === STATUS.SUBMITTED && task.reviewDeadlineAt && (
                <p className="mb-4 text-sm text-[#667085]">
                  Please review within 24 hours. {task.reviewEscalatedAt
                    ? 'This task has been escalated to administrators; escrow remains locked.'
                    : `Review deadline: ${formatDate(task.reviewDeadlineAt.slice(0, 10))}.`}
                </p>
              )}
              {isRequester && task.status === STATUS.SUBMITTED && !task.reviewEscalatedAt && (
                <div className="flex flex-wrap gap-3">
                  <Btn disabled={busy} onClick={() => setModal('approve')}>Approve and pay {task.reward} tokens</Btn>
                  <Btn variant="ghost" onClick={() => setModal('revision')}>Request changes ({MAX_REVISIONS - task.revisionCount} left)</Btn>
                  <Btn variant="ghost" onClick={() => setModal('dispute')}>Raise a dispute</Btn>
                </div>
              )}
              {isRequester && task.status === STATUS.SUBMITTED && task.reviewEscalatedAt && (
                <p className="mb-0 text-sm text-[#667085]">This task is under administrator review. Escrow remains locked until a decision is made.</p>
              )}
            </section>
          )}

          {/* ---------- Disputed ---------- */}
          {task.status === STATUS.DISPUTED && (
            <section className={CARD_CLASS}>
              <h2 className="mb-3 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Dispute details</h2>
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[#8b554a]">Initial report</p>
              <p className="mb-4 whitespace-pre-wrap leading-6 text-[#475467]">{task.disputeReason}</p>
              {task.disputeEvidenceLink && <p className="mb-4"><a href={task.disputeEvidenceLink} target="_blank" rel="noreferrer" className="font-semibold text-[#0a6b61] underline">Open dispute evidence</a></p>}
              {task.disputeRebuttal && (
                <div className="mb-5 rounded-xl bg-[#f7f9f8] p-4">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-[#0a6b61]">Response from other party</p>
                  <p className="mb-0 whitespace-pre-wrap text-sm leading-6 text-[#344054]">{task.disputeRebuttal}</p>
                  {task.disputeRebuttalEvidenceLink && <a href={task.disputeRebuttalEvidenceLink} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-[#0a6b61] underline">Open response evidence</a>}
                </div>
              )}
              {task.disputeRebuttalDeadlineAt && !task.disputeRebuttal && (
                <p className="mb-4 text-sm text-[#667085]">The other party has 48 hours after the dispute is raised to respond.</p>
              )}
              {canRebut && (
                <div className="mb-4">
                  <Btn variant="ghost" onClick={() => setModal('rebuttal')}>Submit your response</Btn>
                </div>
              )}
              {isAdmin && (
                <div className="flex flex-wrap gap-3">
                  <Btn onClick={() => setModal('release')}>Release tokens to {task.providerName}</Btn>
                  {task.reward >= 2 && (
                    <Btn variant="ghost" onClick={() => setModal('split')}>Split 50/50</Btn>
                  )}
                  <Btn variant="danger" onClick={() => setModal('refund')}>Refund {task.requesterName}</Btn>
                </div>
              )}
            </section>
          )}

          {/* ---------- Requester: applicants ---------- */}
          {isRequester && task.status === STATUS.OPEN && (
            <section className="overflow-hidden rounded-2xl border border-[#e1e8e9] bg-white shadow-[0_8px_30px_rgba(25,35,59,0.04)]">
              <div className="border-b border-[#edf1f2] px-5 py-4 sm:px-6">
                <h2 className="mb-0 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Applicants ({pending.length})</h2>
              </div>
              {pending.length === 0 && <p className="mb-0 px-5 py-4 text-sm text-[#7b8494] sm:px-6">No applications yet. You will get an alert when someone applies.</p>}
              {pending.map((a) => (
                <div key={a.id} className="border-t border-[#edf1f2] px-5 py-4 sm:px-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link className="font-semibold text-[#0a6b61] no-underline hover:underline" to={`/users/${a.providerId}`}>{a.providerName}</Link>
                      {a.providerUniversity && (
                        <span className="rounded-full bg-[#f1f5f6] px-2.5 py-0.5 text-xs font-medium text-[#475467]">{a.providerUniversity}</span>
                      )}
                      {a.providerReviewCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#667085]">
                          ★ {a.providerRating} ({a.providerReviewCount})
                        </span>
                      )}
                      <span className="text-xs text-[#7b8494]">{a.providerCompletedCount} completed</span>
                    </div>
                    <Btn size="sm" disabled={busy || isOverdue} onClick={() => setModal({ accept: a })}>Accept</Btn>
                  </div>
                  <p className="mb-0 mt-2 whitespace-pre-wrap text-sm leading-6 text-[#667085]">{a.message}</p>
                </div>
              ))}
            </section>
          )}

          {/* ---------- Task Chat ---------- */}
          {canViewChat && (
            <section className={CARD_CLASS}>
              <h2 className="mb-3 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Task messages</h2>
              <div className="mb-4 max-h-72 space-y-3 overflow-y-auto rounded-xl bg-[#f7f9f8] p-4">
                {messages && messages.length > 0 ? (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-3 text-sm ${
                        m.senderId === user.id ? 'ml-6 bg-[#dff2ec] text-[#19233b]' : 'mr-6 bg-white text-[#344054] shadow-xs'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs text-[#667085]">
                        <strong className="text-[#19233b]">{m.senderName}</strong>
                        <span>{timeAgo(m.createdAt)}</span>
                      </div>
                      <p className="mb-0 whitespace-pre-wrap leading-5">{m.text}</p>
                    </div>
                  ))
                ) : (
                  <p className="mb-0 text-sm text-[#7b8494]">No messages yet. Coordinate deliverables or ask questions here.</p>
                )}
              </div>
              <form onSubmit={sendChat} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  className={`${INPUT_CLASS} min-w-[200px] flex-1`}
                  placeholder="Write a message..."
                  aria-label="Task message"
                  value={chatText}
                  disabled={chatBusy}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <Btn type="submit" size="sm" disabled={chatBusy || !chatText.trim()}>Send</Btn>
              </form>
            </section>
          )}

          {/* ---------- Review ---------- */}
          {task.status === STATUS.COMPLETED && reviewList.length > 0 && (
            <section className={CARD_CLASS}>
              <h2 className="mb-3 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Reviews</h2>
              {reviewList.map((item) => (
                <div key={item.id} className="border-t border-[#edf1f2] py-3 first:border-0 first:pt-0">
                  <p className="mb-1 text-sm font-semibold text-[#344054]">{item.reviewerName} reviewed {item.revieweeName}</p>
                  <StarDisplay value={item.rating} />
                  <p className="mb-1 mt-2 whitespace-pre-wrap leading-6 text-[#475467]">{item.comment || 'No written comment.'}</p>
                </div>
              ))}
            </section>
          )}
          {task.status === STATUS.COMPLETED && (isRequester || isProvider) && !myReview && (
            <form className={CARD_CLASS} onSubmit={submitReview} noValidate>
              <h2 className="mb-4 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Rate {isRequester ? task.providerName : task.requesterName}</h2>
              <Field label="Your rating" error={rev.error}><StarInput value={rev.rating} onChange={(rating) => setRev({ ...rev, rating })} /></Field>
              <Field label="Comment (optional)" id="comment"><textarea id="comment" className={`${INPUT_CLASS} min-h-28 resize-y leading-6`} value={rev.comment} onChange={(e) => setRev({ ...rev, comment: e.target.value })} /></Field>
              <Btn type="submit">Post review</Btn>
            </form>
          )}

          {/* ---------- Apply ---------- */}
          {canApply && !myApplication && (
            <form className={CARD_CLASS} onSubmit={submitApplication} noValidate>
              <h2 className="mb-4 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">Apply to this task</h2>
              <Field label="Why are you a good fit?" id="message" error={apply.error}>
                <textarea id="message" className={`${INPUT_CLASS} min-h-32 resize-y leading-6 ${apply.error ? 'border-[#c8442b] focus:border-[#c8442b] focus:ring-[#c8442b]/10' : ''}`} value={apply.message} onChange={(e) => setApply({ ...apply, message: e.target.value })} aria-invalid={Boolean(apply.error)} />
              </Field>
              <Btn type="submit">Send application</Btn>
            </form>
          )}
          {myApplication && task.status === STATUS.OPEN && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#cce7e0] bg-[#eff8f5] px-4 py-3 text-sm text-[#0a6b61]">
              <span>You applied. The requester will review your message.</span>
              <Btn
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => run(() => withdrawApplication(task.id), 'Application withdrawn.')}
              >
                Withdraw application
              </Btn>
            </div>
          )}
          {myApplication && myApplication.status === 'rejected' && <div className="rounded-xl border border-[#d7e3fb] bg-[#eff4ff] px-4 py-3 text-sm text-[#405487]">Another applicant was chosen for this task.</div>}

          {/* ---------- History ---------- */}
          <section className={CARD_CLASS}>
            <h2 className="mb-4 font-['Bricolage_Grotesque'] text-xl font-bold text-[#19233b]">History</h2>
            <ul className="m-0 list-none divide-y divide-[#edf1f2] p-0">
              {[...task.history].reverse().map((h, i) => (
                <li key={i} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                  <span className="leading-6 text-[#475467]"><strong className="text-[#25324a]">{h.status}</strong>: {h.note}</span>
                  <span className="whitespace-nowrap text-xs text-[#7b8494]">{timeAgo(h.at)}</span>
                </li>
              ))}
            </ul>
          </section>
        </main>

        {/* ---------- Sidebar ---------- */}
        <aside className="space-y-4 lg:sticky lg:top-24">
          <section className={CARD_CLASS}>
            <p className="mb-2 text-sm font-semibold text-[#667085]">Task reward</p>
            <Token amount={task.reward} big />
            <hr className="my-5 border-0 border-t border-[#e1e8e9]" />
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-[#8a94a6]">Posted by</dt>
                <dd className="mb-0 mt-1 font-medium text-[#344054]"><Link className="text-[#0a6b61] underline decoration-[#b4d9d3] underline-offset-2 hover:decoration-[#0a6b61]" to={`/users/${task.requesterId}`}>{task.requesterName}</Link></dd>
              </div>
              {task.providerName && (
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-[#8a94a6]">Provider</dt>
                  <dd className="mb-0 mt-1 font-medium text-[#344054]"><Link className="text-[#0a6b61] underline decoration-[#b4d9d3] underline-offset-2 hover:decoration-[#0a6b61]" to={`/users/${task.providerId}`}>{task.providerName}</Link></dd>
                </div>
              )}
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-[#8a94a6]">Deadline</dt>
                <dd className="mb-0 mt-1 text-[#344054]">{formatDate(task.deadline)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-[#8a94a6]">Posted</dt>
                <dd className="mb-0 mt-1 text-[#344054]">{timeAgo(task.createdAt)}</dd>
              </div>
            </dl>
          </section>
          {isRequester && task.status === STATUS.OPEN && (
            <Btn variant="ghost" className="w-full rounded-xl" onClick={() => setModal('edit')}>
              Edit task details
            </Btn>
          )}
          {canCancel && (
            <Btn variant="ghost" className="w-full rounded-xl" onClick={() => setModal('cancel')}>
              {task.status === STATUS.ASSIGNED
                ? 'Cancel task and refund tokens'
                : task.status === STATUS.IN_PROGRESS
                  ? 'Cancel overdue task and refund tokens'
                  : 'Cancel task'}
            </Btn>
          )}
        </aside>
      </div>

      {/* ---------- Popups ---------- */}
      {modal === 'edit' && (
        <EditTaskModal
          task={task}
          onSave={async (updated) => {
            await updateTask(task.id, updated);
            await afterChange('Task updated.');
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.accept && (
        <ConfirmModal
          title={`Accept ${modal.accept.providerName}?`}
          message={task.escrowReserved
            ? `${task.reward} tokens are already held in escrow. They go to ${modal.accept.providerName} only after you approve the work.`
            : `${task.reward} tokens will be reserved from your available balance now. They go to ${modal.accept.providerName} only after you approve the work.`}
          confirmLabel={task.escrowReserved ? 'Accept applicant' : 'Accept and reserve tokens'}
          onConfirm={() => run(() => escrow.acceptApplication(task.id, modal.accept.id, user.id), 'Applicant accepted.')}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'approve' && (
        <ConfirmModal title="Approve this work?" message={`${task.reward} tokens will be released to ${task.providerName}. This cannot be undone.`} confirmLabel="Approve and pay"
          onConfirm={() => run(() => escrow.approveWork(task.id, user.id), 'Work approved. Tokens released.')} onClose={() => setModal(null)} />
      )}
      {modal === 'cancel' && (
        <ConfirmModal
          danger
          title="Cancel this task?"
          message={
            task.status === STATUS.OPEN
              ? task.escrowReserved
                ? 'The task will be closed and its reserved tokens refunded.'
                : 'The task will be closed. This older task has no reserved escrow to refund.'
              : 'Your locked tokens will be refunded and the provider will be told.'
          }
          confirmLabel="Cancel task"
          onConfirm={() => run(() => escrow.cancelTask(task.id, user.id), 'Task cancelled.')}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'release' && (
        <ConfirmModal title="Release tokens?" message={`${task.reward} tokens go to ${task.providerName} and the task is marked completed.`} confirmLabel="Release tokens"
          onConfirm={() => run(() => escrow.resolveDispute(task.id, user.id, 'release'), 'Dispute resolved.')} onClose={() => setModal(null)} />
      )}
      {modal === 'split' && (
        <ConfirmModal
          title="Split escrowed tokens 50/50?"
          message={`${Math.floor(task.reward / 2)} tokens will go to ${task.providerName} and ${task.reward - Math.floor(task.reward / 2)} will be refunded to ${task.requesterName}.`}
          confirmLabel="Split tokens"
          onConfirm={() => run(() => escrow.resolveDispute(task.id, user.id, 'split', { providerShare: Math.floor(task.reward / 2) }), 'Dispute split resolved.')}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'refund' && (
        <ConfirmModal danger title="Refund the requester?" message={`${task.reward} tokens return to ${task.requesterName} and the task is cancelled.`} confirmLabel="Refund tokens"
          onConfirm={() => run(() => escrow.resolveDispute(task.id, user.id, 'refund'), 'Dispute resolved.')} onClose={() => setModal(null)} />
      )}
      {modal === 'revision' && (
        <TextModal title="Request changes" label="What should be changed?" confirmLabel="Send request"
          onSubmit={async (text) => { await escrow.requestRevision(task.id, user.id, text); await afterChange('Changes requested.'); }} onClose={() => setModal(null)}>
          <p className="mb-4 text-sm text-[#667085]">You can ask for changes {MAX_REVISIONS - task.revisionCount} more time(s).</p>
        </TextModal>
      )}
      {modal === 'dispute' && (
        <EvidenceTextModal danger title="Raise a dispute" label="What is the problem?" confirmLabel="Raise dispute"
          onSubmit={async ({ text, link }) => { await escrow.raiseDispute(task.id, user.id, { reason: text, evidenceLink: link }); await afterChange('Dispute raised. An administrator will review it.'); }} onClose={() => setModal(null)}>
          <p className="mb-4 text-sm text-[#667085]">The tokens stay locked until an administrator decides. You may include an evidence link.</p>
        </EvidenceTextModal>
      )}
      {modal === 'rebuttal' && (
        <EvidenceTextModal title="Submit dispute response" label="Explain your side" confirmLabel="Submit response"
          onSubmit={async ({ text, link }) => { await escrow.submitDisputeRebuttal(task.id, { rebuttal: text, evidenceLink: link }); await afterChange('Response submitted.'); }} onClose={() => setModal(null)}>
          <p className="mb-4 text-sm text-[#667085]">Submit your response within 48 hours. An administrator will review both statements before deciding.</p>
        </EvidenceTextModal>
      )}
    </div>
  );
}

function EditTaskModal({ task, onSave, onClose }) {
  const [form, setForm] = useState({
    title: task.title,
    category: task.category,
    description: task.description,
    deliverables: task.deliverables,
    acceptanceCriteria: task.acceptanceCriteria,
    estimatedHours: task.estimatedHours,
    reward: task.reward,
    deadline: task.deadline,
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await onSave(form);
      onClose();
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setErrors({ title: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Edit task details" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field label="Title" id="edit-title" error={errors.title}>
          <input id="edit-title" className={INPUT_CLASS} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Category" id="edit-category" error={errors.category}>
          <select id="edit-category" className={INPUT_CLASS} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Description" id="edit-desc" error={errors.description}>
          <textarea id="edit-desc" className={`${INPUT_CLASS} min-h-24`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <Field label="Deliverables" id="edit-deliv" error={errors.deliverables}>
          <textarea id="edit-deliv" className={`${INPUT_CLASS} min-h-20`} value={form.deliverables} onChange={(e) => setForm({ ...form, deliverables: e.target.value })} />
        </Field>
        <Field label="Acceptance criteria" id="edit-criteria" error={errors.acceptanceCriteria}>
          <textarea id="edit-criteria" className={`${INPUT_CLASS} min-h-20`} value={form.acceptanceCriteria} onChange={(e) => setForm({ ...form, acceptanceCriteria: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Estimated effort (hours)" id="edit-hours" error={errors.estimatedHours}>
            <input id="edit-hours" type="number" min="1" max="160" className={INPUT_CLASS} value={form.estimatedHours} onChange={(e) => setForm({ ...form, estimatedHours: Number(e.target.value) })} />
          </Field>
          <Field label="Reward (tokens)" id="edit-reward" error={errors.reward}>
            <input id="edit-reward" type="number" min="1" max="100" className={INPUT_CLASS} value={form.reward} onChange={(e) => setForm({ ...form, reward: Number(e.target.value) })} />
          </Field>
          <Field label="Deadline" id="edit-deadline" error={errors.deadline}>
            <input id="edit-deadline" type="date" className={INPUT_CLASS} value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <Btn type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</Btn>
          <Btn type="button" variant="ghost" onClick={onClose}>Close</Btn>
        </div>
      </form>
    </Modal>
  );
}

function EvidenceTextModal({ title, label, confirmLabel, danger, onSubmit, onClose, children }) {
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit({ text, link });
      onClose();
    } catch (err) {
      setError(err.fields?.text || err.fields?.evidenceLink || errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      {children}
      <form onSubmit={submit}>
        <Field label={label} id="evidence-text" error={error}>
          <textarea
            id="evidence-text"
            className={`${INPUT_CLASS} min-h-32 resize-y`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-invalid={Boolean(error)}
          />
        </Field>
        <Field label="Evidence link (optional)" id="evidence-link" hint="Use an https:// or http:// link.">
          <input id="evidence-link" type="url" className={INPUT_CLASS} value={link} onChange={(event) => setLink(event.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-3">
          <Btn type="submit" variant={danger ? 'danger' : 'primary'} disabled={busy}>{confirmLabel}</Btn>
          <Btn type="button" variant="ghost" onClick={onClose}>Close</Btn>
        </div>
      </form>
    </Modal>
  );
}
