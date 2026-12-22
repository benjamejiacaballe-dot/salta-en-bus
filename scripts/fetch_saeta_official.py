#!/usr/bin/env python3
"""
Scrape ALL official SAETA Salta routes and stops (street by street) from
https://www.saetasalta.com.ar/saetaw/ (URBANO Corredores 1-8, TRONCALES + Enlace,
METROPOLITANO 13 localidades — strictly excluding Sumalao and Trenes Argentinos),
parse their official Google My Maps KMLs with closed-loop protection, overlap checks,
best stop-folder selection, exact point-to-segment distance, 150m path densification,
monotonic pathIdx projection, unique branch codes, and Spanish orthography normalization.
"""

from __future__ import annotations

import datetime as dt
import html as html_lib
import json
import math
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_JSON = ROOT / "public" / "data" / "saeta-official.json"

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36"
BASE = "https://www.saetasalta.com.ar/saetaw/"
KML_NS = {"k": "http://www.opengis.net/kml/2.2"}

# Official 23 corridors (exclusively Urbano, Troncales/Enlace, Metropolitano)
CORRIDORS = [
    ("Corredor 1", "urbano", "u1", "corredor-1"),
    ("Corredor 2", "urbano", "u2", "corredor-2"),
    ("Corredor 3", "urbano", "u3", "corredor-3"),
    ("Corredor 4", "urbano", "u4", "corredor-4"),
    ("Corredor 5", "urbano", "u5", "corredor-5"),
    ("Corredor 6", "urbano", "u6", "corredor-6"),
    ("Corredor 7", "urbano", "u7", "corredor-7"),
    ("Corredor 8", "urbano", "u8", "corredor-8"),
    ("Troncales", "troncal", "troncal", "troncales"),
    ("Enlace", "troncal", "enlace", "enlace"),
    ("Campo Quijano", "metropolitano", "quijano", "metro-quijano"),
    ("Cerrillos", "metropolitano", "cerrillos", "metro-cerrillos"),
    ("Chicoana", "metropolitano", "chicoana", "metro-chicoana"),
    ("Coronel Moldes", "metropolitano", "moldes", "metro-moldes"),
    ("El Encón", "metropolitano", "encon", "metro-encon"),
    ("La Caldera", "metropolitano", "caldera", "metro-caldera"),
    ("La Ciénaga", "metropolitano", "cienaga", "metro-cienaga"),
    ("La Isla - Cerrillos", "metropolitano", "isla", "metro-isla"),
    ("La Merced", "metropolitano", "merced", "metro-merced"),
    ("La Silleta", "metropolitano", "silleta", "metro-silleta"),
    ("Rosario de Lerma", "metropolitano", "rosario", "metro-rosario"),
    ("San Agustín", "metropolitano", "agustin", "metro-agustin"),
    ("San Lorenzo", "metropolitano", "lorenzo", "metro-lorenzo"),
]

# Typical estimated headways (minutes) when official schedule table is PDF-only
HEADWAY_BY_CAT = {
    "urbano": 10,
    "troncal": 12,
    "metropolitano": 25,
}
HEADWAY_OVERRIDES = {
    "u1-a": 8,
    "u1-b": 10,
    "u2-a": 10,
    "u3-a": 10,
    "u5-a": 10,
    "u6-a": 10,
    "u7-a": 9,
    "u8-a": 10,
    "troncal-tns": 10,
    "troncal-tno": 12,
    "troncal-se": 14,
    "troncal-tr": 12,
    "metro-lorenzo": 20,
    "metro-cerrillos": 18,
    "metro-quijano": 25,
    "metro-moldes": 45,
    "metro-chicoana": 40,
}

# Hard exclusion (always excluded unconditionally)
HARD_EXCLUDE_RE = re.compile(r"sumalao|trenes\s+argentinos", re.I)

# Secondary/special service lines excluded when a primary line exists
SECONDARY_LINE_RE = re.compile(
    r"(refuerzo|nocturno|\bnoc\b|2gnoc|sumalao|esc\.|escuela|extesnion|extension|puente|enlace\s+\d|"
    r"san\s+nicolas|ramal\s+san\s+rafael|ramal\s+san\s+jorge|ramal\s+las\s+moras|ciudad\s+judicial)",
    re.I,
)

CONTROL_FOLDER_RE = re.compile(r"(control|terminal\s+de\s+l[ií]nea)", re.I)

GENERIC_STOP_RE = re.compile(
    r"^(parada\s*\d+|punto\s*\d+|p\d+|placemark|parada\s*saeta|sin\s*nombre|linea:?|l[ií]nea:?|parada:?|calle\s*[çc]\??|)$",
    re.I,
)

# Spanish accent fixes (case-aware via replacement helper)
SPANISH_ACCENT_RULES: list[tuple[str, str]] = [
    (r"\bSan Martin\b", "San Martín"),
    (r"\bGuemes\b", "Güemes"),
    (r"\bZuviria\b", "Zuviría"),
    (r"\bMendez\b", "Méndez"),
    (r"\bPrestamo\b", "Préstamo"),
    (r"\bJose\b", "José"),
    (r"\bMaria\b", "María"),
    (r"\bNicolas\b", "Nicolás"),
    (r"\bAgustin\b", "Agustín"),
    (r"\bColon\b", "Colón"),
    (r"\bFatima\b", "Fátima"),
    (r"\bHeroes\b", "Héroes"),
    (r"\bArea\b", "Área"),
    (r"\bAerolineas\b", "Aerolíneas"),
    (r"\bLinea\b", "Línea"),
    (r"\bCirculo\b", "Círculo"),
    (r"\bRondin\b", "Rondín"),
    (r"\bEstacion\b", "Estación"),
    (r"\bClinica\b", "Clínica"),
    (r"\bCatolica\b", "Católica"),
    (r"\bRepublica\b", "República"),
    (r"\bPolicia\b", "Policía"),
    (r"\bJardin\b", "Jardín"),
    (r"\bBalcon\b", "Balcón"),
    (r"\bAlamos\b", "Álamos"),
    (r"\bFrias\b", "Frías"),
    (r"\bCienaga\b", "Ciénaga"),
    (r"\bEncon\b", "Encón"),
    (r"\bOran\b", "Orán"),
    (r"\bPeron\b", "Perón"),
    (r"\bIrigoyen\b", "Yrigoyen"),
    (r"\bPabellon\b", "Pabellón"),
    (r"\bCinturon\b", "Cinturón"),
    (r"\bTravesia\b", "Travesía"),
    (r"\bProceres\b", "Próceres"),
    (r"\bTeleferico\b", "Teleférico"),
    (r"\bOmnibus\b", "Ómnibus"),
    (r"\bCircunvalacion\b", "Circunvalación"),
    (r"\bDireccion\b", "Dirección"),
    (r"\bDescripcion\b", "Descripción"),
    (r"\bAerea\b", "Aérea"),
    (r"\bAereo\b", "Aéreo"),
    (r"\bNunez\b", "Núñez"),
    (r"\bIbanez\b", "Ibáñez"),
    (r"\bEspana\b", "España"),
    (r"\bCastanares\b", "Castañares"),
    (r"\bTucuman\b", "Tucumán"),
    (r"\bCorazon\b", "Corazón"),
    (r"\bUnion\b", "Unión"),
    (r"\bConstitucion\b", "Constitución"),
    (r"\bRevolucion\b", "Revolución"),
    (r"\bGobernacion\b", "Gobernación"),
    (r"\bAdministracion\b", "Administración"),
    (r"\bFundacion\b", "Fundación"),
    (r"\bAsociacion\b", "Asociación"),
    (r"\bComision\b", "Comisión"),
    (r"\bAmpliacion\b", "Ampliación"),
    (r"\bSeccion\b", "Sección"),
    (r"\bHector\b", "Héctor"),
    (r"\bRamon\b", "Ramón"),
    (r"\bRaul\b", "Raúl"),
    (r"\bAngel\b", "Ángel"),
    (r"\bVictor\b", "Víctor"),
    (r"\bCesar\b", "César"),
    (r"\bGomez\b", "Gómez"),
    (r"\bPerez\b", "Pérez"),
    (r"\bLopez\b", "López"),
    (r"\bSanchez\b", "Sánchez"),
    (r"\bRodriguez\b", "Rodríguez"),
    (r"\bGonzalez\b", "González"),
    (r"\bMartinez\b", "Martínez"),
    (r"\bFernandez\b", "Fernández"),
    (r"\bHernandez\b", "Hernández"),
    (r"\bGutierrez\b", "Gutiérrez"),
    (r"\bJimenez\b", "Jiménez"),
    (r"\bAlvarez\b", "Álvarez"),
    (r"\bRamirez\b", "Ramírez"),
    (r"\bChavez\b", "Chávez"),
    (r"\bVazquez\b", "Vázquez"),
    (r"\bBenitez\b", "Benítez"),
    (r"\bSuarez\b", "Suárez"),
    (r"\bDiaz\b", "Díaz"),
    (r"\bSaenz\b", "Sáenz"),
    (r"\bPena\b", "Peña"),
    (r"\bBelen\b", "Belén"),
    (r"\bFermin\b", "Fermín"),
    (r"\bAndres\b", "Andrés"),
    (r"\bTomas\b", "Tomás"),
    (r"\bJulian\b", "Julián"),
    (r"\bSebastian\b", "Sebastián"),
    (r"\bAdrian\b", "Adrián"),
    (r"\bFabian\b", "Fabián"),
    (r"\bGerman\b", "Germán"),
    (r"\bDamian\b", "Damián"),
    (r"\bHernan\b", "Hernán"),
    (r"\bGaston\b", "Gastón"),
    (r"\bCeron\b", "Cerón"),
    (r"\bCastañon\b", "Castañón"),
    (r"\bCardenas\b", "Cárdenas"),
    (r"\bCordoba\b", "Córdoba"),
    (r"\bBolivia y Av. Fuerza Aerea\b", "Bolivia y Av. Fuerza Aérea"),
    (r"\bSanta Monica\b", "Santa Mónica"),
    (r"\bSanta Barbara\b", "Santa Bárbara"),
    (r"\bSanta Ines\b", "Santa Inés"),
    (r"\bSanta Lucia\b", "Santa Lucía"),
    (r"\bSanta Sofia\b", "Santa Sofía"),
    (r"\bDean Funes\b", "Deán Funes"),
    (r"\bJ\.\s*V\.\s*Gonzalez\b", "J. V. González"),
    (r"\bHipolito\b", "Hipólito"),
    (r"\bMarmol\b", "Mármol"),
    (r"\bBecerra\b", "Becerra"),
    (r"\bAv\.\s*Libano\b", "Av. Líbano"),
    (r"\bLibano\b", "Líbano"),
    (r"\bJockey Club\b", "Jockey Club"),
    (r"\bPque\.\b", "Parque"),
    (r"\bB°?\s*San Nicolas\b", "B° San Nicolás"),
    (r"\bP\s+jaros\b", "Pájaros"),
    (r"\bSoliz\b", "Solís"),
    (r"\bBahia\b", "Bahía"),
    (r"\bMetan\b", "Metán"),
    (r"\bEntre Rios\b", "Entre Ríos"),
    (r"\bCornlejo\b", "Cornejo"),
    (r"\bBo\.\s+", "B° "),
    (r"\bB\s+San Isidro\b", "B° San Isidro"),
    (r"\bTronca Norte Sur\b", "Troncal Norte - Sur"),
    (r"\bDavalos\b", "Dávalos"),
    (r"\bFortin\b", "Fortín"),
    (r"\bAnimana\b", "Animaná"),
    (r"\bRaogne\b", "Ragone"),
    (r"\bArcangel\b", "Arcángel"),
    (r"\bCabana\b", "Cabaña"),
    (r"\bPogreso\b", "Progreso"),
    (r"\bAlmte\.\.", "Almte."),
    (r"\bFracisco\b", "Francisco"),
    (r"\bJaureche\b", "Jauretche"),
    (r"\bS-N\b", "S/N°"),
    (r"\bSN\b", "S/N°"),
    (r"\bReimundin\b", "Reimundín"),
    (r"\bJapon\b", "Japón"),
    (r"\bAutodromo\b", "Autódromo"),
    (r"\bFanaticos\b", "Fanáticos"),
    (r"\bFutbol\b", "Fútbol"),
    (r"\bEscuadron\b", "Escuadrón"),
    (r"\bRios\b", "Ríos"),
]


def fetch(url: str, timeout: int = 25) -> str:
    parts = urllib.parse.urlsplit(url)
    safe_q = urllib.parse.quote(parts.query, safe="=&:/?+-._~%")
    safe_url = urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path, safe_q, parts.fragment))
    req = urllib.request.Request(safe_url, headers={"User-Agent": UA})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", "replace")
        except Exception:
            if attempt == 2:
                raise
    raise RuntimeError(f"Failed fetching {url}")


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6_371_000.0
    t1 = math.radians(lat1)
    t2 = math.radians(lat2)
    dt_ = t2 - t1
    dl = math.radians(lng2 - lng1)
    a = math.sin(dt_ / 2) ** 2 + math.cos(t1) * math.cos(t2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def path_length_m(pts: list[tuple[float, float]]) -> float:
    return sum(haversine_m(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) for i in range(1, len(pts)))


def point_to_segment_dist_m(
    lat: float,
    lng: float,
    a: tuple[float, float],
    b: tuple[float, float],
) -> tuple[float, float]:
    """Return (distance_meters, t in [0, 1]) from point to segment a-b using local equirectangular projection."""
    cos_lat = math.cos(math.radians(lat))
    kx = 111_320.0 * cos_lat
    ky = 111_320.0
    ax = (a[1] - lng) * kx
    ay = (a[0] - lat) * ky
    bx = (b[1] - lng) * kx
    by = (b[0] - lat) * ky
    dx = bx - ax
    dy = by - ay
    denom = dx * dx + dy * dy
    if denom == 0.0:
        return math.hypot(ax, ay), 0.0
    t = max(0.0, min(1.0, -(ax * dx + ay * dy) / denom))
    px = ax + t * dx
    py = ay + t * dy
    return math.hypot(px, py), t


def min_segment_dist_to_path(
    lat: float,
    lng: float,
    path: list[tuple[float, float]],
) -> tuple[float, int]:
    """Return (min_dist_m, nearest_vertex_idx) to polyline segments."""
    n = len(path)
    if n == 0:
        return float("inf"), 0
    if n == 1:
        return haversine_m(lat, lng, path[0][0], path[0][1]), 0
    best_d = float("inf")
    best_idx = 0
    for i in range(n - 1):
        d, t = point_to_segment_dist_m(lat, lng, path[i], path[i + 1])
        if d < best_d:
            best_d = d
            best_idx = i + 1 if t > 0.5 else i
    return best_d, best_idx


def find_segment_candidate_indices(
    lat: float,
    lng: float,
    path: list[tuple[float, float]],
    threshold_m: float = 150.0,
) -> list[tuple[int, float]]:
    """Find local-minimum vertex indices along segments within threshold_m."""
    n = len(path)
    if n < 2:
        return [(0, float("inf"))]
    seg_dists: list[tuple[float, int]] = []
    for i in range(n - 1):
        d, t = point_to_segment_dist_m(lat, lng, path[i], path[i + 1])
        vidx = i + 1 if t > 0.5 else i
        seg_dists.append((d, vidx))

    cands: list[tuple[int, float]] = []
    m = len(seg_dists)
    for i in range(m):
        d, vidx = seg_dists[i]
        if d > threshold_m:
            continue
        prev_d = seg_dists[i - 1][0] if i > 0 else float("inf")
        next_d = seg_dists[i + 1][0] if i < m - 1 else float("inf")
        if d <= prev_d and d <= next_d:
            if cands and vidx - cands[-1][0] <= 2:
                if d < cands[-1][1]:
                    cands[-1] = (vidx, d)
            else:
                cands.append((vidx, d))
    if not cands:
        best_d, best_vidx = min(seg_dists, key=lambda x: x[0])
        return [(best_vidx, best_d)]
    return cands


def perp_dist_sq(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    if dx == 0 and dy == 0:
        return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    px = a[0] + t * dx
    py = a[1] + t * dy
    return (p[0] - px) ** 2 + (p[1] - py) ** 2


def douglas_peucker(pts: list[tuple[float, float]], eps: float = 0.000045) -> list[tuple[float, float]]:
    if len(pts) <= 2:
        return pts
    eps_sq = eps * eps
    keep = [False] * len(pts)
    keep[0] = True
    keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        lo, hi = stack.pop()
        if hi <= lo + 1:
            continue
        max_d = -1.0
        max_i = -1
        a = pts[lo]
        b = pts[hi]
        for i in range(lo + 1, hi):
            d = perp_dist_sq(pts[i], a, b)
            if d > max_d:
                max_d = d
                max_i = i
        if max_d > eps_sq and max_i > 0:
            keep[max_i] = True
            stack.append((lo, max_i))
            stack.append((max_i, hi))
    return [pts[i] for i, flag in enumerate(keep) if flag]


def densify_path(pts: list[tuple[float, float]], max_seg_m: float = 150.0) -> list[tuple[float, float]]:
    """Subdivide any straight segment longer than max_seg_m so stop pathIdx projection is exact."""
    if len(pts) < 2:
        return pts
    out: list[tuple[float, float]] = [pts[0]]
    for i in range(1, len(pts)):
        a = pts[i - 1]
        b = pts[i]
        d = haversine_m(a[0], a[1], b[0], b[1])
        if d > max_seg_m:
            steps = math.ceil(d / max_seg_m)
            for s in range(1, steps):
                t = s / steps
                out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        out.append(b)
    return out


def overlap_ratio(
    cand_pts: list[tuple[float, float]],
    ref_pts: list[tuple[float, float]],
    radius_m: float = 250.0,
) -> float:
    if not cand_pts or len(ref_pts) < 2:
        return 0.0
    sample_count = min(80, len(cand_pts))
    if sample_count == len(cand_pts):
        samples = cand_pts
    else:
        step = (len(cand_pts) - 1) / (sample_count - 1)
        samples = [cand_pts[round(i * step)] for i in range(sample_count)]
    # Subsample ref_pts slightly if huge to keep fast while accurate
    ref_eval = ref_pts
    if len(ref_pts) > 600:
        ref_eval = douglas_peucker(ref_pts, eps=0.00012)
        if len(ref_eval) < 2:
            ref_eval = ref_pts
    hits = 0
    for lat, lng in samples:
        d, _ = min_segment_dist_to_path(lat, lng, ref_eval)
        if d <= radius_m:
            hits += 1
    return hits / len(samples)


def fix_mojibake(text: str) -> str:
    if not text:
        return ""
    s = html_lib.unescape(text)
    s = s.replace("\xa0", " ").replace("\r", " ").replace("\n", " ")

    # Specific SAETA official KML corruptions observed across all 68 routes
    replacements = [
        (r"Calle\s+[Çç]\??", ""),
        (r"Fuerza\s+A\?+rea", "Fuerza Aérea"),
        (r"\bDe\?\s*n\s+Funes\b", "Deán Funes"),
        (r"\bG\?+emes\b", "Güemes"),
        (r"G\ufffd+emes", "Güemes"),
        (r"Gü\?+mes", "Güemes"),
        (r"\bEspa\?[\u0080-\u024f]*a\b", "España"),
        (r"\bVi\?[\u0080-\u024f]*al\b", "Viñal"),
        (r"\bTucum\?[\u0080-\u024f]*n\b", "Tucumán"),
        (r"\bCircunvalaci\?[\u0080-\u024f]*n\b", "Circunvalación"),
        (r"Iba\?+[\u0080-\u024f]*ez", "Ibáñez"),
        (r"Caba\?+[\u0080-\u024f]*as", "Cabañas"),
        (r"Pe\?+[\u0080-\u024f]*a", "Peña"),
        (r"Casta\?+[\u0080-\u024f]*ares", "Castañares"),
        (r"Se\?+[\u0080-\u024f]*or", "Señor"),
        (r"Mu\?+[\u0080-\u024f]*iz", "Muñiz"),
        (r"Ni\?+[\u0080-\u024f]*o", "Niño"),
        (r"Ba\?+[\u0080-\u024f]*o", "Baño"),
        (r"Ca\?+[\u0080-\u024f]*a", "Caña"),
        (r"Acu\?+[\u0080-\u024f]*a", "Acuña"),
        (r"Nu\?+[\u0080-\u024f]*ez", "Núñez"),
        (r"Nú\?+[\u0080-\u024f]*ez", "Núñez"),
        (r"([A-Za-záéíóúÁÉÍÓÚ])\?+[\u0080-\u024f]*ez\b", r"\1ñez"),
        (r"\bB\?(?=\s|$|\.)", "B°"),
        (r"\bN\?(?=\s|\d|$)", "N°"),
        (r"\ba\?o\b", "año"),
        (r"\bA\?o\b", "Año"),
        (r"ci\?+[\u0080-\u024f]*n\b", "ción"),
        (r"CI\?+[\u0080-\u024f]*N\b", "CIÓN"),
        (r"si\?+[\u0080-\u024f]*n\b", "sión"),
        (r"S/N\?", "S/N°"),
        (r"[\u00c2\u00c3\u00cf\ufffd]", ""),
        # Any leftover corrupted Ñ/ñ sequence (like ?Ï or ?Ñ)
        (r"\?[\u0080-\u024f]", ""),
        (r"([A-Za-z])\?([A-Za-z])", r"\1\2"),
    ]
    for pat, rep in replacements:
        s = re.sub(pat, rep, s, flags=re.IGNORECASE if "Fuerza" in pat or "Iba" in pat or "De" in pat or "Espa" in pat or "Vi" in pat or "Tucum" in pat or "Circunvalaci" in pat else 0)

    # Remove standalone stray '?' left from broken encoding (Salta stop names aren't questions)
    s = s.replace("?", "")
    s = re.sub(r"\bM\.M\s+de\b", "M. M. de", s)
    s = re.sub(r"\s*-\s*-\s*", " - ", s)
    s = re.sub(r"\s+y\s*$", "", s, flags=re.I)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def apply_spanish_accents(text: str) -> str:
    s = text
    for pat, rep in SPANISH_ACCENT_RULES:
        def _repl(m: re.Match[str], r: str = rep) -> str:
            orig = m.group(0)
            if orig.isupper():
                return r.upper()
            if orig[0].islower() and len(r) > 0:
                return r[0].lower() + r[1:]
            return r
        s = re.sub(pat, _repl, s, flags=re.IGNORECASE)
    # Fix accidental common typos in official SAETA labels
    s = re.sub(r"\bCatolica\b", "Católica", s, flags=re.I)
    s = re.sub(r"\bB[º°]\s*", "B° ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def title_case_es(raw: str) -> str:
    if not raw:
        return ""
    small = {"de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "al", "por", "con", "sin", "entre"}
    keep_upper = {
        "av.", "av", "rn", "rp", "b°", "bº", "unsa", "ucasal", "ccm", "s/n", "s/n°",
        "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "ipv", "cip", "coposal",
        "jmr", "no", "so", "ne", "se", "n°", "mza", "pje.", "pje", "esq.", "esq", "gral.",
        "cnel.", "dr.", "dra.", "ing.", "prof.", "pres.", "pte.", "pbro.", "gdor.",
    }
    words = raw.strip().split()
    out = []
    for idx, w in enumerate(words):
        prefix = ""
        suffix = ""
        core = w
        while core and core[0] in "([\"'¿¡":
            prefix += core[0]
            core = core[1:]
        while core and core[-1] in ")]\"'.,;:":
            suffix = core[-1] + suffix
            core = core[:-1]
        if not core:
            out.append(w)
            continue
        lw = core.lower()
        lw_with_dot = (core + ("." if suffix.startswith(".") else "")).lower()
        if lw_with_dot in ("av.", "av"):
            new_core = "Av."
            if suffix.startswith("."):
                suffix = suffix[1:]
        elif lw_with_dot in ("pje.", "pje"):
            new_core = "Pje."
            if suffix.startswith("."):
                suffix = suffix[1:]
        elif lw_with_dot in ("esq.", "esq"):
            new_core = "Esq."
            if suffix.startswith("."):
                suffix = suffix[1:]
        elif lw_with_dot in ("gral.", "cnel.", "dr.", "dra.", "ing.", "prof.", "pres.", "pte.", "pbro.", "gdor."):
            new_core = lw_with_dot.capitalize()
            if suffix.startswith("."):
                suffix = suffix[1:]
        elif lw in ("unsa",):
            new_core = "UNSa"
        elif lw in ("rn", "rp", "ucasal", "ccm", "ipv", "cip", "coposal", "jmr", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "noa"):
            new_core = lw.upper()
        elif re.match(r"^(rn|rp)\d+[a-z]?$", lw):
            new_core = lw.upper()
        elif lw in ("s/n", "s/n°"):
            new_core = "S/N°"
        elif lw in ("b°", "bº"):
            new_core = "B°"
        elif lw in ("n°", "nº"):
            new_core = "N°"
        elif idx > 0 and lw in small and not out[-1].endswith((".", "-", "–", ":")):
            new_core = lw
        elif core.isupper() and len(core) > 2:
            new_core = core.capitalize()
        elif core.isupper() and len(core) == 2 and lw in ("la", "el", "de", "en", "al", "lo"):
            new_core = lw if idx > 0 else lw.capitalize()
        elif len(core) == 1 and core.lower() == "y" and idx > 0:
            new_core = "y"
        else:
            new_core = core
        out.append(f"{prefix}{new_core}{suffix}")
    res = " ".join(out)
    res = re.sub(r"\bSan\b", "San", res, flags=re.I)
    res = re.sub(r"\bSanta\b", "Santa", res, flags=re.I)
    res = re.sub(r"\bB[º°]\s*", "B° ", res)
    res = re.sub(r"\bDir\s*:\s*", "", res, flags=re.I)
    res = re.sub(r"\bR\.\s*L\.\b", "Rosario de Lerma", res)
    res = re.sub(r"\s+", " ", res).strip()
    return res


def normalize_es_text(text: str, use_title_case: bool = False) -> str:
    s = fix_mojibake(text)
    if not s:
        return ""
    if use_title_case:
        s = title_case_es(s)
    s = apply_spanish_accents(s)
    return s


def extract_h3_text(page: str, heading: str) -> str:
    m = re.search(rf"<h3>\s*{heading}\s*</h3>\s*<p[^>]*>(.*?)</p>", page, re.S | re.I)
    if not m:
        return ""
    raw = re.sub(r"<[^>]+>", " ", m.group(1))
    return normalize_es_text(raw, use_title_case=False)


def parse_list_field(text: str) -> list[str]:
    if not text:
        return []
    cleaned = text.rstrip(".-").strip()
    parts = [normalize_es_text(p.strip(), use_title_case=True) for p in re.split(r"[,;]+", cleaned)]
    seen = set()
    out = []
    for p in parts:
        p = p.strip(" .")
        if len(p) < 2:
            continue
        k = p.lower()
        if k in seen:
            continue
        seen.add(k)
        out.append(p)
    return out


def clean_stop_description(name: str, ext: dict[str, str], desc: str) -> str:
    cand = (
        ext.get("desc")
        or ext.get("stop_name")
        or ext.get("DESCRIPCION")
        or ext.get("descripcion")
        or ext.get("calle")
        or ext.get("direccion")
        or ext.get("nombre")
        or ""
    )
    if not cand and desc:
        d = re.sub(r"<br\s*/?>", "\n", desc, flags=re.I)
        d = re.sub(r"<[^>]+>", "", d)
        lines = [ln.strip() for ln in d.splitlines() if ln.strip()]
        filtered = []
        for ln in lines:
            if re.match(
                r"^(empresa|route_id|stop_id|stop_lat|stop_lon|stop_code|shape_id|secuencia|linea|l[ií]nea|descripci[oó]n\s*:?\s*$)",
                ln,
                re.I,
            ):
                continue
            ln = re.sub(r"^(desc|descripci[oó]n|nombre|dir|direccion|dirección)\s*:\s*", "", ln, flags=re.I).strip()
            if ln:
                filtered.append(ln)
        if filtered:
            cand = filtered[0]

    # Check if raw candidate was specifically "Calle Ç?" before mojibake clears it
    raw_cand_check = (cand or name or "").strip()
    if re.match(r"^.*calle\s+[çc]\??$", raw_cand_check, re.I):
        return ""

    cand = normalize_es_text(cand, use_title_case=False)
    # If all-caps stop description (like "AV. BELGRANO Y SARMIENTO"), convert to Title Case
    letters = [ch for ch in cand if ch.isalpha()]
    if letters and sum(1 for ch in letters if ch.isupper()) / len(letters) > 0.78 and len(letters) > 4:
        cand = normalize_es_text(cand, use_title_case=True)

    name_clean = normalize_es_text(name, use_title_case=False)
    name_letters = [ch for ch in name_clean if ch.isalpha()]
    if name_letters and sum(1 for ch in name_letters if ch.isupper()) / len(name_letters) > 0.78 and len(name_letters) > 4:
        name_clean = normalize_es_text(name_clean, use_title_case=True)

    cand = re.sub(r"-\d+$", "", cand).strip()
    cand = re.sub(r"^(linea|l[ií]nea)\s*:\s*", "", cand, flags=re.I).strip()

    if cand and len(cand) >= 3 and not GENERIC_STOP_RE.match(cand):
        return cand
    if name_clean and len(name_clean) >= 3 and not GENERIC_STOP_RE.match(name_clean):
        return name_clean
    # Return empty string if generic so enrich_unnamed_stops.mjs replaces it from real OSM streets
    return ""


def is_valid_coord(lat: float, lng: float) -> bool:
    return math.isfinite(lat) and math.isfinite(lng) and -25.5 <= lat <= -24.3 and -66.0 <= lng <= -65.0


def parse_kml_lines_with_meta(root: ET.Element) -> list[dict]:
    items: list[dict] = []
    folders = root.findall(".//k:Folder", KML_NS)
    containers = [(f.findtext("k:name", "", KML_NS) or "").strip(), f] if False else []
    if folders:
        for f in folders:
            fname = (f.findtext("k:name", "", KML_NS) or "").strip()
            for pm in f.findall("./k:Placemark", KML_NS):
                pname = (pm.findtext("k:name", "", KML_NS) or "").strip()
                for ls in pm.findall(".//k:LineString/k:coordinates", KML_NS):
                    if not ls.text:
                        continue
                    pts: list[tuple[float, float]] = []
                    for tok in ls.text.strip().split():
                        parts = tok.split(",")
                        if len(parts) < 2:
                            continue
                        try:
                            lng = float(parts[0])
                            lat = float(parts[1])
                        except ValueError:
                            continue
                        if is_valid_coord(lat, lng):
                            if not pts or haversine_m(pts[-1][0], pts[-1][1], lat, lng) >= 0.5:
                                pts.append((lat, lng))
                    if len(pts) >= 2:
                        length_m = path_length_m(pts)
                        gap_m = haversine_m(pts[0][0], pts[0][1], pts[-1][0], pts[-1][1])
                        items.append({
                            "folder": fname,
                            "name": pname,
                            "pts": pts,
                            "length_m": length_m,
                            "gap_m": gap_m,
                            "closed": gap_m <= 450.0 and length_m >= 4000.0,
                        })
    # Also capture any LineStrings directly under Document (no Folder wrapper)
    if not items:
        for pm in root.findall(".//k:Placemark", KML_NS):
            pname = (pm.findtext("k:name", "", KML_NS) or "").strip()
            for ls in pm.findall(".//k:LineString/k:coordinates", KML_NS):
                if not ls.text:
                    continue
                pts = []
                for tok in ls.text.strip().split():
                    parts = tok.split(",")
                    if len(parts) < 2:
                        continue
                    try:
                        lng = float(parts[0])
                        lat = float(parts[1])
                    except ValueError:
                        continue
                    if is_valid_coord(lat, lng):
                        if not pts or haversine_m(pts[-1][0], pts[-1][1], lat, lng) >= 0.5:
                            pts.append((lat, lng))
                if len(pts) >= 2:
                    length_m = path_length_m(pts)
                    gap_m = haversine_m(pts[0][0], pts[0][1], pts[-1][0], pts[-1][1])
                    items.append({
                        "folder": "",
                        "name": pname,
                        "pts": pts,
                        "length_m": length_m,
                        "gap_m": gap_m,
                        "closed": gap_m <= 450.0 and length_m >= 4000.0,
                    })
    return items


def stitch_open_segments(
    lines: list[dict],
    max_gap_m: float = 350.0,
    max_overlap: float = 0.55,
    seed_chain: list[tuple[float, float]] | None = None,
) -> list[list[tuple[float, float]]]:
    if not lines and seed_chain is None:
        return []
    if seed_chain is None and len(lines) == 1:
        return [list(lines[0]["pts"])]
    pool = [{"pts": list(ln["pts"]), "name": ln.get("name", ""), "folder": ln.get("folder", "")} for ln in lines]
    chains: list[list[tuple[float, float]]] = []

    first_pass = True
    while pool or (first_pass and seed_chain is not None):
        if first_pass and seed_chain is not None:
            chain = list(seed_chain)
            first_pass = False
        else:
            first_pass = False
            best_i = max(range(len(pool)), key=lambda i: path_length_m(pool[i]["pts"]))
            chain = pool.pop(best_i)["pts"]

        changed = True
        while changed and pool:
            changed = False
            best_match = None  # (dist, idx, mode)
            cs = chain[0]
            ce = chain[-1]
            for i, seg_obj in enumerate(pool):
                seg = seg_obj["pts"]
                ss = seg[0]
                se = seg[-1]
                d_end_start = haversine_m(ce[0], ce[1], ss[0], ss[1])
                d_end_end = haversine_m(ce[0], ce[1], se[0], se[1])
                d_start_end = haversine_m(cs[0], cs[1], se[0], se[1])
                d_start_start = haversine_m(cs[0], cs[1], ss[0], ss[1])
                min_d = min(d_end_start, d_end_end, d_start_end, d_start_start)
                # Allow endpoint-snapped sequential segments (<= 35m) even if ida/vuelta share a highway corridor
                is_snapped = min_d <= 35.0 and bool(re.match(r"^l[ií]nea\s*\d+$", seg_obj["name"].strip(), re.I))
                if not is_snapped and overlap_ratio(seg, chain, 250.0) >= max_overlap:
                    continue
                if d_end_start <= max_gap_m and (best_match is None or d_end_start < best_match[0]):
                    best_match = (d_end_start, i, "append")
                if d_end_end <= max_gap_m and (best_match is None or d_end_end < best_match[0]):
                    best_match = (d_end_end, i, "append_rev")
                if d_start_end <= max_gap_m and (best_match is None or d_start_end < best_match[0]):
                    best_match = (d_start_end, i, "prepend")
                if d_start_start <= max_gap_m and (best_match is None or d_start_start < best_match[0]):
                    best_match = (d_start_start, i, "prepend_rev")
            if best_match is not None:
                _, idx, mode = best_match
                seg = pool.pop(idx)["pts"]
                if mode == "append":
                    chain.extend(seg[1:] if haversine_m(chain[-1][0], chain[-1][1], seg[0][0], seg[0][1]) < 5 else seg)
                elif mode == "append_rev":
                    seg.reverse()
                    chain.extend(seg[1:] if haversine_m(chain[-1][0], chain[-1][1], seg[0][0], seg[0][1]) < 5 else seg)
                elif mode == "prepend":
                    chain = (seg[:-1] if haversine_m(seg[-1][0], seg[-1][1], chain[0][0], chain[0][1]) < 5 else seg) + chain
                elif mode == "prepend_rev":
                    seg.reverse()
                    chain = (seg[:-1] if haversine_m(seg[-1][0], seg[-1][1], chain[0][0], chain[0][1]) < 5 else seg) + chain
                changed = True
        chains.append(chain)
    return chains


def score_closed_loop(item: dict, branch_code: str, branch_name: str) -> tuple:
    label = f"{item['folder']} {item['name']}".lower()
    has_convenio_or_lic = 1 if ("convenio" in label or "licitacion" in label or "licitación" in label or "03022025" in label) else 0
    is_subvariant_penalty = 0
    for kw in ("huaico ii", " hii ", "floresta", "mitre", "samson", "sanidad", "chachapoyas", "solidaridad"):
        if kw in f" {label} ":
            is_subvariant_penalty = -1
            break
    if "nocturno" in label or " noc " in f" {label} " or "2gnoc" in label:
        is_subvariant_penalty = -5
    code_clean = branch_code.lower().split("-")[0]
    exact_base = 1 if (code_clean in label and is_subvariant_penalty == 0) else 0
    len_score = round(item["length_m"] / 100.0)
    return (
        is_subvariant_penalty,
        has_convenio_or_lic,
        exact_base,
        len_score,
        len(item["pts"]),
    )


def select_primary_path(items: list[dict], branch_code: str, branch_name: str) -> tuple[list[tuple[float, float]], str]:
    non_excluded = [
        it for it in items
        if not HARD_EXCLUDE_RE.search(f"{it['folder']} {it['name']}")
    ]
    if not non_excluded:
        non_excluded = items

    primary_candidates = [
        it for it in non_excluded
        if not SECONDARY_LINE_RE.search(f"{it['folder']} {it['name']}")
    ]
    pool = primary_candidates if primary_candidates else non_excluded

    # Treat tightly closed loops (gap <= 120m, L >= 8km) as primary loops;
    # keep multi-part Línea N segments (like 7SA-21 Línea 2 gap=275m) in open stitching.
    closed_loops = [it for it in pool if it["gap_m"] <= 120.0 and it["length_m"] >= 8000.0]
    open_segs = [it for it in pool if not (it["gap_m"] <= 120.0 and it["length_m"] >= 8000.0)]

    if closed_loops:
        best = max(closed_loops, key=lambda it: score_closed_loop(it, branch_code, branch_name))
        chosen_name = best["name"] or best["folder"] or "(closed)"
        # Keep open segments that either do not overlap OR are endpoint-snapped sequential Línea N pieces
        eligible_open = []
        for seg in open_segs:
            if seg["length_m"] < 400.0:
                continue
            is_snapped_linea = (
                bool(re.match(r"^l[ií]nea\s*\d+$", seg["name"].strip(), re.I))
                and seg["folder"] == best["folder"]
                and min(
                    haversine_m(best["pts"][0][0], best["pts"][0][1], seg["pts"][0][0], seg["pts"][0][1]),
                    haversine_m(best["pts"][0][0], best["pts"][0][1], seg["pts"][-1][0], seg["pts"][-1][1]),
                    haversine_m(best["pts"][-1][0], best["pts"][-1][1], seg["pts"][0][0], seg["pts"][0][1]),
                    haversine_m(best["pts"][-1][0], best["pts"][-1][1], seg["pts"][-1][0], seg["pts"][-1][1]),
                ) <= 35.0
            )
            if is_snapped_linea or overlap_ratio(seg["pts"], best["pts"], 250.0) < 0.35:
                eligible_open.append(seg)
        if eligible_open:
            chains = stitch_open_segments(
                eligible_open,
                max_gap_m=350.0,
                max_overlap=0.35,
                seed_chain=best["pts"],
            )
            primary = chains[0]
            if len(primary) > len(best["pts"]):
                chosen_name += f"+{len(eligible_open)}open"
            return primary, chosen_name
        return best["pts"], chosen_name

    # No tightly closed loops: stitch open segments cleanly
    chains = stitch_open_segments(
        pool,
        max_gap_m=350.0,
        max_overlap=0.55,
    )
    primary = max(chains, key=path_length_m)
    return primary, f"stitched({len(chains)}ch/{len(pool)}seg)"


def parse_stop_folders(root: ET.Element) -> tuple[list[tuple[str, list[dict]]], list[dict]]:
    """Return (stop_folders, control_fallback) grouped cleanly by KML Folder."""
    folders = root.findall(".//k:Folder", KML_NS)
    stop_folders: list[tuple[str, list[dict]]] = []
    controls: list[dict] = []

    def _extract_pm_stop(pm: ET.Element) -> tuple[dict | None, bool, dict[str, str]]:
        pt_el = pm.find(".//k:Point/k:coordinates", KML_NS)
        if pt_el is None or not pt_el.text:
            return None, False, {}
        tok = pt_el.text.strip().split()[0].split(",")
        if len(tok) < 2:
            return None, False, {}
        try:
            lng = float(tok[0])
            lat = float(tok[1])
        except ValueError:
            return None, False, {}
        if not is_valid_coord(lat, lng):
            return None, False, {}
        nm = (pm.findtext("k:name", "", KML_NS) or "").strip()
        desc = (pm.findtext("k:description", "", KML_NS) or "").strip()
        ext = {
            d.attrib.get("name", ""): (d.findtext("k:value", "", KML_NS) or "").strip()
            for d in pm.findall(".//k:Data", KML_NS)
        }
        stop_name = clean_stop_description(nm, ext, desc)
        is_ctrl = bool(re.match(r"^control\b", nm, re.I) or re.match(r"^terminal de l[ií]nea$", nm, re.I))
        rec = {
            "name": stop_name,
            "lat": lat,
            "lng": lng,
            "raw_name": nm,
            "raw_desc": desc,
            "ext": ext,
        }
        return rec, is_ctrl, ext

    if folders:
        for f in folders:
            fname = (f.findtext("k:name", "", KML_NS) or "").strip()
            is_ctrl_folder = bool(CONTROL_FOLDER_RE.search(fname))
            items: list[dict] = []
            for pm in f.findall("./k:Placemark", KML_NS):
                rec, is_ctrl, _ = _extract_pm_stop(pm)
                if rec is None:
                    continue
                if is_ctrl_folder or is_ctrl:
                    controls.append(rec)
                else:
                    items.append(rec)
            if items:
                stop_folders.append((fname, items))
    else:
        items = []
        for pm in root.findall(".//k:Placemark", KML_NS):
            rec, is_ctrl, _ = _extract_pm_stop(pm)
            if rec is None:
                continue
            if is_ctrl:
                controls.append(rec)
            else:
                items.append(rec)
        if items:
            stop_folders.append(("(root)", items))

    return stop_folders, controls


def filter_multi_route_stop_folder(stops: list[dict], branch_code: str, branch_name: str) -> tuple[list[dict], bool]:
    """If a stop folder dumps an entire company's stops (e.g. 6RL stops_04112026), filter cleanly to this exact route."""
    if len(stops) <= 260:
        return stops, False
    # Exact tag match for Rosario de Lerma ('2RL') and other known multi-route dumps
    exact_targets = set()
    if branch_code == "6RL":
        exact_targets.add("2rl")
    else:
        exact_targets.add(branch_code.lower().replace("-", ""))

    matched = []
    for s in stops:
        lv = (s["ext"].get("linea") or "").strip().lower()
        if not lv and s["raw_desc"]:
            m = re.search(r"linea\s*:\s*([^<\r\n]+)", s["raw_desc"], re.I)
            if m:
                lv = m.group(1).strip().lower()
        if lv in exact_targets:
            matched.append(s)
    if len(matched) >= 25:
        return matched, True
    return stops, False


def select_best_stop_folder(
    stop_folders: list[tuple[str, list[dict]]],
    controls: list[dict],
    path: list[tuple[float, float]],
    branch_code: str,
    branch_name: str,
) -> tuple[list[dict], str, bool]:
    """Pick the single cleanest primary stop folder (no stacking duplicates)."""
    if not stop_folders:
        return controls, "(controls)", False

    best_score = None
    best_stops: list[dict] = []
    best_folder = ""
    best_was_huge = False

    eval_path = path if len(path) <= 800 else douglas_peucker(path, eps=0.00008)
    if len(eval_path) < 2:
        eval_path = path

    for fname, raw_items in stop_folders:
        items, did_filter = filter_multi_route_stop_folder(raw_items, branch_code, branch_name)
        is_huge = len(raw_items) > 300 and not did_filter
        named = sum(1 for s in items if s["name"] and not GENERIC_STOP_RE.match(s["name"]))
        named_ratio = named / len(items) if items else 0.0
        on_150 = 0
        for s in items:
            d, _ = min_segment_dist_to_path(s["lat"], s["lng"], eval_path)
            if d <= 150.0:
                on_150 += 1
        on_ratio = on_150 / len(items) if items else 0.0
        size_penalty = 0.0
        if len(items) < 12:
            # Tiny helper folders (like 3-stop landmarks in 6RL) must NEVER beat real stop sets
            size_penalty = -3.0
        elif len(items) > 300:
            size_penalty = -1.2
        elif len(items) > 190:
            size_penalty = -0.35
        coverage_bonus = min(1.0, on_150 / 40.0)
        score = (on_ratio * 2.2) + (named_ratio * 1.4) + coverage_bonus + size_penalty
        if best_score is None or score > best_score:
            best_score = score
            best_stops = items
            best_folder = fname + (f" [filtered:{len(items)}]" if did_filter else "")
            best_was_huge = is_huge

    return best_stops, best_folder, best_was_huge


def project_stops_monotonic(
    raw_stops: list[dict],
    path: list[tuple[float, float]],
) -> list[dict]:
    if not raw_stops or len(path) < 2:
        return []

    generic_count = sum(1 for s in raw_stops if not s["name"] or GENERIC_STOP_RE.match(s["name"]))
    mostly_generic = generic_count > len(raw_stops) * 0.45

    mono_stops = []
    cursor = 0
    jumps = 0
    for s in raw_stops:
        cands = find_segment_candidate_indices(s["lat"], s["lng"], path, 150.0)
        forward = [(idx, d) for idx, d in cands if idx >= cursor]
        if forward:
            close_fwd = [(idx, d) for idx, d in forward if d <= 85.0]
            chosen_idx, chosen_d = close_fwd[0] if close_fwd else min(forward, key=lambda x: x[1])
            if chosen_idx - cursor > max(60, len(path) // 3):
                best_any = min(cands, key=lambda x: x[1])
                if best_any[0] < cursor:
                    jumps += 1
                    chosen_idx, chosen_d = best_any
        else:
            jumps += 1
            chosen_idx, chosen_d = min(cands, key=lambda x: x[1])
        cursor = chosen_idx
        mono_stops.append({**s, "pathIdx": chosen_idx, "projDist": chosen_d})

    if mostly_generic or jumps > max(4, len(raw_stops) * 0.25):
        sorted_stops = []
        for s in raw_stops:
            d, idx = min_segment_dist_to_path(s["lat"], s["lng"], path)
            sorted_stops.append({**s, "pathIdx": idx, "projDist": d})
        sorted_stops.sort(key=lambda s: (s["pathIdx"], s["projDist"]))
        chosen = sorted_stops
    else:
        chosen = sorted(mono_stops, key=lambda s: s["pathIdx"])

    # Deduplicate stops < 35m apart in the same section of the loop (abs(pathIdx delta) <= 12)
    deduped: list[dict] = []
    for s in chosen:
        dup_idx = -1
        for k in range(len(deduped) - 1, max(-1, len(deduped) - 10), -1):
            prev = deduped[k]
            if abs(int(s["pathIdx"]) - int(prev["pathIdx"])) <= 12:
                if haversine_m(prev["lat"], prev["lng"], s["lat"], s["lng"]) < 35.0:
                    dup_idx = k
                    break
        if dup_idx >= 0:
            prev = deduped[dup_idx]
            prev_generic = (not prev["name"]) or bool(GENERIC_STOP_RE.match(prev["name"]))
            cur_generic = (not s["name"]) or bool(GENERIC_STOP_RE.match(s["name"]))
            if (prev_generic and not cur_generic) or (
                prev_generic == cur_generic and len(s["name"]) > len(prev["name"])
            ):
                deduped[dup_idx] = s
            continue
        deduped.append(s)

    deduped.sort(key=lambda s: (int(s["pathIdx"]), s["projDist"]))
    return deduped


def make_code_and_name(slug: str, cat: str, sec: str, sub: str, corridor_name: str) -> tuple[str, str, str]:
    sec = re.sub(r"\s+", " ", sec).strip()
    sub = re.sub(r"\s+", " ", sub).strip()

    if cat == "urbano":
        num = slug.replace("u", "")
        if not sec and "rondin" in sub.lower():
            code = f"{num}R"
            name = normalize_es_text(f"{num}R {sub}", use_title_case=True)
        elif sec:
            code = f"{num}{sec}"
            if sub:
                nice_sub = normalize_es_text(sub, use_title_case=True)
                nice_sub = re.sub(r"R\.?\s*romero", "Roberto Romero", nice_sub, flags=re.I)
                nice_sub = re.sub(r"Huaico-mirasoles", "Huaico - Mirasoles", nice_sub, flags=re.I)
                nice_sub = re.sub(r"^Circulo$", "Círculo", nice_sub, flags=re.I)
                if num == "5" and sec == "D":
                    code = "5D/6D"
                    name = "5D / 6D Huaico - Mirasoles"
                elif code == "4A" and "romero" in nice_sub.lower():
                    code = "4A-R"
                    name = "4A Roberto Romero"
                elif code == "4A" and "sauce" in nice_sub.lower():
                    code = "4A-S"
                    name = "4A Sauce"
                elif code == "7E" and "pinares" in nice_sub.lower():
                    code = "7E-P"
                    name = "7E Pinares"
                elif code == "7E" and ("circulo" in nice_sub.lower() or "círculo" in nice_sub.lower()):
                    code = "7E-C"
                    name = "7E Círculo"
                elif code == "7E" and "articulado" in nice_sub.lower():
                    code = "7E-A"
                    name = "7E Articulado"
                else:
                    name = f"{code} {nice_sub}"
            else:
                name = code
        else:
            code = f"{num}"
            name = normalize_es_text(sub, use_title_case=True) or corridor_name
        slug_id = re.sub(r"[^a-z0-9]+", "-", f"{slug}-{code}-{sub}".lower()).strip("-")
        return slug_id, code, name

    if cat == "troncal":
        if slug == "enlace":
            return "troncal-enlace-papa-francisco", "ENL", "Enlace Hospital Papa Francisco"
        if not sec and "circunval" in sub.lower():
            code, name = "TCO", "TCO Troncal Circunvalación Oeste"
        elif sec == "SE":
            code, name = "SE", "SE Troncal Sudeste"
        elif sec == "TNO":
            code, name = "TNO", "TNO Troncal Norte - Oeste"
        elif sec == "TNS":
            code, name = "TNS", "TNS Troncal Norte - Sur"
        elif sec == "TR":
            code, name = "TR", "TR Troncal Transversal"
        else:
            code = sec or "TRK"
            name = f"{code} {normalize_es_text(sub, use_title_case=True)}".strip()
        slug_id = re.sub(r"[^a-z0-9]+", "-", f"troncal-{code}".lower()).strip("-")
        return slug_id, code, name

    # Metropolitano
    nice_sub = normalize_es_text(sub, use_title_case=True) if sub else corridor_name
    nice_sub = re.sub(r"Cerrillos\s*San", "Cerrillos San", nice_sub, flags=re.I)
    nice_sub = re.sub(r"Quijano\s*por", "Quijano por", nice_sub, flags=re.I)
    nice_sub = re.sub(r"Agustín\(", "Agustín (", nice_sub, flags=re.I)

    if slug == "quijano":
        if "colon" in nice_sub.lower() or "colón" in nice_sub.lower():
            code, name = "6Q-C", "Campo Quijano por Colón"
        elif "lerma" in nice_sub.lower():
            code, name = "6QR", "Campo Quijano - Rosario de Lerma"
        else:
            code, name = "6Q", "Campo Quijano"
    elif slug == "cerrillos":
        if "teresita" in nice_sub.lower():
            code, name = "5C-ST", "Cerrillos Santa Teresita"
        elif "isidro" in nice_sub.lower():
            code, name = "5C-SI", "Cerrillos San Isidro"
        else:
            code, name = "5C-CA", "Cerrillos Congreso Álamos"
    elif slug == "merced":
        code, name = "5LM", "La Merced"
    elif slug == "chicoana":
        code, name = "5CH", "Chicoana"
    elif slug == "encon":
        code, name = "7EE", "El Encón"
    elif slug == "caldera":
        code, name = "6LC", "La Caldera"
    elif slug == "cienaga":
        code, name = "4LC", "La Ciénaga"
    elif slug == "silleta":
        code, name = "6LS", "La Silleta"
    elif slug == "rosario":
        if "carril" in nice_sub.lower():
            code, name = "6RC", "Enlace Rosario - El Carril"
        else:
            code, name = "6RL", "Rosario de Lerma"
    elif slug == "agustin":
        if "1 " in nice_sub and "21" in nice_sub:
            code, name = "1SA", "1 San Agustín (RP 21)"
        elif "68" in nice_sub:
            code, name = "7SA-68", "7 San Agustín (RN 68)"
        elif "26" in nice_sub:
            code, name = "7SA-26", "7 San Agustín (RP 26)"
        else:
            code, name = "7SA-21", "7 San Agustín (RP 21)"
    elif slug == "lorenzo":
        if sec == "4 E":
            code, name = "4E", "4E San Lorenzo Chico"
        elif sec == "4-7":
            code, name = "4-7", "Atocha - San Lorenzo"
        elif sec == "7 G":
            code, name = "7G", "7G San Lorenzo"
        else:
            code, name = "7SL", "7 San Lorenzo"
    elif slug == "isla":
        code, name = "5LI", "La Isla - Cerrillos"
    elif slug == "moldes":
        code, name = "5CM", "Coronel Moldes"
    else:
        code = sec or slug[:4].upper()
        name = nice_sub

    slug_id = re.sub(r"[^a-z0-9]+", "-", f"m-{slug}-{code}".lower()).strip("-")
    return slug_id, code, name


def collect_tabs(corridor: tuple[str, str, str, str]) -> list[dict]:
    corridor_name, cat, slug, corridor_id = corridor
    url = f"{BASE}corredor?q={slug}"
    page = fetch(url)
    ul_m = re.search(r'<ul[^>]*class="nav nav-tabs"[^>]*>(.*?)</ul>', page, re.S | re.I)
    tabs = []
    if ul_m:
        for am in re.finditer(r'<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', ul_m.group(1), re.S | re.I):
            href = html_lib.unescape(am.group(1)).strip()
            strong_m = re.search(r"<strong>(.*?)</strong>", am.group(2), re.S | re.I)
            badge_m = re.search(r'<span[^>]*class="badge[^"]*"[^>]*>(.*?)</span>', am.group(2), re.S | re.I)
            sec = html_lib.unescape(re.sub(r"<[^>]+>", "", strong_m.group(1))).strip() if strong_m else ""
            sub = html_lib.unescape(re.sub(r"<[^>]+>", "", badge_m.group(1))).strip() if badge_m else ""
            tabs.append({
                "corridorName": corridor_name,
                "corridorId": corridor_id,
                "category": cat,
                "slug": slug,
                "sec": sec,
                "sub": sub,
                "url": BASE + href,
            })
    if not tabs:
        tabs.append({
            "corridorName": corridor_name,
            "corridorId": corridor_id,
            "category": cat,
            "slug": slug,
            "sec": "",
            "sub": corridor_name,
            "url": url,
        })
    return tabs


def process_tab(tab: dict) -> dict:
    branch_id, code, name = make_code_and_name(
        tab["slug"], tab["category"], tab["sec"], tab["sub"], tab["corridorName"]
    )
    page = fetch(tab["url"])
    mids = re.findall(r"mid=([A-Za-z0-9._-]+)", page)
    if not mids:
        raise RuntimeError(f"No KML mid found on {tab['url']}")
    mid = mids[0]

    recorrido_lit_raw = extract_h3_text(page, "Recorrido literal")
    recorrido_lit = normalize_es_text(recorrido_lit_raw, use_title_case=True) if recorrido_lit_raw else ""
    barrios = parse_list_field(extract_h3_text(page, "Cobertura de barrios"))
    pois = parse_list_field(extract_h3_text(page, "Cobertura de puntos de inter[eé]s general y tur[ií]stico"))
    terminal_raw = extract_h3_text(page, "Terminal de l[ií]nea")
    terminal = normalize_es_text(terminal_raw, use_title_case=True) if terminal_raw else ""

    kml_text = fetch(f"https://www.google.com/maps/d/kml?mid={mid}&forcekml=1", timeout=30)
    root = ET.fromstring(kml_text)

    line_items = parse_kml_lines_with_meta(root)
    if not line_items:
        raise RuntimeError(f"No LineStrings in KML {mid} ({tab['url']})")

    primary, chosen_line_desc = select_primary_path(line_items, code, name)
    simplified = douglas_peucker(primary, eps=0.000045)
    if len(simplified) < 2:
        simplified = primary
    # Densify long straight segments (<= 150m) so point-to-segment projection & route slicing are meter-accurate
    densified = densify_path(simplified, max_seg_m=150.0)

    loop_gap = haversine_m(densified[0][0], densified[0][1], densified[-1][0], densified[-1][1])
    bidirectional = loop_gap > 600.0

    # Select single cleanest stop folder
    stop_folders, controls = parse_stop_folders(root)
    folder_stops, chosen_stop_folder, was_huge_dump = select_best_stop_folder(
        stop_folders, controls, densified, code, name
    )

    # Filter stops using exact point-to-segment distance
    max_dist_m = 90.0 if was_huge_dump else 180.0
    on_route = []
    for s in folder_stops:
        d, _ = min_segment_dist_to_path(s["lat"], s["lng"], densified)
        if d <= max_dist_m:
            on_route.append(s)

    if len(on_route) < 10 and not was_huge_dump:
        on_route_wide = []
        for s in folder_stops:
            d, _ = min_segment_dist_to_path(s["lat"], s["lng"], densified)
            if d <= 350.0:
                on_route_wide.append(s)
        chosen_raw = on_route_wide if len(on_route_wide) >= len(on_route) else on_route
    else:
        chosen_raw = on_route if len(on_route) >= 10 else folder_stops

    projected_stops = project_stops_monotonic(chosen_raw, densified)
    if len(projected_stops) < 2:
        raise RuntimeError(f"Branch {code} ({name}) has < 2 projected stops")

    headway = HEADWAY_OVERRIDES.get(branch_id, HEADWAY_OVERRIDES.get(tab["corridorId"], HEADWAY_BY_CAT[tab["category"]]))

    # Ensure Rosario de Lerma is listed in barrios for the shared Quijano - R. de Lerma branch
    if mid == "1EY-UB4ESDFJoVvTEidnAaiDQWFw" and not any("rosario" in b.lower() for b in barrios):
        barrios.append("Rosario de Lerma")

    # Compact flat path [lat0, lng0, lat1, lng1, ...]
    flat_path: list[float] = []
    for lat, lng in densified:
        flat_path.append(round(lat, 5))
        flat_path.append(round(lng, 5))

    compact_stops = []
    for idx, s in enumerate(projected_stops):
        compact_stops.append([
            f"{branch_id}-s{idx + 1}",
            s["name"],  # empty string means generic/missing -> enrich_unnamed_stops.mjs resolves from OSM
            round(s["lat"], 5),
            round(s["lng"], 5),
            int(s["pathIdx"]),
        ])

    return {
        "mid": mid,
        "id": branch_id,
        "code": code,
        "name": name,
        "category": tab["category"],
        "corridorId": tab["corridorId"],
        "corridorName": tab["corridorName"],
        "headwayMin": headway,
        "barrios": barrios,
        "pois": pois[:20],
        "terminal": terminal,
        "recorridoLiteral": recorrido_lit or name,
        "officialUrl": tab["url"],
        "bidirectional": bidirectional,
        "stops": compact_stops,
        "path": flat_path,
        "_meta": {
            "lineDesc": chosen_line_desc,
            "rawLines": len(line_items),
            "stopFolder": chosen_stop_folder,
            "rawStops": len(folder_stops),
            "keptStops": len(compact_stops),
            "lenKm": round(path_length_m(densified) / 1000.0, 1),
            "verts": len(densified),
            "loopGapM": round(loop_gap),
        },
    }


def main() -> int:
    print("Discovering official tabs across 23 SAETA corridors...")
    all_tabs: list[dict] = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        for res in ex.map(collect_tabs, CORRIDORS):
            all_tabs.extend(res)
    print(f"Found {len(all_tabs)} official tabs.")

    seen_mids: set[str] = set()
    results: list[dict | None] = [None] * len(all_tabs)
    errors: list[str] = []

    with ThreadPoolExecutor(max_workers=8) as ex:
        future_map = {ex.submit(process_tab, tab): idx for idx, tab in enumerate(all_tabs)}
        for fut in as_completed(future_map):
            idx = future_map[fut]
            tab = all_tabs[idx]
            try:
                results[idx] = fut.result()
            except Exception as exc:
                errors.append(f"{tab['slug']}/{tab['sec']}/{tab['sub']}: {exc}")

    if errors:
        print(f"ERRORS ({len(errors)}):", file=sys.stderr)
        for e in errors:
            print(" ", e, file=sys.stderr)
        return 1

    branches = []
    used_ids: set[str] = set()
    cat_counts = {"urbano": 0, "troncal": 0, "metropolitano": 0}
    total_stops = 0
    total_verts = 0

    for item in results:
        assert item is not None
        mid = item.pop("mid")
        meta = item.pop("_meta")
        if mid in seen_mids:
            print(f"  Skipped exact duplicate KML {mid}: {item['id']} ({item['name']})")
            continue
        seen_mids.add(mid)
        if item["id"] in used_ids:
            item["id"] = f"{item['id']}-{len(used_ids)}"
        used_ids.add(item["id"])
        branches.append(item)
        cat_counts[item["category"]] += 1
        total_stops += len(item["stops"])
        total_verts += len(item["path"]) // 2
        if meta["rawLines"] > 1 or meta["keptStops"] < 15 or meta["lenKm"] > 40:
            print(
                f"  {item['code']:7s} | {meta['lenKm']:5.1f}km | gap={meta['loopGapM']:5d}m | "
                f"stops={meta['keptStops']:3d}/{meta['rawStops']:3d} [{meta['stopFolder']}] | "
                f"line={meta['lineDesc']}"
            )

    payload = {
        "version": f"saeta-oficial-{dt.date.today().isoformat()}",
        "updatedAt": dt.date.today().isoformat(),
        "sourceNote": (
            "Red oficial de SAETA Salta (saetasalta.com.ar): 23 corredores en "
            "Urbano, Metropolitano y Troncales, con recorridos calle por calle y paradas oficiales."
        ),
        "branches": branches,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    size_kb = OUT_JSON.stat().st_size / 1024

    print(
        f"\nSUCCESS: {len(branches)} unique official branches -> {OUT_JSON} ({size_kb:.1f} KB)\n"
        f"  Categories: {cat_counts}\n"
        f"  Total official stops: {total_stops}\n"
        f"  Total path vertices: {total_verts}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
