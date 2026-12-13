export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

let activeProjectId: string | null = null;

export function setActiveProjectId(projectId: string | null) {
  activeProjectId = projectId;
}

export function apiFetch(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.delete("Authorization");

  if (activeProjectId) {
    headers.set("X-OpenComm-Project-Id", activeProjectId);
  } else {
    headers.delete("X-OpenComm-Project-Id");
  }

  const url = path.startsWith("http") ? path : `${API_URL}${path}`;

  return fetch(url, {
    ...init,
    credentials: "include",
    headers,
  });
}
