import { useCallback, useEffect, useState } from "react";
import { createDevAuth, createGoogleAuth, parseStoredAuth } from "./googleAuth.js";

const STORAGE_KEY = "terreiro.auth";
const MAX_TIMER_MS = 2 ** 31 - 1;

// O login fica só na aba (sessionStorage): some ao fechá-la e vale no máximo até o token vencer.
function readStored() {
  try {
    return parseStoredAuth(window.sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStored(auth) {
  try {
    if (auth) window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* sem armazenamento: o login vale só enquanto a página estiver aberta */
  }
}

/**
 * Estado de login do navegador.
 * @returns {{ auth: object | null, signInWithGoogle: (credential: string) => boolean, signInForTests: (name: string) => void, signOut: () => void }}
 */
export function useAuth() {
  const [auth, setAuth] = useState(readStored);

  const update = useCallback((next) => {
    writeStored(next);
    setAuth(next);
  }, []);

  const signInWithGoogle = useCallback(
    (credential) => {
      const next = createGoogleAuth(credential);
      if (next) update(next);
      return Boolean(next);
    },
    [update],
  );
  const signInForTests = useCallback((name) => update(createDevAuth(name)), [update]);
  const signOut = useCallback(() => update(null), [update]);

  // Encerra o login quando o token do Google vence.
  useEffect(() => {
    if (auth?.kind !== "google") return undefined;
    const remaining = auth.expiresAt - Date.now();
    if (remaining <= 0) {
      signOut();
      return undefined;
    }
    const timer = setTimeout(signOut, Math.min(remaining, MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [auth, signOut]);

  return { auth, signInWithGoogle, signInForTests, signOut };
}
