const { niches } = require("../../server");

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
  if (event.httpMethod !== "GET") {
    return json(405, { error: "Método não permitido." });
  }

  const data = Object.entries(niches).map(([id, niche]) => ({
    id,
    label: niche.label,
    english: niche.english,
  }));

  return json(200, data);
};
