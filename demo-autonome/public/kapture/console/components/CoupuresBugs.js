import { computed, onBeforeUnmount, ref } from "vue";
import { api } from "@/shared/api.js";
import { TITRES } from "@/shared/constants.js";
import { ajouterStyle } from "@/shared/style.js";

/*
 * Couper la récolte d'un bug pour une session (CR séance 3 : bugs à forte fréquence).
 * Tant qu'il est coupé, l'overlay n'envoie plus ses apparitions et la console ne peut plus le déclencher.
 * Reprise de front/src/console/components/CoupuresBugs.vue.
 */

const DUREES = [
  { value: 300, label: "5 min" },
  { value: 900, label: "15 min" },
  { value: 0, label: "Jusqu'à rétablissement" },
];

export default {
  name: "CoupuresBugs",
  props: {
    session: { type: Number, required: true },
    coupures: { type: Array, required: true },
    compact: { type: Boolean, default: false },
  },
  emits: ["maj", "erreur"],

  setup(props, { emit }) {
    const duree = ref(300);
    const occupe = ref(null);

    // Horloge pour le compte à rebours et l'expiration côté écran.
    const maintenant = ref(Date.now());
    const minuteur = window.setInterval(() => (maintenant.value = Date.now()), 1000);
    onBeforeUnmount(() => clearInterval(minuteur));

    const actives = computed(() => {
      const m = new Map();
      for (const c of props.coupures ?? []) {
        const fin = c.jusqua ? Date.parse(c.jusqua) : null;
        if (fin === null || fin > maintenant.value) m.set(c.titre, fin);
      }
      return m;
    });

    function reste(fin) {
      if (fin === null) return "coupé";
      const s = Math.max(0, Math.round((fin - maintenant.value) / 1000));
      return `coupé · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    }

    async function basculer(titre) {
      occupe.value = titre;
      try {
        const etat = actives.value.has(titre)
          ? await api.retablirBug(props.session, titre)
          : await api.couperBug(props.session, titre, duree.value || null);
        emit("maj", etat);
      } catch (e) {
        emit("erreur", e.message);
      } finally {
        occupe.value = null;
      }
    }

    return { DUREES, TITRES, duree, occupe, actives, reste, basculer };
  },

  template: /* html */ `
    <div class="coupures" :class="{ compact }">
      <label class="duree">
        <span>Couper pendant</span>
        <select v-model.number="duree">
          <option v-for="d in DUREES" :key="d.value" :value="d.value">{{ d.label }}</option>
        </select>
      </label>
      <div class="liste">
        <button
          v-for="t in TITRES" :key="t.value" type="button" class="bascule" :class="{ coupe: actives.has(t.value) }"
          :aria-pressed="actives.has(t.value)" :disabled="occupe !== null" :title="t.label" @click="basculer(t.value)"
        >
          <b>{{ t.value }}</b>
          <small>{{ actives.has(t.value) ? reste(actives.get(t.value)) : "récolté" }}</small>
          <span class="action">{{ actives.has(t.value) ? "Rétablir" : "Couper" }}</span>
        </button>
      </div>
    </div>
  `,
};

ajouterStyle("CoupuresBugs", /* css */ `
.coupures { display: grid; gap: 0.6rem; }
.coupures .duree { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; color: var(--ink-2); }
.coupures .duree select { font: inherit; padding: 0.25rem 0.4rem; border-radius: var(--radius-sm); border: 1px solid var(--line-strong); background: var(--surface); color: var(--ink); }
.coupures .liste { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 0.5rem; }
.coupures.compact .liste { grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); }
.coupures .bascule {
  display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0.1rem 0.5rem; text-align: left;
  padding: 0.55rem 0.7rem; border-radius: var(--radius-sm); cursor: pointer; font: inherit; color: var(--ink);
  background: var(--surface); border: 1px solid var(--line-strong);
  transition: background-color 0.15s, border-color 0.15s;
}
.coupures .bascule b { font-family: var(--mono); font-weight: 500; }
.coupures .bascule small { grid-column: 1; font-size: 0.75rem; color: var(--ok); }
.coupures .bascule .action { grid-row: 1 / span 2; grid-column: 2; font-size: 0.75rem; font-weight: 600; color: var(--ink-2); }
.coupures .bascule:hover:not(:disabled) { background: var(--surface-2); }
.coupures .bascule:disabled { opacity: 0.6; cursor: wait; }
.coupures .bascule.coupe { background: var(--err-soft, #fdecec); border-color: var(--err); }
.coupures .bascule.coupe small { color: var(--err); font-variant-numeric: tabular-nums; }
.coupures .bascule.coupe .action { color: var(--err); }
`);
