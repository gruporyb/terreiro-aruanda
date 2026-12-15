
import { Container, Graphics } from "pixi.js";
import { BORDER_WIDTH, COLORS, FONT } from "../config/constants.js";
import { createLabel } from "./ui/createLabel.js";

const GOLD = 0xc69b50;
const GOLD_LIGHT = 0xe5c987;
const GOLD_DARK = 0x765326;
const WOOD = 0x17110e;
const WOOD_LIGHT = 0x261a14;
const WOOD_INNER = 0x1d1511;

const STYLE_BY_HIGHLIGHT = {
  idle: {
    border: GOLD_DARK,
    fill: WOOD,
    fillAlpha: 0,
    borderWidth: BORDER_WIDTH.idle,
  },
  valid: {
    border: COLORS.borderActive,
    fill: COLORS.borderActive,
    fillAlpha: 0.09,
    borderWidth: BORDER_WIDTH.active,
  },
  blocked: {
    border: COLORS.borderBlocked,
    fill: COLORS.borderBlocked,
    fillAlpha: 0.08,
    borderWidth: BORDER_WIDTH.active,
  },
};

function drawDiamond(graphics, x, y, radius, color, alpha = 1) {
  graphics
    .moveTo(x, y - radius)
    .lineTo(x + radius, y)
    .lineTo(x, y + radius)
    .lineTo(x - radius, y)
    .closePath()
    .stroke({ color, width: 1, alpha });
}

function drawCornerOrnament(graphics, x, y, directionX, directionY) {
  const length = 22;
  const inset = 10;

  graphics
    .moveTo(x + directionX * inset, y)
    .lineTo(x + directionX * (inset + length), y)
    .moveTo(x, y + directionY * inset)
    .lineTo(x, y + directionY * (inset + length))
    .stroke({ color: GOLD, width: 1.5, alpha: 0.85 });

  drawDiamond(graphics, x + directionX * 7, y + directionY * 7, 3, GOLD_LIGHT, 0.9);
}

/** Arena ritualística: área onde as cartas são invocadas e consumidas. */
export class DropZone extends Container {
  #table;
  #background = new Graphics();
  #ornaments = new Graphics();
  #seal = new Graphics();
  #frame = new Graphics();
  #hint;

  constructor(table) {
    super();
    this.#table = table;

    this.#hint = createLabel("A GIRA\nSOLTE UMA CARTA PARA INVOCAR", {
      size: 15,
      bold: true,
      font: FONT.display,
      color: GOLD_LIGHT,
      x: table.center.x,
      y: table.center.y,
      anchorX: 0.5,
      anchorY: 0.5,
      align: "center",
      wrapWidth: table.width - 90,
    });

    this.addChild(
      this.#background,
      this.#ornaments,
      this.#seal,
      this.#frame,
      this.#hint,
    );

    this.#drawBoard();
    this.setHighlight("idle");
  }

  #drawBoard() {
    const { x, y, width, height, radius, center } = this.#table;
    const cx = center.x;
    const cy = center.y;

    // 1. Base de madeira escura.
    this.#background
      .clear()
      .roundRect(x, y, width, height, radius)
      .fill({ color: WOOD })
      .roundRect(x + 4, y + 4, width - 8, height - 8, Math.max(4, radius - 4))
      .fill({ color: WOOD_LIGHT })
      .roundRect(x + 8, y + 8, width - 16, height - 16, Math.max(3, radius - 7))
      .fill({ color: WOOD_INNER });

    // 2. Moldura dupla e detalhes de acabamento.
    this.#ornaments
      .clear()
      .roundRect(x + 5, y + 5, width - 10, height - 10, Math.max(3, radius - 5))
      .stroke({ color: GOLD_DARK, width: 1.5, alpha: 0.95 })
      .roundRect(x + 10, y + 10, width - 20, height - 20, Math.max(3, radius - 8))
      .stroke({ color: GOLD, width: 0.8, alpha: 0.45 });

    // 3. Filetes laterais.
    const sideInset = 28;
    const sideY = cy;
    for (const side of [-1, 1]) {
      const sx = side < 0 ? x + sideInset : x + width - sideInset;
      this.#ornaments
        .moveTo(sx, y + 24)
        .lineTo(sx, y + height - 24)
        .stroke({ color: GOLD_DARK, width: 1, alpha: 0.55 });

      drawDiamond(this.#ornaments, sx, sideY, 5, GOLD, 0.8);
    }

    // 4. Ornamentos nos quatro cantos.
    drawCornerOrnament(this.#ornaments, x + 12, y + 12, 1, 1);
    drawCornerOrnament(this.#ornaments, x + width - 12, y + 12, -1, 1);
    drawCornerOrnament(this.#ornaments, x + 12, y + height - 12, 1, -1);
    drawCornerOrnament(this.#ornaments, x + width - 12, y + height - 12, -1, -1);

    // 5. Disco central da Gira.
    const outerRadius = Math.min(height * 0.39, width * 0.19);
    const middleRadius = outerRadius * 0.82;
    const innerRadius = outerRadius * 0.62;

    this.#seal
      .clear()
      .circle(cx, cy, outerRadius + 10)
      .stroke({ color: GOLD_DARK, width: 1.4, alpha: 0.8 })
      .circle(cx, cy, outerRadius + 5)
      .stroke({ color: GOLD, width: 0.8, alpha: 0.5 })
      .circle(cx, cy, outerRadius)
      .fill({ color: WOOD, alpha: 0.8 })
      .stroke({ color: GOLD, width: 2, alpha: 0.9 })
      .circle(cx, cy, middleRadius)
      .stroke({ color: GOLD_DARK, width: 1.2, alpha: 0.95 })
      .circle(cx, cy, innerRadius)
      .stroke({ color: GOLD, width: 0.8, alpha: 0.7 });

    // 6. Raios e marcas rituais em volta do centro.
    for (let i = 0; i < 16; i++) {
      const angle = (Math.PI * 2 * i) / 16;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      const innerX = cx + cos * (outerRadius + 1);
      const innerY = cy + sin * (outerRadius + 1);
      const outerX = cx + cos * (outerRadius + 7);
      const outerY = cy + sin * (outerRadius + 7);

      this.#seal
        .moveTo(innerX, innerY)
        .lineTo(outerX, outerY)
        .stroke({ color: GOLD_LIGHT, width: 1, alpha: 0.7 });

      const markX = cx + cos * (middleRadius + innerRadius) / 2;
      const markY = cy + sin * (middleRadius + innerRadius) / 2;

      drawDiamond(this.#seal, markX, markY, 3, GOLD_LIGHT, 0.75);
    }

    // 7. Quatro pontos cardeais.
    for (let i = 0; i < 4; i++) {
      const angle = (Math.PI / 2) * i;
      const px = cx + Math.cos(angle) * outerRadius;
      const py = cy + Math.sin(angle) * outerRadius;

      this.#seal
        .circle(px, py, 3.2)
        .fill({ color: GOLD_LIGHT });
    }

    // 8. Pequenos detalhes ornamentais na borda superior e inferior.
    for (let i = 0; i < 7; i++) {
      const px = x + width * (i + 1) / 8;

      drawDiamond(this.#ornaments, px, y + 6, 2.5, GOLD, 0.65);
      drawDiamond(this.#ornaments, px, y + height - 6, 2.5, GOLD, 0.65);
    }
  }

  setHintVisible(isVisible) {
    this.#hint.visible = isVisible;
  }

  get center() {
    return this.#table.center;
  }

  containsPoint({ x, y }) {
    const { x: left, y: top, width, height } = this.#table;

    return (
      x >= left &&
      x <= left + width &&
      y >= top &&
      y <= top + height
    );
  }

  /** @param {"idle"|"valid"|"blocked"} kind */
  setHighlight(kind) {
    const style = STYLE_BY_HIGHLIGHT[kind];
    if (!style) return;

    const { x, y, width, height, radius } = this.#table;

    this.#frame
      .clear()
      .roundRect(x + 2, y + 2, width - 4, height - 4, Math.max(3, radius - 2))
      .fill({ color: style.fill, alpha: style.fillAlpha })
      .stroke({
        width: style.borderWidth,
        color: style.border,
        alpha: kind === "idle" ? 0.75 : 1,
      });

    if (kind !== "idle") {
      const center = this.#table.center;
      this.#frame
        .circle(center.x, center.y, Math.min(height * 0.39, width * 0.19) + 12)
        .stroke({ color: style.border, width: 2, alpha: 0.85 });
    }
  }
}