import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="space-y-0">
      <section className="ss-hero relative overflow-hidden bg-[linear-gradient(115deg,#16263f_0%,#174d50_58%,#0e8a7d_100%)] px-6 py-10 text-white sm:px-10 sm:py-14">
        <div className="max-w-3xl">
          <p className="mb-4 text-xs font-bold uppercase tracking-[0.18em] text-[#a9e3d8]">Project-based learning at Bahria University</p>
          <h1 className="mb-5 max-w-[16ch] text-4xl font-extrabold leading-tight text-white sm:text-5xl lg:text-6xl">
            Learn by building real projects.
          </h1>
          <p className="mb-7 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
            Choose a guided track, build a portfolio-ready project, and improve it through AI pre-audit and peer review. Earn verified badges and Skill Tokens as you make progress.
          </p>
          <div className="mb-8 flex flex-wrap gap-3">
            <Link to="/projects" className="inline-flex items-center rounded-lg bg-[#e8a500] px-5 py-3 font-bold text-[#19233b] no-underline transition hover:bg-[#f4b51b]">Explore learning tracks</Link>
            {user ? (
              <Link to="/dashboard" className="inline-flex items-center rounded-lg border border-white/25 bg-white/10 px-5 py-3 font-semibold text-white no-underline transition hover:bg-white/20">Open your workspace</Link>
            ) : (
              <Link to="/register" className="inline-flex items-center rounded-lg border border-white/25 bg-white/10 px-5 py-3 font-semibold text-white no-underline transition hover:bg-white/20">Join the community</Link>
            )}
          </div>

          <div className="grid max-w-[760px] grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Project-based learning: choose a track, build a project, get feedback and earn recognition">
            <div className="rounded-xl border border-white/15 bg-white/[0.08] p-4 text-center">
              <div className="text-sm opacity-[.85]">01 · Choose</div>
              <div className="font-display text-xl font-extrabold">Pick a learning track</div>
              <div className="text-sm opacity-[.85]">Backend, frontend, data, or design</div>
            </div>
            <div className="rounded-xl border border-white/15 bg-white/[0.08] p-4 text-center">
              <div className="text-sm opacity-[.85]">02 · Build</div>
              <div className="font-display text-xl font-extrabold">Make it real</div>
              <div className="text-sm opacity-[.85]">Complete milestones and reflect</div>
            </div>
            <div className="rounded-xl border border-[#e8a500] bg-[#e8a500] p-4 text-center text-[#19233b]">
              <div className="text-sm opacity-[.85]">03 · Grow</div>
              <div className="font-display text-xl font-extrabold">Get feedback</div>
              <div className="text-sm opacity-[.85]">Earn badges and Skill Tokens</div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[1280px] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">Learn through practice</p>
        <h2 className="mb-6 text-2xl font-bold text-[#19233b] sm:text-3xl">A project path from first commit to feedback</h2>
        <ol className="grid list-none gap-4 p-0 sm:grid-cols-2 xl:grid-cols-4">
          <li className="rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)]"><span className="mb-2 grid h-8 w-8 place-items-center rounded-full bg-[#0e8a7d] font-bold text-white">1</span><h3 className="mb-2 text-lg font-bold text-[#19233b]">Choose a guided track</h3><p className="mb-0 text-sm leading-6 text-[#667085]">Focus on a Backend, Frontend, Database, or UI/UX project with clear milestones.</p></li>
          <li className="rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)]"><span className="mb-2 grid h-8 w-8 place-items-center rounded-full bg-[#0e8a7d] font-bold text-white">2</span><h3 className="mb-2 text-lg font-bold text-[#19233b]">Build and document</h3><p className="mb-0 text-sm leading-6 text-[#667085]">Work through milestones, make distinct commits, and explain the decisions behind your work.</p></li>
          <li className="rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)]"><span className="mb-2 grid h-8 w-8 place-items-center rounded-full bg-[#0e8a7d] font-bold text-white">3</span><h3 className="mb-2 text-lg font-bold text-[#19233b]">Get useful feedback</h3><p className="mb-0 text-sm leading-6 text-[#667085]">Submit for AI pre-audit and peer review, then use the feedback to improve your project.</p></li>
          <li className="rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)]"><span className="mb-2 grid h-8 w-8 place-items-center rounded-full bg-[#0e8a7d] font-bold text-white">4</span><h3 className="mb-2 text-lg font-bold text-[#19233b]">Show what you can do</h3><p className="mb-0 text-sm leading-6 text-[#667085]">Earn verified badges and tokens as you grow a portfolio of completed work.</p></li>
        </ol>
      </section>

      <section className="mx-auto w-full max-w-[1280px] px-4 pb-14 sm:px-6 lg:px-8">
        <div className="mb-5">
          <p className="mb-1 text-xs font-bold uppercase tracking-[0.15em] text-[#0e8a7d]">More ways to grow</p>
          <h2 className="mb-0 text-2xl font-bold text-[#19233b]">Keep learning with SkillSwap</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <article className="rounded-2xl border border-[#b4d9d3] bg-[#e6f5f1] p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)] md:col-span-2"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0e8a7d]">Start learning</p><h3 className="mb-2 text-lg font-bold text-[#19233b]">Build your next portfolio project</h3><p className="mb-4 text-sm leading-6 text-[#667085]">Choose a guided track, complete milestones, submit your work, and grow through structured AI and peer feedback.</p><Link to="/projects" className="text-sm font-semibold text-[#0a6b61]">Explore learning tracks <span aria-hidden="true">→</span></Link></article>
          <article className="rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)]"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0e8a7d]">Skill Exchange</p><h3 className="mb-2 text-lg font-bold text-[#19233b]">Trade skills through peer requests and offers</h3><p className="mb-4 text-sm leading-6 text-[#667085]">Ask for help on a project or offer a skill to another student. Effort-based token pricing and escrow-backed contracts keep the exchange clear and protected.</p><Link to={user ? '/skill-exchange' : '/login'} className="text-sm font-semibold text-[#0a6b61]">Explore Skill Exchange <span aria-hidden="true">→</span></Link></article>
          <article className="rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)]"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0e8a7d]">Recognize progress</p><h3 className="mb-2 text-lg font-bold text-[#19233b]">Grow skills and your portfolio</h3><p className="mb-4 text-sm leading-6 text-[#667085]">Earn verified badges and Skill Tokens as you complete reviewed projects.</p><Link to={user ? '/profile' : '/register'} className="text-sm font-semibold text-[#0a6b61]">See how to get started <span aria-hidden="true">→</span></Link></article>
          <article className="rounded-2xl border border-[#e1e8e9] bg-white p-5 shadow-[0_8px_30px_rgba(25,35,59,0.04)]"><p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0e8a7d]">Token rewards</p><h3 className="mb-2 text-lg font-bold text-[#19233b]">Support your learning streak</h3><p className="mb-4 text-sm leading-6 text-[#667085]">Use earned tokens for streak protection, portfolio showcases, and listing boosts.</p><Link to={user ? '/shop' : '/register'} className="text-sm font-semibold text-[#0a6b61]">Explore rewards <span aria-hidden="true">→</span></Link></article>
        </div>
      </section>
    </div>
  );
}
