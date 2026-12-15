
import { Container, Graphics } from "pixi.js";
import { COLORS, FONT } from "../config/constants.js";
import { ELEMENT_COLORS } from "./elementColors.js";
import { MATCHUP_LABEL, getMatchupSummary } from "./rules/elements.js";
import { getDemandAttack } from "./rules/gameLogic.js";
import { drawAxeOrbs, drawResourceBar } from "./ui/resourceBars.js";
import { createLabel } from "./ui/createLabel.js";

const PALETTE = {
  panel: 0x17130f,
  panelInner: 0x211a13,
  gold: 0xc99b4a,
  goldLight: 0xf1d18b,
  goldDark: 0x765326,
  text: 0xf5e8ca,
  muted: 0xb5a486,
  divider: 0x6f5632,
};

const LABEL_SIZE = 14;
const VALUE_SIZE = 16;

/**
 * HUD temática do Terreiro de Aruanda.
 * Mantém os dados e comportamentos da HUD original.
 */
export class Hud extends Container {
  #hud;
  #frame = new Graphics();
  #bars = new Graphics();
  #harmony;
  #demand;
  #matchup;
  #axe;
  #turn;
  #shield;
  #attack;
  #message;

  constructor(layout) {
    super();

    const { hud, message } = layout;
    this.#hud = hud;

    const labelAt = (spec, options = {}) =>
      createLabel("", {
        size: LABEL_SIZE,
        font: FONT.body,
        color: PALETTE.text,
        x: spec.x,
        y: spec.y,
        anchorX: spec.anchorX ?? 0,
        ...options,
      });

    this.#harmony = labelAt(hud.harmony, {
      size: VALUE_SIZE,
      bold: true,
    });

    this.#demand = labelAt(hud.demand, {
      size: VALUE_SIZE,
      bold: true,
    });

    this.#matchup = labelAt(hud.demand.matchup, {
      size: 11,
      color: PALETTE.muted,
    });

    this.#axe = labelAt(hud.axe, {
      size: 16,
      bold: true,
      anchorX: 0.5,
      color: PALETTE.goldLight,
    });

    this.#turn = labelAt(hud.turn, {
      size: 13,
      color: PALETTE.goldLight,
    });

    this.#shield = labelAt(hud.shield, {
      size: 12,
      color: PALETTE.text,
    });

    this.#attack = labelAt(hud.attack, {
      size: 12,
      color: PALETTE.text,
    });

    this.#message = createLabel("", {
      size: 15,
      color: PALETTE.text,
      font: FONT.body,
      x: message.x,
      y: message.y,
      anchorX: 0.5,
      anchorY: 0.5,
      align: "center",
      wrapWidth: message.wrapWidth,
    });

    this.addChild(
      this.#frame,
      this.#bars,
      this.#harmony,
      this.#demand,
      this.#matchup,
      this.#axe,
      this.#turn,
      this.#shield,
      this.#attack,
      this.#message,
    );

    this.#drawFrame();
  }

  #drawPanel(graphics, x, y, width, height) {
    graphics
      .roundRect(x, y, width, height, 12)
      .fill({ color: PALETTE.panel, alpha: 0.96 })
      .stroke({ width: 1.5, color: PALETTE.goldDark, alpha: 0.95 });

    graphics
      .roundRect(x + 4, y + 4, width - 8, height - 8, 9)
      .stroke({ width: 1, color: PALETTE.divider, alpha: 0.65 });
  }

  #drawFrame() {
    const graphics = this.#frame.clear();
    const hud = this.#hud;

    if (this.parent) {
      // A posição é calculada pelo layout lógico da tela.
    }

    const harmony = hud.harmony;
    const demand = hud.demand;
    const axe = hud.axe;

    if (harmony.barWidth === demand.barWidth &&
        harmony.barY === demand.barY) {
      // Paisagem: três painéis independentes.
      this.#drawPanel(
        graphics,
        harmony.barX - 10,
        2,
        harmony.barWidth + 20,
        66,
      );

      this.#drawPanel(
        graphics,
        demand.barX - 10,
        2,
        demand.barWidth + 20,
        66,
      );

      this.#drawPanel(
        graphics,
        axe.orbsX - 94,
        2,
        188,
        66,
      );
    } else {
      // Retrato: painel superior único.
      this.#drawPanel(graphics, 12, 2, 456, 162);

      graphics
        .moveTo(28, 53)
        .lineTo(452, 53)
        .stroke({ width: 1, color: PALETTE.divider, alpha: 0.55 });

      graphics
        .moveTo(28, 99)
        .lineTo(452, 99)
        .stroke({ width: 1, color: PALETTE.divider, alpha: 0.55 });
    }

    // Pequenos detalhes ornamentais nas extremidades.
    const width = harmony.barX < demand.barX
      ? demand.barX + demand.barWidth + 10
      : 480;

    graphics
      .circle(20, 12, 2)
      .fill({ color: PALETTE.gold });

    graphics
      .circle(width - 20, 12, 2)
      .fill({ color: PALETTE.gold });
  }

  update(state) {
    this.#harmony.text =
      `HARMONIA  ${state.harmony}/${state.ruleset.maxHarmony}`;

    const { name, element, health, maxHealth } = state.demand;
    const { weakTo, resists } = getMatchupSummary(element);

    this.#demand.text =
      `${name.toUpperCase()}  ${health}/${maxHealth}`;

    this.#demand.style.fill = ELEMENT_COLORS[element];

    this.#matchup.text =
      `${weakTo} ${MATCHUP_LABEL.strong}  ·  ${resists} ${MATCHUP_LABEL.weak}`;

    this.#axe.text = `AXÉ  ${state.axe}/${state.maxAxe}`;
    this.#turn.text = `GIRO ${state.turn}`;
    this.#shield.text = `Proteção: ${state.shield}`;
    this.#attack.text = `Próximo ataque: ${getDemandAttack(state)}`;

    this.showMessage(state.message);
    this.#drawBars(state);
  }

  showMessage(text) {
    this.#message.text = text;
  }

  #drawBars(state) {
    const bars = this.#bars.clear();

    drawResourceBar(
      bars,
      this.#hud,
      this.#hud.harmony,
      state.harmony / state.ruleset.maxHarmony,
      COLORS.harmony,
    );

    drawResourceBar(
      bars,
      this.#hud,
      this.#hud.demand,
      state.demand.health / state.demand.maxHealth,
      COLORS.demand,
    );

    drawAxeOrbs(
      bars,
      this.#hud,
      state.axe,
      state.maxAxe,
    );
  }
}