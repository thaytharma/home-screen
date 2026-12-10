import { type FormEvent, useState } from 'react';
import type { LoginResult } from '../lib/session';

type Props = { onLogin: (password: string) => Promise<LoginResult> };

const MESSAGES: Record<Exclude<LoginResult, 'ok'>, string> = {
  wrong: 'Feil passord',
  error: 'Fikk ikke kontakt. Prøv igjen.',
};

export function Login({ onLogin }: Props) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setMessage(null);
    const result = await onLogin(password);
    setBusy(false);
    if (result !== 'ok') setMessage(MESSAGES[result]);
  };

  return (
    <main className="login">
      <form onSubmit={submit} className="card login-card">
        <h1>Hjem</h1>
        {/* A username field lets iCloud Keychain save and fill the password. */}
        <input type="text" name="username" autoComplete="username" value="hjem" readOnly hidden />
        <label htmlFor="password">Passord</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" disabled={busy || !password}>
          {busy ? 'Åpner …' : 'Logg inn'}
        </button>
        <p className="login-message" role="alert">
          {message}
        </p>
      </form>
    </main>
  );
}
