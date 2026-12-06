import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-zinc-200/70 via-zinc-50 to-zinc-50"
      />
      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2.5 text-zinc-900">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-zinc-50 shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <span className="text-lg font-semibold tracking-tight">Sahulat</span>
            <p className="text-xs text-muted-foreground">Services Marketplace</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
