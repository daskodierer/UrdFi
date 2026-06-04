"use client";

import { FormEvent, useState } from "react";
import { Fingerprint, Lock } from "lucide-react";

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

export function AppLockScreen() {
  const {
    appLockError,
    isLoading,
    settings,
    unlockApp,
    unlockAppWithWebAuthn,
  } = useFinance();
  const [passphrase, setPassphrase] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const error = localError ?? appLockError;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setLocalError(null);

    const result = await unlockApp({ passphrase });

    if (!result.ok) {
      setLocalError(result.error ?? "Unlock failed.");
    } else {
      setPassphrase("");
    }

    setIsSubmitting(false);
  }

  async function onBiometricUnlock() {
    setIsSubmitting(true);
    setLocalError(null);

    const result = await unlockAppWithWebAuthn();

    if (!result.ok) {
      setLocalError(result.error ?? "Biometric unlock failed.");
    }

    setIsSubmitting(false);
  }

  return (
    <section className="mx-auto grid min-h-[calc(100vh-8rem)] w-full max-w-md place-items-center">
      <Card className="w-full">
        <CardHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Lock aria-hidden="true" className="h-5 w-5" />
          </div>
          <CardTitle>UrdFi is locked</CardTitle>
          <CardDescription>
            Enter the passphrase for this browser.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={onSubmit}>
            <div className="space-y-2">
              <Label htmlFor="app-lock-passphrase">Passphrase</Label>
              <Input
                autoComplete="current-password"
                autoFocus
                id="app-lock-passphrase"
                onChange={(event) => setPassphrase(event.target.value)}
                type="password"
                value={passphrase}
              />
            </div>

            {error ? <p className="text-sm text-destructive">{error}</p> : null}

            <Button
              className="w-full"
              disabled={
                isSubmitting || isLoading || passphrase.trim().length === 0
              }
              type="submit"
            >
              <Lock aria-hidden="true" className="h-4 w-4" />
              Unlock
            </Button>

            {settings.appLock?.webAuthn ? (
              <Button
                className="w-full"
                disabled={isSubmitting || isLoading}
                onClick={onBiometricUnlock}
                type="button"
                variant="outline"
              >
                <Fingerprint aria-hidden="true" className="h-4 w-4" />
                Use biometric unlock
              </Button>
            ) : null}

            <p className="text-xs text-muted-foreground">
              Forgotten passphrases cannot be recovered. Wiping browser site
              data resets the local lock and removes local records.
            </p>

            {settings.appLock ? (
              <p className="text-xs text-muted-foreground">
                Auto-locks after {settings.appLock.idleTimeoutMinutes} minutes
                idle.
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </section>
  );
}
