"use client";

import { useState, type FormEvent } from "react";

// Chrome and Edge only; not in TypeScript's DOM types.
type PasswordCredentialCtor = new (data: { id: string; password: string }) => Credential;

// Asks the browser to show its "Save password?" prompt. Browsers usually
// notice a sign-in on their own, but this form submits with fetch and then
// navigates, which they sometimes miss; asking directly makes it dependable.
// Best effort: Safari and Firefox have no such API and rely on the form's
// name/autocomplete attributes instead.
async function offerToSavePassword(username: string, password: string): Promise<void> {
  const Ctor = (window as { PasswordCredential?: PasswordCredentialCtor }).PasswordCredential;
  if (!Ctor) return;
  try {
    await navigator.credentials.store(new Ctor({ id: username, password }));
  } catch {
    // The owner declined, or the browser refused; signing in still succeeded.
  }
}

export default function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        // Surface the API's own error string so 503 (env not configured)
        // and 401 (wrong creds) don't both read as "wrong password".
        let msg = "Sign-in failed. Try again.";
        try {
          const data = (await res.json()) as { error?: string };
          if (data?.error) msg = data.error;
        } catch {
          // response wasn't JSON — keep the generic message
        }
        setError(msg);
        setBusy(false);
        return;
      }
      await offerToSavePassword(username.trim(), password);
      window.location.href = "/dashboard";
    } catch {
      setError("Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} method="post" className="mt-8 space-y-4">
      <div>
        <label htmlFor="login-username" className="block text-sm font-medium text-gray-700">
          Username
        </label>
        <input
          id="login-username"
          name="username"
          type="text"
          autoComplete="username"
          required
          autoFocus
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-navy-900 focus:outline-none focus:ring-1 focus:ring-navy-900"
        />
      </div>

      <div>
        <label htmlFor="login-password" className="block text-sm font-medium text-gray-700">
          Password
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-navy-900 focus:outline-none focus:ring-1 focus:ring-navy-900"
        />
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <button
        type="submit"
        disabled={busy || username.length === 0 || password.length === 0}
        className="w-full rounded-md bg-navy-900 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-navy-800 disabled:opacity-60"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
