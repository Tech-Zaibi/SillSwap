import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../services/api.js';

const CATEGORIES = ['Backend', 'Frontend', 'Database', 'UI/UX'];
const TIER_LABEL = { 1: 'Tier 1 · 3–5 Tokens (~30m)', 2: 'Tier 2 · 6–10 Tokens (~1h)', 3: 'Tier 3 · 11–15 Tokens (~2h)' };

export default function DashboardPage({ view = 'dashboard' }) {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const exchangeOnly = view === 'exchange';

  const [tab, setTab] = useState(exchangeOnly ? 'REQUEST' : 'PROJECTS');
  const [listings, setListings] = useState([]);
  const [contracts, setContracts] = useState([]);
  const [projects, setProjects] = useState([]);
  const [applications, setApplications] = useState([]);
  const [showNew, setShowNew] = useState(false);
  const [applyingListing, setApplyingListing] = useState(null);
  const [applicationMessage, setApplicationMessage] = useState('');
  const [reviewListingId, setReviewListingId] = useState(null);
  const [draft, setDraft] = useState('');
  const [scoping, setScoping] = useState(false);
  const [deadlineHours, setDeadlineHours] = useState(48);
  const [newListing, setNewListing] = useState({
    listingType: 'REQUEST',
    title: '',
    description: '',
    category: 'Backend',
    acceptanceCriteria: '',
    effortTier: 2,
    priceTokens: 6,
    isMockViva: false,
  });

  async function loadAll() {
    const [lRes, cRes, pRes, aRes] = await Promise.all([
      api('/listings'),
      api('/contracts/mine'),
      api('/projects'),
      api('/listings/mine/applications'),
    ]);
    setListings(lRes.listings || []);
    setContracts(cRes.contracts || []);
    setProjects(pRes.projects || []);
    setApplications(aRes.applications || []);
  }

  useEffect(() => { loadAll().catch((e) => toast(e.message, 'error')); }, []);
  useEffect(() => { setTab(exchangeOnly ? 'REQUEST' : 'PROJECTS'); }, [exchangeOnly]);

  async function runAiScope() {
    if (!draft.trim()) return;
    setScoping(true);
    try {
      const { suggestion } = await api('/ai/scope-task', { method: 'POST', body: { draft } });
      setNewListing((cur) => ({
        ...cur,
        title: suggestion.title || cur.title,
        description: draft.trim(),
        acceptanceCriteria: suggestion.acceptanceCriteria || cur.acceptanceCriteria,
        effortTier: suggestion.effortTier || cur.effortTier,
        priceTokens: suggestion.recommendedTokens || cur.priceTokens,
      }));
      toast(suggestion.summary || 'AI scoped your task!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setScoping(false);
    }
  }

  async function createListing(e) {
    e.preventDefault();
    try {
      await api('/listings', { method: 'POST', body: { ...newListing, aiScoped: Boolean(draft.trim()) } });
      toast('Listing published!', 'success');
      setShowNew(false);
      setDraft('');
      await loadAll();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function acceptListing(listingId) {
    try {
      const { contract } = await api(`/listings/${listingId}/accept`, {
        method: 'POST',
        body: { deadlineHours: Number(deadlineHours) },
      });
      await refresh();
      toast('Contract assigned & escrow locked!', 'success');
      navigate(`/contracts/${contract.id}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function submitApplication(event) {
    event.preventDefault();
    try {
      await api(`/listings/${applyingListing.id}/applications`, {
        method: 'POST',
        body: { message: applicationMessage },
      });
      setApplyingListing(null);
      setApplicationMessage('');
      await loadAll();
      toast('Application sent. The requester will review it before any tokens are locked.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function approveApplication(application) {
    try {
      const { contract } = await api(
        `/listings/${application.listing_id}/applications/${application.id}/approve`,
        { method: 'POST', body: { deadlineHours: Number(deadlineHours) } }
      );
      await refresh();
      toast('Applicant approved and escrow locked.', 'success');
      navigate(`/contracts/${contract.id}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  async function rejectApplication(application) {
    try {
      await api(`/listings/${application.listing_id}/applications/${application.id}/reject`, { method: 'POST' });
      await loadAll();
      toast('Application declined.', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  const visibleListings = listings.filter((l) => l.listing_type === tab);
  const pendingRequestApplications = applications.filter((application) => (
    application.listing_owner_id === user?.id && application.status === 'Pending'
  ));

  return (
    <div className="space-y-6">
      <section className="ss-hero mb-2 flex flex-wrap items-end justify-between gap-6 bg-[linear-gradient(115deg,#16263f_0%,#174d50_58%,#0e8a7d_100%)] px-6 py-7 text-white sm:px-9 sm:py-9">
        <div className="max-w-2xl">
          {exchangeOnly ? (
            <>
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#a9e3d8]">Peer learning through collaboration</p>
              <h1 className="mb-3 text-3xl font-bold text-white sm:text-4xl">Skill Exchange</h1>
              <p className="mb-0 text-sm leading-6 text-slate-300 sm:text-base">Request help with a project, offer a skill you have learned, and work together through clear token-based contracts.</p>
            </>
          ) : (
            <>
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#a9e3d8]">Your project learning workspace</p>
              <h1 className="mb-3 text-3xl font-bold text-white sm:text-4xl">Welcome, {user?.fullName?.split(' ')[0] || user?.email?.split('@')[0] || 'student'}.</h1>
              <p className="mb-0 text-sm leading-6 text-slate-300 sm:text-base">Continue a guided track, build your portfolio, and get feedback from AI and peers.</p>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          {exchangeOnly ? (
            <button type="button" onClick={() => setShowNew(true)} className="inline-flex items-center rounded-lg bg-[#e8a500] px-4 py-2.5 text-sm font-bold text-[#19233b] transition hover:bg-[#f4b51b]">Post a request or offer</button>
          ) : (
            <>
              <Link to="/projects" className="inline-flex items-center rounded-lg bg-[#e8a500] px-4 py-2.5 text-sm font-bold text-[#19233b] no-underline transition hover:bg-[#f4b51b]">Browse learning tracks</Link>
              <Link to="/skill-exchange" className="inline-flex items-center rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white no-underline transition hover:bg-white/20">Open Skill Exchange</Link>
            </>
          )}
        </div>
      </section>

      {!exchangeOnly && pendingRequestApplications.length > 0 && (
        <section className="ss-card flex flex-wrap items-center justify-between gap-3 border-[#e8d39b] bg-[#fff9e9]" role="status">
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#936700]">Skill Exchange notification</p>
            <p className="mb-0 text-sm font-semibold text-[#19233b]">
              {pendingRequestApplications.length} application{pendingRequestApplications.length === 1 ? '' : 's'} waiting for your approval.
            </p>
          </div>
          <Link to="/skill-exchange" className="ss-btn-primary no-underline">Review applications</Link>
        </section>
      )}

      {/* Summary Header */}
      {!exchangeOnly && <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="ss-card">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Available Tokens</p>
          <p className="mt-2 font-display text-3xl font-extrabold text-emerald-400">{user?.wallet?.available ?? 0}</p>
          <p className="mt-1 text-xs text-slate-400">Locked in escrow: {user?.wallet?.locked ?? 0}</p>
        </div>
        <div className="ss-card">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Completion Rate</p>
          <p className="mt-2 font-display text-3xl font-extrabold text-sky-400">{user?.completionRate ?? 100}%</p>
          <p className="mt-1 text-xs text-slate-400">{user?.enrollmentId || 'Bahria Student'}</p>
        </div>
        <div className="ss-card">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Learning Streak</p>
          <p className="mt-2 font-display text-3xl font-extrabold text-white">{user?.streak?.current_streak ?? 0}w</p>
          <p className="mt-1 text-xs text-emerald-300">Shields owned: {user?.streak?.shield_count ?? 0}</p>
        </div>
        <div className="ss-card">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Active Listings</p>
          <p className="mt-2 font-display text-3xl font-extrabold text-[#0b6f65]">{listings.filter((listing) => listing.owner_id === user?.id).length}</p>
          <p className="mt-1 text-xs text-slate-400">Requests and offers you have shared</p>
        </div>
      </section>}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(exchangeOnly ? [
            ['REQUEST', 'Requests'],
            ['OFFER', 'Offers'],
            ['CONTRACTS', `My Contracts (${contracts.length})`],
          ] : [
            ['PROJECTS', `Learning Tracks (${projects.length})`],
            ['REQUEST', 'Browse Requests'],
            ['OFFER', 'Browse Offers'],
            ['CONTRACTS', `My Contracts (${contracts.length})`],
          ]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={tab === key ? 'ss-btn-primary py-2 text-xs' : 'ss-btn-ghost py-2 text-xs'}
            >
              {label}
            </button>
          ))}
        </div>

        {(tab === 'REQUEST' || tab === 'OFFER') && (
          <label className="flex items-center gap-2 text-xs text-slate-300">
            Deadline:
            <select
              className="ss-input w-auto py-1.5 text-xs"
              value={deadlineHours}
              onChange={(e) => setDeadlineHours(Number(e.target.value))}
            >
              <option value={24}>24h</option>
              <option value={48}>48h</option>
              <option value={72}>72h</option>
            </select>
          </label>
        )}
      </div>

      {/* Listings View */}
      {(tab === 'REQUEST' || tab === 'OFFER') && (
        <section aria-label="Skill Exchange">
          <div className="mb-4">
            <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Skill Exchange</p>
            <h2 className="mb-1 text-xl font-bold text-[#19233b]">{tab === 'REQUEST' ? 'Find help from another student' : 'Offer a skill to the community'}</h2>
            <p className="mb-0 text-sm text-slate-400">Apply what you learn by sharing skills through token-based requests and offers.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleListings.map((l) => (
            <article key={l.id} className="ss-card flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="ss-badge bg-sky-500/15 text-sky-300">{l.category}</span>
                  <span className="ss-badge bg-slate-700/60 text-slate-200">Tier {l.effort_tier}</span>
                  {l.is_urgent && <span className="ss-badge bg-rose-500/20 text-rose-300">Urgent Flare</span>}
                  {l.is_featured && <span className="ss-badge bg-amber-500/20 text-amber-300">Featured</span>}
                  {l.is_mock_viva && <span className="ss-badge bg-emerald-500/20 text-emerald-300">Mock Viva</span>}
                </div>
                <h3 className="text-base font-bold text-white">{l.title}</h3>
                <p className="text-sm text-slate-400">{l.description}</p>
                <p className="rounded-lg bg-[#0b0f16]/70 p-2.5 text-xs text-slate-300">
                  <strong className="text-sky-300">Acceptance:</strong> {l.acceptance_criteria}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[#243249] pt-3">
                <div>
                  <p className="text-sm font-bold text-emerald-400">{l.price_tokens} Tokens</p>
                  <Link to={`/users/${l.owner_id}`} className="text-xs text-slate-400 hover:text-sky-300">
                    {l.owner_name} · {l.owner_completion_rate}%
                  </Link>
                </div>
                {l.listing_type === 'OFFER' && l.owner_id !== user?.id ? (
                  <button type="button" onClick={() => acceptListing(l.id)} className="ss-btn-emerald px-3.5 py-2 text-xs">Book Offer</button>
                ) : l.listing_type === 'REQUEST' && l.owner_id !== user?.id ? (
                  (() => {
                    const existingApplication = applications.find((application) => application.listing_id === l.id && application.applicant_id === user?.id);
                    return existingApplication?.status === 'Pending' ? (
                      <span className="text-xs font-semibold text-[#936700]">Awaiting requester approval</span>
                    ) : (
                      <button type="button" onClick={() => { setApplyingListing(l); setApplicationMessage(''); }} className="ss-btn-emerald px-3.5 py-2 text-xs">
                        {existingApplication?.status === 'Rejected' ? 'Apply again' : 'Apply'}
                      </button>
                    );
                  })()
                ) : l.listing_type === 'REQUEST' && l.owner_id === user?.id ? (
                  <button type="button" onClick={() => setReviewListingId(reviewListingId === l.id ? null : l.id)} className="ss-btn-ghost px-3.5 py-2 text-xs">
                    Review applications ({applications.filter((application) => application.listing_id === l.id && application.status === 'Pending').length})
                  </button>
                ) : (
                  <span className="text-xs text-slate-500">Your listing</span>
                )}
              </div>
            </article>
          ))}
          {visibleListings.length === 0 && (
            <div className="ss-card col-span-full text-center text-sm text-slate-400">
              No active {tab.toLowerCase()} listings right now.
            </div>
          )}
          </div>
        </section>
      )}

      {tab === 'REQUEST' && reviewListingId && (
        <section className="space-y-3" aria-label="Request applications">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Requester approval</p>
              <h2 className="mb-0 text-xl font-bold text-[#19233b]">Applications for {listings.find((listing) => listing.id === reviewListingId)?.title}</h2>
            </div>
            <button type="button" onClick={() => setReviewListingId(null)} className="ss-btn-ghost px-3 py-1.5 text-xs">Close</button>
          </div>
          {applications.filter((application) => application.listing_id === reviewListingId && application.status === 'Pending').map((application) => (
            <article key={application.id} className="ss-card flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h3 className="mb-1 text-base font-bold text-[#19233b]">{application.applicant_name}</h3>
                <p className="mb-2 text-xs text-[#667085]">{application.applicant_enrollment || 'Student'} · {application.applicant_completion_rate}% completion</p>
                <p className="mb-0 whitespace-pre-wrap text-sm leading-6 text-[#5b667a]">{application.message}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => approveApplication(application)} className="ss-btn-primary px-3 py-2 text-xs">Approve and lock tokens</button>
                <button type="button" onClick={() => rejectApplication(application)} className="ss-btn-ghost px-3 py-2 text-xs">Decline</button>
              </div>
            </article>
          ))}
          {applications.filter((application) => application.listing_id === reviewListingId && application.status === 'Pending').length === 0 && (
            <div className="ss-card text-sm text-slate-400">No pending applications for this request.</div>
          )}
        </section>
      )}

      {/* Contracts View */}
      {tab === 'CONTRACTS' && (
        <div className="grid gap-4 md:grid-cols-2">
          {contracts.map((c) => (
            <Link key={c.id} to={`/contracts/${c.id}`} className="ss-card block no-underline transition hover:border-sky-400/50">
              <div className="mb-2 flex items-center justify-between">
                <span className="ss-badge bg-sky-500/15 text-sky-300">{c.status}</span>
                <span className="text-sm font-bold text-emerald-400">{c.escrow_amount} Tokens</span>
              </div>
              <h3 className="mb-1 text-base font-bold text-white">{c.title}</h3>
              <p className="mb-0 text-xs text-slate-400">
                {c.requester_name} → {c.provider_name} · {c.category}
              </p>
            </Link>
          ))}
          {contracts.length === 0 && (
            <div className="ss-card col-span-full text-center text-sm text-slate-400">No contracts yet.</div>
          )}
        </div>
      )}

      {/* Projects Quick View */}
      {tab === 'PROJECTS' && (
        <div className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => (
            <Link key={p.id} to={`/projects/${p.id}`} className="ss-card block no-underline transition hover:border-emerald-400/50">
              <div className="mb-2 flex items-center justify-between">
                <span className="ss-badge bg-emerald-500/15 text-emerald-300">{p.category} · {p.difficulty}</span>
                <span className="text-sm font-bold text-sky-300">+{p.token_payout} Tokens</span>
              </div>
              <h3 className="mb-1 text-base font-bold text-white">{p.title}</h3>
              <p className="mb-0 text-xs text-slate-400">{p.badge_name}</p>
            </Link>
          ))}
        </div>
      )}

      {/* New Listing + AI Task Scoper Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="ss-card max-h-[90vh] w-full max-w-xl overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Post Listing</h2>
              <button type="button" onClick={() => setShowNew(false)} className="ss-btn-ghost px-3 py-1 text-xs">Close</button>
            </div>

            <div className="rounded-xl border border-sky-400/25 bg-sky-500/10 p-3 space-y-2">
              <p className="text-xs font-semibold text-sky-300">AI Task Scoper &amp; Token Estimator</p>
              <div className="flex gap-2">
                <input
                  className="ss-input text-xs"
                  placeholder="Rough draft: e.g. fix responsive navbar overflow on mobile..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button type="button" disabled={scoping} onClick={runAiScope} className="ss-btn-primary shrink-0 px-3 py-2 text-xs">
                  {scoping ? 'Scoping...' : 'AI Scope'}
                </button>
              </div>
            </div>

            <form onSubmit={createListing} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select className="ss-input" value={newListing.listingType} onChange={(e) => setNewListing({ ...newListing, listingType: e.target.value })}>
                  <option value="REQUEST">REQUEST (Need help)</option>
                  <option value="OFFER">OFFER (Instant-book gig)</option>
                </select>
                <select className="ss-input" value={newListing.category} onChange={(e) => setNewListing({ ...newListing, category: e.target.value })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <input className="ss-input" placeholder="Listing title" value={newListing.title} onChange={(e) => setNewListing({ ...newListing, title: e.target.value })} required />
              <textarea className="ss-input min-h-20" placeholder="Description" value={newListing.description} onChange={(e) => setNewListing({ ...newListing, description: e.target.value })} required />
              <textarea className="ss-input min-h-20" placeholder="Acceptance criteria" value={newListing.acceptanceCriteria} onChange={(e) => setNewListing({ ...newListing, acceptanceCriteria: e.target.value })} required />
              <div className="grid grid-cols-2 gap-3">
                <select className="ss-input" value={newListing.effortTier} onChange={(e) => setNewListing({ ...newListing, effortTier: Number(e.target.value) })}>
                  {[1, 2, 3].map((t) => <option key={t} value={t}>{TIER_LABEL[t]}</option>)}
                </select>
                <input type="number" className="ss-input" value={newListing.priceTokens} onChange={(e) => setNewListing({ ...newListing, priceTokens: Number(e.target.value) })} required />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={newListing.isMockViva} onChange={(e) => setNewListing({ ...newListing, isMockViva: e.target.checked })} />
                Boss-Level Mock Viva Arena offer (8–12 Tokens)
              </label>
              <button type="submit" className="ss-btn-emerald w-full">Publish Listing</button>
            </form>
          </div>
        </div>
      )}

      {applyingListing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
          <form onSubmit={submitApplication} className="ss-card w-full max-w-lg space-y-4">
            <div>
              <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Apply to request</p>
              <h2 className="mb-0 text-xl font-bold text-[#19233b]">{applyingListing.title}</h2>
            </div>
            <p className="mb-0 text-sm text-[#667085]">The requester will review your application. Tokens are only locked after they approve it.</p>
            <label className="block text-sm font-semibold text-[#344054]">
              How can you help?
              <textarea
                className="ss-input mt-1 min-h-28"
                minLength={20}
                maxLength={1000}
                required
                value={applicationMessage}
                onChange={(event) => setApplicationMessage(event.target.value)}
                placeholder="Describe your relevant experience and how you would approach this request."
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setApplyingListing(null)} className="ss-btn-ghost">Cancel</button>
              <button type="submit" className="ss-btn-primary">Send application</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
