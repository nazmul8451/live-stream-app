"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { AuthHeader } from "@/components/auth/AuthHeader";
import { Alert, errorMessage } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { auth } from "@/lib/auth";

export default function LoginPage() {
  // `useSearchParams` reads from the request, so the part of the page that
  // uses it has to be able to stream in on its own.
  return (
    <Suspense fallback={<FormSkeleton />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Where the person was heading before the guard sent them here.
  const next = searchParams?.get("next") || "/marketplace";
  // Set by the reset flow, so the person knows the new password took before
  // they try it.
  const justReset = searchParams?.get("reset") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Validation runs here rather than on the server round trip so a typo in
    // the email does not cost a request and a wait.
    const fieldErrors: typeof errors = {};
    if (!email.trim()) fieldErrors.email = "Enter your email address.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      fieldErrors.email = "That does not look like an email address.";
    if (!password) fieldErrors.password = "Enter your password.";

    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setFormError(undefined);
    setSubmitting(true);
    try {
      await auth.login(email, password);
      router.replace(next);
    } catch (error) {
      setFormError(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <>
      <AuthHeader title="Welcome back">
        Sign in to bid, trade and track your orders.
      </AuthHeader>

      <form method="post" onSubmit={handleSubmit} noValidate className="space-y-5">
        {justReset ? (
          <Alert tone="success">
            Your password is set. Sign in with the new one.
          </Alert>
        ) : null}
        {formError ? <Alert>{formError}</Alert> : null}

        <Field
          label="Email"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />

        <div className="space-y-2">
          <Field
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={errors.password}
          />
          <div className="flex justify-end">
            <Link
              href="/forgot-password"
              className="rounded-md text-[13px] font-medium text-accent transition-colors hover:text-accent/80 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        <Button type="submit" size="lg" block loading={submitting}>
          Sign in
        </Button>
      </form>

      <p className="mt-8 text-center text-sm text-ink-muted">
        New to ARIES?{" "}
        <Link
          href="/signup"
          className="rounded-md font-medium text-accent transition-colors hover:text-accent/80 focus-visible:outline-2 focus-visible:outline-accent"
        >
          Create an account
        </Link>
      </p>

      <p className="mt-4 text-center text-sm text-ink-dim">
        <Link
          href="/marketplace"
          className="rounded-md font-medium transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          Browse without signing in →
        </Link>
      </p>
    </>
  );
}

/** The form's shape while the URL-dependent part streams in. */
function FormSkeleton() {
  return (
    <div aria-hidden className="space-y-5">
      <div className="h-10 w-48 animate-pulse rounded-lg bg-white/[0.06]" />
      <div className="h-5 w-64 animate-pulse rounded-lg bg-white/[0.04]" />
      <div className="h-[70px] animate-pulse rounded-card bg-white/[0.04]" />
      <div className="h-[70px] animate-pulse rounded-card bg-white/[0.04]" />
      <div className="h-14 animate-pulse rounded-lg bg-white/[0.06]" />
    </div>
  );
}
