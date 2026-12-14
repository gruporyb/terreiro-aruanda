import { useEffect, useMemo, useRef } from "react";
import { resolveOnlineUrl } from "../config/online.js";
import { useOnlineSession } from "../hooks/useOnlineSession.js";
import { ONLINE_STATUS } from "../online/onlineState.js";

const streakText = ({ winStreak, lossStreak }) => {
  if (winStreak > 0) return `${winStreak}V`;
  if (lossStreak > 0) return `${lossStreak}D`;
  return "-";
};

function Row({ entry }) {
  return (
    <tr className={entry.isMe ? "ranking__row ranking__row--me" : "ranking__row"}>
      <td>{entry.rank}</td>
      <th scope="row">{entry.name}{entry.isMe ? " (você)" : ""}</th>
      <td>{entry.points}</td>
      <td>{entry.wins}</td>
      <td>{entry.losses}</td>
      <td>{streakText(entry)}</td>
    </tr>
  );
}

/** Ranking público dos jogadores. Se houver login, mostra também a sua posição. */
export default function RankingScreen({ auth, onExit, onAuthFailed }) {
  const url = useMemo(() => resolveOnlineUrl(import.meta.env.VITE_ONLINE_URL, window.location), []);
  const { session, state } = useOnlineSession(url);
  const hasStarted = useRef(false);

  // Conectou: faz o login (se houver) para saber quem é "você" e pede o ranking.
  useEffect(() => {
    if (state.status !== ONLINE_STATUS.CONNECTED || hasStarted.current) return;
    hasStarted.current = true;
    if (auth) session.authenticateWith(auth);
    else session.requestRanking();
  }, [state.status, auth, session]);

  const hasRequested = useRef(false);
  useEffect(() => {
    if (hasRequested.current || !(state.user || state.authError)) return;
    hasRequested.current = true;
    if (state.authError) onAuthFailed();
    session.requestRanking();
  }, [state.user, state.authError, session, onAuthFailed]);

  const { ranking } = state;
  const isOutsideTop = ranking?.me && !ranking.entries.some((entry) => entry.isMe);

  return (
    <div className="app">
      <header className="toolbar">
        <button type="button" className="button button--small" onClick={onExit}>
          ← Menu
        </button>
        <span className="toolbar__mode">Ranking</span>
        <button
          type="button"
          className="button button--small"
          onClick={() => session.requestRanking()}
          disabled={state.status === ONLINE_STATUS.CLOSED}
        >
          Atualizar
        </button>
      </header>

      <main className="ranking">
        {state.status === ONLINE_STATUS.CLOSED && (
          <p role="alert" className="ranking__message">
            {state.error?.message ?? "Não foi possível conectar ao servidor."}
          </p>
        )}
        {state.status !== ONLINE_STATUS.CLOSED && !ranking && <p role="status" className="ranking__message">Carregando o ranking...</p>}
        {ranking && ranking.total === 0 && (
          <p className="ranking__message">Ninguém jogou ainda. Seja o primeiro a pontuar!</p>
        )}
        {ranking && ranking.total > 0 && (
          <div className="ranking__scroll">
            <table className="ranking__table">
              <caption>Maiores pontuações online ({ranking.total} jogador(es))</caption>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Jogador</th>
                  <th scope="col">Pontos</th>
                  <th scope="col">V</th>
                  <th scope="col">D</th>
                  <th scope="col">Seq.</th>
                </tr>
              </thead>
              <tbody>
                {ranking.entries.map((entry) => (
                  <Row key={entry.rank} entry={entry} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {isOutsideTop && (
          <p className="ranking__me">
            Sua posição: <strong>#{ranking.me.rank}</strong> com {ranking.me.points} pontos.
          </p>
        )}
        {ranking && !state.user && (
          <p className="ranking__hint">Entre com o Google no menu para ver a sua posição.</p>
        )}
      </main>
    </div>
  );
}
