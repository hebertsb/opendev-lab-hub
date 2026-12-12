/**
 * Endpoint MCP remoto (JSON-RPC 2.0 sobre HTTPS) para despliegue en Vercel (/api/mcp).
 * Configura estas Variables de Entorno en Vercel:
 *   - GITHUB_TOKEN      (Fine-Grained PAT con Contents: Read & Write sobre opendev-lab-hub)
 *   - GITHUB_OWNER      (ej. hebertsb)
 *   - GITHUB_REPO       (ej. opendev-lab-hub)
 *   - GITHUB_BRANCH     (ej. main)
 *   - MCP_BEARER_TOKEN  (token secreto propio para proteger este endpoint)
 */
import { MCP_TOOLS_DEFINITION, runHubTool } from "../mcp/hub_engine.mjs";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Usa POST con JSON-RPC 2.0" });

  const expectedBearer = (process.env.MCP_BEARER_TOKEN || "").trim();
  if (expectedBearer) {
    const auth = String(req.headers.authorization || "");
    if (auth !== `Bearer ${expectedBearer}`) {
      return res.status(401).json({ error: "Token Bearer inválido o ausente" });
    }
  }

  const msg = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
  const { id, method, params } = msg;

  if (method === "initialize") {
    return res.status(200).json({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "opendev-hub-remote", version: "1.0.0" },
      },
    });
  }

  if (method === "tools/list") {
    return res.status(200).json({
      jsonrpc: "2.0",
      id,
      result: { tools: MCP_TOOLS_DEFINITION },
    });
  }

  if (method === "tools/call") {
    const token = process.env.GITHUB_TOKEN;
    const owner = process.env.GITHUB_OWNER || "hebertsb";
    const repo = process.env.GITHUB_REPO || "opendev-lab-hub";
    const branch = process.env.GITHUB_BRANCH || "main";
    if (!token) {
      return res.status(200).json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: "Falta configurar GITHUB_TOKEN en las variables de entorno de Vercel." }],
          isError: true,
        },
      });
    }

    try {
      const result = await runHubTool(params?.name, params?.arguments || {}, {
        mode: "remote",
        remote: { owner, repo, branch, token },
      });
      return res.status(200).json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          isError: result?.ok === false,
        },
      });
    } catch (err) {
      return res.status(200).json({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: `Error en MCP remoto: ${err.message}` }],
          isError: true,
        },
      });
    }
  }

  return res.status(200).json({
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Método no soportado: ${method}` },
  });
}
