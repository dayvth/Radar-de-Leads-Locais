const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

const niches = {
  dentists: {
    label: "Dentistas",
    english: "dentists",
    overpass: ['["amenity"="dentist"]'],
    weight: 88,
  },
  clinics: {
    label: "Clínicas",
    english: "clinics",
    overpass: ['["amenity"="clinic"]', '["amenity"="doctors"]'],
    weight: 84,
  },
  restaurants: {
    label: "Restaurantes",
    english: "restaurants",
    overpass: ['["amenity"="restaurant"]', '["amenity"="cafe"]', '["amenity"="fast_food"]'],
    weight: 72,
  },
  salons: {
    label: "Salões",
    english: "beauty salons",
    overpass: ['["shop"="beauty"]', '["shop"="hairdresser"]'],
    weight: 78,
  },
  barbers: {
    label: "Barbearias",
    english: "barbers",
    overpass: ['["shop"="hairdresser"]'],
    weight: 80,
  },
  lawyers: {
    label: "Advogados",
    english: "lawyers",
    overpass: ['["office"="lawyer"]'],
    weight: 90,
  },
  real_estate: {
    label: "Imobiliárias",
    english: "estate agents",
    overpass: ['["office"="estate_agent"]'],
    weight: 86,
  },
  garages: {
    label: "Oficinas",
    english: "car repair garages",
    overpass: ['["shop"="car_repair"]'],
    weight: 76,
  },
  pet_shops: {
    label: "Pet shops",
    english: "pet shops",
    overpass: ['["shop"="pet"]', '["amenity"="veterinary"]'],
    weight: 74,
  },
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const rawPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, rawPath));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const type = {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".svg": "image/svg+xml",
    }[ext] || "application/octet-stream";

    res.writeHead(200, { "Content-Type": type });
    res.end(data);
  });
}

function requestText(targetUrl, options = {}) {
  return new Promise((resolve, reject) => {
    const lib = targetUrl.startsWith("https") ? https : http;
    const req = lib.request(targetUrl, {
      method: options.method || "GET",
      headers: {
        "User-Agent": "LocalLeadFinder/0.1 contact-tool",
        "Accept": options.accept || "*/*",
        ...(options.headers || {}),
      },
      timeout: options.timeout || 12000,
    }, (resp) => {
      let data = "";
      resp.setEncoding("utf8");
      resp.on("data", (chunk) => {
        data += chunk;
        if (data.length > (options.maxBytes || 900000)) req.destroy();
      });
      resp.on("end", () => resolve({ status: resp.statusCode, headers: resp.headers, body: data }));
    });

    req.on("timeout", () => req.destroy(new Error("Timeout")));
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function requestJson(targetUrl, options = {}) {
  const response = await requestText(targetUrl, { ...options, accept: "application/json" });
  return JSON.parse(response.body);
}

function cleanPhone(phone) {
  return String(phone || "").replace(/[^\d+]/g, "");
}

function toWhatsapp(phone) {
  const cleaned = cleanPhone(phone);
  if (!cleaned) return "";
  const ukNumber = cleaned.startsWith("+") ? cleaned : cleaned.replace(/^0/, "44");
  return `https://wa.me/${ukNumber.replace(/[^\d]/g, "")}`;
}

function normalizeWebsite(value) {
  if (!value) return "";
  const website = String(value).trim();
  if (!website) return "";
  return /^https?:\/\//i.test(website) ? website : `https://${website}`;
}

function extractSocial(tags) {
  const values = Object.entries(tags || {}).map(([key, value]) => `${key} ${value}`).join(" ");
  const instagram = tags.instagram || tags["contact:instagram"] || "";
  const whatsapp = tags.whatsapp || tags["contact:whatsapp"] || "";
  return { instagram, whatsapp, raw: values };
}

function hasClosedSignal(tags) {
  const values = Object.entries(tags || {})
    .map(([key, value]) => `${key}=${value}`)
    .join(" ")
    .toLowerCase();
  const lifecycleKeys = ["disused:", "abandoned:", "demolished:", "razed:", "removed:", "was:"];
  const lifecycleKeyFound = Object.keys(tags || {}).some((key) =>
    lifecycleKeys.some((prefix) => key.toLowerCase().startsWith(prefix))
  );
  const closedWords = /\b(closed|permanently closed|ceased|defunct|no longer|moved away|shutdown|shut down)\b/i;
  return lifecycleKeyFound
    || tags.disused === "yes"
    || tags.abandoned === "yes"
    || tags.demolished === "yes"
    || tags["opening_hours"] === "closed"
    || closedWords.test(values);
}

function activeStatus(tags, websiteStatus) {
  const reasons = [];
  let score = 0;

  if (hasClosedSignal(tags)) {
    return {
      score: 0,
      likelyOpen: false,
      confidence: "Baixa",
      reasons: ["há sinal público de que o negócio pode estar fechado"],
    };
  }

  if (tags.opening_hours) {
    score += 30;
    reasons.push("tem horário de funcionamento cadastrado");
  }
  if (tags.phone || tags["contact:phone"]) {
    score += 22;
    reasons.push("tem telefone público");
  }
  if (tags.website || tags["contact:website"]) {
    score += 12;
    reasons.push("tem site cadastrado");
  }
  if (websiteStatus?.ok) {
    score += 22;
    reasons.push("site respondeu agora");
  }
  if (tags.email || tags["contact:email"]) {
    score += 8;
    reasons.push("tem email público");
  }
  if (tags["addr:street"] || tags["addr:postcode"] || tags["addr:city"]) {
    score += 10;
    reasons.push("tem endereço cadastrado");
  }
  if (tags["check_date"] || tags["survey:date"] || tags["source:date"]) {
    score += 8;
    reasons.push("perfil tem data de verificação no mapa");
  }

  const capped = Math.min(100, score);
  return {
    score: capped,
    likelyOpen: capped >= 30,
    confidence: capped >= 70 ? "Alta" : capped >= 45 ? "Média" : "Baixa",
    reasons: reasons.length ? reasons : ["não há sinais suficientes de atividade recente"],
  };
}

function leadScore({ tags, websiteStatus, niche }) {
  let score = 35;
  const reasons = [];
  const website = normalizeWebsite(tags.website || tags["contact:website"]);
  const phone = tags.phone || tags["contact:phone"];
  const opening = tags.opening_hours;

  if (!website) {
    score += 32;
    reasons.push("não encontrei site cadastrado");
  } else if (websiteStatus && !websiteStatus.ok) {
    score += 25;
    reasons.push("site parece estar fora do ar ou com erro");
  } else if (websiteStatus && websiteStatus.weakSignals >= 2) {
    score += 14;
    reasons.push("site atual parece simples ou pouco otimizado");
  } else {
    score -= 12;
    reasons.push("já possui site funcional");
  }

  if (phone) {
    score += 9;
    reasons.push("tem telefone para abordagem direta");
  }
  if (opening) {
    score += 5;
    reasons.push("perfil tem horário de funcionamento");
  }
  if (tags.name) score += 4;
  score += Math.round((niches[niche]?.weight || 70) / 10);

  if (tags["addr:street"] || tags["addr:postcode"]) score += 3;
  if (tags.email || tags["contact:email"]) score += 4;
  if (hasClosedSignal(tags)) score -= 60;

  const capped = Math.max(0, Math.min(100, score));
  const priority = capped >= 78 ? "Alta" : capped >= 58 ? "Média" : "Baixa";
  return { score: capped, priority, reasons };
}

function businessSummary(tags, websiteStatus, score) {
  const hasSite = normalizeWebsite(tags.website || tags["contact:website"]);
  const weak = websiteStatus?.weakSignals >= 2;
  if (!hasSite) {
    return "Lead forte: não há site cadastrado, então a proposta pode focar em presença online, Google e captação pelo WhatsApp.";
  }
  if (websiteStatus && !websiteStatus.ok) {
    return "Lead interessante: existe site cadastrado, mas ele parece instável. A abordagem pode ser sobre correção, redesign e conversão.";
  }
  if (weak) {
    return "Lead possível: já tem site, mas há sinais de página simples. Vale abordar com melhoria visual, velocidade e conversão.";
  }
  if (score.priority === "Alta") {
    return "Lead bom: apesar de já ter presença online, o nicho e os dados públicos indicam potencial comercial.";
  }
  return "Lead mais frio: já tem presença online básica. Melhor deixar para uma segunda rodada ou abordagem leve.";
}

function formatAddress(tags) {
  return [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:suburb"] || tags["addr:city"],
    tags["addr:postcode"],
  ].filter(Boolean).join(", ");
}

function buildOverpassQuery(niche, bbox) {
  const parts = niches[niche].overpass.flatMap((filter) => [
    `node${filter}(${bbox});`,
    `way${filter}(${bbox});`,
    `relation${filter}(${bbox});`,
  ]);
  return `[out:json][timeout:25];(${parts.join("")});out center tags 80;`;
}

async function geocode(place) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&q=${encodeURIComponent(place)}`;
  const data = await requestJson(url);
  if (!data.length) throw new Error("Local não encontrado.");
  const item = data[0];
  return {
    name: item.display_name,
    lat: Number(item.lat),
    lon: Number(item.lon),
    bbox: item.boundingbox,
  };
}

async function suggestPlaces(query) {
  const clean = String(query || "").trim();
  if (clean.length < 2) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=8&addressdetails=1&countrycodes=gb&dedupe=1&q=${encodeURIComponent(clean)}`;
  const data = await requestJson(url);
  const seen = new Set();
  return data
    .map((item) => {
      const address = item.address || {};
      const primary = address.suburb
        || address.neighbourhood
        || address.city
        || address.town
        || address.village
        || address.county
        || item.name;
      const area = [primary, address.city || address.town, address.county, address.state]
        .filter(Boolean)
        .filter((value, index, arr) => arr.indexOf(value) === index)
        .join(", ");
      return {
        label: area || item.display_name,
        value: area || item.display_name,
        fullName: item.display_name,
        type: item.type,
      };
    })
    .filter((item) => {
      const key = item.value.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
}

function bboxFromGeocode(geo, radiusKm) {
  if (radiusKm && radiusKm > 0) {
    const latDelta = radiusKm / 111;
    const lonDelta = radiusKm / (111 * Math.cos(geo.lat * Math.PI / 180));
    return [
      geo.lat - latDelta,
      geo.lon - lonDelta,
      geo.lat + latDelta,
      geo.lon + lonDelta,
    ].join(",");
  }
  const [south, north, west, east] = geo.bbox.map(Number);
  return [south, west, north, east].join(",");
}

async function overpassSearch(niche, geo, radiusKm) {
  const bbox = bboxFromGeocode(geo, radiusKm);
  const body = `data=${encodeURIComponent(buildOverpassQuery(niche, bbox))}`;
  const data = await requestJson("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    timeout: 30000,
    maxBytes: 2200000,
  });
  return data.elements || [];
}

async function inspectWebsite(website) {
  const normalized = normalizeWebsite(website);
  if (!normalized) return null;
  try {
    const response = await requestText(normalized, { timeout: 9000, maxBytes: 350000 });
    const html = response.body || "";
    const text = html.toLowerCase();
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const descriptionMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
    const weakSignals = [
      !titleMatch,
      !descriptionMatch,
      html.length < 7000,
      /wixsite|weebly|godaddysites|webnode|business\.site|google\.com\/maps/i.test(normalized + html),
      !/viewport/i.test(html),
    ].filter(Boolean).length;
    return {
      url: normalized,
      ok: response.status >= 200 && response.status < 400,
      status: response.status,
      title: titleMatch ? titleMatch[1].trim().slice(0, 120) : "",
      description: descriptionMatch ? descriptionMatch[1].trim().slice(0, 180) : "",
      weakSignals,
    };
  } catch (error) {
    return {
      url: normalized,
      ok: false,
      status: "erro",
      title: "",
      description: "",
      weakSignals: 4,
      error: error.message,
    };
  }
}

function makeMessage(lead, nicheLabel, place) {
  const business = lead.name || "sua empresa";
  const siteLine = lead.website
    ? "Vi que vocês já têm um site, mas encontrei alguns pontos que talvez estejam limitando contatos pelo Google e WhatsApp."
    : "Vi que vocês aparecem em buscas locais, mas não encontrei um site próprio bem destacado.";
  return `Olá, tudo bem? Meu nome é [SEU NOME], sou webdesigner. Estava pesquisando ${nicheLabel.toLowerCase()} em ${place} e encontrei ${business}. ${siteLine} Posso te mandar uma ideia simples de como melhorar a presença online e gerar mais pedidos de orçamento?`;
}

function osmUrl(element) {
  const type = element.type === "node" ? "node" : element.type;
  return `https://www.openstreetmap.org/${type}/${element.id}`;
}

async function searchLeads(payload = {}) {
  const niche = payload.niche || "barbers";
  const place = payload.place || "London";
  const radiusKm = Number(payload.radiusKm || 0);
  const limit = Math.min(Number(payload.limit || 40), 80);
  const activeOnly = payload.activeOnly !== false;

  if (!niches[niche]) {
    const error = new Error("Nicho inválido.");
    error.statusCode = 400;
    throw error;
  }

  const geo = await geocode(place);
  const elements = await overpassSearch(niche, geo, radiusKm);
  const unique = new Map();
  for (const element of elements) {
    const tags = element.tags || {};
    if (!tags.name) continue;
    if (hasClosedSignal(tags)) continue;
    const key = `${tags.name}|${tags.phone || tags["contact:phone"] || ""}|${tags["addr:postcode"] || ""}`;
    if (!unique.has(key)) unique.set(key, element);
  }

  const limited = Array.from(unique.values()).slice(0, limit);
  const inspected = await Promise.all(limited.map(async (element) => {
    const tags = element.tags || {};
    const website = normalizeWebsite(tags.website || tags["contact:website"]);
    const websiteStatus = await inspectWebsite(website);
    const socials = extractSocial(tags);
    const phone = tags.phone || tags["contact:phone"] || "";
    const active = activeStatus(tags, websiteStatus);
    const score = leadScore({ tags, websiteStatus, niche });
    const lat = element.lat || element.center?.lat;
    const lon = element.lon || element.center?.lon;
    const lead = {
      id: `${element.type}-${element.id}`,
      name: tags.name,
      niche: niches[niche].label,
      address: formatAddress(tags),
      phone,
      email: tags.email || tags["contact:email"] || "",
      website,
      hasWebsite: Boolean(website),
      websiteStatus,
      instagram: socials.instagram,
      whatsapp: socials.whatsapp || toWhatsapp(phone),
      openingHours: tags.opening_hours || "",
      lat,
      lon,
      mapUrl: lat && lon ? `https://www.google.com/maps/search/?api=1&query=${lat},${lon}` : osmUrl(element),
      osmUrl: osmUrl(element),
      googleSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(`${tags.name} ${place} ${niches[niche].english}`)}`,
      instagramSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(`${tags.name} ${place} Instagram`)}`,
      whatsappSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(`${tags.name} ${place} WhatsApp`)}`,
      score: score.score,
      priority: score.priority,
      reasons: score.reasons,
      active,
      summary: "",
      message: "",
    };
    lead.summary = businessSummary(tags, websiteStatus, score);
    lead.message = makeMessage(lead, niches[niche].label, place);
    return lead;
  }));

  const finalLeads = activeOnly ? inspected.filter((lead) => lead.active?.likelyOpen) : inspected;
  finalLeads.sort((a, b) => b.score - a.score);
  return {
    source: "OpenStreetMap/Overpass gratuito",
    searchedInEnglish: `${niches[niche].english} in ${place}`,
    place: geo.name,
    activeOnly,
    count: finalLeads.length,
    totalBeforeActiveFilter: inspected.length,
    leads: finalLeads,
  };
}

async function handleSearch(req, res, body) {
  const payload = JSON.parse(body || "{}");
  const result = await searchLeads(payload);
  sendJson(res, 200, result);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 100000) req.destroy();
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (req.method === "GET" && url.pathname === "/api/niches") {
      sendJson(res, 200, Object.entries(niches).map(([id, n]) => ({ id, label: n.label, english: n.english })));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/places") {
      const suggestions = await suggestPlaces(url.searchParams.get("q") || "");
      sendJson(res, 200, { suggestions });
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/search") {
      const body = await readRequestBody(req);
      await handleSearch(req, res, body);
      return;
    }
    serveStatic(req, res);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "Erro interno." });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Local Lead Finder rodando em http://localhost:${PORT}`);
  });
}

module.exports = {
  niches,
  searchLeads,
  suggestPlaces,
};
