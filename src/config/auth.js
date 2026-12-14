/**
 * Login do Google. Crie um "ID do cliente OAuth" (tipo: aplicativo da Web) no
 * Google Cloud Console, autorize a origem do site e use o MESMO ID aqui
 * (VITE_GOOGLE_CLIENT_ID) e no servidor (GOOGLE_CLIENT_ID).
 */
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";

/** O botão de login de teste (sem Google) só aparece no desenvolvimento. */
export const SHOW_DEV_LOGIN = Boolean(import.meta.env.DEV);
