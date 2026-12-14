import { Container, Graphics } from "pixi.js";
import { BORDER_WIDTH, COLORS, FONT } from "../../config/constants.js";
import { ORIXAS } from "../../data/orixas.js";
import { ELEMENT_COLORS } from "../elementColors.js";
import { describeOrixa } from "../pvp/orixaInfo.js";
import { Button } from "../ui/Button.js";
import { createLabel } from "../ui/createLabel.js";

const PADDING = 14;
const GAP = 10;
const OPTION_HEIGHT = 52;
const GRID_TOP = 34;
const CONFIRM = Object.freeze({ width: 200, height: 34 });

/** Um Orixá para escolher: nome, elemento e o que ele resiste/teme. */
class OrixaOption extends Container {
  #info;
  #size;
  #background = new Graphics();

  constructor({ info, x, y, width, height, onTap }) {
    super();
    this.#info = info;
    this.#size = { width, height };
    this.position.set(x, y);

    const name = createLabel(`${info.name}  ${info.element}`, {
      size: 14,
      bold: true,
      font: FONT.display,
      color: ELEMENT_COLORS[info.element],
      x: 10,
      y: 6,
    });
    const detail = createLabel(info.matchupText, {
      size: 12,
      color: COLORS.textBody,
      x: 10,
      y: 26,
      wrapWidth: width - 20,
    });
    this.addChild(this.#background, name, detail);

    this.eventMode = "static";
    this.cursor = "pointer";
    this.on("pointertap", () => onTap(info.id));
    this.setState({ isSelected: false, isDisabled: false });
  }

  get id() {
    return this.#info.id;
  }

  setState({ isSelected, isDisabled }) {
    const { width, height } = this.#size;
    this.alpha = isDisabled && !isSelected ? 0.45 : 1;
    this.eventMode = isDisabled ? "none" : "static";
    this.#background
      .clear()
      .roundRect(0, 0, width, height, 10)
      .fill({ color: isSelected ? 0xfffbeb : COLORS.cardFill })
      .stroke({
        width: isSelected ? BORDER_WIDTH.active : BORDER_WIDTH.idle,
        color: isSelected ? COLORS.axe : COLORS.borderIdle,
      });
  }
}

/**
 * Escolha do Orixá no início do duelo: ocupa a mesa. Toque num Orixá para
 * marcá-lo e confirme. Depois de confirmado, mostra a espera pelo oponente.
 */
export class OrixaPanel extends Container {
  #options;
  #confirm;
  #status;
  #selectedId = null;
  #onConfirm;

  /** @param {{ layout: object, onConfirm: (orixaId: string) => void }} options */
  constructor({ layout, onConfirm }) {
    super();
    const { x, y, width, height } = layout.table;
    this.visible = false;
    this.#onConfirm = onConfirm;

    const background = new Graphics()
      .roundRect(x, y, width, height, layout.table.radius)
      .fill({ color: 0xffffff, alpha: 0.98 })
      .stroke({ width: 2, color: COLORS.axe });
    const title = createLabel("Escolha o seu Orixá", { size: 15, bold: true, x: x + PADDING, y: y + 8 });

    const optionWidth = (width - PADDING * 2 - GAP) / 2;
    this.#options = ORIXAS.map((orixa, index) =>
      new OrixaOption({
        info: describeOrixa(orixa),
        x: x + PADDING + (index % 2) * (optionWidth + GAP),
        y: y + GRID_TOP + Math.floor(index / 2) * (OPTION_HEIGHT + GAP),
        width: optionWidth,
        height: OPTION_HEIGHT,
        onTap: (id) => this.#select(id),
      }),
    );

    this.#confirm = new Button({
      label: "Confirmar Orixá",
      x: x + (width - CONFIRM.width) / 2,
      y: y + height - CONFIRM.height - 8,
      ...CONFIRM,
      onTap: () => this.#selectedId && this.#onConfirm(this.#selectedId),
    });
    this.#status = createLabel("", {
      size: 14,
      color: COLORS.textBody,
      x: x + width / 2,
      y: y + height - CONFIRM.height - 4,
      anchorX: 0.5,
      align: "center",
      wrapWidth: width - PADDING * 2,
    });

    this.addChild(background, title, ...this.#options, this.#confirm, this.#status);
  }

  /** @param {{ confirmedId: string | null }} state Orixá já confirmado (null = ainda escolhendo) */
  show({ confirmedId }) {
    this.visible = true;
    const isConfirmed = confirmedId !== null;
    if (isConfirmed) this.#selectedId = confirmedId;

    for (const option of this.#options) {
      option.setState({ isSelected: option.id === this.#selectedId, isDisabled: isConfirmed });
    }
    this.#confirm.visible = !isConfirmed;
    this.#confirm.setEnabled(this.#selectedId !== null);
    this.#status.text = isConfirmed ? `Você escolheu ${describeOrixa(confirmedId).name}. Aguardando o oponente...` : "";
  }

  hide() {
    this.visible = false;
  }

  #select(orixaId) {
    this.#selectedId = orixaId;
    this.show({ confirmedId: null });
  }
}
