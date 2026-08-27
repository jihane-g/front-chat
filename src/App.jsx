import { useState, useRef, useEffect, useCallback } from "react";
import {
  Send, Plane, Clock, MapPin, Luggage, Car, Wifi, Coffee, ChevronRight,
  LayoutGrid, MessageCircle, AlertTriangle, Gauge, CheckCircle2, DoorOpen,
} from "lucide-react";
import "./App.css";
import {
  fetchGates,
  fetchIncidents,
  fetchOpsFlights,
  fetchLivePositions,
  assistantReply,
} from "./api.js";

const GATE_STYLES = {
  libre: { bg: "rgba(31,138,130,0.08)", border: "#1F8A82", text: "#1F8A82", label: "Libre" },
  occupée: { bg: "rgba(14,58,76,0.06)", border: "#8FA6AE", text: "#0E3A4C", label: "Occupée" },
  embarquement: { bg: "rgba(31,138,130,0.16)", border: "#1F8A82", text: "#0E3A4C", label: "Embarquement" },
  maintenance: { bg: "rgba(201,162,39,0.14)", border: "#C9A227", text: "#8A6D14", label: "Maintenance" },
  incident: { bg: "rgba(184,92,56,0.14)", border: "#B85C38", text: "#8A3F24", label: "Incident" },
};

const INCIDENT_STYLES = {
  haute: { bg: "rgba(184,92,56,0.12)", text: "#8A3F24", dot: "#B85C38" },
  moyenne: { bg: "rgba(201,162,39,0.14)", text: "#8A6D14", dot: "#C9A227" },
  basse: { bg: "rgba(31,138,130,0.1)", text: "#155952", dot: "#1F8A82" },
};

const QUICK_ACTIONS = [
  { label: "Statut de mon vol", icon: Plane },
  { label: "Où récupérer mes bagages", icon: Luggage },
  { label: "Parking & navettes", icon: Car },
  { label: "Wifi de l'aéroport", icon: Wifi },
];

const REFRESH_INTERVAL_MS = 30000;

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000 * 30);
    return () => clearInterval(t);
  }, []);
  return now;
}

function useViewHistory(initial) {
  const [view, setViewState] = useState(initial);
  const viewRef = useRef(initial);

  useEffect(() => {
    window.history.replaceState({ view: initial }, "", "");

    function onPopState(e) {
      const next = e.state?.view || initial;
      viewRef.current = next;
      setViewState(next);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((nextView) => {
    if (viewRef.current === nextView) return;
    window.history.pushState({ view: nextView }, "", "");
    viewRef.current = nextView;
    setViewState(nextView);
  }, []);

  const goBack = useCallback(() => {
    window.history.back();
  }, []);

  return [view, navigate, goBack];
}

function useApiResource(fetcher, { poll = 0 } = {}) {
  const [data, setData] = useState(null);
  const [source, setSource] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const res = await fetcher();
    setData(res.data);
    setSource(res.source);
    setLoading(false);
  }, [fetcher]);

  useEffect(() => {
    load();
    if (!poll) return;
    const t = setInterval(load, poll);
    return () => clearInterval(t);
  }, [load, poll]);

  return { data, source, loading, reload: load };
}

const AGADIR_LAT = 30.38;
const AGADIR_LON = -9.6;

function getSunTimes(date, lat, lon) {
  const rad = Math.PI / 180;
  const startOfYearUTC = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((date.getTime() - startOfYearUTC) / 86400000);
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1);

  const eqTime = 229.18 * (
    0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) -
    0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)
  );
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);

  const zenith = 90.833 * rad; 
  const latRad = lat * rad;
  const cosH = (Math.cos(zenith) - Math.sin(latRad) * Math.sin(decl)) / (Math.cos(latRad) * Math.cos(decl));
  const haDeg = Math.acos(Math.min(1, Math.max(-1, cosH))) / rad;

  const solarNoonMin = 720 - 4 * lon - eqTime;
  const dayStartUTC = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

  return {
    sunrise: new Date(dayStartUTC + (solarNoonMin - 4 * haDeg) * 60000),
    sunset: new Date(dayStartUTC + (solarNoonMin + 4 * haDeg) * 60000),
  };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]) {
  const c = [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0"));
  return "#" + c.join("");
}
function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA), b = hexToRgb(hexB);
  return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
}
function lerp(a, b, t) { return a + (b - a) * t; }

const SKY_PHASES = {
  night:   { top: "#060B18", mid: "#0B1B2E", bottom: "#14283A", sun: "#E8EEF5", sunOpacity: 0,    moonOpacity: 0.9, starsOpacity: 0.9,  cloud: "#3B4A63", cloudOpacity: 0.35 },
  dawn:    { top: "#0E2038", mid: "#3B3F63", bottom: "#8A6B72", sun: "#F6C177", sunOpacity: 0.25, moonOpacity: 0.3, starsOpacity: 0.35, cloud: "#C7B3B8", cloudOpacity: 0.55 },
  sunrise: { top: "#274472", mid: "#E8935B", bottom: "#FCE1B8", sun: "#FFD27A", sunOpacity: 1,    moonOpacity: 0,   starsOpacity: 0,    cloud: "#FFD9C2", cloudOpacity: 0.8  },
  day:     { top: "#1F8A82", mid: "#5BA9C4", bottom: "#CDE7EE", sun: "#FFF6DE", sunOpacity: 1,    moonOpacity: 0,   starsOpacity: 0,    cloud: "#FFFFFF", cloudOpacity: 0.95 },
  dayEnd:  { top: "#2E6E86", mid: "#E1A85E", bottom: "#F7DDB0", sun: "#FFD27A", sunOpacity: 1,    moonOpacity: 0,   starsOpacity: 0,    cloud: "#FFE3C2", cloudOpacity: 0.85 },
  sunset:  { top: "#2A3B6B", mid: "#C1573A", bottom: "#F6C177", sun: "#E8935B", sunOpacity: 1,    moonOpacity: 0,   starsOpacity: 0.05, cloud: "#F2B18C", cloudOpacity: 0.75 },
  dusk:    { top: "#10182E", mid: "#241E3A", bottom: "#3B2E4A", sun: "#E8935B", sunOpacity: 0.15, moonOpacity: 0.5, starsOpacity: 0.5,  cloud: "#4A3F55", cloudOpacity: 0.4  },
};

function blendPhase(a, b, t) {
  return {
    top: lerpColor(a.top, b.top, t),
    mid: lerpColor(a.mid, b.mid, t),
    bottom: lerpColor(a.bottom, b.bottom, t),
    sun: lerpColor(a.sun, b.sun, t),
    sunOpacity: lerp(a.sunOpacity, b.sunOpacity, t),
    moonOpacity: lerp(a.moonOpacity, b.moonOpacity, t),
    starsOpacity: lerp(a.starsOpacity, b.starsOpacity, t),
    cloud: lerpColor(a.cloud, b.cloud, t),
    cloudOpacity: lerp(a.cloudOpacity, b.cloudOpacity, t),
  };
}

function getSkyTheme(now) {
  const { sunrise, sunset } = getSunTimes(now, AGADIR_LAT, AGADIR_LON);
  const mins = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const sunriseMin = sunrise.getHours() * 60 + sunrise.getMinutes();
  const sunsetMin = sunset.getHours() * 60 + sunset.getMinutes();

  const A = sunriseMin - 70;                          
  const B = sunriseMin;                                
  const C = sunriseMin + 40;                            
  const C2 = Math.max(C + 30, sunsetMin - 100);         
  const D = sunsetMin - 40;                             
  const E = sunsetMin;                                  
  const F = sunsetMin + 90;                             

  const stops = [
    { t: A, phase: SKY_PHASES.dawn },
    { t: B, phase: SKY_PHASES.sunrise },
    { t: C, phase: SKY_PHASES.day },
    { t: C2, phase: SKY_PHASES.day },
    { t: D, phase: SKY_PHASES.dayEnd },
    { t: E, phase: SKY_PHASES.sunset },
    { t: F, phase: SKY_PHASES.dusk },
  ];

  let theme;
  if (mins < A || mins >= F) {
    theme = SKY_PHASES.night;
  } else {
    let lo = stops[0], hi = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (mins >= stops[i].t && mins < stops[i + 1].t) { lo = stops[i]; hi = stops[i + 1]; break; }
    }
    const span = hi.t - lo.t || 1;
    theme = blendPhase(lo.phase, hi.phase, (mins - lo.t) / span);
  }

  let sunCx = 560, sunCy = 80, sunVisible = false;
  if (mins >= B - 15 && mins <= E + 15) {
    const progress = Math.min(1, Math.max(0, (mins - sunriseMin) / (sunsetMin - sunriseMin)));
    const elevation = Math.sin(Math.PI * progress);
    sunCx = 40 + progress * 600;
    sunCy = 380 - elevation * 320;
    sunVisible = true;
  }

  const nightSpan = ((sunriseMin - sunsetMin + 1440) % 1440) || 1;
  const sinceSunset = (mins - sunsetMin + 1440) % 1440;
  let moonCx = 120, moonCy = 90, moonVisible = false;
  if (theme.moonOpacity > 0.05) {
    const progress = Math.min(1, sinceSunset / nightSpan);
    const elevation = Math.sin(Math.PI * progress);
    moonCx = 40 + progress * 600;
    moonCy = 340 - elevation * 260;
    moonVisible = true;
  }

  return { theme, sunCx, sunCy, sunVisible, moonCx, moonCy, moonVisible, sunrise, sunset };
}

function useSkyTheme() {
  const [sky, setSky] = useState(() => getSkyTheme(new Date()));
  useEffect(() => {
    const id = setInterval(() => setSky(getSkyTheme(new Date())), 20000);
    return () => clearInterval(id);
  }, []);
  return sky;
}

const STAR_POSITIONS = [
  { x: 36, y: 34, r: 1.3 }, { x: 92, y: 58, r: 0.9 }, { x: 150, y: 30, r: 1.1 },
  { x: 210, y: 66, r: 0.8 }, { x: 265, y: 24, r: 1.4 }, { x: 320, y: 52, r: 0.9 },
  { x: 20, y: 100, r: 0.8 }, { x: 400, y: 40, r: 1.1 }, { x: 460, y: 70, r: 0.9 },
  { x: 500, y: 26, r: 1.3 }, { x: 60, y: 150, r: 0.7 }, { x: 620, y: 46, r: 1.0 },
  { x: 650, y: 90, r: 0.8 }, { x: 380, y: 96, r: 0.7 }, { x: 240, y: 110, r: 0.6 },
  { x: 130, y: 118, r: 0.9 }, { x: 540, y: 100, r: 0.7 }, { x: 580, y: 130, r: 1.0 },
];


function SkyScene({ withPlane = true }) {
  const { theme, sunCx, sunCy, sunVisible, moonCx, moonCy, moonVisible } = useSkyTheme();

  return (
    <svg viewBox="0 0 680 420" preserveAspectRatio="xMidYMid slice" className="aga-sky-svg">
      <defs>
        <linearGradient id="heroSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={theme.top} />
          <stop offset="45%" stopColor={theme.mid} />
          <stop offset="100%" stopColor={theme.bottom} />
        </linearGradient>
        <radialGradient id="heroSun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF6DE" />
          <stop offset="100%" stopColor={theme.sun} />
        </radialGradient>
        <radialGradient id="heroMoon" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#C9D6E8" />
        </radialGradient>
      </defs>

      <rect x="0" y="0" width="680" height="420" fill="url(#heroSky)" className="aga-sky-rect" />

      {/* étoiles — visibles uniquement la nuit via l'opacité du thème */}
      <g className="aga-stars" style={{ opacity: theme.starsOpacity }}>
        {STAR_POSITIONS.map((s, i) => (
          <circle
            key={i}
            cx={s.x}
            cy={s.y}
            r={s.r}
            fill="#FFFFFF"
            className="aga-star"
            style={{ animationDelay: `${(i % 6) * 0.5}s` }}
          />
        ))}
      </g>

      {sunVisible && (
        <circle
          className="aga-sun aga-celestial"
          cx={sunCx}
          cy={sunCy}
          r="42"
          fill="url(#heroSun)"
          opacity={theme.sunOpacity}
        />
      )}
      {moonVisible && (
        <g className="aga-celestial" style={{ transform: `translate(${moonCx}px, ${moonCy}px)` }} opacity={theme.moonOpacity}>
          <circle r="20" fill="url(#heroMoon)" />
          <circle cx="7" cy="-6" r="17" fill={theme.top} opacity="0.6" />
        </g>
      )}

      <g className="aga-cloud-back" opacity={0.5 * theme.cloudOpacity}>
        <ellipse cx="140" cy="330" rx="95" ry="26" fill={theme.cloud} />
        <ellipse cx="200" cy="314" rx="60" ry="30" fill={theme.cloud} />
        <ellipse cx="80" cy="320" rx="55" ry="24" fill={theme.cloud} />
      </g>
      <g className="aga-cloud-mid" opacity={0.85 * theme.cloudOpacity}>
        <ellipse cx="510" cy="365" rx="100" ry="28" fill={theme.cloud} />
        <ellipse cx="580" cy="350" rx="65" ry="32" fill={theme.cloud} />
        <ellipse cx="440" cy="355" rx="58" ry="26" fill={theme.cloud} />
      </g>
      <g className="aga-cloud-front" opacity={0.95 * theme.cloudOpacity}>
        <ellipse cx="220" cy="200" rx="70" ry="20" fill={theme.cloud} />
        <ellipse cx="270" cy="190" rx="46" ry="22" fill={theme.cloud} />
        <ellipse cx="175" cy="192" rx="42" ry="18" fill={theme.cloud} />
      </g>
      <g className="aga-cloud-front2" opacity={0.7 * theme.cloudOpacity}>
        <ellipse cx="90" cy="130" rx="50" ry="15" fill={theme.cloud} />
        <ellipse cx="55" cy="122" rx="30" ry="16" fill={theme.cloud} />
      </g>
      <g className="aga-cloud-mid" opacity={0.9 * theme.cloudOpacity}>
        <ellipse cx="380" cy="260" rx="34" ry="11" fill={theme.cloud} />
      </g>

      {withPlane && (
        <>
          <path
            className="aga-plane-trail"
            d="M60 190 C 200 150, 280 145, 380 118"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.7"
          />
          <g className="aga-plane">
            <path d="M0 0 L58 4 L64 8 L58 12 L0 8 Z" fill="#0E3A4C" />
            <path d="M14 4 L-4 -20 L4 -19 L22 2 Z" fill="#0E3A4C" />
            <path d="M14 8 L-4 30 L4 29 L22 10 Z" fill="#0E3A4C" />
            <path d="M50 5 L60 -8 L64 -7 L58 6 Z" fill="#0E3A4C" />
            <circle cx="8" cy="6" r="1.6" fill="#F3E7D3" />
          </g>
        </>
      )}
    </svg>
  );
}

function Hero() {
  const skyForTimes = useSkyTheme();
  const { sunrise, sunset } = skyForTimes;

  const timeFmt = (d) =>
    d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Casablanca" });

  return (
    <div className="aga-hero">
      <SkyScene />
      <div className="aga-hero-overlay">
        <div className="aga-hero-title">Bienvenue à Agadir · Al Massira</div>
        <div className="aga-hero-sub">Vols, bagages, parking, services — posez votre question ci-dessous.</div>
        <div className="aga-hero-suntimes">Lever {timeFmt(sunrise)} · Coucher {timeFmt(sunset)}</div>
      </div>
    </div>
  );
}

function Landing({ onSelect }) {
  const [leavingTo, setLeavingTo] = useState(null);

  function choose(view) {
    if (leavingTo) return; 
    setLeavingTo(view);
    window.setTimeout(() => onSelect(view), 420); 
  }

  return (
    <div className={`aga-landing ${leavingTo ? "aga-landing--leaving" : ""}`}>
      <div className="aga-landing-sky">
        <SkyScene />
      </div>
      <div className="aga-landing-scrim" />

      <div className="aga-landing-content">
        <div className="aga-landing-eyebrow">AGA · Agadir Al Massira</div>
        <h1 className="aga-landing-title">Bienvenue à l'aéroport</h1>
        <p className="aga-landing-sub">
          Choisissez votre point de départ — le tableau de bord opérationnel, ou l'assistant pour vos questions.
        </p>

        <div className="aga-landing-actions">
          <button
            className="aga-landing-btn"
            onClick={() => choose("dashboard")}
            disabled={!!leavingTo}
          >
            <span className="aga-landing-btn-icon"><LayoutGrid size={22} /></span>
            <span className="aga-landing-btn-label">Dashboard</span>
            <span className="aga-landing-btn-sub">Vols, portes, incidents — infos générales en direct</span>
            <ChevronRight className="aga-landing-btn-arrow" size={18} />
          </button>

          <button
            className="aga-landing-btn"
            onClick={() => choose("assistant")}
            disabled={!!leavingTo}
          >
            <span className="aga-landing-btn-icon"><MessageCircle size={22} /></span>
            <span className="aga-landing-btn-label">Assistant</span>
            <span className="aga-landing-btn-sub">Posez vos questions — vols, bagages, parking, services</span>
            <ChevronRight className="aga-landing-btn-arrow" size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}


function FlipStatus({ statuts }) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (statuts.length < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % statuts.length), 4000 + Math.random() * 2000);
    return () => clearInterval(t);
  }, [statuts.length]);
  const s = statuts[idx];
  const isLate = s.toLowerCase().includes("retard");
  const isBoard = s.toLowerCase().includes("embarque");
  return (
    <span
      key={idx}
      className="aga-statut-flip"
      style={{ color: isLate ? "#B85C38" : isBoard ? "#1F8A82" : "#F3E7D3", fontWeight: isBoard ? 700 : 500 }}
    >
      {s}
    </span>
  );
}

function DeparturesSidebar({ onQuickSend, lang }) {
  return (
    <aside className="aga-sidebar">

      <div className="aga-sidebar-head">
        <div className="aga-sidebar-title">
          Tableau des départs
        </div>

        <div className="aga-live-badge" style={{ color: "#1F8A82" }}>
          <span className="aga-live-dot aga-live-dot--live" />
          AVIONIO
        </div>
      </div>

      <div className="aga-sidebar-avionio">
        <iframe
          title="Départs Agadir Al Massira — Avionio"
          src={`https://www.avionio.com/widget/${
            lang === "EN" ? "en" : "fr"
          }/aga/departures?style=3`}
          loading="lazy"
          frameBorder="0"
          referrerPolicy="no-referrer-when-downgrade"
          className="aga-sidebar-avionio-iframe"
        />
      </div>


    </aside>
  );
}


function AssistantView({ lang }) {
  const [messages, setMessages] = useState([
    { role: "assistant", text: "Bienvenue à l'aéroport Agadir–Al Massira. Je peux vous renseigner sur les vols, bagages, parking ou services du terminal. Comment puis-je vous aider ?" },
  ]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing]);

  function send(text) {
    const t = text.trim();
    if (!t) return;
    setMessages((m) => [...m, { role: "user", text: t }]);
    setInput("");
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setMessages((m) => [...m, { role: "assistant", text: assistantReply(t) }]);
    }, 700 + Math.random() * 500);
  }

  return (
    <>
      <main className="aga-main">
        <Hero />

        <div ref={scrollRef} className="aga-messages">
          {messages.map((m, i) => (
            <div key={i} className={`aga-msg ${m.role === "user" ? "aga-msg--user" : "aga-msg--assistant"}`}>
              <div className="aga-msg-label">{m.role === "user" ? "Vous" : "Assistant AGA"}</div>
              <div className={`aga-bubble ${m.role === "user" ? "aga-bubble--user" : "aga-bubble--assistant"}`}>
                {m.text}
              </div>
            </div>
          ))}
          {typing && (
            <div className="aga-typing">
              <span className="aga-dot" /><span className="aga-dot" /><span className="aga-dot" />
            </div>
          )}
        </div>

        <div className="aga-quick-actions">
          {QUICK_ACTIONS.map((a) => (
            <button key={a.label} className="aga-chip" onClick={() => send(a.label)}>
              <a.icon size={13} /> {a.label}
            </button>
          ))}
        </div>

        <form
          className="aga-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <input
            className="aga-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Posez votre question — ex. « où est le tapis bagages du vol AT 302 »"
          />
          <button type="submit" className="aga-send">
            <Send size={17} />
          </button>
        </form>
      </main>

      <DeparturesSidebar
                onQuickSend={send}
                lang={lang}
      />    
      </>
  );
}


function DataBadge({ source }) {
  if (!source) return null;
  const live = source === "live";
  return (
    <span className={`aga-data-badge ${live ? "aga-data-badge--live" : "aga-data-badge--mock"}`}>
      <span className={`aga-live-dot ${live ? "aga-live-dot--live" : "aga-live-dot--mock"}`} />
      {live ? "Données en direct" : "Données simulées — API non connectée"}
    </span>
  );
}


function AvionioBoard({ lang, type = "departures" }) {
  const avionioLang = lang === "EN" ? "en" : "fr"; 
  const src = `https://www.avionio.com/widget/${avionioLang}/aga/${type}?style=3`;
  const title = type === "departures" ? "Départs — Agadir Al Massira (Avionio)" : "Arrivées — Agadir Al Massira (Avionio)";

  return (
    <div className="aga-panel aga-panel--avionio">
      <div className="aga-panel-head">
        <div className="aga-panel-head-left">
          <Plane size={16} color="#1F8A82" />
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="aga-panel-title">{type === "departures" ? "Départs" : "Arrivées"} — Avionio</span>
            <span className="aga-badge-externe">EXTERNE</span>
          </div>
        </div>
      </div>
      <div className="aga-avionio-frame-wrap">
        <iframe
          title={title}
          src={src}
          loading="lazy"
          height="650"
          frameBorder="0"
          referrerPolicy="no-referrer-when-downgrade"
          className="aga-avionio-iframe"
        />
      </div>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="aga-kpi-card">
      <div className="aga-kpi-top">
        <span className="aga-kpi-label">{label}</span>
        <Icon size={16} color={accent} />
      </div>
      <div className="aga-kpi-value">{value}</div>
      <div className="aga-kpi-sub">{sub}</div>
    </div>
  );
}

function OpsDashboard({ lang }) {
  const { data: gates, source: gatesSource, loading: gatesLoading } = useApiResource(fetchGates, { poll: REFRESH_INTERVAL_MS });
  const { data: incidents, source: incSource, loading: incLoading } = useApiResource(fetchIncidents, { poll: REFRESH_INTERVAL_MS });
  const { data: flights, source: flightsSource, loading: flightsLoading } = useApiResource(fetchOpsFlights, { poll: REFRESH_INTERVAL_MS });
const {
    data: livePositions,
    source: livePositionsSource,
    loading: livePositionsLoading,
  } = useApiResource(fetchLivePositions, { poll: 20000 });
  const loading = gatesLoading || incLoading || flightsLoading;
  const overallSource = flightsSource;
const occupations = (flights || [])
  .map((f) => f.occupation)
  .filter((v) => typeof v === "number" && Number.isFinite(v));

const occTotal = occupations.length
  ? Math.round(occupations.reduce((sum, v) => sum + v, 0) / occupations.length)
  : null;
    const onTime = flights && flights.length ? Math.round((flights.filter((f) => f.statut !== "Retardé").length / flights.length) * 100) : null;

  return (
    <div className="aga-dashboard">
      <div className="aga-dashboard-head">
        <div className="aga-dashboard-title">Dashboard opérationnel</div>
        {!loading && <DataBadge source={overallSource} />}
      </div>

      {/* KPIs */}
      <div className="aga-kpi-grid">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <div key={i} className="aga-skeleton aga-skeleton-kpi" />)
        ) : (
          <>
            <KpiCard icon={Plane} label="VOLS AUJOURD'HUI" value={flights ? flights.length : "—"} sub="Vols actuellement suivis" accent="#0E3A4C" />
            
  <KpiCard icon={CheckCircle2} label="PONCTUALITÉ" value={onTime !== null ? `${onTime}%` : "—"} sub="Vols à l'heure aujourd'hui" accent="#1F8A82" />
            <KpiCard icon={AlertTriangle} label="INCIDENTS ACTIFS" value={incidents ? incidents.length : "—"} sub="Nécessitent une action" accent="#B85C38" />
          </>
        )}
      </div>

      <div className="aga-panels">
        {/* GATES */}
        <div className="aga-panel aga-panel--gates">
          <div className="aga-panel-head">
            <div className="aga-panel-head-left">
              <DoorOpen size={16} color="#0E3A4C" />
<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
  <span className="aga-panel-title">État des portes</span>

  <span
    style={{
      fontSize: 10,
      padding: "4px 8px",
      borderRadius: 999,
      background: "#F6EACB",
      color: "#9A7410",
      fontFamily: "monospace",
      letterSpacing: "0.08em",
    }}
  >
    DÉMO
  </span>
</div>
            </div>
            <div className="aga-legend">
              {Object.entries(GATE_STYLES).map(([k, s]) => (
                <div key={k} className="aga-legend-item">
                  <span className="aga-legend-dot" style={{ background: s.border }} />
                  {s.label}
                </div>
              ))}
            </div>
          </div>
          <div className="aga-gates-grid">
            {gatesLoading || !gates
              ? Array.from({ length: 13 }).map((_, i) => <div key={i} className="aga-skeleton aga-skeleton-gate" />)
              : gates.map((g, i) => {
                  const s = GATE_STYLES[g.statut];
                  return (
                    <div
                      key={g.id}
                      className="aga-gate"
                      style={{ background: s.bg, borderColor: s.border, animationDelay: `${i * 30}ms` }}
                      title={g.vol ? `Porte ${g.id} — ${s.label} — ${g.vol}` : `Porte ${g.id} — ${s.label}`}
                    >
                      <div className="aga-gate-id" style={{ color: s.text }}>{g.id}</div>
                      <div className="aga-gate-sub" style={{ color: s.text }}>{g.vol || s.label}</div>
                    </div>
                  );
                })}
          </div>
        </div>

        {/* INCIDENTS */}
        <div className="aga-panel aga-panel--incidents">
          <div className="aga-panel-head-left">
            <AlertTriangle size={16} color="#B85C38" />
<div style={{ display: "flex", alignItems: "center", gap: 10 }}>
  <span className="aga-panel-title">Incidents actifs</span>

  <span
    style={{
      fontSize: 10,
      padding: "4px 8px",
      borderRadius: 999,
      background: "#F6EACB",
      color: "#9A7410",
      fontFamily: "monospace",
      letterSpacing: "0.08em",
    }}
  >
    DÉMO
  </span>
</div>
          </div>
          {incLoading || !incidents ? (
            Array.from({ length: 2 }).map((_, i) => <div key={i} className="aga-skeleton" style={{ height: 60 }} />)
          ) : incidents.length === 0 ? (
            <div className="aga-incident-empty">Aucun incident en cours.</div>
          ) : (
            incidents.map((inc, i) => {
              const s = INCIDENT_STYLES[inc.gravite];
              return (
                <div key={inc.id} className="aga-incident" style={{ background: s.bg, animationDelay: `${i * 60}ms` }}>
                  <div className="aga-incident-top">
                    <span className="aga-legend-dot" style={{ background: s.dot, borderRadius: "50%" }} />
                    <span className="aga-incident-title" style={{ color: s.text }}>{inc.titre}</span>
                    <span className="aga-incident-time" style={{ color: s.text }}>{inc.heure}</span>
                  </div>
                  <div className="aga-incident-detail" style={{ color: s.text }}>{inc.detail}</div>
                </div>
              );
            })
          )}
        </div>
        {/* OPENSKY — AVIONS EN DIRECT */}
<div className="aga-panel">
  <div className="aga-panel-head">
    <div className="aga-panel-head-left">
      <Plane size={16} color="#1F8A82" />
      <span className="aga-panel-title">
        Avions en direct — OpenSky
      </span>
    </div>

    <span
      style={{
        fontSize: 12,
        color: "#1F8A82",
        fontFamily: "monospace",
      }}
    >
      LIVE
    </span>
  </div>

  {livePositionsLoading ? (
    <div
      style={{
        padding: "20px 0",
        color: "#8A7A6A",
      }}
    >
      Recherche des avions autour d'Agadir...
    </div>
  ) : !livePositions || livePositions.length === 0 ? (
    <div
      style={{
        padding: "20px 0",
        color: "#8A7A6A",
      }}
    >
      Aucun avion détecté actuellement autour d'Agadir.
    </div>
  ) : (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {livePositions.slice(0, 8).map((aircraft) => (
        <div
          key={aircraft.icao24}
          style={{
            display: "grid",
            gridTemplateColumns: "1.2fr 1fr 1fr",
            gap: 10,
            padding: "10px 12px",
            borderRadius: 8,
            background: "rgba(31,138,130,0.06)",
            border: "1px solid rgba(31,138,130,0.15)",
          }}
        >
          <div>
            <div
              style={{
                fontWeight: 600,
                color: "#0E3A4C",
              }}
            >
              {aircraft.callsign || aircraft.icao24}
            </div>

            <div
              style={{
                fontSize: 11,
                color: "#8A7A6A",
              }}
            >
              {aircraft.icao24}
            </div>
          </div>

          <div>
            <div
              style={{
                fontSize: 11,
                color: "#8A7A6A",
              }}
            >
              Altitude
            </div>

            <div
              style={{
                fontWeight: 600,
                color: "#0E3A4C",
              }}
            >
              {aircraft.altitude_m != null
                ? `${Math.round(aircraft.altitude_m)} m`
                : "—"}
            </div>
          </div>

          <div>
            <div
              style={{
                fontSize: 11,
                color: "#8A7A6A",
              }}
            >
              Vitesse
            </div>

            <div
              style={{
                fontWeight: 600,
                color: "#0E3A4C",
              }}
            >
              {aircraft.vitesse_ms != null
                ? `${Math.round(aircraft.vitesse_ms * 3.6)} km/h`
                : "—"}
            </div>
          </div>
        </div>
      ))}
    </div>
  )}
</div>
      </div>

      {/* AVIONIO — panneau visuel décoratif (widget public officiel, complément esthétique) */}
      <AvionioBoard lang={lang} type="departures" />


    </div>
  );
}


export default function AGAAssistant() {
  const now = useClock();
  const [lang, setLang] = useState("FR");
  const [view, navigate] = useViewHistory("landing");

  return (
    <div className="aga-app">
      <header className="aga-header">
        <button
          className="aga-brand aga-brand--btn"
          onClick={() => navigate("landing")}
          aria-label="Retour à l'accueil"
          type="button"
        >
          <div className="aga-logo">AGA</div>
          <div>
            <div className="aga-brand-title">Aéroport Agadir · Al Massira</div>
            <div className="aga-brand-sub">ASSISTANT VOYAGEURS — TERMINAL 1</div>
          </div>
        </button>

        <div className="aga-header-right">
          {view !== "landing" && (
            <div className="aga-pillgroup">
              {[
                { id: "assistant", label: "Assistant", icon: MessageCircle },
                { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
              ].map((v) => (
                <button
                  key={v.id}
                  className={`aga-pill ${view === v.id ? "aga-pill--active" : ""}`}
                  onClick={() => navigate(v.id)}
                >
                  <v.icon size={14} /> {v.label}
                </button>
              ))}
            </div>
          )}

          <div className="aga-clock">
            <Clock size={15} />
            {now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
          </div>

          <div className="aga-pillgroup">
            {["FR", "AR", "EN"].map((l) => (
              <button
                key={l}
                className={`aga-pill aga-pill--lang ${lang === l ? "aga-pill--active" : ""}`}
                onClick={() => setLang(l)}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </header>

      {view === "landing" ? (
        <Landing key="landing" onSelect={navigate} />
      ) : (
        <div className="aga-body aga-page-enter" key={view}>
{view === "dashboard"
  ? <OpsDashboard lang={lang} />
  : <AssistantView lang={lang} />}
          </div>
      )}
    </div>
  );
}
