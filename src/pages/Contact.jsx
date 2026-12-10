import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Query } from '../domain/models/Query.js';
import { submitQuery } from '../services/queryService.js';
import { errorMessage } from '../utils/messages.js';
import AuthLayout from '../components/ui/AuthLayout.jsx';
import TextField from '../components/ui/TextField.jsx';
import Button from '../components/ui/Button.jsx';
import { MailIcon, UserIcon } from '../components/ui/AuthIcons.jsx';

export default function Contact() {
  const { user } = useAuth();
  const toast = useToast();
  const problemId = useId();
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    problem: '',
  });
  const [errors, setErrors] = useState({});
  const [requestError, setRequestError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setForm((current) => ({
      ...current,
      name: current.name || user.name,
      email: current.email || user.email,
    }));
  }, [user]);

  function setField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    const fields = Query.validate(form);
    setErrors(fields);
    setRequestError('');
    if (Object.keys(fields).length) return;

    setBusy(true);
    try {
      await submitQuery({ ...form, userId: user?.id || null });
      toast('Your message was sent. The admin will review it.', 'success');
      setForm((current) => ({ ...current, problem: '' }));
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setRequestError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Contact / Query"
      subtitle="Tell the SkillSwap admin how we can help."
      footer={<>Need an account? <Link to="/register" className="ml-1 font-semibold text-brand hover:underline">Sign up</Link></>}
    >
      {requestError && (
        <div role="alert" className="mb-4 rounded-lg border border-coral/30 bg-coral/10 px-3.5 py-2.5 text-sm text-coral">
          {requestError}
        </div>
      )}
      <form onSubmit={submit} noValidate className="auth-form space-y-2.5">
        <TextField
          label="Name"
          icon={<UserIcon />}
          autoComplete="name"
          value={form.name}
          onChange={(event) => setField('name', event.target.value)}
          error={errors.name}
        />
        <TextField
          label="Email"
          type="email"
          icon={<MailIcon />}
          autoComplete="email"
          value={form.email}
          onChange={(event) => setField('email', event.target.value)}
          error={errors.email}
        />
        <div>
          <label htmlFor={problemId} className="mb-1 block text-sm font-medium text-ink">Problem</label>
          <textarea
            id={problemId}
            value={form.problem}
            onChange={(event) => setField('problem', event.target.value)}
            aria-invalid={errors.problem ? 'true' : undefined}
            aria-describedby={errors.problem ? `${problemId}-error` : `${problemId}-count`}
            rows={5}
            maxLength={1000}
            className={`block w-full resize-y rounded-xl border bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:outline-none focus:ring-4 ${
              errors.problem
                ? 'border-coral focus:ring-coral/20'
                : 'border-line focus:border-brand focus:ring-brand/20'
            }`}
          />
          {errors.problem ? (
            <p id={`${problemId}-error`} className="mt-1 text-sm text-coral">{errors.problem}</p>
          ) : null}
          <p id={`${problemId}-count`} className="mt-1 text-right text-xs text-muted" aria-live="polite">
            {form.problem.length}/1000
          </p>
        </div>
        <Button type="submit" loading={busy} className="w-full">
          {busy ? 'Sending...' : 'Send message'}
        </Button>
      </form>
    </AuthLayout>
  );
}
