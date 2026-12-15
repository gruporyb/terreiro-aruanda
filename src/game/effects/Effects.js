
import { Container, Graphics } from "pixi.js";
import { COLORS, FONT } from "../../config/constants.js";
import { ELEMENT_COLORS } from "../elementColors.js";
import { createLabel } from "../ui/createLabel.js";
import { advanceParticles, createBurst, particleAlpha, shakeOffset } from "./particles.js";
import { Timeline } from "./timeline.js";

const FLOAT_TEXT_MS = 1000;
const FLOAT_TEXT_RISE_PX_PER_S = 48;
const MAX_PARTICLES = 400;
const RITUAL_DURATION_MS = 760;

/**
 * Camada de efeitos especiais: partículas, invocação ritualística,
 * textos flutuantes, clarão de tela e tremor.
 */
export class Effects extends Container {
  #layout;
  #shakeTarget;
  #rng;
  #timeline = new Timeline();
  #particleLayer = new Graphics();
  #ritualLayer = new Graphics();
  #flashLayer = new Graphics();
  #particles = [];
  #floatingTexts = [];
  #rituals = [];
  #flash = null;
  #shake = null;

  constructor({ layout, shakeTarget, rng = Math.random }) {
    super();
    this.#layout = layout;
    this.#shakeTarget = shakeTarget;
    this.#rng = rng;
    this.addChild(this.#flashLayer, this.#ritualLayer, this.#particleLayer);
  }

  after(delayMs, callback) {
    this.#timeline.after(delayMs, callback);
  }

  burst(options) {
    const created = createBurst(options, this.#rng);
    this.#particles = [...this.#particles, ...created].slice(-MAX_PARTICLES);
  }

  /**
   * Invocação: pulsa a Gira e lança energia na direção da Demanda.
   * Não cria cartas ou objetos permanentes na arena.
   */
  invoke({ from, to, color }) {
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const distance = Math.hypot(to.x - from.x, to.y - from.y);

    this.#rituals.push({
      x: from.x,
      y: from.y,
      color,
      elapsed: 0,
      duration: RITUAL_DURATION_MS,
    });

    // Três ondas concêntricas, com pequenos atrasos entre elas.
    this.after(90, () => this.#rituals.push({
      x: from.x,
      y: from.y,
      color,
      elapsed: 0,
      duration: RITUAL_DURATION_MS * 0.82,
    }));
    this.after(190, () => this.#rituals.push({
      x: from.x,
      y: from.y,
      color: COLORS.axe,
      elapsed: 0,
      duration: RITUAL_DURATION_MS * 0.68,
    }));

    // Explosão inicial na Gira.
    this.burst({
      ...from,
      color,
      count: 30,
      speed: 175,
      life: 650,
      size: 4,
      gravity: -12,
    });

    // Feixe de partículas em direção à Demanda.
    this.burst({
      x: from.x,
      y: from.y,
      color,
      count: Math.max(18, Math.min(34, Math.round(distance / 15))),
      speed: Math.max(260, distance / 0.52),
      life: 540,
      size: 3.5,
      gravity: 0,
      direction: angle,
      spread: 0.22,
    });
  }

  floatText(text, { x, y, color = COLORS.textTitle, size = 24 }) {
    const label = createLabel(text, {
      size,
      bold: true,
      font: FONT.display,
      color,
      x,
      y,
      anchorX: 0.5,
      anchorY: 0.5,
    });
    this.addChild(label);
    this.#floatingTexts.push({ label, elapsed: 0 });
  }

  flash(color, alpha = 0.25, durationMs = 450) {
    this.#flash = { color, alpha, elapsed: 0, duration: durationMs };
  }

  shake(strength = 7, durationMs = 380) {
    this.#shake = { strength, duration: durationMs, elapsed: 0 };
  }

  confetti() {
    const colors = [...Object.values(ELEMENT_COLORS), COLORS.axe, COLORS.good];
    const columns = 6;
    for (let i = 0; i < columns; i++) {
      this.burst({
        x: ((i + 0.5) * this.#layout.width) / columns,
        y: -10,
        color: colors[i % colors.length],
        count: 36,
        speed: 260,
        life: 1800,
        size: 5,
        gravity: 420,
        direction: Math.PI / 2,
        spread: Math.PI * 0.9,
      });
    }
  }

  tick({ deltaMS }) {
    this.#timeline.tick(deltaMS);
    this.#updateRituals(deltaMS);
    this.#updateParticles(deltaMS);
    this.#updateTexts(deltaMS);
    this.#updateFlash(deltaMS);
    this.#updateShake(deltaMS);
  }

  #updateRituals(deltaMS) {
    const layer = this.#ritualLayer.clear();

    this.#rituals = this.#rituals.filter((ritual) => {
      ritual.elapsed += deltaMS;
      const progress = ritual.elapsed / ritual.duration;
      if (progress >= 1) return false;

      const eased = 1 - (1 - progress) ** 2;
      const radius = 18 + eased * 112;
      const alpha = (1 - progress) * 0.8;

      // Anel externo.
      layer
        .circle(ritual.x, ritual.y, radius)
        .stroke({ width: 2.5 * (1 - progress * 0.45), color: ritual.color, alpha });

      // Anel interno, mais fino e luminoso.
      layer
        .circle(ritual.x, ritual.y, radius * 0.72)
        .stroke({ width: 1.2, color: COLORS.axe, alpha: alpha * 0.7 });

      // Quatro marcas orbitais.
      for (let i = 0; i < 4; i++) {
        const angle = progress * Math.PI * 1.4 + (Math.PI / 2) * i;
        const x = ritual.x + Math.cos(angle) * radius;
        const y = ritual.y + Math.sin(angle) * radius;
        layer
          .circle(x, y, 3.2 * (1 - progress * 0.35))
          .fill({ color: ritual.color, alpha });
      }

      return true;
    });
  }

  #updateParticles(deltaMS) {
    this.#particles = advanceParticles(this.#particles, deltaMS);
    const layer = this.#particleLayer.clear();

    for (const particle of this.#particles) {
      const alpha = particleAlpha(particle);
      layer
        .circle(particle.x, particle.y, particle.size * (0.4 + 0.6 * alpha))
        .fill({ color: particle.color, alpha });
    }
  }

  #updateTexts(deltaMS) {
    this.#floatingTexts = this.#floatingTexts.filter((item) => {
      item.elapsed += deltaMS;
      const progress = item.elapsed / FLOAT_TEXT_MS;

      if (progress >= 1) {
        this.removeChild(item.label);
        item.label.destroy();
        return false;
      }

      item.label.y -= (FLOAT_TEXT_RISE_PX_PER_S * deltaMS) / 1000;
      item.label.alpha = progress < 0.6 ? 1 : 1 - (progress - 0.6) / 0.4;
      return true;
    });
  }

  #updateFlash(deltaMS) {
    const layer = this.#flashLayer.clear();
    if (!this.#flash) return;

    this.#flash.elapsed += deltaMS;
    const remaining = 1 - this.#flash.elapsed / this.#flash.duration;

    if (remaining <= 0) {
      this.#flash = null;
      return;
    }

    layer
      .rect(0, 0, this.#layout.width, this.#layout.height)
      .fill({ color: this.#flash.color, alpha: this.#flash.alpha * remaining });
  }

  #updateShake(deltaMS) {
    if (!this.#shake) return;

    this.#shake.elapsed += deltaMS;
    const { x, y } = shakeOffset(
      this.#shake.elapsed,
      this.#shake.duration,
      this.#shake.strength,
      this.#rng,
    );

    this.#shakeTarget.position.set(x, y);
    if (this.#shake.elapsed >= this.#shake.duration) {
      this.#shakeTarget.position.set(0, 0);
      this.#shake = null;
    }
  }
}