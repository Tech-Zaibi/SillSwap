import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import App from '../App.jsx';
import { ToastProvider } from '../context/ToastContext.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { loginAs, logout } from '../services/authService.js';
import { startTestApiServer } from './testApiServer.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function renderAt(path, inspect) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider>
      </MemoryRouter>
    );
  });
  const deadline = Date.now() + 2000;
  do {
    await act(async () => { await new Promise((r) => setTimeout(r, 15)); });
  } while (el.textContent.includes('Loading...') && Date.now() < deadline);
  if (inspect) await act(async () => inspect(el));
  const text = el.textContent;
  await act(async () => root.unmount());
  el.remove();
  return text;
}

let api;
beforeEach(async () => {
  logout();
  api = await startTestApiServer();
});

afterEach(async () => {
  logout();
  await api?.close();
});

describe('pages render with demo data', () => {
  it('public pages', async () => {
    expect(await renderAt('/')).toContain('Get help with your skills');
    expect(await renderAt('/login')).toContain('Log in');
    expect(await renderAt('/register')).toContain('Create your account');
    expect(await renderAt('/contact')).toContain('Contact / Query');
    expect(await renderAt('/nope')).toContain('Page not found');
    await renderAt('/', async (el) => {
      expect(el.querySelector('.nav-links a[href="/contact"]')).not.toBeNull();
    });
  });

  it('redirects guests to login', async () => {
    expect(await renderAt('/wallet')).toContain('Log in');
  });

  it('redirects logged-in members and admins from login to the landing page', async () => {
    const accounts = [
      { userId: 'u_ali', dashboard: '/dashboard' },
      { userId: 'u_admin', dashboard: '/admin' },
    ];

    for (const account of accounts) {
      await loginAs(account.userId);
      await renderAt('/login', async (el) => {
        const deadline = Date.now() + 5000;
        while (!el.querySelector('.hero h1') && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        expect(el.querySelector('.hero h1')?.textContent).toContain('Get help with your skills');
        expect(el.querySelector('.hero a.btn')?.getAttribute('href')).toBe(account.dashboard);
        expect(el.querySelector(`.nav-links a[href="${account.dashboard}"]`)).not.toBeNull();
        if (account.userId === 'u_ali') expect(el.querySelector('.nav-links a[href="/contact"]')).not.toBeNull();
        else expect(el.querySelector('.nav-links a[href="/contact"]')).toBeNull();
      });
      logout();
    }
  });

  it('member pages', async () => {
    await loginAs('u_ali');
    const checks = {
      '/dashboard': 'Needs your attention',
      '/tasks': 'Browse tasks',
      '/tasks/new': 'Post a task',
      '/tasks/t_1': 'Applicants',
      '/tasks/t_13': 'Review',
      '/my-tasks': 'My tasks',
      '/wallet': 'Transaction history',
      '/notifications': 'Notifications',
      '/profile': 'Your profile',
      '/users/u_ayesha': 'Reviews',
    };
    for (const [path, expected] of Object.entries(checks)) {
      const text = await renderAt(path);
      expect(text, path).toContain(expected);
      expect(text, path).not.toContain('Something went wrong');
    }
    expect(await renderAt('/admin')).toContain('Needs your attention'); // member is redirected away
    expect(await renderAt('/tasks/t_12')).not.toContain('Approve and pay'); // Ali is not part of this task
    logout();
  });

  it('requester sees approve button on a submitted task', async () => {
    await loginAs('u_hamza');
    await renderAt('/tasks/t_12', async (el) => {
      expect(el.textContent).toContain('Approve and pay 4 tokens');
      expect(el.textContent).toContain('What you will receive');
      expect(el.textContent).not.toContain('What you will deliver');
    });
  });

  it('provider can add multiple files and sees combined file-limit errors', async () => {
    await loginAs('u_sara');
    await renderAt('/tasks/t_11', async (el) => {
      expect(el.textContent).toContain('What you will deliver');
      expect(el.textContent).not.toContain('What you will receive');
      expect(el.textContent).not.toContain('Add a folder');
      const fileInput = el.querySelector('input[type="file"][multiple]');
      expect(fileInput).not.toBeNull();
      expect(el.querySelector('input[webkitdirectory]')).toBeNull();

      const files = Array.from({ length: 30 }, (_, index) =>
        new File([`file ${index}`], `file-${index}.txt`)
      );
      Object.defineProperty(fileInput, 'files', {
        configurable: true,
        value: files,
      });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      expect(el.textContent).toContain('file-0.txt');

      Object.defineProperty(fileInput, 'files', {
        configurable: true,
        value: [new File(['extra'], 'extra.txt')],
      });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      expect(el.textContent).toContain('You can attach up to 30 files.');
    });
  });

  it('admin pages', async () => {
    await loginAs('u_admin');
    expect(await renderAt('/admin')).toContain('Admin panel');
    expect(await renderAt('/admin?tab=queries')).toContain('No queries yet');
    expect(await renderAt('/dashboard')).toContain('Admin panel'); // redirected
  });
});
