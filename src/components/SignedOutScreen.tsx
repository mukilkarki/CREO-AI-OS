import React from 'react';
import { ArrowRight, Layers, ShieldCheck, Brain } from 'lucide-react';
import { activeFirebaseProjectId } from '../lib/firebase.ts';

interface SignedOutScreenProps {
  onSignIn: () => void;
  onSignInRedirect?: () => void;
  isSigningIn: boolean;
  error: string | null;
}

export const SignedOutScreen: React.FC<SignedOutScreenProps> = ({
  onSignIn,
  onSignInRedirect,
  isSigningIn,
  error,
}) => {
  return (
    <div className="min-h-screen bg-[#0C110F] text-[#EBF2EE] grid lg:grid-cols-12 items-stretch">
      {/* Left Narrative & Sign-In Column */}
      <div className="lg:col-span-5 flex flex-col justify-between p-8 sm:p-12 lg:p-14 border-b lg:border-b-0 lg:border-r border-[#222D27] bg-[#0C110F]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#4ADE80] text-[#08150D]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M5 7C5 5.895 5.895 5 7 5H17C18.105 5 19 5.895 19 7V11.5C19 12.605 18.105 13.5 17 13.5H13.5V19H10.5V13.5H7C5.895 13.5 5 12.605 5 11.5V7Z"
                fill="#08150D"
              />
              <circle cx="9.25" cy="9.25" r="1.4" fill="#4ADE80" />
              <circle cx="14.75" cy="9.25" r="1.4" fill="#4ADE80" />
            </svg>
          </div>
          <span className="font-display text-lg font-semibold tracking-tight text-[#EBF2EE] whitespace-nowrap">
            CREO AI OS
          </span>
        </div>

        <div className="my-12 lg:my-0 max-w-md">
          <h1
            className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-[#F1F7F3] leading-[1.08]"
            style={{ textWrap: 'balance' }}
          >
            Your Personal AI Team, All in One Place.
          </h1>
          <p className="mt-5 text-[15px] leading-relaxed text-[#95A69C]">
            Chat with seven specialized agents, save long-term memory and artifacts in Space, run reusable automations, and approve external actions inside chat—built privately for your personal use.
          </p>

          <div className="mt-9">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="group w-full sm:w-auto inline-flex items-center justify-center gap-3 rounded-full bg-[#D7F2DE] px-6 py-3 text-sm font-semibold text-[#0C1A12] transition-colors hover:bg-[#C3E9CE] disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>{isSigningIn ? 'Signing in...' : 'Continue with Google'}</span>
              {!isSigningIn && (
                <ArrowRight className="w-4 h-4 text-[#0C1A12]/70 transition-transform group-hover:translate-x-0.5" />
              )}
            </button>

            {onSignInRedirect && (
              <button
                type="button"
                onClick={onSignInRedirect}
                disabled={isSigningIn}
                className="mt-3 block text-xs font-medium text-[#8FA097] underline underline-offset-4 hover:text-[#5BE49B] disabled:opacity-50"
              >
                Pop-up blocked on mobile? Sign in with redirect
              </button>
            )}

            {error && (
              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200 leading-relaxed space-y-2">
                <p>{error}</p>
                {/(access_denied|test users|testing mode|verification)/i.test(error) && (
                  <a
                    href={`https://console.cloud.google.com/auth/audience?project=${encodeURIComponent(activeFirebaseProjectId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs font-semibold text-[#5BE49B] underline underline-offset-4 hover:text-[#86F2B8]"
                  >
                    Open Google Cloud OAuth Audience ({activeFirebaseProjectId})
                  </a>
                )}
                {!onSignInRedirect && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs font-semibold text-[#5BE49B] underline underline-offset-4 hover:text-[#86F2B8]"
                  >
                    Open in new tab to sign in
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="mt-10 grid gap-4 border-t border-[#222D27] pt-7 text-sm text-[#95A69C]">
            <div className="flex items-start gap-3">
              <Layers className="w-4 h-4 text-[#5BE49B] mt-0.5 shrink-0" />
              <span>Unified Messenger, Agents, Automations, and Space library.</span>
            </div>
            <div className="flex items-start gap-3">
              <Brain className="w-4 h-4 text-[#5BE49B] mt-0.5 shrink-0" />
              <span>Private memory and artifacts isolated to your Google account.</span>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#5BE49B] mt-0.5 shrink-0" />
              <span>Explicit in-chat approval popup before any external action runs.</span>
            </div>
          </div>
        </div>

        <div className="text-xs text-[#6F8277]">
          Personal Workspace · Zero subscriptions · Private database
        </div>
      </div>

      {/* Right Visual Column */}
      <div className="lg:col-span-7 relative min-h-[340px] lg:min-h-screen bg-[#111814] overflow-hidden">
        <img
          src="/src/assets/images/creo_sanctuary_hero_1798179200076.jpg"
          alt="Minimalist dark architectural sanctuary workspace"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-80"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0C110F] via-[#0C110F]/45 to-[#16291E]/25" />
        <div className="relative z-10 flex h-full flex-col justify-end p-8 sm:p-12 lg:p-14">
          <div className="max-w-lg border-t border-[#5BE49B]/25 pt-5">
            <div className="text-xs font-medium text-[#5BE49B]">
              Built-in Personal Specialist Team
            </div>
            <p className="mt-2 text-sm text-[#DCE9E1] leading-relaxed">
              CREO Core · Atlas · Nova · Kora · Chrono · Forge · Pulse — ready to collaborate 1-on-1 or in teams with your Google Workspace tools.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
