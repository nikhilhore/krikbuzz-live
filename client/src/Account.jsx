import { useState } from 'react';
import { api } from './api.js';

export default function Account({ onLogin }) {
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = Object.fromEntries(new FormData(event.target));
    try {
      onLogin(await api(`/api/auth/${isNew ? 'signup' : 'login'}`, { body }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="account" onSubmit={submit}>
      <p>{isNew ? 'Create an account to predict overs.' : 'Log in to predict overs.'}</p>
      {isNew && <label>Name<input name="name" required maxLength="50" autoComplete="name" /></label>}
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password
        <input name="password" type="password" required minLength="8"
          autoComplete={isNew ? 'new-password' : 'current-password'} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{isNew ? 'Sign up' : 'Log in'}</button>
      <button type="button" className="link" onClick={() => { setIsNew(!isNew); setError(''); }}>
        {isNew ? 'I already have an account' : 'Create an account'}
      </button>
    </form>
  );
}
