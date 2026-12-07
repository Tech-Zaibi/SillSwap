import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { ToastProvider } from '../context/ToastContext.jsx';
import { loginAs } from '../services/authService.js';
import { seedIfEmpty } from '../services/seed.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function renderContact() {
  const element = document.createElement('div');
  document.body.appendChild(element);
  const root = createRoot(element);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/contact']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    );
  });
  return {
    element,
    root,
    cleanup: async () => {
      await act(async () => root.unmount());
      element.remove();
    },
  };
}

function changeValue(element, value) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set;
  setter.call(element, value);
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  localStorage.clear();
  seedIfEmpty();
});

describe('Contact page', () => {
  it('renders the form and shows field errors on an empty submit', async () => {
    const { element, cleanup } = await renderContact();
    try {
      expect(element.textContent).toContain('Contact / Query');
      expect(element.querySelector('input[autocomplete="name"]')).not.toBeNull();
      expect(element.querySelector('input[autocomplete="email"]')).not.toBeNull();
      expect(element.querySelector('textarea')).not.toBeNull();

      await act(async () => {
        element.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });

      expect(element.textContent).toContain('Enter your name.');
      expect(element.textContent).toContain('Enter a valid email address.');
      expect(element.textContent).toContain('Describe your problem.');
    } finally {
      await cleanup();
    }
  });

  it('shows success after a valid submit and clears the problem field', async () => {
    const { element, cleanup } = await renderContact();
    try {
      await act(async () => {
        changeValue(element.querySelector('input[autocomplete="name"]'), 'Guest User');
        changeValue(element.querySelector('input[autocomplete="email"]'), 'guest@example.com');
        changeValue(element.querySelector('textarea'), 'I need help signing into my account.');
      });

      await act(async () => {
        element.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(element.textContent).toContain('Your message was sent. The admin will review it.');
      expect(element.querySelector('textarea').value).toBe('');
      expect(element.textContent).toContain('0/1000');
    } finally {
      await cleanup();
    }
  });

  it('prefills the name and email for a logged-in member', async () => {
    await loginAs('u_ali');
    const { element, cleanup } = await renderContact();
    try {
      expect(element.querySelector('input[autocomplete="name"]').value).toBe('Ali Raza');
      expect(element.querySelector('input[autocomplete="email"]').value).toBe('ali@demo.com');
    } finally {
      await cleanup();
    }
  });
});
