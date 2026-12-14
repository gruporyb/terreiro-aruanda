import { Container, Graphics } from "pixi.js";
import { COLORS, FONT } from "../config/constants.js";
import { GAME_STATUS } from "./rules/gameLogic.js";
import { Button } from "./ui/Button.js";
import { createLabel } from "./ui/createLabel.js";

const ENDINGS = {
  [GAME_STATUS.WON]: {
    title: "Axé! A demanda foi desfeita.",
    subtitle: "O terreiro voltou à harmonia.",
  },
  [GAME_STATUS.LOST]: {
    title: "A demanda venceu desta vez.",
    subtitle: "A Harmonia se esgotou. Respire fundo e jogue de novo.",
  },
};

const TONE_COLOR = Object.freeze({ good: COLORS.good, bad: COLORS.demand, neutral: COLORS.textBody });
const DETAIL_LINE_HEIGHT = 16;
const BUTTON = Object.freeze({ width: 200, height: 52, gap: 12 });

/**
 * Tela de fim de partida, com botão de reinício. As informações são empilhadas
 * (título, subtítulo, sacramento, pontos e detalhamento) e os botões descem
 * conforme o tamanho do detalhamento.
 */
export class GameOverlay extends Container {
  #title;
  #subtitle;
  #reward;
  #summary;
  #details;
  #restart;
  #menu;
  #stackTop;
  #detailsTop;

  constructor({ layout, onRestart, onMenu, restartLabel = "Jogar novamente" }) {
    super();
    this.visible = false;

    const centerX = layout.width / 2;
    const top = layout.height * 0.14;
    const wrapWidth = layout.width - 48;
    const centered = { x: centerX, anchorX: 0.5, align: "center", wrapWidth };

    this.#stackTop = top;
    this.#detailsTop = top + 176;
    this.#title = createLabel("", { ...centered, y: top, size: 28, bold: true, font: FONT.display });
    this.#subtitle = createLabel("", { ...centered, y: top + 72, size: 17, color: COLORS.textBody });
    this.#reward = createLabel("", { ...centered, y: top + 118, size: 16, bold: true, color: COLORS.good });
    this.#summary = createLabel("", { ...centered, y: top + 146, size: 17, bold: true });
    this.#details = createLabel("", { ...centered, y: this.#detailsTop, size: 13, color: COLORS.textBody });

    const dim = new Graphics()
      .rect(0, 0, layout.width, layout.height)
      .fill({ color: COLORS.overlay, alpha: 0.94 });
    // Interativo para impedir cliques nos elementos que ficam por baixo.
    dim.eventMode = "static";

    const buttonX = centerX - BUTTON.width / 2;
    this.#restart = new Button({ label: restartLabel, x: buttonX, y: 0, ...BUTTON, onTap: onRestart });
    this.#menu = new Button({ label: "Menu", x: buttonX, y: 0, ...BUTTON, onTap: onMenu });

    this.addChild(dim, this.#title, this.#subtitle, this.#reward, this.#summary, this.#details, this.#restart, this.#menu);
    this.#placeButtons(0);
  }

  /**
   * @param {object} [content]
   * @param {string | null} [content.reward] texto do sacramento (só na vitória)
   * @param {{ title: string, subtitle: string } | null} [content.ending] textos próprios (ex.: duelo online)
   * @param {{ text: string, tone: "good" | "bad" | "neutral" } | null} [content.summary] linha de pontos
   * @param {string[]} [content.details] detalhamento dos pontos, uma parcela por linha
   */
  update(status, { reward = null, ending = null, summary = null, details = [] } = {}) {
    const resolved = ENDINGS[status] && (ending ?? ENDINGS[status]);
    this.visible = Boolean(resolved);
    if (!resolved) return;

    this.#title.text = resolved.title;
    this.#subtitle.text = resolved.subtitle;
    this.#reward.text = status === GAME_STATUS.WON && reward ? reward : "";
    this.#summary.text = summary?.text ?? "";
    this.#summary.style.fill = TONE_COLOR[summary?.tone ?? "neutral"];
    this.#details.text = details.join("\n");
    this.#placeButtons(details.length);
  }

  #placeButtons(detailLines) {
    const detailsHeight = detailLines > 0 ? detailLines * DETAIL_LINE_HEIGHT + BUTTON.gap : 0;
    const y = this.#detailsTop + detailsHeight + BUTTON.gap;
    this.#restart.position.set(this.#restart.x, y);
    this.#menu.position.set(this.#menu.x, y + BUTTON.height + BUTTON.gap);
  }
}
