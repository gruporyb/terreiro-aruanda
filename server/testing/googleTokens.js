import { createSign, generateKeyPairSync } from "node:crypto";

const base64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

/**
 * Emissor falso de tokens do Google para os testes: tem seu próprio par de
 * chaves RSA e expõe as chaves públicas no formato JWKS.
 */
export function createTestIssuer({ clientId = "client-teste.apps.googleusercontent.com", keyId = "chave-1" } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: keyId, alg: "RS256", use: "sig" };

  const sign = (claims = {}, { header = {}, key = privateKey } = {}, now = Date.now()) => {
    const seconds = Math.floor(now / 1000);
    const headerPart = base64url({ alg: "RS256", typ: "JWT", kid: keyId, ...header });
    const payloadPart = base64url({
      iss: "https://accounts.google.com",
      aud: clientId,
      sub: "1234567890",
      given_name: "Maria",
      name: "Maria da Silva",
      iat: seconds,
      exp: seconds + 3600,
      ...claims,
    });
    const signature = createSign("RSA-SHA256").update(`${headerPart}.${payloadPart}`).sign(key).toString("base64url");
    return `${headerPart}.${payloadPart}.${signature}`;
  };

  return { clientId, keyId, jwk, privateKey, sign, jwks: { keys: [jwk] } };
}
