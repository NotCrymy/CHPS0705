/*
 * Remplace les <style scoped> des fichiers .vue (pas de build ici) : chaque composant
 * injecte sa feuille une seule fois dans la page. Les sélecteurs sont préfixés par la
 * classe racine du composant (.kb, .panel, .studio…) pour rester locaux.
 */
const injectees = new Set();

export function ajouterStyle(composant, css) {
  if (injectees.has(composant)) return;
  injectees.add(composant);
  const el = document.createElement("style");
  el.dataset.composant = composant;
  el.textContent = css;
  document.head.appendChild(el);
}
