
import { COLORS } from "../../config/constants.js";

const STYLE = {
  track: 0x30271d,
  border: 0x8a6a3d,
  gold: 0xd6a64f,
  goldLight: 0xffe2a0,
  crystalDark: 0x57401f,
};

/** Barra de recurso com trilho escuro, contorno e preenchimento. */
export function drawResourceBar(
  graphics,
  { barHeight },
  { barX, barY, barWidth },
  ratio,
  color,
) {
  const safeRatio = Math.max(0, Math.min(1, ratio));

  graphics
    .roundRect(
      barX,
      barY,
      barWidth,
      barHeight,
      barHeight / 2,
    )
    .fill({ color: STYLE.track })
    .stroke({ width: 1, color: STYLE.border });

  if (safeRatio > 0) {
    const fillWidth = Math.max(
      barHeight,
      barWidth * safeRatio,
    );

    graphics
      .roundRect(
        barX,
        barY,
        Math.min(barWidth, fillWidth),
        barHeight,
        barHeight / 2,
      )
      .fill({ color });

    graphics
      .roundRect(
        barX + 2,
        barY + 2,
        Math.max(0, Math.min(barWidth - 4, fillWidth - 4)),
        3,
        2,
      )
      .fill({ color: 0xffffff, alpha: 0.22 });
  }
}

/**
 * Pedras de Axé:
 * - preenchidas: energia disponível;
 * - vazias: energia já consumida.
 */
export function drawAxeOrbs(graphics, hud, axe, maxAxe) {
  const { orbRadius, orbSpacing, axe: spec } = hud;

  for (let i = 0; i < maxAxe; i++) {
    const x =
      spec.orbsX +
      (i - (maxAxe - 1) / 2) * orbSpacing;

    const available = i < axe;

    // Sombra externa.
    graphics
      .circle(x, spec.orbsY + 1, orbRadius + 2)
      .fill({
        color: 0x000000,
        alpha: 0.35,
      });

    // Halo das pedras disponíveis.
    if (available) {
      graphics
        .circle(x, spec.orbsY, orbRadius + 3)
        .fill({
          color: STYLE.gold,
          alpha: 0.16,
        });
    }

    // Corpo da pedra.
    graphics
      .circle(x, spec.orbsY, orbRadius)
      .fill({
        color: available
          ? STYLE.gold
          : STYLE.crystalDark,
      })
      .stroke({
        width: 1.5,
        color: available
          ? STYLE.goldLight
          : STYLE.border,
      });

    // Reflexo superior.
    if (available) {
      graphics
        .ellipse(
          x - 2,
          spec.orbsY - 3,
          orbRadius * 0.42,
          orbRadius * 0.22,
        )
        .fill({
          color: 0xffffff,
          alpha: 0.55,
        });

      graphics
        .circle(x, spec.orbsY, 2)
        .fill({
          color: STYLE.goldLight,
        });
    } else {
      graphics
        .circle(x, spec.orbsY, 2)
        .fill({
          color: 0x80663f,
          alpha: 0.5,
        });
    }
  }
}