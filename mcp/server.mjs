#!/usr/bin/env node
/**
 * Servidor MCP stdio oficial para OpenDev.lab Hub.
 * Permite a Antigravity, Claude Code o cualquier agente MCP leer, agregar, editar,
 * cambiar temas y publicar proyectos en tu web OpenDev.lab sin intervención manual.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";
import { MCP_TOOLS_DEFINITION, runHubTool } from "./hub_engine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HUB_DIR = process.env.OPENDEV_HUB_DIR || path.resolve(__dirname, "..");

function sendJson(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

async function handleRequest(msg) {
  if (!msg || typeof msg !== "object") return;
  const { id, method, params } = msg;

  // Notificaciones sin id no llevan respuesta
  if (method === "notifications/initialized" || method === "notifications/cancelled") {
    return;
  }

  if (method === "initialize") {
    sendJson({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "opendev-hub", version: "1.0.0" },
      },
    });
    return;
  }

  if (method === "ping") {
    sendJson({ jsonrpc: "2.0", id, result: {} });
    return;
  }

  if (method === "tools/list") {
    sendJson({
      jsonrpc: "2.0",
      id,
      result: { tools: MCP_TOOLS_DEFINITION },
    });
    return;
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    const toolArgs = params?.arguments || {};
    try {
      const result = await runHubTool(toolName, toolArgs, { mode: "local", hubDir: HUB_DIR });
      sendJson({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          isError: result?.ok === false,
        },
      });
    } catch (err) {
      sendJson({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: `Error ejecutando ${toolName}: ${err.message}` }],
          isError: true,
        },
      });
    }
    return;
  }

  if (id !== undefined) {
    sendJson({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Método no soportado: ${method}` },
    });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed);
    handleRequest(parsed);
  } catch (err) {
    process.stderr.write(`[opendev-hub-mcp] JSON inválido: ${err.message}\n`);
  }
});
