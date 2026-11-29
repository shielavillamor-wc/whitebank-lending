"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { signIn, type SignInState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  const expired = useSearchParams().get("expired") === "1";
  return (
    <form action={action} className="space-y-4">
      {expired && !state.error && <Alert tone="warn">Your session has expired. Sign in again.</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Username" htmlFor="username">
        <Input id="username" name="username" autoComplete="username" defaultValue={state.username} required />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
