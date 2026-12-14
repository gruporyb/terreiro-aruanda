import { createPublicKey, verify as verifySignature } from "node:crypto";
import { sanitizeName } from "../protocol.js";

/**
 * Verifica o "ID token" (JWT) devolvido pelo Login do Google, sem depender de
 * bibliotecas: confere a assinatura RS256 com as chaves públicas do Google e
 * valida emissor, público (o seu Client ID), validade e identificador.
 *
 * Nunca confie no que o navegador diz sobre quem é o jogador: só o token
 * verificado aqui vale.
 */

export class AuthError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const VALID_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const CLOCK_SKEW_SECONDS = 60;
const DEFAULT_KEY_TTL_MS = 60 * 60 * 1000;
const MIN_REFRESH_INTERVAL_MS = 60_000; // limita atualizações forçadas por chave desconhecida
const FETCH_TIMEOUT_MS = 5000;

async function fetchGoogleKeys() {
  const response = await fetch(JWKS_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const { keys } = await response.json();
  const maxAge = /max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1];
  return { keys, ttlMs: maxAge ? Number(maxAge) * 1000 : DEFAULT_KEY_TTL_MS };
}

function decodeSegment(segment) {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
}

function firstName(payload) {
  const given = typeof payload.given_name === "string" ? payload.given_name : null;
  const full = typeof payload.name === "string" ? payload.name.split(" ")[0] : null;
  return sanitizeName(given ?? full);
}

/**
 * @param {{ clientId: string, fetchKeys?: () => Promise<{ keys: object[], ttlMs: number }>, now?: () => number }} options
 *   `fetchKeys` e `now` existem para os testes.
 * @returns {(credential: string) => Promise<{ id: string, name: string }>}
 */
export function createGoogleVerifier({ clientId, fetchKeys = fetchGoogleKeys, now = () => Date.now() }) {
  if (!clientId) throw new Error("GOOGLE_CLIENT_ID é obrigatório para verificar o login do Google.");

  let keys = new Map();
  let expiresAt = 0;
  let lastRefreshAt = Number.NEGATIVE_INFINITY;
  let refreshing = null;

  function refreshKeys() {
    refreshing ??= (async () => {
      try {
        const { keys: list, ttlMs } = await fetchKeys();
        keys = new Map(
          list
            .filter((jwk) => jwk.kty === "RSA" && jwk.kid)
            .map((jwk) => [jwk.kid, createPublicKey({ key: jwk, format: "jwk" })]),
        );
        expiresAt = now() + ttlMs;
        lastRefreshAt = now();
      } catch {
        throw new AuthError("keys_unavailable", "Não foi possível obter as chaves do Google.");
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function findKey(keyId) {
    if (now() >= expiresAt) await refreshKeys();
    // Chave desconhecida: o Google pode ter trocado as chaves; atualiza (no máximo 1 vez por minuto).
    if (!keys.has(keyId) && now() - lastRefreshAt >= MIN_REFRESH_INTERVAL_MS) await refreshKeys();
    return keys.get(keyId) ?? null;
  }

  return async function verifyGoogleToken(credential) {
    const segments = typeof credential === "string" ? credential.split(".") : [];
    if (segments.length !== 3) throw new AuthError("malformed", "Token malformado.");

    let header;
    let payload;
    try {
      header = decodeSegment(segments[0]);
      payload = decodeSegment(segments[1]);
    } catch {
      throw new AuthError("malformed", "Token malformado.");
    }

    // Só RS256: aceitar o "alg" que o token declara permitiria ataques (ex.: "none" ou HS256).
    if (header.alg !== "RS256") throw new AuthError("bad_algorithm", "Algoritmo não aceito.");
    if (typeof header.kid !== "string") throw new AuthError("malformed", "Token sem identificador de chave.");

    const key = await findKey(header.kid);
    if (!key) throw new AuthError("unknown_key", "Chave de assinatura desconhecida.");

    const isSigned = verifySignature(
      "RSA-SHA256",
      Buffer.from(`${segments[0]}.${segments[1]}`),
      key,
      Buffer.from(segments[2], "base64url"),
    );
    if (!isSigned) throw new AuthError("bad_signature", "Assinatura inválida.");

    const nowSeconds = Math.floor(now() / 1000);
    if (!VALID_ISSUERS.has(payload.iss)) throw new AuthError("bad_issuer", "Emissor inválido.");
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audiences.includes(clientId)) throw new AuthError("bad_audience", "Token emitido para outro aplicativo.");
    if (typeof payload.exp !== "number" || payload.exp + CLOCK_SKEW_SECONDS < nowSeconds) {
      throw new AuthError("expired", "Token expirado.");
    }
    if (typeof payload.iat === "number" && payload.iat - CLOCK_SKEW_SECONDS > nowSeconds) {
      throw new AuthError("not_yet_valid", "Token ainda não é válido.");
    }
    if (typeof payload.sub !== "string" || payload.sub.length === 0) {
      throw new AuthError("malformed", "Token sem identificador de usuário.");
    }

    return { id: `google:${payload.sub}`, name: firstName(payload) };
  };
}
