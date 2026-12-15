
import { Container, Graphics } from "pixi.js";

const COLORS = {
  void: 0x100d0c,
  background: 0x19120f,
  wood: 0x211711,
  woodLight: 0x302016,
  gold: 0x98713b,
  goldLight: 0xd4b477,
  goldDark: 0x624522,
  amber: 0xd18b36,
  shadow: 0x000000,
};

/**
 * Cenário externo da arena.
 *
 * É puramente visual: não altera a área de arraste nem as regras da Gira.
 */
export class BoardBackground extends Container {
  #graphics = new Graphics();

  constructor(layout) {
    super();

    this.addChild(this.#graphics);
    this.#draw(layout);
  }

  #draw(layout) {
    const g = this.#graphics;
    const { width, height, table, isPortrait } = layout;

    const cx = table.center.x;
    const cy = table.center.y;

    const outerX = Math.max(12, table.x - 30);
    const outerY = Math.max(12, table.y - 26);
    const outerWidth = Math.min(width - outerX * 2, table.width + 60);
    const outerHeight = table.height + 52;

    // ------------------------------------------------------------
    // 1. Fundo profundo da arena
    // ------------------------------------------------------------

    g.rect(0, 0, width, height)
      .fill({ color: COLORS.void });

    // Painel central de madeira escura.
    g.roundRect(8, 8, width - 16, height - 16, 18)
      .fill({ color: COLORS.background });

    g.roundRect(13, 13, width - 26, height - 26, 15)
      .stroke({ color: COLORS.goldDark, width: 1, alpha: 0.55 });

    // Filetes discretos no fundo, criando textura de madeira.
    for (let i = 0; i < 18; i++) {
      const y = 30 + i * ((height - 60) / 18);

      g.moveTo(20, y)
        .lineTo(width - 20, y)
        .stroke({
          color: COLORS.woodLight,
          width: 1,
          alpha: i % 3 === 0 ? 0.17 : 0.07,
        });
    }

    // Pequenos detalhes geométricos laterais.
    const sideX = isPortrait ? 20 : 24;
    const sideY = Math.max(outerY + outerHeight + 24, 360);

    for (const x of [sideX, width - sideX]) {
      for (let i = 0; i < 3; i++) {
        const y = sideY + i * 22;

        if (y > height - 30) continue;

        g.circle(x, y, 2.5)
          .fill({ color: COLORS.gold, alpha: 0.55 });

        g.circle(x, y, 7)
          .stroke({ color: COLORS.goldDark, width: 1, alpha: 0.25 });
      }
    }

    // ------------------------------------------------------------
    // 2. Halo de iluminação atrás da Gira
    // ------------------------------------------------------------

    g.ellipse(cx, cy, table.width * 0.68, table.height * 0.9)
      .fill({ color: COLORS.amber, alpha: 0.035 });

    g.ellipse(cx, cy, table.width * 0.55, table.height * 0.72)
      .fill({ color: COLORS.amber, alpha: 0.035 });

    g.ellipse(cx, cy, table.width * 0.44, table.height * 0.56)
      .stroke({ color: COLORS.gold, width: 1, alpha: 0.16 });

    // ------------------------------------------------------------
    // 3. Plataforma externa da arena
    // ------------------------------------------------------------

    // Sombra projetada.
    g.roundRect(
      outerX + 5,
      outerY + 8,
      outerWidth,
      outerHeight,
      20,
    ).fill({ color: COLORS.shadow, alpha: 0.55 });

    // Corpo principal.
    g.roundRect(outerX, outerY, outerWidth, outerHeight, 20)
      .fill({ color: COLORS.wood });

    // Camada intermediária.
    g.roundRect(
      outerX + 5,
      outerY + 5,
      outerWidth - 10,
      outerHeight - 10,
      16,
    )
      .fill({ color: COLORS.background })
      .stroke({ color: COLORS.goldDark, width: 2, alpha: 0.85 });

    // Filete interno.
    g.roundRect(
      outerX + 11,
      outerY + 11,
      outerWidth - 22,
      outerHeight - 22,
      12,
    ).stroke({
      color: COLORS.gold,
      width: 1,
      alpha: 0.55,
    });

    // ------------------------------------------------------------
    // 4. Acabamento lateral da plataforma
    // ------------------------------------------------------------

    const railY = outerY + 19;
    const railHeight = outerHeight - 38;

    for (const side of ["left", "right"]) {
      const x = side === "left"
        ? outerX + 15
        : outerX + outerWidth - 15;

      g.moveTo(x, railY)
        .lineTo(x, railY + railHeight)
        .stroke({
          color: COLORS.goldDark,
          width: 2,
          alpha: 0.7,
        });

      g.moveTo(x + (side === "left" ? 4 : -4), railY + 12)
        .lineTo(x + (side === "left" ? 4 : -4), railY + railHeight - 12)
        .stroke({
          color: COLORS.goldLight,
          width: 1,
          alpha: 0.25,
        });
    }

    // ------------------------------------------------------------
    // 5. Ornamentação dos quatro cantos
    // ------------------------------------------------------------

    const corners = [
      [outerX + 20, outerY + 20, 1, 1],
      [outerX + outerWidth - 20, outerY + 20, -1, 1],
      [outerX + 20, outerY + outerHeight - 20, 1, -1],
      [outerX + outerWidth - 20, outerY + outerHeight - 20, -1, -1],
    ];

    for (const [x, y, dx, dy] of corners) {
      this.#drawCorner(g, x, y, dx, dy);
    }

    // ------------------------------------------------------------
    // 6. Marcas ornamentais no eixo superior e inferior
    // ------------------------------------------------------------

    const ornamentX = cx;
    const topY = outerY + 2;
    const bottomY = outerY + outerHeight - 2;

    for (const y of [topY, bottomY]) {
      g.moveTo(ornamentX - 34, y)
        .lineTo(ornamentX - 10, y)
        .stroke({ color: COLORS.gold, width: 1, alpha: 0.65 });

      g.moveTo(ornamentX + 10, y)
        .lineTo(ornamentX + 34, y)
        .stroke({ color: COLORS.gold, width: 1, alpha: 0.65 });

      g.circle(ornamentX, y, 3)
        .fill({ color: COLORS.goldLight, alpha: 0.85 });

      g.circle(ornamentX, y, 7)
        .stroke({ color: COLORS.gold, width: 1, alpha: 0.45 });
    }

    // ------------------------------------------------------------
    // 7. Pequenos pontos de luz ambiente
    // ------------------------------------------------------------

    const lights = [
      [outerX + 9, cy],
      [outerX + outerWidth - 9, cy],
      [cx, outerY + 9],
      [cx, outerY + outerHeight - 9],
    ];

    for (const [x, y] of lights) {
      g.circle(x, y, 5)
        .fill({ color: COLORS.amber, alpha: 0.14 });

      g.circle(x, y, 2)
        .fill({ color: COLORS.goldLight, alpha: 0.8 });
    }

    // ------------------------------------------------------------
    // 8. Vinheta inferior para dar profundidade
    // ------------------------------------------------------------

    g.rect(16, height - 42, width - 32, 24)
      .fill({ color: COLORS.shadow, alpha: 0.12 });
  }

  #drawCorner(g, x, y, dx, dy) {
    const length = 18;

    g.moveTo(x, y + dy * length)
      .lineTo(x, y)
      .lineTo(x + dx * length, y)
      .stroke({
        color: COLORS.goldLight,
        width: 2,
        alpha: 0.8,
      });

    g.moveTo(x + dx * 5, y + dy * 5)
      .lineTo(x + dx * 12, y + dy * 5)
      .lineTo(x + dx * 12, y + dy * 12)
      .stroke({
        color: COLORS.gold,
        width: 1,
        alpha: 0.55,
      });

    g.circle(x, y, 2.5)
      .fill({ color: COLORS.goldLight });
  }
}