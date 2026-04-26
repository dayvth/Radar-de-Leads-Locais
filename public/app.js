let leads = [];
let visibleLeads = [];
let placeSuggestTimer = null;
let lastPlaceQuery = "";

const $ = (selector) => document.querySelector(selector);
const results = $("#results");
const notice = $("#notice");
const template = $("#leadTemplate");

function setNotice(message, tone = "info") {
  notice.textContent = message;
  notice.style.display = message ? "block" : "none";
  notice.style.background = tone === "error" ? "rgba(255, 111, 88, 0.12)" : "rgba(201, 255, 33, 0.08)";
  notice.style.color = tone === "error" ? "#ff8a76" : "#f7f4ed";
  notice.style.borderColor = tone === "error" ? "rgba(255, 111, 88, 0.45)" : "rgba(201, 255, 33, 0.34)";
}

function escapeCsv(value) {
  const text = String(value ?? "").replace(/\r?\n/g, " ");
  return `"${text.replace(/"/g, '""')}"`;
}

function exportCsv() {
  if (!visibleLeads.length) {
    setNotice("Não há leads visíveis para exportar.", "error");
    return;
  }

  const headers = [
    "Nome",
    "Nicho",
    "Prioridade",
    "Pontuação",
    "Endereço",
    "Telefone",
    "WhatsApp",
    "Instagram",
    "Site",
    "Status do site",
    "Sinais de funcionamento",
    "Confianca funcionamento",
    "Resumo",
    "Mensagem",
    "Maps",
  ];
  const rows = visibleLeads.map((lead) => [
    lead.name,
    lead.niche,
    lead.priority,
    lead.score,
    lead.address,
    lead.phone,
    lead.whatsapp,
    lead.instagram || lead.instagramSearchUrl,
    lead.website,
    lead.websiteStatus ? `${lead.websiteStatus.ok ? "OK" : "Erro"} ${lead.websiteStatus.status || ""}` : "Sem site",
    lead.active ? lead.active.reasons.join("; ") : "",
    lead.active ? lead.active.confidence : "",
    lead.summary,
    lead.message,
    lead.mapUrl,
  ]);

  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n");
  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `leads-locais-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function chip(text, kind = "") {
  const item = document.createElement("span");
  item.className = `chip ${kind}`.trim();
  item.textContent = text;
  return item;
}

function renderStats(items) {
  const statCards = [...$("#stats").querySelectorAll("article strong")];
  statCards[0].textContent = items.length;
  statCards[1].textContent = items.filter((lead) => !lead.hasWebsite).length;
  statCards[2].textContent = items.filter((lead) => lead.priority === "Alta").length;
  statCards[3].textContent = items.filter((lead) => lead.phone || lead.whatsapp).length;
}

function renderLead(lead) {
  const node = template.content.firstElementChild.cloneNode(true);
  node.querySelector(".category").textContent = lead.niche;
  node.querySelector("h2").textContent = lead.name;
  node.querySelector(".address").textContent = lead.address || "Endereço não informado";
  node.querySelector(".score strong").textContent = lead.score;
  node.querySelector(".score span").textContent = lead.priority;
  node.querySelector(".summary").textContent = lead.summary;

  const chips = node.querySelector(".chips");
  if (!lead.hasWebsite) chips.append(chip("Sem site", "danger"));
  if (lead.websiteStatus && !lead.websiteStatus.ok) chips.append(chip("Site com erro", "danger"));
  if (lead.websiteStatus && lead.websiteStatus.weakSignals >= 2) chips.append(chip("Site fraco", "warn"));
  if (lead.phone) chips.append(chip("Contato direto"));
  if (lead.active?.likelyOpen) chips.append(chip(`Funcionando: ${lead.active.confidence}`));
  if (lead.active?.reasons?.length) {
    lead.active.reasons.slice(0, 2).forEach((reason) => chips.append(chip(reason)));
  }
  lead.reasons.slice(0, 4).forEach((reason) => chips.append(chip(reason)));

  const siteText = lead.website
    ? `${lead.website}${lead.websiteStatus ? ` (${lead.websiteStatus.ok ? "ativo" : "erro"})` : ""}`
    : "Não encontrado";
  node.querySelector(".site").textContent = siteText;
  node.querySelector(".phone").textContent = lead.phone || "Não encontrado";
  node.querySelector(".hours").textContent = lead.openingHours || "Não informado";

  const whatsapp = node.querySelector(".whatsapp");
  whatsapp.href = lead.whatsapp
    ? `${lead.whatsapp}?text=${encodeURIComponent(lead.message)}`
    : lead.whatsappSearchUrl;
  whatsapp.textContent = lead.whatsapp ? "WhatsApp" : "Buscar WhatsApp";
  whatsapp.title = whatsapp.href;

  const instagram = node.querySelector(".instagram");
  instagram.href = lead.instagram || lead.instagramSearchUrl;
  instagram.textContent = lead.instagram ? "Instagram" : "Buscar Instagram";
  instagram.title = instagram.href;

  node.querySelector(".maps").href = lead.mapUrl;
  node.querySelector(".google").href = lead.googleSearchUrl;
  node.querySelector(".maps").title = lead.mapUrl;
  node.querySelector(".google").title = lead.googleSearchUrl;
  node.querySelector(".message").textContent = lead.message;
  node.querySelector(".copy").addEventListener("click", async () => {
    await navigator.clipboard.writeText(lead.message);
    setNotice(`Mensagem de ${lead.name} copiada.`);
  });

  return node;
}

results.addEventListener("click", (event) => {
  const link = event.target.closest(".actions a");
  if (!link) return;
  const href = link.getAttribute("href");
  if (!href || href === "#") {
    event.preventDefault();
    setNotice("Esse lead ainda nao tem link disponivel para este botao.", "error");
    return;
  }
  event.preventDefault();
  window.location.assign(href);
});

function applyFilters() {
  const active = $("#filterActive").checked;
  const noSite = $("#filterNoSite").checked;
  const phone = $("#filterPhone").checked;
  const high = $("#filterHigh").checked;
  const text = $("#textFilter").value.trim().toLowerCase();

  visibleLeads = leads.filter((lead) => {
    if (active && !lead.active?.likelyOpen) return false;
    if (noSite && lead.hasWebsite) return false;
    if (phone && !(lead.phone || lead.whatsapp)) return false;
    if (high && lead.priority !== "Alta") return false;
    if (text) {
      const haystack = `${lead.name} ${lead.niche} ${lead.address} ${lead.summary}`.toLowerCase();
      if (!haystack.includes(text)) return false;
    }
    return true;
  });

  results.innerHTML = "";
  visibleLeads.forEach((lead) => results.append(renderLead(lead)));
  renderStats(visibleLeads);
  if (leads.length && !visibleLeads.length) {
    setNotice("Nenhum lead passou pelos filtros atuais.", "error");
  } else if (leads.length) {
    setNotice(`Mostrando ${visibleLeads.length} de ${leads.length} leads encontrados.`);
  }
}

async function loadPlaceSuggestions() {
  const input = $("#place");
  const list = $("#placeSuggestions");
  const query = input.value.trim();

  if (query.length < 2 || query === lastPlaceQuery) return;
  lastPlaceQuery = query;

  try {
    const response = await fetch(`/api/places?q=${encodeURIComponent(query)}`);
    const data = await response.json();
    list.innerHTML = "";
    (data.suggestions || []).forEach((place) => {
      const option = document.createElement("option");
      option.value = place.value;
      option.label = place.fullName;
      list.append(option);
    });
  } catch (error) {
    list.innerHTML = "";
  }
}

async function searchLeads() {
  const button = $("#searchBtn");
  const postcode = $("#postcode").value.trim();
  const place = $("#place").value.trim();
  const payload = {
    niche: $("#niche").value,
    place: postcode ? `${postcode}, United Kingdom` : place || "London",
    radiusKm: Number($("#radius").value || 0),
    limit: Number($("#limit").value || 30),
    activeOnly: $("#filterActive").checked,
  };

  button.disabled = true;
  button.textContent = "Buscando...";
  results.innerHTML = "";
  leads = [];
  visibleLeads = [];
  renderStats([]);
  setNotice("Buscando negócios, checando sites e organizando oportunidades em português...");

  try {
    const response = await fetch("/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Erro na busca.");
    leads = data.leads || [];
    const filteredOut = data.totalBeforeActiveFilter && data.totalBeforeActiveFilter !== data.count
      ? ` ${data.totalBeforeActiveFilter - data.count} foram removidos por falta de sinais de funcionamento.`
      : "";
    setNotice(`${data.count} leads funcionando encontrados. Busca usada: ${data.searchedInEnglish}.${filteredOut}`);
    applyFilters();
  } catch (error) {
    setNotice(error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = "Buscar leads";
  }
}

$("#searchBtn").addEventListener("click", searchLeads);
$("#exportBtn").addEventListener("click", exportCsv);
$("#place").addEventListener("input", () => {
  clearTimeout(placeSuggestTimer);
  placeSuggestTimer = setTimeout(loadPlaceSuggestions, 280);
});
["filterActive", "filterNoSite", "filterPhone", "filterHigh", "textFilter"].forEach((id) => {
  $("#" + id).addEventListener("input", applyFilters);
});
