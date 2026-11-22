// Déclenche la purge des listes de plus de deux ans (route /api/cron/purge).
// Sur le VPS, où vercel.json n'a aucun effet, c'est la tâche planifiée Coolify
// qui lance ce script, dans le conteneur de l'app.

async function purge() {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET est absent ou vide : purge non lancée.");
    return 1;
  }

  const url = `http://127.0.0.1:${process.env.PORT || 3000}/api/cron/purge`;
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${secret}` },
      redirect: "manual", // une redirection est un échec, on ne la suit pas
    });
    console.log(`HTTP ${response.status} ${await response.text()}`);
    return response.ok ? 0 : 1;
  } catch (error) {
    // Le message de fetch peut citer l'en-tête, donc le secret : on n'affiche
    // que sa cause réseau (ECONNREFUSED…) ou, à défaut, le nom de l'erreur.
    const reason = error.cause?.message ?? error.name;
    console.error(`Purge impossible sur ${url} : ${reason}`);
    return 1;
  }
}

process.exitCode = await purge();
