import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLoad } from '../hooks/useLoad.js';
import { listTasksPaged } from '../services/taskService.js';
import { CATEGORIES } from '../domain/constants.js';
import TaskCard from '../components/TaskCard.jsx';
import Btn from '../components/ui/Btn.jsx';
import { LoadingState, ErrorState, EmptyState } from '../components/ui/StateMessage.jsx';

const EMPTY = { search: '', category: '', minReward: '', maxReward: '', sort: 'newest', matchSkills: false };
const PAGE_SIZE = 12;
const inputClass = 'w-full rounded-xl border border-[#dce5e7] bg-[#fbfcfc] px-3.5 py-2.5 text-sm text-[#25324a] outline-none transition placeholder:text-[#98a2b3] focus:border-[#0e8a7d] focus:ring-4 focus:ring-[#0e8a7d]/10';

export default function Tasks() {
  const { user } = useAuth();
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(0);
  const activeSkills = filters.matchSkills && user?.skills?.length ? user.skills : [];

  const { data, loading, error } = useLoad(
    () =>
      listTasksPaged({
        ...filters,
        skills: activeSkills,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
    [JSON.stringify(filters), page, activeSkills.join(',')]
  );

  const set = (key) => (event) => {
    setPage(0);
    setFilters({ ...filters, [key]: event.target.value });
  };

  const reset = () => {
    setPage(0);
    setFilters(EMPTY);
  };

  const tasks = data?.tasks || [];
  const total = data?.total ?? tasks.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Find your next opportunity</p>
          <h1 className="mb-2 font-['Bricolage_Grotesque'] text-3xl font-extrabold tracking-tight text-[#19233b] sm:text-4xl">Browse tasks</h1>
          <p className="mb-0 max-w-2xl text-sm text-[#667085] sm:text-base">Discover campus and peer tasks where your skills can make a difference.</p>
        </div>
        {user?.skills?.length > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#dce5e7] bg-white px-3.5 py-2 text-sm font-semibold text-[#25324a] shadow-sm transition hover:border-[#0e8a7d]">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#0e8a7d]"
              checked={filters.matchSkills}
              onChange={(e) => {
                setPage(0);
                setFilters({ ...filters, matchSkills: e.target.checked });
              }}
            />
            <span>Match my skills ({user.skills.slice(0, 3).join(', ')}{user.skills.length > 3 ? '...' : ''})</span>
          </label>
        )}
      </div>

      <section className="mb-7 rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)] sm:p-6">
        <div className="mb-4">
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Search & refine</p>
          <h2 className="mb-0 font-['Bricolage_Grotesque'] text-lg font-bold text-[#19233b]">Find the right fit</h2>
        </div>
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(220px,2fr)_minmax(170px,1.3fr)_minmax(120px,0.8fr)_minmax(120px,0.8fr)_minmax(170px,1.2fr)_auto]" role="search" aria-label="Filter open tasks">
          <div>
            <label htmlFor="q" className="mb-1.5 block text-sm font-semibold text-[#344054]">Search</label>
            <input id="q" className={inputClass} value={filters.search} onChange={set('search')} placeholder="Python, logo, SQL..." />
          </div>
          <div>
            <label htmlFor="cat" className="mb-1.5 block text-sm font-semibold text-[#344054]">Category</label>
            <select id="cat" className={inputClass} value={filters.category} onChange={set('category')}>
              <option value="">All categories</option>
              {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="min" className="mb-1.5 block text-sm font-semibold text-[#344054]">Min tokens</label>
            <input id="min" type="number" min="0" className={inputClass} value={filters.minReward} onChange={set('minReward')} />
          </div>
          <div>
            <label htmlFor="max" className="mb-1.5 block text-sm font-semibold text-[#344054]">Max tokens</label>
            <input id="max" type="number" min="0" className={inputClass} value={filters.maxReward} onChange={set('maxReward')} />
          </div>
          <div>
            <label htmlFor="sort" className="mb-1.5 block text-sm font-semibold text-[#344054]">Sort by</label>
            <select id="sort" className={inputClass} value={filters.sort} onChange={set('sort')}>
              <option value="newest">Newest first</option>
              <option value="rewardHigh">Highest reward</option>
              <option value="rewardLow">Lowest reward</option>
              <option value="deadline">Deadline soonest</option>
            </select>
          </div>
          <Btn variant="ghost" className="h-[42px] rounded-xl px-4" onClick={reset}>Clear filters</Btn>
        </div>
      </section>

      {loading && !data && <LoadingState />}
      {error && <ErrorState error={error} />}
      {data && (tasks.length ? (
        <section>
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="mb-0 text-sm text-[#667085]">
              Showing <span className="font-bold text-[#25324a]">{tasks.length}</span> of{' '}
              <span className="font-bold text-[#25324a]">{total}</span> open task{total === 1 ? '' : 's'}
            </p>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <Btn size="sm" variant="ghost" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous</Btn>
                <span className="text-xs font-semibold text-[#667085]">Page {page + 1} of {totalPages}</span>
                <Btn size="sm" variant="ghost" disabled={page + 1 >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Btn>
              </div>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {tasks.map((task) => <TaskCard key={task.id} task={task} />)}
          </div>
        </section>
      ) : (
        <EmptyState title="No tasks match your filters">
          Try a different search, or{' '}
          <button type="button" className="cursor-pointer font-semibold text-[#0a6b61] underline underline-offset-2" onClick={reset}>
            clear the filters
          </button>.
        </EmptyState>
      ))}
    </div>
  );
}
