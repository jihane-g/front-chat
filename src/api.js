/**
 * Couche d'accès aux données — Assistant Agadir · Al Massira
 * -----------------------------------------------------------
 * Toutes les fonctions ci-dessous tentent d'abord d'appeler une vraie API.
 * Si l'appel échoue (endpoint non configuré, réseau, CORS...), elles retombent
 * sur des données simulées pour que l'interface reste utilisable en démo.
 *
 * Pour brancher un vrai backend :
 *  1. Renseignez API_BASE_URL (votre backend, ou un proxy vers l'ONDA / un
 *     fournisseur comme AviationStack, FlightAware AeroAPI, Amadeus...).
 *  2. Chaque endpoint attendu est documenté au-dessus de chaque fonction.
 *  3. Le flag `source` renvoyé ("live" | "mock") permet à l'UI d'afficher
 *     clairement si les données sont réelles ou simulées.
 */

export const API_BASE_URL = "http://localhost:4000/api";
// Votre serveur proxy (server.js) — tourne en local pendant le dev.
// En production, remplacez par l'URL de votre serveur déployé.

const NETWORK_TIMEOUT_MS = 5000;

async function safeFetch(path, fallbackData, { minDelay = 500 } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), NETWORK_TIMEOUT_MS);
  const started = Date.now();
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { data, source: "live", error: null };
  } catch (err) {
    const elapsed = Date.now() - started;
    if (elapsed < minDelay) await new Promise((r) => setTimeout(r, minDelay - elapsed));
    return { data: fallbackData, source: "mock", error: err.message || "network error" };
  } finally {
    clearTimeout(timeout);
  }
}

/* -----------------------------------------------------------
   GET /gates  →  état des portes d'embarquement
----------------------------------------------------------- */
const MOCK_GATES = [
  { id: "A1", statut: "occupée", vol: "TO 1521" },
  { id: "A2", statut: "embarquement", vol: "TO 1521" },
  { id: "A3", statut: "libre", vol: null },
  { id: "A4", statut: "libre", vol: null },
  { id: "A5", statut: "occupée", vol: "VY 8302" },
  { id: "A6", statut: "maintenance", vol: null },
  { id: "B1", statut: "occupée", vol: "AT 851" },
  { id: "B2", statut: "libre", vol: null },
  { id: "B3", statut: "libre", vol: null },
  { id: "B4", statut: "embarquement", vol: "AT 302" },
  { id: "B5", statut: "libre", vol: null },
  { id: "B6", statut: "occupée", vol: "DE 1874" },
  { id: "B7", statut: "incident", vol: null },
];
export function fetchGates() {
  return safeFetch("/gates", MOCK_GATES);
}

/* -----------------------------------------------------------
   GET /incidents  →  incidents actifs (triés par gravité/heure)
----------------------------------------------------------- */
const MOCK_INCIDENTS = [
  { id: 1, gravite: "haute", titre: "Porte B7 hors service", detail: "Panne du pont d'embarquement — vols réassignés vers B5.", heure: "12:41" },
  { id: 2, gravite: "moyenne", titre: "Retard vol AT 851", detail: "Retard de 25 min lié à un contrôle supplémentaire au sol.", heure: "13:02" },
];
export function fetchIncidents() {
  return safeFetch("/incidents", MOCK_INCIDENTS);
}

/* -----------------------------------------------------------
   GET /flights/ops  →  vols en cours (tableau opérationnel)
----------------------------------------------------------- */
const MOCK_OPS_FLIGHTS = [
  { vol: "AT 302", type: "Départ", dest: "Casablanca", heure: "13:20", porte: "B4", occupation: 92, statut: "Embarquement" },
  { vol: "TO 1521", type: "Départ", dest: "Paris ORY", heure: "13:55", porte: "A2", occupation: 78, statut: "Enregistrement" },
  { vol: "AT 851", type: "Départ", dest: "Marrakech", heure: "14:10", porte: "B1", occupation: 54, statut: "Retardé" },
  { vol: "VY 8302", type: "Arrivée", dest: "Barcelone", heure: "14:40", porte: "A5", occupation: 88, statut: "À l'heure" },
  { vol: "DE 1874", type: "Départ", dest: "Düsseldorf", heure: "15:05", porte: "B6", occupation: 65, statut: "À l'heure" },
  { vol: "RAM 673", type: "Arrivée", dest: "Casablanca", heure: "15:30", porte: "B3", occupation: 71, statut: "À l'heure" },
];
export function fetchOpsFlights() {
  return safeFetch("/flights/ops", MOCK_OPS_FLIGHTS);
}

/* -----------------------------------------------------------
   GET /flights/board  →  tableau des départs (vue passager, sidebar)
----------------------------------------------------------- */
const MOCK_BOARD_FLIGHTS = [
  { vol: "AT 302", dest: "Casablanca", heure: "13:20", porte: "B4", statuts: ["À l'heure", "Embarquement"] },
  { vol: "TO 1521", dest: "Paris ORY", heure: "13:55", porte: "A2", statuts: ["À l'heure", "Enregistrement"] },
  { vol: "AT 851", dest: "Marrakech", heure: "14:10", porte: "B1", statuts: ["Retardé", "À l'heure"] },
  { vol: "VY 8302", dest: "Barcelone", heure: "14:40", porte: "A5", statuts: ["À l'heure"] },
  { vol: "DE 1874", dest: "Düsseldorf", heure: "15:05", porte: "B6", statuts: ["Embarquement", "À l'heure"] },
];
export function fetchBoardFlights() {
  return safeFetch("/flights/board", MOCK_BOARD_FLIGHTS);
}

/* -----------------------------------------------------------
   GET /kpis  →  indicateurs clés du dashboard opérationnel
----------------------------------------------------------- */
const MOCK_KPIS = {
  volsAujourdhui: 48,
  departs: 24,
  arrivees: 24,
};
export async function fetchKpis() {
  const result = await fetchOpsFlights();

  if (result.source !== "live") {
    return {
      data: MOCK_KPIS,
      source: "mock",
      error: result.error,
    };
  }

  const flights = result.data || [];

  const departs = flights.filter(
    (f) => f.type === "Départ"
  ).length;

  const arrivees = flights.filter(
    (f) => f.type === "Arrivée"
  ).length;

  return {
    data: {
      volsAujourdhui: flights.length,
      departs,
      arrivees,
    },
    source: "live",
    error: null,
  };
}
/* -----------------------------------------------------------
   GET /live-positions  →  avions détectés en direct autour d'AGA (OpenSky)
   Donnée 100% réelle et gratuite — pas de repli mock : si l'appel
   échoue, on renvoie simplement une liste vide (rien à simuler ici,
   ce serait trompeur d'inventer des positions d'avions).
----------------------------------------------------------- */
export async function fetchLivePositions() {
  try {
    const res = await fetch(`${API_BASE_URL}/live-positions`, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return { data, source: "live", error: null };
  } catch (err) {
    return { data: [], source: "unavailable", error: err.message || "network error" };
  }
}

/* -----------------------------------------------------------
   POST /assistant/message  →  réponse du moteur conversationnel
   (fallback : mini moteur local par mots-clés, voir assistantReply)
----------------------------------------------------------- */
const KEYWORD_REPLIES = [
  { keys: ["bagage", "valise", "luggage"], reply: "Les tapis bagages sont indiqués sur les écrans du hall d'arrivée dès l'atterrissage. En général : vols Maroc → tapis 1‑2, vols Europe → tapis 3‑4. Donnez-moi votre numéro de vol et je vous confirme le tapis exact." },
  { keys: ["parking", "voiture", "navette", "car"], reply: "Le parking se trouve juste devant le terminal (environ 1300 places, non couvert). Les tarifs varient selon la formule — je vous recommande de vérifier le tarif exact affiché sur place ou auprès de l'ONDA, les sources en ligne ne sont pas toutes à jour. Vous partez combien de temps ?" },
  { keys: ["wifi", "internet"], reply: "Le wifi de l'aéroport est accessible dans tout le terminal. Il vous suffit d'accepter les conditions sur la page qui s'ouvre automatiquement." },
  { keys: ["vol", "flight", "statut", "retard"], reply: "Donnez-moi le numéro de vol (ex. AT 302) et je vérifie le statut en direct sur le tableau des départs à droite." },
  { keys: ["at 302", "at302"], reply: "Vol AT 302 vers Casablanca : embarquement en cours, porte B4, départ prévu à 13h20. Porte fermée 20 min avant décollage." },
  { keys: ["restaurant", "manger", "café", "coffee"], reply: "Côté restauration après contrôle de sûreté : quelques cafés et un comptoir de spécialités marocaines niveau départs, en face de la porte A3." },
  { keys: ["taxi"], reply: "La station de taxis officielle est à la sortie « Arrivées », niveau 0. Évitez les rabatteurs à l'intérieur du terminal, privilégiez la station officielle." },
];
export function assistantReply(text) {
  const lower = text.toLowerCase();
  const hit = KEYWORD_REPLIES.find((k) => k.keys.some((kw) => lower.includes(kw)));
  if (hit) return hit.reply;
  return "Je n'ai pas encore d'information précise là-dessus, mais un agent au comptoir d'information (niveau départs, en face de l'enregistrement) pourra vous aider directement. Voulez-vous que je vous montre le plan du terminal ?";
}