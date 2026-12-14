import { ORIXAS, getOrixa } from "../../data/orixas.js";
import { getMatchupSummary } from "../rules/elements.js";

/**
 * Dados de um Orixá prontos para exibir: elemento, o que ele fortifica
 * (entidades desse elemento causam metade do dano em quem o escolheu) e o que
 * o enfraquece (causam +30%).
 */
export function describeOrixa(orixaOrId) {
  const orixa = typeof orixaOrId === "string" ? getOrixa(orixaOrId) : orixaOrId;
  if (!orixa) return null;

  const { weakTo, resists } = getMatchupSummary(orixa.element);
  return {
    ...orixa,
    resists,
    weakTo,
    matchupText: `Resiste a ${resists}. Teme ${weakTo}.`,
  };
}

export const allOrixasInfo = () => ORIXAS.map((orixa) => describeOrixa(orixa));
