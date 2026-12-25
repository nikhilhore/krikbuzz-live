import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function Chat({ live, status, auth, onExpired }) {
  const [history, setHistory] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // loads recent messages, and again after a reconnect to pick up missed ones
  useEffect(() => {
    if (status !== 'live') return;
    api('/api/matches/demo/chat')
      .then((data) => setHistory(data.messages))
      .catch(() => setError('Older messages didn’t load.'));
  }, [status]);

  // the same message can come from both lists, so keep one per id
  const messages = [...new Map([...history, ...live].map((m) => [m.id, m])).values()]
    .sort((a, b) => a.id - b.id)
    .slice(-50);

  async function send(event) {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      const { message } = await api('/api/matches/demo/chat', { token: auth.token, body: { text } });
      setHistory((old) => [...old, message]);
      setText('');
    } catch (err) {
      if (err.status === 401) onExpired();
      else setError(err.message);
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="chat">
      <h2 id="chat">Fan chat</h2>
      {messages.length === 0 && <p>No messages yet. Say hello.</p>}
      {/* newest first, so it is visible without scrolling */}
      <ul className="chat" role="log" aria-label="Messages" tabIndex="0">
        {[...messages].reverse().map((m) => (
          <li key={m.id}><strong>{m.name}</strong> {m.text}</li>
        ))}
      </ul>
      {auth ? (
        <form className="send" onSubmit={send}>
          <label className="sr-only" htmlFor="message">Your message</label>
          <input id="message" value={text} maxLength="300" placeholder="Say something"
            onChange={(e) => setText(e.target.value)} />
          <button disabled={busy}>Send</button>
        </form>
      ) : <p>Log in above to join the chat.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
