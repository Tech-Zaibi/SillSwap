import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../services/api.js';

export default function ShopPage() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [shop, setShop] = useState(null);
  const [listings, setListings] = useState([]);
  const [selectedListing, setSelectedListing] = useState('');

  async function load() {
    const [sRes, lRes] = await Promise.all([api('/shop'), api('/listings')]);
    setShop(sRes);
    setListings((lRes.listings || []).filter((l) => l.owner_id === user?.id));
  }

  useEffect(() => { load().catch((e) => toast(e.message, 'error')); }, [user?.id]);

  async function buy(endpoint, body, msg) {
    try {
      await api(endpoint, { method: 'POST', body });
      await refresh();
      await load();
      toast(msg, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  if (!shop) return <div className="ss-card text-sm text-slate-400">Loading Token Shop...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Rewards and upgrades</p>
          <h1 className="text-3xl font-extrabold text-[#19233b]">Skill Token Shop</h1>
          <p className="text-sm text-slate-400">Spend earned tokens cleanly via the Command-pattern transactional burn ledger.</p>
        </div>
        <div className="ss-card px-4 py-3 text-right">
          <p className="text-xs text-slate-400">Available Balance</p>
          <p className="font-display text-2xl font-extrabold text-emerald-400">{shop.balance} Tokens</p>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="ss-card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Weekly Streak Freeze Shield</h2>
            <span className="ss-badge bg-sky-500/15 text-sky-300">4 Tokens</span>
          </div>
          <p className="text-sm text-slate-400">Protect your active learning streak ({shop.streak.current_streak}w) if you miss a week. Owned: {shop.streak.shield_count}.</p>
          <button type="button" onClick={() => buy('/shop/streak-shield', {}, 'Streak Shield purchased!')} className="ss-btn-primary">
            Buy Streak Shield
          </button>
        </div>

        <div className="ss-card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Featured Portfolio Showcase</h2>
            <span className="ss-badge bg-emerald-500/15 text-emerald-300">6 Tokens</span>
          </div>
          <p className="text-sm text-slate-400">Unlock pinned portfolio projects &amp; highlighted testimonials on your public profile.</p>
          <button
            type="button"
            disabled={shop.showcaseUnlocked}
            onClick={() => buy('/shop/showcase-unlock', {}, 'Portfolio Showcase unlocked!')}
            className="ss-btn-emerald"
          >
            {shop.showcaseUnlocked ? 'Already Unlocked' : 'Unlock Showcase'}
          </button>
        </div>

        <div className="ss-card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Urgent Bounty Flare (12h)</h2>
            <span className="ss-badge bg-rose-500/15 text-rose-300">3 Tokens</span>
          </div>
          <p className="text-sm text-slate-400">Pin one of your active REQUEST listings with an Urgent badge for 12 hours (100% burned).</p>
          <div className="flex gap-2">
            <select className="ss-input text-xs" value={selectedListing} onChange={(e) => setSelectedListing(e.target.value)}>
              <option value="">Choose your listing...</option>
              {listings.filter((l) => l.listing_type === 'REQUEST').map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
            <button type="button" disabled={!selectedListing} onClick={() => buy('/shop/urgent-flare', { listingId: selectedListing }, 'Urgent Flare applied!')} className="ss-btn-danger shrink-0 text-xs">
              Flare
            </button>
          </div>
        </div>

        <div className="ss-card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Featured Offer Boost (48h)</h2>
            <span className="ss-badge bg-amber-500/15 text-amber-300">5 Tokens</span>
          </div>
          <p className="text-sm text-slate-400">Prioritize one of your OFFER listings at the top of the marketplace for 48 hours.</p>
          <div className="flex gap-2">
            <select className="ss-input text-xs" value={selectedListing} onChange={(e) => setSelectedListing(e.target.value)}>
              <option value="">Choose your offer...</option>
              {listings.filter((l) => l.listing_type === 'OFFER').map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
            <button type="button" disabled={!selectedListing} onClick={() => buy('/shop/offer-boost', { listingId: selectedListing }, 'Offer Boost applied!')} className="ss-btn-primary shrink-0 text-xs">
              Boost
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
