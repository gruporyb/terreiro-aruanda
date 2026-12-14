import ElementGuide from "../components/ElementGuide.jsx";
import GoogleSignInButton from "../components/GoogleSignInButton.jsx";
import OrixaGuide from "../components/OrixaGuide.jsx";
import ScoringGuide from "../components/ScoringGuide.jsx";
import IconLegend from "../components/IconLegend.jsx";
import SoundToggle from "../components/SoundToggle.jsx";
import { GOOGLE_CLIENT_ID, SHOW_DEV_LOGIN } from "../config/auth.js";
import { DIFFICULTIES, DIFFICULTY_ORDER } from "../data/difficulties.js";
import { sound } from "../game/audio/sound.js";
import { MAX_NAME_LENGTH } from "../../server/protocol.js";
import {
  SACRAMENTOS_TO_UNLOCK,
  isDifficultyUnlocked,
  sacramentosToGo,
} from "../game/progress.js";

function Sacramentos({ progress }) {
  const message = progress.supremeUnlocked
    ? `Sacramentos: ${progress.sacramentos}. Demanda suprema liberada!`
    : `Sacramentos: ${progress.sacramentos}/${SACRAMENTOS_TO_UNLOCK}. Faltam ${sacramentosToGo(progress)} vitória(s) para liberar a Demanda suprema.`;

  return (
    <section className="sacramentos" aria-label="Sacramentos">
      <div className="sacramentos__dots" aria-hidden="true">
        {Array.from({ length: SACRAMENTOS_TO_UNLOCK }, (_, index) => (
          <span key={index} className={index < progress.sacramentos ? "dot dot--full" : "dot"} />
        ))}
      </div>
      <p className="sacramentos__text">{message}</p>
    </section>
  );
}

function Account({ auth, onGoogleCredential, onDevLogin, onSignOut }) {
  if (auth) {
    return (
      <section className="account" aria-label="Conta">
        <p>
          Conectado como <strong>{auth.name}</strong>
        </p>
        <button type="button" className="button button--small" onClick={onSignOut}>
          Sair
        </button>
      </section>
    );
  }
  return (
    <section className="account account--stacked" aria-label="Conta">
      <p>Entre com o Google para jogar online e aparecer no ranking.</p>
      <GoogleSignInButton clientId={GOOGLE_CLIENT_ID} onCredential={onGoogleCredential} />
      {SHOW_DEV_LOGIN && (
        <button type="button" className="button button--small" onClick={onDevLogin}>
          Entrar como convidado (teste local)
        </button>
      )}
      <p className="account__hint">Guardamos só o seu apelido e os pontos, nunca o e-mail.</p>
    </section>
  );
}

/** Tela inicial: conta, dificuldade, sacramentos, jogar, online, ranking e tutorial. */
export default function MainMenu({
  difficulty,
  onDifficultyChange,
  progress,
  isTutorialDone,
  isMuted,
  onToggleMute,
  nickname,
  onNicknameChange,
  auth,
  onGoogleCredential,
  onDevLogin,
  onSignOut,
  onPlay,
  onOnline,
  onRanking,
  onTutorial,
}) {
  const click = (action) => () => {
    sound.play("click");
    action();
  };

  return (
    <main className="menu">
      <div className="menu__top">
        <SoundToggle isMuted={isMuted} onToggle={onToggleMute} />
      </div>
      <h1 className="menu__title">Terreiro de Aruanda</h1>
      <p className="menu__subtitle">O Jogo de Cartas</p>

      <Sacramentos progress={progress} />

      <Account auth={auth} onGoogleCredential={onGoogleCredential} onDevLogin={onDevLogin} onSignOut={onSignOut} />

      <fieldset className="difficulty">
        <legend className="difficulty__legend">Dificuldade</legend>
        {DIFFICULTY_ORDER.map((id) => {
          const { label, description } = DIFFICULTIES[id];
          const isUnlocked = isDifficultyUnlocked(id, progress);
          return (
            <label
              key={id}
              className={isUnlocked ? "difficulty__option" : "difficulty__option difficulty__option--locked"}
            >
              <input
                type="radio"
                name="difficulty"
                value={id}
                checked={difficulty === id}
                disabled={!isUnlocked}
                onChange={() => onDifficultyChange(id)}
              />
              <span className="difficulty__name">
                {label}
                {!isUnlocked && <span className="badge badge--muted">Bloqueada</span>}
              </span>
              <span className="difficulty__description">
                {isUnlocked
                  ? description
                  : `Vença ${SACRAMENTOS_TO_UNLOCK} partidas (${progress.sacramentos}/${SACRAMENTOS_TO_UNLOCK}) para liberar.`}
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="menu__actions">
        <button type="button" className="button button--primary" onClick={click(onPlay)}>
          Jogar
        </button>
        <button type="button" className="button" onClick={click(onOnline)} disabled={!auth}>
          Jogar online
        </button>
        <button type="button" className="button" onClick={click(onRanking)}>
          Ranking
        </button>
        <button type="button" className="button button--secondary" onClick={click(onTutorial)}>
          Tutorial
          {!isTutorialDone && <span className="badge">Recomendado</span>}
        </button>
      </div>

      <label className="nickname">
        <span className="nickname__label">Apelido (aparece no ranking online)</span>
        <input
          type="text"
          className="nickname__input"
          value={nickname}
          maxLength={MAX_NAME_LENGTH}
          placeholder="Jogador"
          onChange={(event) => onNicknameChange(event.target.value)}
        />
      </label>

      <details className="help">
        <summary>Como jogar, elementos, Orixás e pontos</summary>
        <p>
          Arraste as cartas da mão até a gira para chamar as entidades. Cada
          carta custa Axé (número no círculo escuro). Quando o Axé acabar,
          encerre o giro. Desfaça a demanda antes que a Harmonia do terreiro
          se esgote. Cada vitória rende um sacramento; com{" "}
          {SACRAMENTOS_TO_UNLOCK} você libera a Demanda suprema.
        </p>
        <p>
          <strong>Online:</strong> exige login com o Google. Você entra numa fila e
          duela contra outra pessoa. Um será o Terreiro e o outro a Demanda, com a
          mesma vida e o mesmo Axé. No início cada um escolhe um Orixá; depois, na
          primeira rodada, dá para trocar até 3 cartas. Cada turno tem 30 segundos
          e a Demanda joga primeiro.
        </p>
        <IconLegend />
        <ElementGuide />
        <OrixaGuide />
        <ScoringGuide />
      </details>
    </main>
  );
}
