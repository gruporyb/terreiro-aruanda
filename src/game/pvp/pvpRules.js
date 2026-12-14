import { RULES } from "../../config/constants.js";

/** Os dois papéis de um duelo online. */
export const ROLE = Object.freeze({ TERREIRO: "terreiro", DEMANDA: "demanda" });

export const opponentOf = (role) => (role === ROLE.TERREIRO ? ROLE.DEMANDA : ROLE.TERREIRO);

/**
 * Regras do duelo online. Os dois lados começam IGUAIS em vida e Axé, e cada
 * um escolhe um Orixá (elemento) no início.
 *  - `firstRole`: quem joga primeiro. Como os papéis são sorteados, a vantagem de
 *    abrir o duelo se distribui ao acaso entre os jogadores.
 *  - O Axé de cada turno depende só da rodada, então os dois sempre têm o mesmo.
 */
export const PVP_RULES = Object.freeze({
  maxLife: 30,
  startingAxe: 3,
  mulliganMax: 3,
  orixaMs: 30_000,
  turnMs: 30_000,
  mulliganMs: 30_000,
  firstRole: ROLE.DEMANDA,
});

/** Axé disponível em cada turno da rodada `round` (igual para os dois jogadores). */
export const axeForRound = (round, rules = PVP_RULES) =>
  Math.min(RULES.maxAxe, rules.startingAxe + round - 1);

/** Parte das regras que o cliente precisa conhecer. */
export const publicRules = (rules = PVP_RULES) => ({
  maxLife: rules.maxLife,
  startingAxe: rules.startingAxe,
  mulliganMax: rules.mulliganMax,
  orixaMs: rules.orixaMs,
  turnMs: rules.turnMs,
  mulliganMs: rules.mulliganMs,
});
