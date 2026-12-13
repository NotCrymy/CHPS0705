import { createApp } from "vue";
import App from "./App.js";
import Panneau from "./Panneau.js";
import { RouterLink } from "./routeur.js";

/*
 * Point d'entrée de la console — deux modes :
 *   /console/             → console complète : Pilotage, Suivi, Signalements (comme front/index.html)
 *   /console/?panneau=42  → panneau opérateur de la session 42, affiché à côté du jeu de démo
 * Les pages internes sont dans le hash : /console/#/suivi?session=42
 */
const panneau = new URLSearchParams(location.search).get("panneau");

const app = createApp(panneau ? Panneau : App, panneau ? { session: Number(panneau) } : {});
app.component("RouterLink", RouterLink);
app.mount("#app");
