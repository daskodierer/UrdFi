"use client";

import { Archive, ArchiveRestore, Pencil, Plus, Save, Sparkles, Trash2 } from "lucide-react";
import { FormEvent, useMemo, useState } from "react";

import { useFinance } from "@/components/finance-provider";
import { IconBadge } from "@/components/icons";
import { EmptyState } from "@/components/empty-state";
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
import { CATEGORY_COLORS } from "@/lib/colors";
import { CATEGORY_ICON_OPTIONS } from "@/lib/finance/defaults";
import type {
  Category,
  CategoryIcon,
  CategoryInput,
} from "@/lib/finance/types";
import { cn } from "@/lib/utils";

type CategoryFormState = {
  archived: boolean;
  color: string;
  icon: CategoryIcon;
  name: string;
};

function createEmptyForm(): CategoryFormState {
  return {
    archived: false,
    color: CATEGORY_COLORS[0],
    icon: "utensils",
    name: "",
  };
}

function categoryToForm(category: Category): CategoryFormState {
  return {
    archived: category.archived,
    color: category.color,
    icon: category.icon,
    name: category.name,
  };
}

function formToInput(form: CategoryFormState): CategoryInput {
  return {
    archived: form.archived,
    color: form.color,
    icon: form.icon,
    name: form.name.trim(),
  };
}

export default function CategoriesPage() {
  const {
    addCategory,
    categories,
    deleteCategory,
    seedCategories,
    updateCategory,
  } = useFinance();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CategoryFormState>(() => createEmptyForm());
  const sortedCategories = useMemo(
    () =>
      [...categories].sort((a, b) => {
        if (a.archived !== b.archived) {
          return a.archived ? 1 : -1;
        }

        return a.name.localeCompare(b.name);
      }),
    [categories],
  );
  const editingCategory = categories.find((category) => category.id === editingId);
  const canSubmit = form.name.trim().length > 0;

  function updateForm(partial: Partial<CategoryFormState>) {
    setForm((current) => ({
      ...current,
      ...partial,
    }));
  }

  function resetForm() {
    setEditingId(null);
    setForm(createEmptyForm());
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    if (editingId) {
      await updateCategory(editingId, formToInput(form));
    } else {
      await addCategory(formToInput(form));
    }

    resetForm();
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
      <section className="rounded-lg border bg-card p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Categories</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {editingCategory ? editingCategory.name : "Add category"}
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
          <div className="space-y-2">
            <Label htmlFor="category-name">Name</Label>
            <Input
              id="category-name"
              onChange={(event) => updateForm({ name: event.target.value })}
              placeholder="Food"
              value={form.name}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="category-icon">Icon</Label>
            <Select
              id="category-icon"
              onChange={(event) =>
                updateForm({ icon: event.target.value as CategoryIcon })
              }
              value={form.icon}
            >
              {CATEGORY_ICON_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="category-color">Color</Label>
            <div className="flex items-center gap-2">
              <Input
                className="h-10 w-16 p-1"
                id="category-color"
                onChange={(event) => updateForm({ color: event.target.value })}
                type="color"
                value={form.color}
              />
              <div className="flex flex-wrap gap-1">
                {CATEGORY_COLORS.map((color) => (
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

          <Button className="w-full" disabled={!canSubmit} type="submit">
            <Save aria-hidden="true" className="h-4 w-4" />
            {editingId ? "Save category" : "Add category"}
          </Button>
        </form>
      </section>

      <section>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-semibold">All categories</h2>
            <Badge>{categories.length}</Badge>
          </div>
          {categories.length === 0 ? (
            <Button onClick={seedCategories} size="sm" type="button" variant="outline">
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              Seed defaults
            </Button>
          ) : null}
        </div>

        {sortedCategories.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sortedCategories.map((category) => (
              <Card
                className={cn(category.archived && "opacity-65")}
                key={category.id}
              >
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <IconBadge color={category.color} icon={category.icon} />
                      <div className="min-w-0">
                        <CardTitle className="truncate">
                          {category.name}
                        </CardTitle>
                        <CardDescription>Flat category</CardDescription>
                      </div>
                    </div>
                    {category.archived ? <Badge>Archived</Badge> : null}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => {
                        setEditingId(category.id);
                        setForm(categoryToForm(category));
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
                        updateCategory(category.id, {
                          ...category,
                          archived: !category.archived,
                        })
                      }
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      {category.archived ? (
                        <ArchiveRestore aria-hidden="true" className="h-4 w-4" />
                      ) : (
                        <Archive aria-hidden="true" className="h-4 w-4" />
                      )}
                      {category.archived ? "Restore" : "Archive"}
                    </Button>
                    <Button
                      onClick={() => deleteCategory(category.id)}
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
            ))}
          </div>
        ) : (
          <EmptyState
            action={
              <Button onClick={seedCategories} size="sm" type="button">
                Seed defaults
              </Button>
            }
            title="No categories"
          />
        )}
      </section>
    </div>
  );
}

