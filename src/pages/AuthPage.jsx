import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function AuthPage({ mode = 'login' }) {
  const { user, login, register, verifyOtp, resendOtp, devOtp } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    enrollmentId: '',
    batch: '',
    skills: '',
  });
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState('form');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  if (user && user.emailVerified && step !== 'otp') {
    return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />;
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      if (mode === 'login') {
        const u = await login(form.email, form.password);
        toast(`Welcome back, ${u.fullName}!`, 'success');
        navigate(u.role === 'ADMIN' ? '/admin' : '/dashboard');
      } else {
        const skills = form.skills.split(',').map((s) => s.trim()).filter(Boolean);
        await register({ ...form, skills });
        toast('Account created! Enter the OTP sent to your Bahria email.', 'success');
        setStep('otp');
      }
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await verifyOtp(otp);
      toast('Email verified! 15 starter Skill Tokens granted.', 'success');
      navigate('/dashboard');
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  if (step === 'otp' || (user && !user.emailVerified)) {
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="ss-card space-y-5">
          <div>
            <span className="ss-badge mb-2 bg-emerald-500/15 text-emerald-300">Campus OTP Verification</span>
            <h1 className="text-2xl font-bold">Verify your Bahria email</h1>
            <p className="text-sm text-slate-400">
              Enter the 6-digit OTP to unlock guided project tracks and your 15 starter Skill Tokens.
            </p>
            {devOtp && (
              <div className="mt-3 rounded-xl border border-sky-400/30 bg-sky-500/10 p-3 text-xs text-sky-200">
                Dev Mode OTP: <code className="font-mono font-bold text-white">{devOtp}</code>
              </div>
            )}
          </div>
          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">6-digit OTP Code</label>
              <input
                className="ss-input font-mono tracking-widest"
                placeholder="123456"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
              />
              {errors.code && <p className="mt-1 text-xs text-rose-400">{errors.code}</p>}
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="ss-btn-emerald flex-1">
                {busy ? 'Verifying...' : 'Verify & Claim 15 Tokens'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await resendOtp();
                  toast('New OTP generated.', 'info');
                }}
                className="ss-btn-ghost"
              >
                Resend
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="ss-card space-y-5">
        <div>
          <span className="ss-badge mb-2 bg-sky-500/15 text-sky-300">
            {mode === 'login' ? 'Member Sign In' : 'Verified Bahria Students Only'}
          </span>
          <h1 className="text-2xl font-bold">{mode === 'login' ? 'Welcome back' : 'Create your student account'}</h1>
          <p className="text-sm text-slate-400">
            {mode === 'login'
              ? 'Sign in with your @student.bahria.edu.pk account.'
              : 'Use your @student.bahria.edu.pk email to start learning through guided projects and earn 15 starter Skill Tokens.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">Full Name</label>
                <input className="ss-input" value={form.fullName} onChange={set('fullName')} placeholder="e.g. Saad Ali Bajwa" />
                {errors.fullName && <p className="mt-1 text-xs text-rose-400">{errors.fullName}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Enrollment ID</label>
                  <input className="ss-input" value={form.enrollmentId} onChange={set('enrollmentId')} placeholder="02-131232-078" />
                  {errors.enrollmentId && <p className="mt-1 text-xs text-rose-400">{errors.enrollmentId}</p>}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">Batch</label>
                  <input className="ss-input" value={form.batch} onChange={set('batch')} placeholder="Fall 2023" />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">University Email</label>
            <input className="ss-input" type="email" value={form.email} onChange={set('email')} placeholder="02-131232-078@student.bahria.edu.pk" />
            {errors.email && <p className="mt-1 text-xs text-rose-400">{errors.email}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">Password</label>
            <input className="ss-input" type="password" value={form.password} onChange={set('password')} placeholder="••••••••" />
            {errors.password && <p className="mt-1 text-xs text-rose-400">{errors.password}</p>}
          </div>

          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">Skills (comma-separated)</label>
              <input className="ss-input" value={form.skills} onChange={set('skills')} placeholder="React, Node.js, PostgreSQL" />
            </div>
          )}

          <button type="submit" disabled={busy} className="ss-btn-primary w-full">
            {busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Register & Send OTP'}
          </button>
        </form>

        <p className="mb-0 text-center text-xs text-slate-400">
          {mode === 'login' ? (
            <>New to SkillSwap? <Link to="/register" className="font-semibold text-sky-400">Create student account</Link></>
          ) : (
            <>Already have an account? <Link to="/login" className="font-semibold text-sky-400">Sign in</Link></>
          )}
        </p>
      </div>
    </div>
  );
}
