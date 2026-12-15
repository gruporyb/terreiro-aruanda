import { createGoogleVerifier } from "./auth/googleVerifier.js";
import { createGameHttpServer } from "./createServer.js";
import { openFileUserStore } from "./store/userStore.js";

const env = process.env;
const port = Number(env.PORT) || 8085;
const host = env.HOST || undefined;
const allowedOrigins = (env.ALLOWED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const dataFile = env.DATA_FILE || "./data/jogadores.json";
const devLogin = ["1", "true"].includes(env.ALLOW_DEV_LOGIN ?? "");

if (devLogin && env.NODE_ENV === "production") {
  throw new Error("ALLOW_DEV_LOGIN não pode ser usado com NODE_ENV=production.");
}

const verifyToken = env.GOOGLE_CLIENT_ID ? createGoogleVerifier({ clientId: env.GOOGLE_CLIENT_ID }) : null;
const { store, close: closeStore } = await openFileUserStore(dataFile);

const server = createGameHttpServer({ allowedOrigins, store, verifyToken, devLogin });
const actualPort = await server.listen(port, host);

console.log(`Terreiro de Aruanda (online) em ws://localhost:${actualPort}/ws`);
console.log(`Ranking salvo em ${dataFile} (${store.size} jogador(es)).`);
if (!verifyToken) console.warn("Aviso: GOOGLE_CLIENT_ID não definido; o login do Google está desativado.");
if (devLogin) console.warn("ATENÇÃO: login de teste ativado (ALLOW_DEV_LOGIN). Use só em desenvolvimento.");
if (allowedOrigins.length === 0) console.warn("Aviso: ALLOWED_ORIGINS vazio, aceitando conexões de qualquer origem.");

const shutdown = async () => {
  await server.close();
  await closeStore(); // grava o ranking pendente
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
