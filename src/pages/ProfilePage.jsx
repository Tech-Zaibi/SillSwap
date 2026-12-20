import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../services/api.js';

export default function ProfilePage() {
  const { id } = useParams();
  const { user, refresh } = useAuth();
  const toast = useToast();
  const targetId = id || user?.id;
  const isSelf = !id || id === user?.id;

  const [profile, setProfile] = useState(null);
  const [ledger, setLedger] = useState([]);
  const [bio, setBio] = useState('');
  const [skills, setSkills] = useState('');

  async function load() {
    if (!targetId) return;
    const pRes = await api(`/users/${targetId}`);
    setProfile(pRes.user);
    setBio(pRes.user.bio || '');
    setSkills((pRes.user.skills || []).join(', '));
    if (isSelf) {
      const lRes = await api('/wallet/ledger?limit=30');
      setLedger(lRes.entries || []);
    } else {
      setLedger(pRes.user.publicLedger || []);
    }
  }

  useEffect(() => { load().catch((e) => toast(e.message, 'error')); }, [targetId]);

  async function save(e) {
    e.preventDefault();
    try {
      await api('/users/me', {
        method: 'PATCH',
        body: { bio, skills: skills.split(',').map((s) => s.trim()).filter(Boolean) },
      });
      await refresh();
      await load();
      toast('Profile updated!', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  if (!profile) return <div className="ss-card text-sm text-slate-400">Loading profile...</div>;

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Student profile</p>
      </div>
      <section className="ss-card flex flex-wrap items-start justify-between gap-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="ss-badge bg-sky-500/15 text-sky-300">{profile.role}</span>
            <span className="ss-badge bg-emerald-500/15 text-emerald-300">{profile.completionRate}% completion</span>
            {profile.showcaseUnlocked && <span className="ss-badge bg-amber-500/15 text-amber-300">Showcase Unlocked</span>}
          </div>
          <h1 className="text-3xl font-extrabold">{profile.fullName}</h1>
          <p className="text-sm text-slate-400">{profile.enrollmentId} · {profile.batch || 'Bahria Student'}</p>
          {profile.bio && <p className="max-w-2xl text-sm text-slate-300">{profile.bio}</p>}
          <div className="flex flex-wrap gap-1.5">
            {(profile.skills || []).map((s) => (
              <span key={s} className="ss-badge bg-[#182233] text-slate-200">{s}</span>
            ))}
          </div>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-400">Rating</p>
          <p className="font-display text-3xl font-extrabold text-sky-400">
            {profile.rating?.count ? `${profile.rating.average} ★` : '—'}
          </p>
          <p className="text-xs text-slate-400">{profile.rating?.count || 0} review(s)</p>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="ss-card space-y-3">
          <h2 className="text-lg font-bold">Verified Skill Badges</h2>
          {profile.badges?.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {profile.badges.map((b) => (
                <div key={b.id} className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <p className="text-sm font-bold text-emerald-300">{b.name}</p>
                  <p className="text-xs text-slate-400">{b.category}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400">Complete Mock Project tracks to earn verified skill badges.</p>
          )}

          {isSelf && (
            <form onSubmit={save} className="space-y-3 border-t border-[#243249] pt-4">
              <h3 className="text-sm font-bold text-sky-300">Edit Bio &amp; Skills</h3>
              <textarea className="ss-input min-h-20 text-xs" value={bio} onChange={(e) => setBio(e.target.value)} />
              <input className="ss-input text-xs" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Comma-separated skills" />
              <button type="submit" className="ss-btn-primary text-xs">Save Profile</button>
            </form>
          )}
        </section>

        <section className="ss-card space-y-3">
          <h2 className="text-lg font-bold">{isSelf ? 'Double-Entry Token Ledger' : 'Public Ledger Reputation'}</h2>
          <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
            {ledger.map((e, i) => (
              <div key={e.id || i} className="flex items-center justify-between gap-3 rounded-xl bg-[#0b0f16]/70 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="ss-badge mr-2 bg-slate-700/70 text-slate-200">{e.entry_type}</span>
                  <span className="text-slate-300">{e.description}</span>
                </div>
                <span className={`shrink-0 font-bold ${e.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {e.amount >= 0 ? `+${e.amount}` : e.amount}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
