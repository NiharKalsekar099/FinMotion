'use client';

import {useState, type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import {Eye, EyeOff, Lock, ArrowRight, AlertCircle} from 'lucide-react';
import {BrandMark} from '../components/BrandMark';

export default function StudioLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!password.trim() || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({password}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        authenticated?: boolean;
        error?: {message?: string};
      };

      if (!res.ok || !data.authenticated) {
        setError(data.error?.message ?? 'Incorrect studio passcode.');
        setSubmitting(false);
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setError('Network error while verifying passcode. Try again.');
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen flex flex-col justify-between px-6 sm:px-8 py-6 bg-obsidian-bg text-text-primary font-body bg-dot-grid">
      {/* Top technical marker bar */}
      <header className="flex items-center justify-between border-b border-dashed border-hairline-border pb-3">
        <div className="flex items-center gap-2">
          <BrandMark />
          <span className="font-headline text-headline-md text-text-primary tracking-tight">FinMotion</span>
        </div>
        <span className="font-mono text-mono-sm text-text-muted uppercase">STUDIO · AUTH_GATE // V2.4</span>
      </header>

      {/* Centered Auth Card */}
      <section className="w-full max-w-md mx-auto my-auto py-8">
        <article className="p-8 rounded-lg bg-card-surface border border-hairline-border flex flex-col gap-6">
          <header className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-cobalt uppercase tracking-wider">Creator Access</span>
            <h1 className="font-headline text-headline-lg text-text-primary">Sign in to FinMotion Studio</h1>
            <p className="font-body text-body-sm text-text-muted">
              Turn verified financial filings and economic data into fact-checked 9:16 Reels.
            </p>
          </header>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-md bg-error-tint border border-error flex items-start gap-2.5 text-on-error-tint"
            >
              <AlertCircle className="w-4 h-4 text-error shrink-0 mt-0.5" aria-hidden="true" />
              <span className="font-body text-body-sm">{error}</span>
            </div>
          )}

          <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="studio-passcode" className="font-label text-label-sm text-text-muted uppercase tracking-wider">
                  Studio Passcode
                </label>
                <span className="font-mono text-mono-sm text-text-muted">30d Session</span>
              </div>

              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-text-muted absolute left-3 pointer-events-none" aria-hidden="true" />
                <input
                  id="studio-passcode"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter STUDIO_PASSWORD"
                  autoFocus
                  autoComplete="current-password"
                  className="w-full pl-9 pr-10 py-2 rounded-md bg-obsidian-bg border border-hairline-border text-text-primary font-body text-body-md placeholder:text-text-muted/70 focus:outline-none focus:border-cobalt focus:ring-1 focus:ring-cobalt"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-2.5 p-1 text-text-muted hover:text-text-primary rounded"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || !password.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-cobalt text-on-cobalt font-label text-label-md font-medium transition-colors duration-120 ease-out hover:bg-on-cobalt-tint disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt"
            >
              <span>{submitting ? 'Verifying Passcode…' : 'Sign in to Workspace'}</span>
              {!submitting && <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          </form>

          <div className="pt-3 border-t border-dashed border-hairline-border flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-cobalt" aria-hidden="true" />
            <p className="font-label text-label-sm text-text-muted text-center">
              Google Search grounding &amp; 9:16 Remotion engine ready
            </p>
          </div>
        </article>
      </section>

      {/* Bottom technical footer */}
      <footer className="flex items-center justify-between border-t border-dashed border-hairline-border pt-3">
        <span className="font-mono text-mono-sm text-text-muted">9:16 VERTICAL ENGINE · 1080×1920</span>
        <span className="font-label text-label-sm text-text-muted">FinMotion Studio</span>
      </footer>
    </main>
  );
}
