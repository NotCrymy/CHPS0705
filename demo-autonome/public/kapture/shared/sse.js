import { onBeforeUnmount, ref } from "vue";

/*
 * Flux Server-Sent Events — reprise de front/src/shared/sse.ts.
 * Ouvre un flux SSE (EventSource gère la reconnexion). Les données sont parsées en JSON.
 * Renvoie une fonction de fermeture.
 */
export function ouvrirFlux(url, handlers, connecte) {
  const source = new EventSource(url);
  source.onopen = () => connecte && (connecte.value = true);
  source.onerror = () => connecte && (connecte.value = false);
  for (const [event, handler] of Object.entries(handlers)) {
    source.addEventListener(event, (e) => {
      try {
        handler(JSON.parse(e.data));
      } catch (err) {
        console.warn(`[kapture] événement « ${event} » illisible`, err);
      }
    });
  }
  return () => {
    source.close();
    if (connecte) connecte.value = false;
  };
}

/** Version composant : fermée automatiquement au démontage. */
export function useFlux(url, handlers) {
  const connecte = ref(false);
  const fermer = ouvrirFlux(url, handlers, connecte);
  onBeforeUnmount(fermer);
  return { connecte, fermer };
}
