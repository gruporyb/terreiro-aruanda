import { allOrixasInfo } from "../game/pvp/orixaInfo.js";

/** Lista os Orixás com o que cada um resiste e teme. */
export default function OrixaGuide() {
  return (
    <div className="orixa-guide">
      <p>
        No duelo online, cada pessoa escolhe um Orixá. O elemento dele define a sua proteção: as entidades do elemento
        que ele vence causam metade do dano em você; as do elemento que o vence causam +30%.
      </p>
      <ul>
        {allOrixasInfo().map((orixa) => (
          <li key={orixa.id}>
            <strong>{orixa.name}</strong> ({orixa.element}): {orixa.matchupText}
          </li>
        ))}
      </ul>
    </div>
  );
}
