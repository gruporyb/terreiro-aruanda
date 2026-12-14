import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createTestIssuer } from "../testing/googleTokens.js";
import { AuthError, createGoogleVerifier } from "./googleVerifier.js";

const NOW = 1_800_000_000_000;

function setup(options = {}) {
  const issuer = createTestIssuer();
  const calls = { fetches: 0 };
  const clock = { now: NOW };
  const verifier = createGoogleVerifier({
    clientId: issuer.clientId,
    now: () => clock.now,
    fetchKeys: async () => {
      calls.fetches++;
      return { keys: issuer.jwks.keys, ttlMs: 3_600_000 };
    },
    ...options,
  });
  return { issuer, verifier, calls, clock };
}

async function codeOf(promise) {
  try {
    await promise;
    return "aceito";
  } catch (error) {
    return error instanceof AuthError ? error.code : `erro-inesperado: ${error.message}`;
  }
}

describe("createGoogleVerifier: token válido", () => {
  it("devolve o identificador (com prefixo) e o primeiro nome", async () => {
    const { issuer, verifier } = setup();
    const user = await verifier(issuer.sign({ sub: "999", given_name: "Maria" }, {}, NOW));
    expect(user).toEqual({ id: "google:999", name: "Maria" });
  });

  it("sem given_name usa o primeiro nome de 'name'; sem nada, o nome padrão", async () => {
    const { issuer, verifier } = setup();
    expect((await verifier(issuer.sign({ given_name: undefined, name: "João Pedro da Silva" }, {}, NOW))).name).toBe("João");
    expect((await verifier(issuer.sign({ given_name: undefined, name: undefined }, {}, NOW))).name).toBe("Jogador");
  });

  it("aceita os dois formatos de emissor do Google e 'aud' como lista", async () => {
    const { issuer, verifier } = setup();
    expect(await codeOf(verifier(issuer.sign({ iss: "accounts.google.com" }, {}, NOW)))).toBe("aceito");
    expect(await codeOf(verifier(issuer.sign({ aud: ["outro", issuer.clientId] }, {}, NOW)))).toBe("aceito");
  });

  it("tolera pequena diferença de relógio (até 60 s)", async () => {
    const { issuer, verifier } = setup();
    const token = issuer.sign({ iat: NOW / 1000 + 30, exp: NOW / 1000 - 30 }, {}, NOW);
    expect(await codeOf(verifier(token))).toBe("aceito");
  });
});

describe("createGoogleVerifier: ataques e tokens inválidos", () => {
  it("assinatura forjada (outra chave, mesmo 'kid') é recusada", async () => {
    const { issuer, verifier } = setup();
    const attacker = generateKeyPairSync("rsa", { modulusLength: 2048 });
    expect(await codeOf(verifier(issuer.sign({}, { key: attacker.privateKey }, NOW)))).toBe("bad_signature");
  });

  it("conteúdo adulterado depois de assinado é recusado", async () => {
    const { issuer, verifier } = setup();
    const [header, , signature] = issuer.sign({ sub: "vitima" }, {}, NOW).split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ iss: "https://accounts.google.com", aud: issuer.clientId, sub: "admin", exp: NOW / 1000 + 3600 })).toString("base64url");
    expect(await codeOf(verifier(`${header}.${forgedPayload}.${signature}`))).toBe("bad_signature");
  });

  it("algoritmo 'none' e HS256 são recusados", async () => {
    const { issuer, verifier } = setup();
    expect(await codeOf(verifier(issuer.sign({}, { header: { alg: "none" } }, NOW)))).toBe("bad_algorithm");
    expect(await codeOf(verifier(issuer.sign({}, { header: { alg: "HS256" } }, NOW)))).toBe("bad_algorithm");
  });

  it("token de outro aplicativo (audiência errada) é recusado", async () => {
    const { issuer, verifier } = setup();
    expect(await codeOf(verifier(issuer.sign({ aud: "outro-app.apps.googleusercontent.com" }, {}, NOW)))).toBe("bad_audience");
  });

  it("emissor desconhecido é recusado", async () => {
    const { issuer, verifier } = setup();
    expect(await codeOf(verifier(issuer.sign({ iss: "https://evil.example.com" }, {}, NOW)))).toBe("bad_issuer");
  });

  it("token expirado e token do futuro são recusados", async () => {
    const { issuer, verifier } = setup();
    expect(await codeOf(verifier(issuer.sign({ exp: NOW / 1000 - 120 }, {}, NOW)))).toBe("expired");
    expect(await codeOf(verifier(issuer.sign({ iat: NOW / 1000 + 600 }, {}, NOW)))).toBe("not_yet_valid");
  });

  it("sem 'sub', sem 'kid', lixo e tipos errados são recusados", async () => {
    const { issuer, verifier } = setup();
    expect(await codeOf(verifier(issuer.sign({ sub: "" }, {}, NOW)))).toBe("malformed");
    expect(await codeOf(verifier(issuer.sign({}, { header: { kid: undefined } }, NOW)))).toBe("malformed");
    for (const junk of ["", "a.b", "a.b.c.d", "x.y.z", null, undefined, 42, {}]) {
      expect(await codeOf(verifier(junk))).toBe("malformed");
    }
  });

  it("chave desconhecida é recusada", async () => {
    const { issuer, verifier } = setup();
    expect(await codeOf(verifier(issuer.sign({}, { header: { kid: "nao-existe" } }, NOW)))).toBe("unknown_key");
  });
});

describe("createGoogleVerifier: chaves do Google (cache e rotação)", () => {
  it("busca as chaves uma vez e reaproveita enquanto valem", async () => {
    const { issuer, verifier, calls } = setup();
    await verifier(issuer.sign({}, {}, NOW));
    await verifier(issuer.sign({}, {}, NOW));
    expect(calls.fetches).toBe(1);
  });

  it("busca de novo quando o cache vence", async () => {
    const { issuer, verifier, calls, clock } = setup();
    await verifier(issuer.sign({}, {}, NOW));
    clock.now += 3_600_001;
    await verifier(issuer.sign({}, {}, clock.now));
    expect(calls.fetches).toBe(2);
  });

  it("chave nova (rotação) é encontrada; mas atualizar por chave desconhecida é limitado a 1 por minuto", async () => {
    const oldIssuer = createTestIssuer({ keyId: "antiga" });
    const newIssuer = createTestIssuer({ keyId: "nova", clientId: oldIssuer.clientId });
    let published = oldIssuer.jwks;
    let fetches = 0;
    const clock = { now: NOW };
    const verifier = createGoogleVerifier({
      clientId: oldIssuer.clientId,
      now: () => clock.now,
      fetchKeys: async () => {
        fetches++;
        return { keys: published.keys, ttlMs: 3_600_000 };
      },
    });

    await verifier(oldIssuer.sign({}, {}, NOW)); // 1ª busca
    published = { keys: [...oldIssuer.jwks.keys, ...newIssuer.jwks.keys] };
    clock.now += 61_000;
    expect(await codeOf(verifier(newIssuer.sign({}, {}, clock.now)))).toBe("aceito"); // atualizou e achou
    expect(fetches).toBe(2);

    const garbage = oldIssuer.sign({}, { header: { kid: "inventada" } }, clock.now);
    await codeOf(verifier(garbage));
    await codeOf(verifier(garbage));
    expect(fetches).toBe(2); // tentativas com chaves inventadas não geram novas buscas dentro de 1 minuto
  });

  it("se não for possível obter as chaves, falha de forma controlada", async () => {
    const { issuer, verifier } = setup({ fetchKeys: async () => { throw new Error("sem rede"); } });
    expect(await codeOf(verifier(issuer.sign({}, {}, NOW)))).toBe("keys_unavailable");
  });

  it("exige o Client ID para existir", () => {
    expect(() => createGoogleVerifier({ clientId: "" })).toThrow();
  });
});
