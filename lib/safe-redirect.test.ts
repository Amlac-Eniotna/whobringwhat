import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "@/lib/safe-redirect";

const FALLBACK = "/mes-listes";

describe("safeRedirectPath", () => {
  it("renvoie la valeur par défaut quand le paramètre est absent ou vide", () => {
    expect(safeRedirectPath(null, FALLBACK)).toBe(FALLBACK);
    expect(safeRedirectPath(undefined, FALLBACK)).toBe(FALLBACK);
    expect(safeRedirectPath("", FALLBACK)).toBe(FALLBACK);
  });

  it("conserve un chemin interne, avec sa query et son ancre", () => {
    expect(safeRedirectPath("/mes-listes", FALLBACK)).toBe("/mes-listes");
    expect(safeRedirectPath("/Ab12_cd-34?x=1#items", FALLBACK)).toBe(
      "/Ab12_cd-34?x=1#items",
    );
  });

  it.each([
    ["URL absolue externe", "https://evil.example/login"],
    ["URL relative au protocole", "//evil.example"],
    ["antislash interprété comme slash", "/\\evil.example"],
    ["tabulation retirée par le navigateur", "/\t/evil.example"],
    ["retour à la ligne retiré par le navigateur", "/\n/evil.example"],
    ["schéma http sans slashs", "http:evil.example"],
    ["URL javascript:", "javascript:alert(1)"],
    ["chemin relatif sans slash initial", "mes-listes"],
  ])("refuse une redirection hors du site (%s)", (_cas, value) => {
    expect(safeRedirectPath(value, FALLBACK)).toBe(FALLBACK);
  });
});
