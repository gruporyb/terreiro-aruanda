const EXPIRY_MARGIN_MS = 30_000;
const DEFAULT_NAME = "Jogador";

/** Lê o conteúdo (payload) de um JWT. ATENÇÃO: não verifica nada; quem verifica é o servidor. */
export function decodeJwtPayload(token) {
  if (typeof token !== "string") return null;
  const segments = token.split(".");
  if (segments.length !== 3) return null;

  try {
    const base64 = segments[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`)
        .join(""),
    );
    const payload = JSON.parse(json);
    return payload && typeof payload === "object" ? payload : null;
  } catch {
    return null;
  }
}

const firstWord = (text) => (typeof text === "string" ? text.trim().split(/\s+/)[0] : "");

/**
 * Transforma a credencial devolvida pelo Google em um registro de login para o
 * navegador (nome para exibir e quando expira). Devolve null se estiver inválida ou vencida.
 * @returns {{ kind: "google", credential: string, expiresAt: number, name: string } | null}
 */
export function createGoogleAuth(credential, now = Date.now()) {
  const payload = decodeJwtPayload(credential);
  if (!payload || typeof payload.exp !== "number") return null;

  const auth = {
    kind: "google",
    credential,
    expiresAt: payload.exp * 1000,
    name: firstWord(payload.given_name) || firstWord(payload.name) || DEFAULT_NAME,
  };
  return isAuthValid(auth, now) ? auth : null;
}

export const createDevAuth = (name) => ({ kind: "dev", name: firstWord(name) || "Convidado" });

/** O login de teste não expira; o do Google vale até pouco antes do vencimento do token. */
export function isAuthValid(auth, now = Date.now()) {
  if (!auth) return false;
  if (auth.kind === "dev") return typeof auth.name === "string";
  return auth.kind === "google" && typeof auth.credential === "string" && auth.expiresAt - EXPIRY_MARGIN_MS > now;
}

/** Recupera o login guardado (texto JSON); devolve null se estiver ausente, adulterado ou vencido. */
export function parseStoredAuth(raw, now = Date.now()) {
  if (!raw) return null;
  try {
    const auth = JSON.parse(raw);
    return isAuthValid(auth, now) ? auth : null;
  } catch {
    return null;
  }
}
