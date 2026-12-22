const API_BASE = '/api';

export async function registerUser(email, password) {
  return fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
}

export async function archiveNote(id, token) {
  // Blind spot: /api/notes/archive does not exist in backend (404)
  return fetch(`${API_BASE}/notes/archive`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });
}

export async function createNoteBroken(text, token) {
  // Blind spot: backend requires { title }, not { text } (400)
  return fetch(`${API_BASE}/notes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
}

export async function deleteNoteUnauth(id) {
  // Blind spot: omits Authorization header required by requireAuth (401)
  return fetch(`${API_BASE}/notes/${id}`, {
    method: 'DELETE',
  });
}
