import { reactive, ref } from "vue";
import { api } from "@/shared/api.js";
import { ouvrirFlux } from "@/shared/sse.js";

/*
 * État partagé de la console : flux global /api/flux, sessions et catalogue.
 * Ouvert une seule fois pour toute l'application — reprise de front/src/console/live.ts.
 * Le panneau opérateur du jeu de démo s'en sert aussi (un seul flux SSE par page :
 * les navigateurs limitent à 6 connexions HTTP/1.1 par serveur).
 */

export const enDirect = ref(false);
export const entrees = ref([]);
export const sessions = ref([]);
export const variantes = ref([]);
export const erreurs = reactive({ sessions: "", variantes: "" });

const ecouteurs = new Set();
export function surEntree(f) {
  ecouteurs.add(f);
  return () => ecouteurs.delete(f);
}

let minuteurSessions = 0;
function rechargerSessionsBientot() {
  clearTimeout(minuteurSessions);
  minuteurSessions = window.setTimeout(chargerSessions, 250);
}

export async function chargerSessions() {
  try {
    sessions.value = await api.sessions();
    erreurs.sessions = "";
  } catch (e) {
    erreurs.sessions = e.message;
  }
}

export async function chargerVariantes() {
  try {
    variantes.value = await api.variantes();
    erreurs.variantes = "";
  } catch (e) {
    erreurs.variantes = e.message;
  }
}

let demarre = false;
export function demarrer() {
  if (demarre) return;
  demarre = true;
  chargerSessions();
  chargerVariantes();
  ouvrirFlux("/api/flux", {
    chronologie: (e) => {
      entrees.value.unshift(e);
      if (entrees.value.length > 400) entrees.value.length = 400;
      if (e.type === "CONNEXION" || e.type === "AFFICHAGE") rechargerSessionsBientot();
      ecouteurs.forEach((f) => f(e));
    },
  }, enDirect);
  // Les connexions de l'EventSource après une coupure : on resynchronise les sessions.
  window.setInterval(() => enDirect.value || chargerSessions(), 10000);
}
