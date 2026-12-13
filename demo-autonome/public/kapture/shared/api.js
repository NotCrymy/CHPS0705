/*
 * Couche HTTP unique — reprise de front/src/shared/api.ts (types retirés).
 * Le navigateur parle à la même origine (ici serveur.js) : pas de CORS.
 */

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(url, init) {
  let response;
  try {
    response = await fetch(url, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json", ...init.headers } : init?.headers,
    });
  } catch {
    throw new ApiError(0, "Impossible de joindre l'API.");
  }
  if (!response.ok) {
    let message = response.statusText;
    try {
      const data = await response.json();
      message = data.message ?? message;
    } catch { /* corps non JSON */ }
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined;
  return response.json();
}

const post = (url, body) => request(url, { method: "POST", body: JSON.stringify(body) });
const now = () => new Date().toISOString();

export const api = {
  /* ── v1 ── */
  listerBugs: (params) =>
    request(`/api/bugs?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`),

  creerBug: (sessionId, body) => post(`/api/sessions/${sessionId}/bugs`, body),

  /* ── v2 : console ── */
  variantes: () => request("/api/variantes"),
  sessions: () => request("/api/sessions"),
  assignerVariante: (sessionId, choix) =>
    request(`/api/sessions/${sessionId}/variante`, { method: "PUT", body: JSON.stringify(choix) }),
  declencherBug: (sessionId, titre) =>
    post(`/api/sessions/${sessionId}/commandes`, { type: "DECLENCHER_BUG", parametres: { titre } }),
  couperBug: (sessionId, titre, dureeSecondes) =>
    request(`/api/sessions/${sessionId}/coupures/${encodeURIComponent(titre)}`, {
      method: "PUT", body: JSON.stringify({ duree_secondes: dureeSecondes }),
    }),
  retablirBug: (sessionId, titre) =>
    request(`/api/sessions/${sessionId}/coupures/${encodeURIComponent(titre)}`, { method: "DELETE" }),
  coupures: (sessionId) => request(`/api/sessions/${sessionId}/coupures`),
  chronologie: (sessionId) => request(`/api/sessions/${sessionId}/chronologie`),
  suiviVariantes: (sessionId) =>
    request(`/api/suivi/variantes${sessionId ? `?session_id=${sessionId}` : ""}`),
  /** Ajout de la démo : bugs signalés et gains par joueur. */
  classement: () => request("/api/classement"),

  /* ── v2 : overlay ── */
  confirmerAffichage: (sessionId, b) => post(`/api/sessions/${sessionId}/affichages`, { ...b, timestamp: now() }),
  signalerApparition: (sessionId, b) => post(`/api/sessions/${sessionId}/apparitions`, { ...b, timestamp: now() }),
  interaction: (sessionId, b) => post(`/api/sessions/${sessionId}/interactions`, { details: {}, ...b, timestamp: now() }),
  resultatCommande: (commandeId, succes, message) => post(`/api/commandes/${commandeId}/resultat`, { succes, message }),
};
