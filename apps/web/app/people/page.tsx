"use client";

import { Edit3, Save, Trash2, UserPlus, Users, X } from "lucide-react";
import { FormEvent, useMemo, useState } from "react";

import { EmptyState } from "@/components/empty-state";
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
import { Textarea } from "@/components/ui/textarea";
import type { Person, PersonInput } from "@/lib/finance/types";

type PersonFormState = {
  archived: boolean;
  email: string;
  name: string;
  notes: string;
  phone: string;
};

const EMPTY_FORM: PersonFormState = {
  archived: false,
  email: "",
  name: "",
  notes: "",
  phone: "",
};

function personToForm(person: Person): PersonFormState {
  return {
    archived: person.archived,
    email: person.email,
    name: person.name,
    notes: person.notes,
    phone: person.phone,
  };
}

function formToInput(form: PersonFormState): PersonInput {
  return {
    archived: form.archived,
    email: form.email.trim(),
    name: form.name.trim(),
    notes: form.notes.trim(),
    phone: form.phone.trim(),
  };
}

export default function PeoplePage() {
  const { addPerson, deletePerson, people, updatePerson } = useFinance();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PersonFormState>(EMPTY_FORM);
  const sortedPeople = useMemo(
    () =>
      [...people].sort((a, b) =>
        a.archived === b.archived
          ? a.name.localeCompare(b.name)
          : a.archived
            ? 1
            : -1,
      ),
    [people],
  );
  const canSave = form.name.trim().length > 0;

  function updateForm(patch: Partial<PersonFormState>) {
    setForm((current) => ({
      ...current,
      ...patch,
    }));
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSave) {
      return;
    }

    if (editingId) {
      await updatePerson(editingId, formToInput(form));
    } else {
      await addPerson(formToInput(form));
    }

    resetForm();
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
      <section className="rounded-lg border bg-card p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Users aria-hidden="true" className="h-7 w-7 text-primary" />
            <div>
              <h1 className="text-2xl font-semibold">People</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {editingId ? "Edit contact" : "Add contact"}
              </p>
            </div>
          </div>
          {editingId ? (
            <Button onClick={resetForm} size="sm" type="button" variant="outline">
              <X aria-hidden="true" className="h-4 w-4" />
              Cancel
            </Button>
          ) : null}
        </div>

        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="person-name">Name</Label>
            <Input
              id="person-name"
              onChange={(event) => updateForm({ name: event.target.value })}
              placeholder="Alice"
              value={form.name}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="person-phone">Phone</Label>
            <Input
              id="person-phone"
              inputMode="tel"
              onChange={(event) => updateForm({ phone: event.target.value })}
              value={form.phone}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="person-email">Email</Label>
            <Input
              id="person-email"
              inputMode="email"
              onChange={(event) => updateForm({ email: event.target.value })}
              value={form.email}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="person-notes">Notes</Label>
            <Textarea
              id="person-notes"
              onChange={(event) => updateForm({ notes: event.target.value })}
              value={form.notes}
            />
          </div>

          <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
            <input
              checked={form.archived}
              className="h-4 w-4"
              onChange={(event) => updateForm({ archived: event.target.checked })}
              type="checkbox"
            />
            Archived
          </label>

          <Button className="w-full" disabled={!canSave} type="submit">
            {editingId ? (
              <Save aria-hidden="true" className="h-4 w-4" />
            ) : (
              <UserPlus aria-hidden="true" className="h-4 w-4" />
            )}
            {editingId ? "Save contact" : "Add contact"}
          </Button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-4">
          <Badge>{people.filter((person) => !person.archived).length} active</Badge>
          <Badge>{people.filter((person) => person.archived).length} archived</Badge>
        </div>

        {sortedPeople.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2">
            {sortedPeople.map((person) => (
              <Card key={person.id}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <CardTitle>{person.name}</CardTitle>
                      <CardDescription>
                        {person.phone || person.email || "No contact details"}
                      </CardDescription>
                    </div>
                    {person.archived ? <Badge>Archived</Badge> : null}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {person.email && person.phone ? (
                    <p className="text-sm text-muted-foreground">{person.email}</p>
                  ) : null}
                  {person.notes ? (
                    <p className="text-sm leading-6 text-muted-foreground">
                      {person.notes}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => {
                        setEditingId(person.id);
                        setForm(personToForm(person));
                      }}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      <Edit3 aria-hidden="true" className="h-4 w-4" />
                      Edit
                    </Button>
                    <Button
                      onClick={() => deletePerson(person.id)}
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
          <EmptyState title="No people" />
        )}
      </section>
    </div>
  );
}
