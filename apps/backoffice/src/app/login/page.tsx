import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { LoginForm } from "./login-form";

const DEMO = [
  ["paolo.tan", "Loan officer"],
  ["rina.aquino", "Approver"],
  ["marco.bautista", "Loan operations (maker)"],
  ["ella.reyes", "Loan operations supervisor (checker)"],
  ["diane.yu", "Compliance (read-only)"],
];

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ink-900 px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center text-white">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">Lending Ops</p>
          <h1 className="mt-1 text-2xl font-bold">WhiteBank Lending</h1>
        </div>
        <Card>
          <Suspense>
            <LoginForm />
          </Suspense>
        </Card>
        <Card className="text-sm text-slate-600">
          <p className="mb-2 font-semibold text-ink-800">Demo accounts (synthetic data)</p>
          <ul className="space-y-1">
            {DEMO.map(([u, r]) => (
              <li key={u} className="flex justify-between gap-4">
                <span className="font-mono text-ink-800">{u}</span>
                <span>{r}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs">The shared demo password stands in for SSO and MFA.</p>
        </Card>
      </div>
    </main>
  );
}
