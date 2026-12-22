"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeftIcon, CircleNotchIcon, FingerprintIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type SignInCardProps = {
  title?: ReactNode;
  description?: ReactNode;
  logo?: ReactNode;
  /** Send the link. Throw an Error to show its message under the field. */
  onEmail: (email: string) => Promise<void>;
  /** Run the WebAuthn ceremony. Leave out to hide the passkey button. */
  onPasskey?: () => Promise<void>;
  /** Seconds before the link can be sent again. */
  resendAfter?: number;
  footer?: ReactNode;
  className?: string;
};

type Step = "form" | "sent";

export function SignInCard({
  title = "Sign in",
  description = "We email you a link. No password to remember.",
  logo,
  onEmail,
  onPasskey,
  resendAfter = 30,
  footer,
  className,
}: SignInCardProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<"email" | "passkey" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function attempt(kind: "email" | "passkey", action: () => Promise<void>, onDone?: () => void) {
    setBusy(kind);
    setError(null);
    try {
      await action();
      onDone?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
      if (kind === "email") inputRef.current?.focus();
    } finally {
      setBusy(null);
    }
  }

  function sendLink() {
    return attempt("email", () => onEmail(email.trim()), () => {
      setStep("sent");
      setWait(resendAfter);
    });
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("Enter a full email address, like nora@company.com.");
      inputRef.current?.focus();
      return;
    }
    void sendLink();
  }

  const message = error && (
    <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 text-[13px] text-destructive">
      <WarningCircleIcon aria-hidden weight="fill" className="mt-0.5 size-3.5 shrink-0" />
      {error}
    </p>
  );

  return (
    <div data-slot="sign-in-card" className={cn("w-full max-w-sm rounded-xl border border-border bg-card p-6 text-[13px]", className)}>
      {logo && <div className="mb-5">{logo}</div>}

      {step === "form" ? (
        <>
          <h2 className="text-lg font-medium tracking-[-0.01em]">{title}</h2>
          <p className="mt-1 text-pretty text-muted-foreground">{description}</p>

          <form noValidate onSubmit={onSubmit} className="mt-6 grid gap-2">
            <label htmlFor={`${id}-email`} className="font-medium">
              Email
            </label>
            <input
              ref={inputRef}
              id={`${id}-email`}
              type="email"
              name="email"
              autoComplete="email webauthn"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              className="h-10 rounded-lg border border-input bg-background px-3 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring aria-invalid:border-destructive sm:text-sm"
              placeholder="nora@company.com"
            />
            {message}
            <button
              type="submit"
              disabled={busy !== null}
              className="mt-1 flex h-10 items-center justify-center gap-2 rounded-lg bg-primary font-medium text-primary-foreground transition-[opacity,scale] hover:opacity-90 active:scale-[0.985] disabled:opacity-60"
            >
              {busy === "email" && <CircleNotchIcon aria-hidden className="size-4 animate-spin" />}
              {busy === "email" ? "Sending link" : "Email me a link"}
            </button>
          </form>

          {onPasskey && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => attempt("passkey", onPasskey)}
              className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-input font-medium transition-[background-color,scale] hover:bg-accent active:scale-[0.985] disabled:opacity-60"
            >
              {busy === "passkey" ? <CircleNotchIcon aria-hidden className="size-4 animate-spin" /> : <FingerprintIcon aria-hidden className="size-4" />}
              {busy === "passkey" ? "Waiting for your device" : "Use a passkey"}
            </button>
          )}
          {footer && <div className="mt-5 text-xs text-pretty text-muted-foreground">{footer}</div>}
        </>
      ) : (
        <div aria-live="polite">
          <h2 className="text-lg font-medium tracking-[-0.01em]">Check your inbox</h2>
          <p className="mt-1 text-pretty text-muted-foreground">
            The link is on its way to <span className="font-medium text-foreground">{email.trim()}</span>. It works once and expires in 15 minutes.
          </p>
          <div className="mt-6 grid gap-2">
            {message}
            <button
              type="button"
              disabled={wait > 0 || busy !== null}
              onClick={() => void sendLink()}
              className="h-10 rounded-lg border border-input font-medium tabular-nums transition-colors enabled:hover:bg-accent disabled:text-muted-foreground"
            >
              {busy ? "Sending link" : wait > 0 ? `Send again in ${wait}s` : "Send again"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("form");
                setError(null);
              }}
              className="flex h-10 items-center justify-center gap-1.5 rounded-lg font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeftIcon aria-hidden className="size-3.5" />
              Use another email
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
