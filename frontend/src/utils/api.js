export const API_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '');

export const sendChat = (mode, messages, signal) =>
  fetch(`${API_URL}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode, messages }),
    signal,
  });

export const createHandoff = async (name, email, question) => {
  try {
    const response = await fetch(`${API_URL}/handoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, question: question.slice(0, 2000).toWellFormed() }),
      signal: AbortSignal.timeout(90_000),
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, data };
  } catch {
    return { ok: false, data: {} };
  }
};

export const addQuestion = async (id, token, question) => {
  try {
    const response = await fetch(`${API_URL}/handoff/${id}/question`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, question: question.slice(0, 2000).toWellFormed() }),
      signal: AbortSignal.timeout(90_000),
    });
    return response.ok;
  } catch {
    return false;
  }
};

export const sendEmail = async (name, email, message) => {
  try {
    const response = await fetch(`${API_URL}/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, message }),
      signal: AbortSignal.timeout(90_000),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.ok) {
      return {
        success: false,
        error: data.error || `Request failed (${response.status})`,
        invalid: response.status === 400,
      };
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
};
