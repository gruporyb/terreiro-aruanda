import { describe, expect, it } from "vitest";
import { createDevAuth, createGoogleAuth, decodeJwtPayload, isAuthValid, parseStoredAuth } from "./googleAuth.js";

const NOW = 1_800_000_000_000;
const toBase64Url = (value) => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
const token = (payload) => `${toBase64Url({ alg: "RS256" })}.${toBase64Url(payload)}.assinatura`;

describe("decodeJwtPayload", () => {
  it("lê o conteúdo, inclusive acentos", () => {
    expect(decodeJwtPayload(token({ given_name: "José", exp: 5 }))).toEqual({ given_name: "José", exp: 5 });
  });

  it("devolve null para o que não é JWT", () => {
    for (const junk of [null, undefined, 42, "", "a.b", "a.b.c.d", "a.@@@.c", `${toBase64Url({})}.${Buffer.from("não json").toString("base64url")}.x`]) {
      expect(decodeJwtPayload(junk)).toBe(null);
    }
  });
});

describe("createGoogleAuth", () => {
  const valid = token({ given_name: "Maria", name: "Maria da Silva", exp: NOW / 1000 + 3600 });

  it("guarda o primeiro nome e o vencimento", () => {
    expect(createGoogleAuth(valid, NOW)).toEqual({ kind: "google", credential: valid, expiresAt: NOW + 3_600_000, name: "Maria" });
  });

  it("sem given_name usa o primeiro nome de 'name'; sem nada, o nome padrão", () => {
    expect(createGoogleAuth(token({ name: "João Pedro", exp: NOW / 1000 + 60 }), NOW).name).toBe("João");
    expect(createGoogleAuth(token({ exp: NOW / 1000 + 60 }), NOW).name).toBe("Jogador");
  });

  it("recusa token vencido, quase vencido ou sem validade", () => {
    expect(createGoogleAuth(token({ exp: NOW / 1000 - 10 }), NOW)).toBe(null);
    expect(createGoogleAuth(token({ exp: NOW / 1000 + 10 }), NOW)).toBe(null); // dentro da margem de 30 s
    expect(createGoogleAuth(token({ given_name: "x" }), NOW)).toBe(null);
    expect(createGoogleAuth("lixo", NOW)).toBe(null);
  });
});

describe("isAuthValid e parseStoredAuth", () => {
  it("login de teste não expira; o do Google vale até vencer", () => {
    expect(isAuthValid(createDevAuth("Ana Clara"), NOW)).toBe(true);
    expect(createDevAuth("Ana Clara").name).toBe("Ana");
    expect(createDevAuth("   ").name).toBe("Convidado");
    expect(isAuthValid({ kind: "google", credential: "c", expiresAt: NOW + 60_000 }, NOW)).toBe(true);
    expect(isAuthValid({ kind: "google", credential: "c", expiresAt: NOW - 1 }, NOW)).toBe(false);
    expect(isAuthValid(null, NOW)).toBe(false);
    expect(isAuthValid({ kind: "outro" }, NOW)).toBe(false);
  });

  it("recupera o login guardado só se estiver íntegro e dentro da validade", () => {
    const stored = JSON.stringify({ kind: "google", credential: "c", expiresAt: NOW + 120_000, name: "Maria" });
    expect(parseStoredAuth(stored, NOW).name).toBe("Maria");
    expect(parseStoredAuth(stored, NOW + 200_000)).toBe(null);
    expect(parseStoredAuth("{quebrado", NOW)).toBe(null);
    expect(parseStoredAuth(null, NOW)).toBe(null);
    expect(parseStoredAuth(JSON.stringify({ kind: "google" }), NOW)).toBe(null);
  });
});
