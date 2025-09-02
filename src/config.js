// src/config.js
// Single source of truth for your API base URL.
// In production, this reads Vite's env variable.
// In dev (vite dev server), it falls back to localhost:3001.
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001';
