import { describe, expect, it } from "vitest";
import { ELEMENT } from "../../data/cardCatalog.js";
import { allOrixasInfo, describeOrixa } from "./orixaInfo.js";

describe("describeOrixa", () => {
  it("Iemanjá (Água): resiste a Fogo e teme Ar", () => {
    expect(describeOrixa("iemanja")).toMatchObject({ name: "Iemanjá", element: ELEMENT.AGUA, resists: ELEMENT.FOGO, weakTo: ELEMENT.AR, matchupText: "Resiste a Fogo. Teme Ar." });
  });

  it("Xangô (Fogo): resiste a Terra e teme Água", () => {
    expect(describeOrixa("xango")).toMatchObject({ element: ELEMENT.FOGO, resists: ELEMENT.TERRA, weakTo: ELEMENT.AGUA });
  });

  it("aceita o objeto ou o id; id desconhecido dá null", () => {
    expect(describeOrixa("iansa").element).toBe(ELEMENT.AR);
    expect(describeOrixa("zeus")).toBe(null);
  });

  it("todo Orixá resiste a um elemento e teme outro, diferentes entre si e do próprio", () => {
    for (const info of allOrixasInfo()) {
      expect(new Set([info.element, info.resists, info.weakTo]).size).toBe(3);
    }
  });
});
