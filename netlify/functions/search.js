const { searchLeads } = require("../../server");

function json(statusCode, data) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
    body: JSON.stringify(data),
  };
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Método não permitido." });
  }

  try {
    const payload = JSON.parse(event.body || "{}");
    const result = await searchLeads(payload);
    return json(200, result);
  } catch (error) {
    return json(error.statusCode || 500, { error: error.message || "Erro interno." });
  }
};
