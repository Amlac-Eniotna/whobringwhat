// Base factice : elle sert uniquement à résoudre la valeur comme le ferait le
// navigateur (tabulations et retours à la ligne supprimés, « \ » traité comme
// « / »…) afin de vérifier que la destination reste sur le site.
const BASE = "https://quiramenequoi.invalid";

/**
 * Valide le paramètre `?redirect=` avant de naviguer. Seuls les chemins
 * internes sont acceptés ; toute URL qui sortirait du site (absolue, relative
 * au protocole, `javascript:`…) est remplacée par `fallback`, pour éviter une
 * redirection ouverte après la connexion.
 */
export function safeRedirectPath(
  value: string | null | undefined,
  fallback: string,
): string {
  if (!value || !value.startsWith("/")) return fallback;

  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return fallback;
    const path = url.pathname + url.search + url.hash;
    // La chaîne renvoyée est analysée une seconde fois par le routeur. Après
    // normalisation des segments « . » et « .. », elle peut commencer par
    // « // » (« /.//evil.example » → « //evil.example ») : ce serait une URL
    // relative au protocole, donc une autre origine.
    if (path.startsWith("//") || new URL(path, BASE).origin !== BASE) {
      return fallback;
    }
    return path;
  } catch {
    return fallback;
  }
}
