"use client";

import { Check, KeyRound, Moon, Paintbrush, Sun, Trash2 } from "lucide-react";

import { useFinance } from "@/components/finance-provider";
import { Badge } from "@/components/ui/badge";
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
import { Select } from "@/components/ui/select";
import { ACCENT_SWATCHES } from "@/lib/colors";
import { CURRENCY_OPTIONS } from "@/lib/currency";
import type { ThemeMode } from "@/lib/finance/types";
import { DEFAULT_GEMINI_API_KEY } from "@/lib/receipts/ocr-config";
import { cn } from "@/lib/utils";

const THEME_OPTIONS: Array<{
  icon: typeof Sun;
  label: string;
  value: ThemeMode;
}> = [
  { icon: Sun, label: "Light", value: "light" },
  { icon: Moon, label: "Dark", value: "dark" },
  { icon: Paintbrush, label: "System", value: "system" },
];

export default function SettingsPage() {
  const { settings, updateSettings } = useFinance();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Settings</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Local preferences for this device.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Theme, accent, and currency.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Theme</Label>
              <div className="grid grid-cols-3 gap-2">
                {THEME_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  const active = settings.themeMode === option.value;

                  return (
                    <Button
                      aria-pressed={active}
                      key={option.value}
                      onClick={() =>
                        updateSettings({ themeMode: option.value })
                      }
                      type="button"
                      variant={active ? "default" : "outline"}
                    >
                      <Icon aria-hidden="true" className="h-4 w-4" />
                      {option.label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="accent-color">Accent</Label>
              <div className="flex items-center gap-2">
                <Input
                  className="h-10 w-16 p-1"
                  id="accent-color"
                  onChange={(event) =>
                    updateSettings({ accentColor: event.target.value })
                  }
                  type="color"
                  value={settings.accentColor}
                />
                <div className="flex flex-wrap gap-1">
                  {ACCENT_SWATCHES.map((color) => (
                    <button
                      aria-label={`Use ${color}`}
                      className={cn(
                        "focus-ring grid h-8 w-8 place-items-center rounded-md border",
                        settings.accentColor === color && "ring-2 ring-ring",
                      )}
                      key={color}
                      onClick={() => updateSettings({ accentColor: color })}
                      style={{ backgroundColor: color }}
                      type="button"
                    >
                      {settings.accentColor === color ? (
                        <Check
                          aria-hidden="true"
                          className="h-4 w-4 text-white"
                        />
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="primary-currency">Primary currency</Label>
              <Select
                id="primary-currency"
                onChange={(event) =>
                  updateSettings({ primaryCurrency: event.target.value })
                }
                value={settings.primaryCurrency}
              >
                {CURRENCY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Receipt OCR</CardTitle>
            <CardDescription>Provider defaults for receipt scan.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="ocr-model">Model</Label>
              <Input
                id="ocr-model"
                onChange={(event) =>
                  updateSettings({ receiptOcrModel: event.target.value })
                }
                value={settings.receiptOcrModel}
              />
            </div>

            <div className="flex items-center justify-between rounded-md border p-3">
              <div className="flex items-center gap-3">
                <KeyRound aria-hidden="true" className="h-4 w-4 text-primary" />
                <div>
                  <p className="text-sm font-medium">Gemini key</p>
                  <p className="text-xs text-muted-foreground">
                    {DEFAULT_GEMINI_API_KEY ? "Local test value set" : "No bundled key"}
                  </p>
                </div>
              </div>
              <Badge>Phase 2.5</Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Data</CardTitle>
            <CardDescription>Backup, import, and wipe controls.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button disabled type="button" variant="outline">
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              Wipe all
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

