import { describeOrixa } from "../game/pvp/orixaInfo.js";
import { opponentOf } from "../game/pvp/pvpRules.js";
import { MATCHUP, MATCHUP_LABEL } from "../game/rules/elements.js";

const WHO = Object.freeze({ you: "Você", opponent: "O oponente" });

function describeCardPlayed(event, who) {
  const { card, damage, matchup, absorbed, lifeDamage, healed, stripped, drew } = event;
  const parts = [];

  if (damage > 0) {
    const note = matchup === MATCHUP.NEUTRAL ? "" : ` (${MATCHUP_LABEL[matchup]})`;
    parts.push(absorbed > 0 ? `-${lifeDamage} de vida, ${absorbed} bloqueado(s)${note}` : `-${damage} de vida${note}`);
  }
  if (card.defense > 0) parts.push(`+${card.defense} de proteção`);
  if (stripped > 0) parts.push(`descarrego: -${stripped} de proteção do alvo`);
  if (healed > 0) parts.push(`cura +${healed}`);
  if (drew > 0) parts.push(`+${drew} carta(s)`);

  return `${who} jogou ${card.name}${parts.length ? `: ${parts.join(", ")}` : ""}.`;
}

/**
 * Narra um evento do duelo para o jogador `myRole`. Devolve null para eventos
 * que não merecem texto.
 */
export function describeEvent(event, myRole) {
  const who = (role) => (role === myRole ? WHO.you : WHO.opponent);

  switch (event.type) {
    case "orixaChosen":
      return `${who(event.role)} escolheu o Orixá.`;
    case "orixaReveal": {
      const mine = describeOrixa(event.orixas[myRole]);
      const theirs = describeOrixa(event.orixas[opponentOf(myRole)]);
      return `Seu Orixá: ${mine.name} (${mine.element}). ${mine.matchupText} Oponente: ${theirs.name} (${theirs.element}).`;
    }
    case "mulliganDone":
      return event.swapped > 0
        ? `${who(event.role)} trocou ${event.swapped} carta(s).`
        : `${who(event.role)} manteve a mão.`;
    case "turnStart":
      return event.role === myRole ? "Sua vez! Arraste uma carta até a gira." : "Vez do oponente.";
    case "turnEnd":
      if (event.reason !== "timeout") return null;
      return event.role === myRole ? "Seu tempo acabou." : "O tempo do oponente acabou.";
    case "cardPlayed":
      return describeCardPlayed(event, who(event.role));
    case "duelEnd":
      if (event.winner !== myRole) return "Derrota.";
      return event.reason === "abandon" ? "O oponente desistiu. Vitória!" : "Vitória!";
    default:
      return null;
  }
}

/** Texto de situação, quando nenhum evento recente precisa ser narrado. */
export function describeStatus(view, mulliganMax) {
  if (view.phase === "orixa") {
    return view.you.orixa
      ? "Orixá escolhido. Aguardando o oponente..."
      : "Escolha o seu Orixá: o elemento dele define sua proteção.";
  }
  if (view.phase === "mulligan") {
    return view.you.mulliganDone
      ? "Aguardando o oponente confirmar a troca..."
      : `Troque até ${mulliganMax} cartas: toque nas que quer trocar.`;
  }
  if (view.phase === "ended") return view.winner === "you" ? "Vitória!" : "Derrota.";
  return view.active === view.you.role ? "Sua vez! Arraste uma carta até a gira." : "Vez do oponente.";
}

/** Textos da tela final do duelo online. */
export function describeEnding(view) {
  if (view.winner === "you") {
    return {
      title: "Vitória!",
      subtitle: view.endReason === "abandon" ? "O oponente desistiu da batalha." : "Você derrotou o oponente.",
    };
  }
  return { title: "Derrota.", subtitle: "O oponente venceu esta batalha." };
}

const signed = (points) => (points > 0 ? `+${points}` : String(points));

/**
 * Resumo do resultado da partida (pontos) para a tela final.
 * @returns {{ summary: string, tone: "good" | "bad" | "neutral", lines: string[] }}
 */
export function describeMatchResult(result) {
  if (result.outcome === "void") {
    return { summary: result.message ?? "Partida anulada: sem pontos.", tone: "neutral", lines: [] };
  }

  const rank = result.rank ? `, posição #${result.rank}` : "";
  const lines = result.parts.map((part) => `${signed(part.points)}  ${part.label}`);
  if (result.formulaDelta !== result.delta) lines.push("Seus pontos não ficam abaixo de zero.");

  return {
    summary: `${signed(result.delta)} pontos (total ${result.points}${rank})`,
    tone: result.outcome === "win" ? "good" : "bad",
    lines,
  };
}
