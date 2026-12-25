// Small helper for calls to our API. Throws the server's error message.
export async function api(path, { token, body } = {}) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Try again.'), { status: res.status });
  return data;
}

// the login survives a page reload; storage can be blocked, so never rely on it
export const session = {
  load() {
    try { return JSON.parse(localStorage.getItem('session')); } catch { return null; }
  },
  save(value) {
    try {
      if (value) localStorage.setItem('session', JSON.stringify(value));
      else localStorage.removeItem('session');
    } catch { /* stays logged in until the page closes */ }
  },
};
