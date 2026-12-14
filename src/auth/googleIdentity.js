const SCRIPT_URL = "https://accounts.google.com/gsi/client";

let loading = null;

/** Carrega (uma única vez) o script oficial "Sign in with Google". */
export function loadGoogleIdentity() {
  if (globalThis.google?.accounts?.id) return Promise.resolve(globalThis.google.accounts.id);

  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(globalThis.google.accounts.id);
    script.onerror = () => {
      loading = null; // permite tentar de novo
      reject(new Error("Não foi possível carregar o login do Google."));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * Desenha o botão oficial do Google dentro de `element`. Quando a pessoa
 * entra, `onCredential` recebe o token (JWT) que deve ser enviado ao servidor.
 */
export async function renderGoogleButton({ clientId, element, onCredential }) {
  const google = await loadGoogleIdentity();
  google.initialize({
    client_id: clientId,
    callback: (response) => onCredential(response.credential),
    ux_mode: "popup",
  });
  google.renderButton(element, {
    type: "standard",
    theme: "outline",
    size: "large",
    shape: "pill",
    text: "signin_with",
    locale: "pt-BR",
    width: 280,
  });
}
