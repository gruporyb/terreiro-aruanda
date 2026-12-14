import { describe, expect, it } from "vitest";
import { RULES } from "../../config/constants.js";
import { ELEMENT, PASSE } from "../../data/cardCatalog.js";
import { ORIXAS } from "../../data/orixas.js";
import { createSeededRandom } from "../../utils/random.js";
import {
  DUEL_PHASE,
  END_REASON,
  createDuel,
  endTurn,
  forfeit,
  playCard,
  resolveMulliganTimeout,
  resolveOrixaTimeout,
  submitMulligan,
  submitOrixa,
  viewFor,
} from "./duel.js";
import { PVP_RULES, ROLE, axeForRound } from "./pvpRules.js";

const { TERREIRO, DEMANDA } = ROLE;
const rng = () => createSeededRandom(11);

// Orixás: iemanja = Água, xango = Fogo, iansa = Ar, obaluaie = Terra
const card = (overrides = {}) => ({
  id: "teste#1",
  templateId: "teste",
  name: "Teste",
  element: ELEMENT.MATA, // neutra
  cost: 1,
  power: 4,
  defense: 0,
  passe: { type: PASSE.NONE, amount: 0 },
  ...overrides,
});

const chooseOrixas = (duel, terreiro = "xango", demanda = "xango") =>
  submitOrixa(submitOrixa(duel, TERREIRO, terreiro).duel, DEMANDA, demanda).duel;

/** Duelo já em andamento (a Demanda abre), com os Orixás escolhidos. */
function playingDuel({ terreiro = "xango", demanda = "xango" } = {}) {
  let duel = chooseOrixas(createDuel(rng(), PVP_RULES), terreiro, demanda);
  for (const role of [TERREIRO, DEMANDA]) duel = submitMulligan(duel, role, [], rng()).duel;
  return duel;
}
const patch = (duel, role, changes) => ({
  ...duel,
  players: { ...duel.players, [role]: { ...duel.players[role], ...changes } },
});
const give = (duel, role, ...cards) => patch(duel, role, { hand: cards });

describe("createDuel", () => {
  it("os dois lados começam iguais em vida, com 5 cartas e na escolha de Orixá", () => {
    const duel = createDuel(rng());
    expect(duel.phase).toBe(DUEL_PHASE.ORIXA);
    const [a, b] = [duel.players[TERREIRO], duel.players[DEMANDA]];
    expect(a.life).toBe(b.life);
    expect(a.life).toBe(PVP_RULES.maxLife);
    expect(a.hand).toHaveLength(RULES.handSize);
    expect(b.hand).toHaveLength(RULES.handSize);
    expect(a.orixa).toBe(null);
    expect(a.shield + b.shield).toBe(0);
  });

  it("há um Orixá para cada elemento do ciclo", () => {
    expect(ORIXAS.map((o) => o.element).sort()).toEqual([ELEMENT.AGUA, ELEMENT.AR, ELEMENT.FOGO, ELEMENT.TERRA].sort());
  });
});

describe("escolha do Orixá", () => {
  it("a escolha é secreta até os dois confirmarem", () => {
    const first = submitOrixa(createDuel(rng()), TERREIRO, "iemanja");
    expect(first.ok).toBe(true);
    expect(first.duel.phase).toBe(DUEL_PHASE.ORIXA);
    expect(first.events).toEqual([{ type: "orixaChosen", role: TERREIRO }]); // o evento não diz QUAL Orixá

    const asDemanda = viewFor(first.duel, DEMANDA);
    expect(asDemanda.opponent).toMatchObject({ orixaChosen: true, orixa: null, element: null });
    const asTerreiro = viewFor(first.duel, TERREIRO);
    expect(asTerreiro.you).toMatchObject({ orixa: "iemanja", element: ELEMENT.AGUA });
    expect(asTerreiro.opponent.orixaChosen).toBe(false);
  });

  it("com os dois confirmados, os Orixás são revelados e começa a troca de cartas", () => {
    const first = submitOrixa(createDuel(rng()), TERREIRO, "iemanja").duel;
    const second = submitOrixa(first, DEMANDA, "xango");
    expect(second.duel.phase).toBe(DUEL_PHASE.MULLIGAN);
    expect(second.events[second.events.length - 1]).toEqual({ type: "orixaReveal", orixas: { terreiro: "iemanja", demanda: "xango" } });

    const view = viewFor(second.duel, TERREIRO);
    expect(view.opponent).toMatchObject({ orixa: "xango", element: ELEMENT.FOGO });
  });

  it("recusa Orixá inválido, escolha repetida e escolha fora de hora", () => {
    const duel = createDuel(rng());
    expect(submitOrixa(duel, TERREIRO, "zeus").ok).toBe(false);
    expect(submitOrixa(duel, TERREIRO, undefined).ok).toBe(false);

    const chosen = submitOrixa(duel, TERREIRO, "iansa").duel;
    expect(submitOrixa(chosen, TERREIRO, "xango").ok).toBe(false);
    expect(submitOrixa(chooseOrixas(duel), DEMANDA, "xango").ok).toBe(false); // fase já passou
  });

  it("não se troca cartas antes de escolher o Orixá", () => {
    const result = submitMulligan(createDuel(rng()), TERREIRO, [], rng());
    expect(result.ok).toBe(false);
    expect(result.error).toBe("Escolha o seu Orixá antes de trocar as cartas.");
  });

  it("tempo esgotado: quem não escolheu recebe um Orixá sorteado, e os dois são revelados", () => {
    const duel = submitOrixa(createDuel(rng()), TERREIRO, "obaluaie").duel;
    const result = resolveOrixaTimeout(duel, rng());
    expect(result.ok).toBe(true);
    expect(result.duel.phase).toBe(DUEL_PHASE.MULLIGAN);
    expect(result.duel.players[TERREIRO].orixa).toBe("obaluaie"); // mantém a escolha de quem escolheu
    expect(ORIXAS.some((o) => o.id === result.duel.players[DEMANDA].orixa)).toBe(true);
    expect(resolveOrixaTimeout(result.duel, rng()).ok).toBe(false);
  });

  it("ninguém escolheu: os dois recebem Orixás sorteados", () => {
    const result = resolveOrixaTimeout(createDuel(rng()), rng());
    expect(result.duel.players[TERREIRO].orixa === null).toBe(false);
    expect(result.duel.players[DEMANDA].orixa === null).toBe(false);
  });
});

describe("troca de cartas (1ª rodada)", () => {
  const afterOrixas = () => chooseOrixas(createDuel(rng()));

  it("troca até 3 cartas e mantém a mão com 5", () => {
    const duel = afterOrixas();
    const ids = duel.players[TERREIRO].hand.slice(0, 3).map((c) => c.id);
    const { ok, duel: next, events } = submitMulligan(duel, TERREIRO, ids, rng());
    expect(ok).toBe(true);
    expect(next.players[TERREIRO].hand).toHaveLength(5);
    expect(next.players[TERREIRO].mulliganDone).toBe(true);
    expect(events[0]).toEqual({ type: "mulliganDone", role: TERREIRO, swapped: 3 });
    const keptIds = duel.players[TERREIRO].hand.slice(3).map((c) => c.id);
    expect(keptIds.every((id) => next.players[TERREIRO].hand.some((c) => c.id === id))).toBe(true);
    const total = next.players[TERREIRO].hand.length + next.players[TERREIRO].drawPile.length;
    expect(total).toBe(duel.players[TERREIRO].hand.length + duel.players[TERREIRO].drawPile.length);
  });

  it("recusa mais de 3, repetidas, inválidas e confirmação dupla", () => {
    const duel = afterOrixas();
    const ids = duel.players[TERREIRO].hand.map((c) => c.id);
    expect(submitMulligan(duel, TERREIRO, ids.slice(0, 4), rng()).ok).toBe(false);
    expect(submitMulligan(duel, TERREIRO, [ids[0], ids[0]], rng()).ok).toBe(false);
    expect(submitMulligan(duel, TERREIRO, ["nao-existe"], rng()).ok).toBe(false);
    expect(submitMulligan(duel, TERREIRO, "x", rng()).ok).toBe(false);
    const once = submitMulligan(duel, TERREIRO, [], rng()).duel;
    expect(submitMulligan(once, TERREIRO, [], rng()).ok).toBe(false);
  });

  it("o duelo só começa quando os dois confirmam; a Demanda abre com Axé 3", () => {
    const first = submitMulligan(afterOrixas(), TERREIRO, [], rng());
    expect(first.duel.phase).toBe(DUEL_PHASE.MULLIGAN);

    const second = submitMulligan(first.duel, DEMANDA, [], rng());
    expect(second.duel.phase).toBe(DUEL_PHASE.PLAYING);
    expect(second.duel.active).toBe(DEMANDA);
    expect(second.duel.round).toBe(1);
    expect(second.duel.players[DEMANDA].axe).toBe(PVP_RULES.startingAxe);
    expect(second.events.some((e) => e.type === "turnStart")).toBe(true);
  });

  it("o tempo esgotado confirma por quem não respondeu (mantém a mão)", () => {
    const duel = submitMulligan(afterOrixas(), TERREIRO, [], rng()).duel;
    const before = duel.players[DEMANDA].hand;
    const result = resolveMulliganTimeout(duel, rng());
    expect(result.duel.phase).toBe(DUEL_PHASE.PLAYING);
    expect(result.duel.players[DEMANDA].hand.slice(0, 5)).toEqual(before);
    expect(resolveMulliganTimeout(result.duel, rng()).ok).toBe(false);
  });

  it("não troca depois que o duelo começou", () => {
    expect(submitMulligan(playingDuel(), DEMANDA, [], rng()).ok).toBe(false);
  });
});

describe("jogar cartas", () => {
  it("o ataque tira vida do adversário e a Defesa vira proteção de quem jogou", () => {
    const duel = give(playingDuel(), DEMANDA, card({ power: 5, defense: 3 }));
    const { duel: next, events } = playCard(duel, DEMANDA, "teste#1", rng());
    expect(next.players[TERREIRO].life).toBe(PVP_RULES.maxLife - 5);
    expect(next.players[DEMANDA].shield).toBe(3);
    expect(next.players[DEMANDA].axe).toBe(PVP_RULES.startingAxe - 1);
    expect(events[0]).toMatchObject({ type: "cardPlayed", role: DEMANDA, damage: 5, lifeDamage: 5 });
  });

  it("a proteção do adversário absorve antes da vida", () => {
    let duel = give(playingDuel(), DEMANDA, card({ power: 5 }));
    duel = patch(duel, TERREIRO, { shield: 3 });
    const { duel: next, events } = playCard(duel, DEMANDA, "teste#1", rng());
    expect(next.players[TERREIRO].shield).toBe(0);
    expect(next.players[TERREIRO].life).toBe(PVP_RULES.maxLife - 2);
    expect(events[0].absorbed).toBe(3);
  });

  it("descarrego tira proteção do adversário antes do dano", () => {
    let duel = give(playingDuel(), DEMANDA, card({ power: 4, passe: { type: PASSE.DESCARREGO, amount: 2 } }));
    duel = patch(duel, TERREIRO, { shield: 5 });
    const { duel: next, events } = playCard(duel, DEMANDA, "teste#1", rng());
    expect(events[0]).toMatchObject({ stripped: 2, absorbed: 3, lifeDamage: 1 });
    expect(next.players[TERREIRO].shield).toBe(0);
    expect(next.players[TERREIRO].life).toBe(PVP_RULES.maxLife - 1);
  });

  it("cura não passa da vida máxima", () => {
    let duel = give(playingDuel(), DEMANDA, card({ power: 0, passe: { type: PASSE.CURA, amount: 5 } }));
    duel = patch(duel, DEMANDA, { life: 28 });
    expect(playCard(duel, DEMANDA, "teste#1", rng()).duel.players[DEMANDA].life).toBe(30);
  });

  it("guia compra cartas", () => {
    const duel = give(playingDuel(), DEMANDA, card({ power: 0, passe: { type: PASSE.GUIA, amount: 2 } }));
    expect(playCard(duel, DEMANDA, "teste#1", rng()).duel.players[DEMANDA].hand).toHaveLength(2);
  });

  it("recusa jogada fora da vez, sem Axé ou com carta que não está na mão", () => {
    const duel = give(playingDuel(), TERREIRO, card());
    expect(playCard(duel, TERREIRO, "teste#1", rng()).ok).toBe(false); // vez da Demanda
    expect(playCard(give(playingDuel(), DEMANDA, card({ cost: 4 })), DEMANDA, "teste#1", rng()).ok).toBe(false);
    expect(playCard(playingDuel(), DEMANDA, "fantasma", rng()).ok).toBe(false);
  });

  it("zerar a vida do adversário encerra o duelo com vitória", () => {
    let duel = give(playingDuel(), DEMANDA, card({ power: 9 }));
    duel = patch(duel, TERREIRO, { life: 9 });
    const { duel: ended, events } = playCard(duel, DEMANDA, "teste#1", rng());
    expect(ended.phase).toBe(DUEL_PHASE.ENDED);
    expect(ended.winner).toBe(DEMANDA);
    expect(ended.endReason).toBe(END_REASON.LIFE);
    expect(events[events.length - 1].type).toBe("duelEnd");
    expect(playCard(ended, DEMANDA, "x", rng()).ok).toBe(false);
  });
});

describe("Orixás: fortificação e fraqueza (ciclo Água > Fogo > Terra > Ar > Água)", () => {
  /** Dano que uma carta de `element` causa em quem escolheu o Orixá `defenderOrixa`. */
  function damageAgainst(defenderOrixa, element, power, attackerRole = TERREIRO) {
    const defenderRole = attackerRole === TERREIRO ? DEMANDA : TERREIRO;
    let duel = playingDuel({ [defenderRole]: defenderOrixa });
    if (attackerRole === TERREIRO) duel = endTurn(duel, DEMANDA, rng()).duel; // a Demanda abre; passa a vez
    duel = give(duel, attackerRole, card({ element, power }));
    duel = patch(duel, defenderRole, { life: 100, maxLife: 100 });
    const result = playCard(duel, attackerRole, "teste#1", rng());
    return { damage: result.events[0].damage, matchup: result.events[0].matchup };
  }

  it("Xangô (Fogo): é frágil à Água (+30%) e resiste à Terra (metade, para baixo)", () => {
    expect(damageAgainst("xango", ELEMENT.AGUA, 10)).toEqual({ damage: 13, matchup: "strong" });
    expect(damageAgainst("xango", ELEMENT.AGUA, 5).damage).toBe(6);
    expect(damageAgainst("xango", ELEMENT.TERRA, 5)).toEqual({ damage: 2, matchup: "weak" });
    expect(damageAgainst("xango", ELEMENT.TERRA, 1).damage).toBe(0);
    expect(damageAgainst("xango", ELEMENT.FOGO, 6).damage).toBe(6);
    expect(damageAgainst("xango", ELEMENT.AR, 6).damage).toBe(6);
  });

  it("cada Orixá tem exatamente uma fraqueza e uma fortificação", () => {
    const table = {
      iemanja: { weak: ELEMENT.AR, strong: ELEMENT.FOGO }, // Água
      xango: { weak: ELEMENT.AGUA, strong: ELEMENT.TERRA }, // Fogo
      obaluaie: { weak: ELEMENT.FOGO, strong: ELEMENT.AR }, // Terra
      iansa: { weak: ELEMENT.TERRA, strong: ELEMENT.AGUA }, // Ar
    };
    for (const [orixa, { weak, strong }] of Object.entries(table)) {
      expect(damageAgainst(orixa, weak, 10).damage).toBe(13);
      expect(damageAgainst(orixa, strong, 10).damage).toBe(5);
    }
  });

  it("vale nos dois sentidos: a Demanda também sofre o elemento do Orixá do Terreiro", () => {
    expect(damageAgainst("iemanja", ELEMENT.AR, 10, DEMANDA)).toEqual({ damage: 13, matchup: "strong" });
    expect(damageAgainst("iemanja", ELEMENT.FOGO, 10, DEMANDA)).toEqual({ damage: 5, matchup: "weak" });
  });

  it("a mesma carta causa o mesmo dano em quem tem o mesmo Orixá, seja Terreiro ou Demanda", () => {
    expect(damageAgainst("xango", ELEMENT.AGUA, 10, TERREIRO).damage).toBe(damageAgainst("xango", ELEMENT.AGUA, 10, DEMANDA).damage);
  });

  it("Mata é neutra contra qualquer Orixá", () => {
    for (const { id } of ORIXAS) expect(damageAgainst(id, ELEMENT.MATA, 7).damage).toBe(7);
  });

  it("o elemento só altera o dano: defesa e passe não mudam", () => {
    let duel = playingDuel({ terreiro: "xango" });
    duel = give(duel, DEMANDA, card({ element: ELEMENT.TERRA, power: 4, defense: 3 }));
    expect(playCard(duel, DEMANDA, "teste#1", rng()).duel.players[DEMANDA].shield).toBe(3);
  });
});

describe("turnos e rodadas", () => {
  it("passa a vez; a rodada avança quando volta para quem abre; o Axé cresce igual para os dois", () => {
    let duel = playingDuel();
    expect(duel.active).toBe(DEMANDA);

    duel = endTurn(duel, DEMANDA, rng()).duel;
    expect(duel.active).toBe(TERREIRO);
    expect(duel.round).toBe(1);
    expect(duel.players[TERREIRO].axe).toBe(axeForRound(1));

    duel = endTurn(duel, TERREIRO, rng()).duel;
    expect(duel.active).toBe(DEMANDA);
    expect(duel.round).toBe(2);
    expect(duel.players[DEMANDA].axe).toBe(axeForRound(2));

    duel = endTurn(duel, DEMANDA, rng()).duel;
    expect(duel.players[TERREIRO].axe).toBe(axeForRound(2));
  });

  it("o Axé para de crescer no máximo", () => {
    expect(axeForRound(1)).toBe(3);
    expect(axeForRound(4)).toBe(RULES.maxAxe);
    expect(axeForRound(20)).toBe(RULES.maxAxe);
  });

  it("a proteção dura até o início do próximo turno de quem a criou", () => {
    let duel = give(playingDuel(), DEMANDA, card({ power: 0, defense: 4 }));
    duel = playCard(duel, DEMANDA, "teste#1", rng()).duel;
    duel = endTurn(duel, DEMANDA, rng()).duel;
    expect(duel.players[DEMANDA].shield).toBe(4);
    duel = endTurn(duel, TERREIRO, rng()).duel;
    expect(duel.players[DEMANDA].shield).toBe(0);
  });

  it("repõe a mão até 5 no início do turno", () => {
    let duel = give(playingDuel(), TERREIRO, card());
    duel = endTurn(duel, DEMANDA, rng()).duel;
    expect(duel.players[TERREIRO].hand).toHaveLength(RULES.handSize);
  });

  it("só quem está ativo encerra o turno; e registra o motivo", () => {
    const duel = playingDuel();
    expect(endTurn(duel, TERREIRO, rng()).ok).toBe(false);
    expect(endTurn(duel, DEMANDA, rng(), "timeout").events[0]).toEqual({ type: "turnEnd", role: DEMANDA, reason: "timeout" });
  });
});

describe("abandono e visão", () => {
  it("quem abandona perde", () => {
    const ended = forfeit(playingDuel(), TERREIRO).duel;
    expect(ended.winner).toBe(DEMANDA);
    expect(ended.endReason).toBe(END_REASON.ABANDON);
    expect(forfeit(ended, DEMANDA).ok).toBe(false);
  });

  it("a visão mostra a própria mão e os Orixás, e esconde a mão do adversário", () => {
    const duel = playingDuel({ terreiro: "iemanja", demanda: "xango" });
    const view = viewFor(duel, TERREIRO, { kind: "turn", remainingMs: 1000, totalMs: 30000 });
    expect(view.you.hand).toHaveLength(5);
    expect(view.you).toMatchObject({ orixa: "iemanja", element: ELEMENT.AGUA });
    expect(view.opponent).toMatchObject({ orixa: "xango", element: ELEMENT.FOGO, handCount: 5 });
    expect(Object.hasOwn(view.opponent, "hand")).toBe(false);
    expect(Object.hasOwn(view.opponent, "drawPile")).toBe(false);
    expect(Object.hasOwn(view, "demandElement")).toBe(false);
    expect(view.timer.remainingMs).toBe(1000);
    expect(view.winner).toBe(null);
    expect(viewFor(forfeit(duel, TERREIRO).duel, DEMANDA).winner).toBe("you");
    expect(viewFor(forfeit(duel, TERREIRO).duel, TERREIRO).winner).toBe("opponent");
  });
});
