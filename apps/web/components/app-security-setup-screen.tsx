"use client";

import { FormEvent, useState } from "react";
import { KeyRound, Shield } from "lucide-react";

import { useFinance } from "@/components/finance-provider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PassphraseStrengthHint } from "@/components/passphrase-strength-hint";
import {
  APP_LOCK_MIN_PASSPHRASE_LENGTH,
  DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES,
} from "@/lib/security/app-lock";

export function AppSecuritySetupScreen() {
  const { isLoading, setupAppLock } = useFinance();
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [idleMinutes, setIdleMinutes] = useState(
    String(DEFAULT_APP_LOCK_IDLE_TIMEOUT_MINUTES),
  );
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (passphrase !== confirmPassphrase) {
      setError("Passphrases do not match.");
      return;
    }

    setIsSubmitting(true);
    const result = await setupAppLock({
      idleTimeoutMinutes: Number(idleMinutes),
      passphrase,
    });

    if (!result.ok) {
      setError(result.error ?? "Security setup failed.");
    } else {
      setPassphrase("");
      setConfirmPassphrase("");
    }

    setIsSubmitting(false);
  }

  return (
    <section className="mx-auto grid min-h-[calc(100vh-8rem)] w-full max-w-lg place-items-center">
      <Card className="w-full">
        <CardHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Shield aria-hidden="true" className="h-5 w-5" />
          </div>
          <CardTitle>Secure local data</CardTitle>
          <CardDescription>
            Create the required passphrase lock to encrypt this browser&apos;s
            records.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={onSubmit}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="required-lock-passphrase">Passphrase</Label>
                <Input
                  autoComplete="new-password"
                  autoFocus
                  id="required-lock-passphrase"
                  onChange={(event) => setPassphrase(event.target.value)}
                  type="password"
                  value={passphrase}
                />
                <PassphraseStrengthHint passphrase={passphrase} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="required-lock-confirm">Confirm</Label>
                <Input
                  autoComplete="new-password"
                  id="required-lock-confirm"
                  onChange={(event) => setConfirmPassphrase(event.target.value)}
                  type="password"
                  value={confirmPassphrase}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="required-lock-timeout">Idle timeout</Label>
              <Input
                id="required-lock-timeout"
                min={1}
                onChange={(event) => setIdleMinutes(event.target.value)}
                type="number"
                value={idleMinutes}
              />
            </div>

            {error ? <p className="text-sm text-destructive">{error}</p> : null}

            <Button
              className="w-full"
              disabled={
                isSubmitting ||
                isLoading ||
                passphrase.trim().length < APP_LOCK_MIN_PASSPHRASE_LENGTH ||
                confirmPassphrase.trim().length === 0
              }
              type="submit"
            >
              <KeyRound aria-hidden="true" className="h-4 w-4" />
              Encrypt and continue
            </Button>

            <p className="text-xs text-muted-foreground">
              Forgotten passphrases cannot be recovered. Keep an encrypted
              backup somewhere you control.
            </p>
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
