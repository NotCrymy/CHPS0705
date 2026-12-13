import { computed, h, reactive } from "vue";

/*
 * Mini-routeur qui remplace vue-router (pas de build, pas de dépendance de plus).
 * Les routes vivent dans le hash : /console/#/suivi?session=42
 * Il offre la même surface que ce qu'utilisent les vues du POC :
 *   useRoute().path / .query, useRouter().replace(…) / .push(…), <RouterLink :to="…">.
 */

function lire() {
  const brut = location.hash.replace(/^#/, "") || "/";
  const [path, qs = ""] = brut.split("?");
  return { path: path || "/", query: Object.fromEntries(new URLSearchParams(qs)) };
}

const route = reactive(lire());
const synchroniser = () => Object.assign(route, lire());
window.addEventListener("hashchange", synchroniser);
window.addEventListener("popstate", synchroniser);

/** Cible → hash : "/suivi", "/suivi?session=42" ou { path?, query? } (path absent = route courante). */
export function href(to) {
  let path;
  let query;
  if (typeof to === "string") {
    const [p, qs = ""] = to.split("?");
    path = p;
    query = Object.fromEntries(new URLSearchParams(qs));
  } else {
    path = to.path ?? route.path;
    query = to.query ?? {};
  }
  const paires = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => [k, String(v)]);
  const qs = new URLSearchParams(paires).toString();
  return "#" + path + (qs ? "?" + qs : "");
}

function aller(to, remplacer) {
  const cible = href(to);
  if (remplacer) history.replaceState(history.state, "", cible);
  else history.pushState(history.state, "", cible);
  synchroniser();   // pushState / replaceState ne déclenchent pas hashchange
}

export const useRoute = () => route;
export const useRouter = () => ({ push: (to) => aller(to, false), replace: (to) => aller(to, true) });

/** <RouterLink :to="…"> : un lien, avec la classe router-link-exact-active sur la page courante. */
export const RouterLink = {
  name: "RouterLink",
  props: { to: { type: [String, Object], required: true } },
  setup(props, { slots }) {
    const cible = computed(() => href(props.to));
    const actif = computed(() => {
      const p = typeof props.to === "string" ? props.to.split("?")[0] : (props.to.path ?? route.path);
      return p === route.path;
    });
    function clic(e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      aller(props.to, false);
    }
    return () => h("a", { href: cible.value, class: { "router-link-exact-active": actif.value }, onClick: clic }, slots.default?.());
  },
};
