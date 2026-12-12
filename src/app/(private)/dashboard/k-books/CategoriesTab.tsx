"use client";

import { useState } from "react";
import { call } from "@/components/dashboard/apiCall";
import type { BooksOptions } from "./BooksBoard";
import { Card, INPUT, LABEL, PRIMARY_BUTTON, SECONDARY_BUTTON, type Act } from "./ui";

// The owner's expense categories: rename any of them, or add a new one. A new
// category is treated like the built-in one it is "most like", which is where
// its tax-return line and GST/HST treatment come from.

type Category = BooksOptions["expenseCategories"][number];

function RenameRow({ category, builtInNames, busy, act }: { category: Category; builtInNames: Map<string, string>; busy: boolean; act: Act }) {
  const [name, setName] = useState(category.name);
  const changed = name.trim() !== "" && name.trim() !== category.name;

  const rename = () =>
    act(async () => {
      await call("/api/admin/books/categories", "POST", { code: category.code, name });
      return `Renamed to "${name.trim()}". Past expenses in this category show the new name too.`;
    });

  return (
    <li className="flex flex-wrap items-center gap-3 py-2">
      <input
        aria-label={`Name of ${category.name}`}
        maxLength={80}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className={`${INPUT} mt-0 max-w-md flex-1`}
      />
      <span className="w-64 text-xs text-gray-500">
        {category.mostLike ? `Added by you. Treated like: ${builtInNames.get(category.mostLike) ?? category.mostLike}` : ""}
      </span>
      <button type="button" disabled={busy || !changed} onClick={() => void rename()} className={SECONDARY_BUTTON}>
        Save name
      </button>
    </li>
  );
}

export function CategoriesTab({ options, busy, act }: { options: BooksOptions; busy: boolean; act: Act }) {
  const builtIn = options.expenseCategories.filter((category) => category.mostLike === null);
  const builtInNames = new Map(builtIn.map((category) => [category.code, category.name]));
  const blank = { name: "", basedOn: "" };
  const [form, setForm] = useState(blank);

  function add(event: React.FormEvent) {
    event.preventDefault();
    void act(async () => {
      await call("/api/admin/books/categories", "POST", { code: null, ...form });
      const added = `Added the category "${form.name.trim()}".`;
      setForm(blank);
      return added;
    });
  }

  return (
    <div className="space-y-6">
      <Card
        title="Add a category"
        hint="Pick the existing category it is most like. That decides which line it goes on for the accountant and whether GST/HST is suggested."
      >
        <form onSubmit={add} className="grid gap-4 md:grid-cols-3">
          <label className={LABEL}>
            Name
            <input required maxLength={80} autoComplete="off" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={INPUT} />
          </label>
          <label className={LABEL}>
            Most like
            <select required value={form.basedOn} onChange={(e) => setForm({ ...form, basedOn: e.target.value })} className={INPUT}>
              <option value="">Choose a category</option>
              {builtIn.map((category) => (
                <option key={category.code} value={category.code}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
              Add category
            </button>
          </div>
        </form>
      </Card>

      <Card title="Expense categories" hint="Change a name and click Save name. A category cannot be deleted, because past expenses may use it.">
        <ul className="divide-y divide-gray-100">
          {options.expenseCategories.map((category) => (
            // Keyed by name as well, so the box picks up the saved name after a rename.
            <RenameRow key={`${category.code}:${category.name}`} category={category} builtInNames={builtInNames} busy={busy} act={act} />
          ))}
        </ul>
      </Card>
    </div>
  );
}
