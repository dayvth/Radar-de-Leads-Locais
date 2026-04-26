const { suggestPlaces } = require("../../server");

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

  try {
    const query = event.queryStringParameters?.q || "";
    const suggestions = await suggestPlaces(query);
    return json(200, { suggestions });
  } catch (error) {
    return json(500, { error: error.message || "Erro interno." });
  }
};
