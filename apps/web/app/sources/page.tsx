"use client";

import { Archive, ArchiveRestore, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { FormEvent, useMemo, useState } from "react";

import { useFinance } from "@/components/finance-provider";
import { IconBadge } from "@/components/icons";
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
import { Textarea } from "@/components/ui/textarea";
import { SOURCE_COLORS } from "@/lib/colors";
import { CURRENCY_OPTIONS, formatMoney, parseAmount } from "@/lib/currency";
import { computeSourceBalance } from "@/lib/finance/balances";
import {
  SOURCE_ICON_OPTIONS,
  SOURCE_TYPE_OPTIONS,
} from "@/lib/finance/defaults";
import type { Source, SourceIcon, SourceInput, SourceType } from "@/lib/finance/types";
import { cn } from "@/lib/utils";

type SourceFormState = {
  archived: boolean;
  color: string;
  creditLimit: string;
  currency: string;
  icon: SourceIcon;
  name: string;
  notes: string;
  openingBalance: string;
  type: SourceType;
};

function createEmptyForm(currency: string): SourceFormState {
  return {
    archived: false,
    color: SOURCE_COLORS[0],
    creditLimit: "",
    currency,
    icon: "wallet",
    name: "",
    notes: "",
    openingBalance: "0",
    type: "cash",
  };
}

function sourceToForm(source: Source): SourceFormState {
  return {
    archived: source.archived,
    color: source.color,
    creditLimit: source.creditLimit === null ? "" : String(source.creditLimit),
    currency: source.currency,
    icon: source.icon,
    name: source.name,
    notes: source.notes,
    openingBalance: String(source.openingBalance),
    type: source.type,
  };
}

function formToInput(form: SourceFormState): SourceInput {
  return {
    archived: form.archived,
    color: form.color,
    creditLimit:
      form.type === "credit-card" && form.creditLimit.trim().length > 0
        ? parseAmount(form.creditLimit)
        : null,
    currency: form.currency,
    icon: form.icon,
    name: form.name.trim(),
    notes: form.notes.trim(),
    openingBalance: parseAmount(form.openingBalance),
    type: form.type,
  };
}

export default function SourcesPage() {
  const {
    addSource,
    settings,
    sources,
    transactions,
    updateSource,
    deleteSource,
  } = useFinance();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [form, setForm] = useState<SourceFormState>(() =>
    createEmptyForm(settings.primaryCurrency),
  );
  const sortedSources = useMemo(
    () =>
      [...sources].sort((a, b) => {
        if (a.archived !== b.archived) {
          return a.archived ? 1 : -1;
        }

        return a.name.localeCompare(b.name);
      }),
    [sources],
  );
  const editingSource = sources.find((source) => source.id === editingId);
  const canSubmit = form.name.trim().length > 0;

  function updateForm(partial: Partial<SourceFormState>) {
    setForm((current) => ({
      ...current,
      ...partial,
    }));
  }

  function resetForm() {
    setEditingId(null);
    setForm(createEmptyForm(settings.primaryCurrency));
  }

  // deleteSource refuses to destroy a source that still has transactions,
  // recurring rules or budgets pointing at it — it archives the source instead
  // so no row is left dangling. Say which of the two happened, otherwise the
  // Delete button looks broken when the card merely gains an "Archived" badge.
  async function onDeleteSource(id: string, name: string) {
    const { archived } = await deleteSource(id);

    setStatus(
      archived
        ? `"${name}" still has records pointing at it, so it was archived instead of deleted.`
        : `Deleted "${name}".`,
    );
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    if (editingId) {
      await updateSource(editingId, formToInput(form));
    } else {
      await addSource(formToInput(form));
    }

    resetForm();
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
      <section className="rounded-lg border bg-card p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Sources</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {editingSource ? editingSource.name : "Add source"}
            </p>
          </div>
          {editingId ? (
            <Button onClick={resetForm} size="sm" type="button" variant="outline">
              <Plus aria-hidden="true" className="h-4 w-4" />
              New
            </Button>
          ) : null}
        </div>

        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <div className="space-y-2 sm:col-span-2 xl:col-span-1">
              <Label htmlFor="source-name">Name</Label>
              <Input
                id="source-name"
                onChange={(event) => updateForm({ name: event.target.value })}
                placeholder="Everyday account"
                value={form.name}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-type">Type</Label>
              <Select
                id="source-type"
                onChange={(event) =>
                  updateForm({ type: event.target.value as SourceType })
                }
                value={form.type}
              >
                {SOURCE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-currency">Currency</Label>
              <Select
                id="source-currency"
                onChange={(event) =>
                  updateForm({ currency: event.target.value })
                }
                value={form.currency}
              >
                {CURRENCY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-opening-balance">Opening balance</Label>
              <Input
                id="source-opening-balance"
                inputMode="decimal"
                onChange={(event) =>
                  updateForm({ openingBalance: event.target.value })
                }
                value={form.openingBalance}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-credit-limit">Credit limit</Label>
              <Input
                disabled={form.type !== "credit-card"}
                id="source-credit-limit"
                inputMode="decimal"
                onChange={(event) =>
                  updateForm({ creditLimit: event.target.value })
                }
                placeholder="0"
                value={form.creditLimit}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-icon">Icon</Label>
              <Select
                id="source-icon"
                onChange={(event) =>
                  updateForm({ icon: event.target.value as SourceIcon })
                }
                value={form.icon}
              >
                {SOURCE_ICON_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="source-color">Color</Label>
              <div className="flex items-center gap-2">
                <Input
                  className="h-10 w-16 p-1"
                  id="source-color"
                  onChange={(event) =>
                    updateForm({ color: event.target.value })
                  }
                  type="color"
                  value={form.color}
                />
                <div className="flex flex-wrap gap-1">
                  {SOURCE_COLORS.map((color) => (
                    <button
                      aria-label={`Use ${color}`}
                      className={cn(
                        "focus-ring h-7 w-7 rounded-md border",
                        form.color === color && "ring-2 ring-ring",
                      )}
                      key={color}
                      onClick={() => updateForm({ color })}
                      style={{ backgroundColor: color }}
                      type="button"
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2 sm:col-span-2 xl:col-span-1">
              <Label htmlFor="source-notes">Notes</Label>
              <Textarea
                id="source-notes"
                onChange={(event) => updateForm({ notes: event.target.value })}
                value={form.notes}
              />
            </div>

            <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
              <input
                checked={form.archived}
                className="h-4 w-4"
                onChange={(event) =>
                  updateForm({ archived: event.target.checked })
                }
                type="checkbox"
              />
              Archived
            </label>
          </div>

          <Button className="w-full" disabled={!canSubmit} type="submit">
            <Save aria-hidden="true" className="h-4 w-4" />
            {editingId ? "Save source" : "Add source"}
          </Button>
        </form>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">All sources</h2>
          <Badge>{sources.length}</Badge>
        </div>

        {status ? (
          <p className="mb-4 text-sm text-muted-foreground">{status}</p>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          {sortedSources.map((source) => {
            const balance = computeSourceBalance(source, transactions);

            return (
              <Card
                className={cn(source.archived && "opacity-65")}
                key={source.id}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <IconBadge color={source.color} icon={source.icon} />
                      <div className="min-w-0">
                        <CardTitle className="truncate">
                          {source.name}
                        </CardTitle>
                        <CardDescription>
                          {source.type.replace("-", " ")} · {source.currency}
                        </CardDescription>
                      </div>
                    </div>
                    {source.archived ? <Badge>Archived</Badge> : null}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Live balance</p>
                    <p className="mt-1 text-2xl font-semibold">
                      {formatMoney(balance, source.currency)}
                    </p>
                    {source.creditLimit !== null ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Limit {formatMoney(source.creditLimit, source.currency)}
                      </p>
                    ) : null}
                  </div>

                  {source.notes ? (
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {source.notes}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => {
                        setEditingId(source.id);
                        setForm(sourceToForm(source));
                      }}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <Pencil aria-hidden="true" className="h-4 w-4" />
                      Edit
                    </Button>
                    <Button
                      onClick={() =>
                        updateSource(source.id, {
                          ...source,
                          archived: !source.archived,
                        })
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {source.archived ? (
                        <ArchiveRestore aria-hidden="true" className="h-4 w-4" />
                      ) : (
                        <Archive aria-hidden="true" className="h-4 w-4" />
                      )}
                      {source.archived ? "Restore" : "Archive"}
                    </Button>
                    <Button
                      onClick={() => void onDeleteSource(source.id, source.name)}
                      size="sm"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}

