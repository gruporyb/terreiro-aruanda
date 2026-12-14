import { useEffect, useRef, useState } from "react";
import { renderGoogleButton } from "../auth/googleIdentity.js";

/** Botão oficial "Entrar com o Google". `onCredential` recebe o token (JWT). */
export default function GoogleSignInButton({ clientId, onCredential }) {
  const containerRef = useRef(null);
  const [error, setError] = useState(null);

  const latest = useRef(onCredential);
  useEffect(() => {
    latest.current = onCredential;
  });

  useEffect(() => {
    const element = containerRef.current;
    if (!clientId || !element) return undefined;

    let cancelled = false;
    renderGoogleButton({ clientId, element, onCredential: (credential) => latest.current(credential) }).catch(
      (failure) => !cancelled && setError(failure.message),
    );
    return () => {
      cancelled = true;
      element.replaceChildren();
    };
  }, [clientId]);

  if (!clientId) {
    return <p className="account__hint">O login do Google ainda não foi configurado (veja VITE_GOOGLE_CLIENT_ID no README).</p>;
  }
  return (
    <>
      <div ref={containerRef} className="google-button" />
      {error && <p role="alert">{error}</p>}
    </>
  );
}
