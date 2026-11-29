export const API_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');

// Resolves with the response; the caller reads the streamed text.
export const sendChat = (mode, messages, signal) =>
  fetch(`${API_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, messages }),
    signal,
  });

// Never rejects: a network failure comes back as { ok: false }.
export const createHandoff = async (name, email, question) => {
  try {
    const response = await fetch(`${API_URL}/handoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // 2000 is the server's limit; a pasted job description can be longer.
      body: JSON.stringify({ name, email, question: question.slice(0, 2000).toWellFormed() }),
      signal: AbortSignal.timeout(90_000),
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, data };
  } catch {
    return { ok: false, data: {} };
  }
};

export const sendEmail = async (name, email, message) => {
  try {
    const response = await fetch(`${API_URL}/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, message }),
      // Long enough for a sleeping free server to wake up.
      signal: AbortSignal.timeout(90_000),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.ok) {
      return { success: false, error: data.error || `Request failed (${response.status})` };
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
};
