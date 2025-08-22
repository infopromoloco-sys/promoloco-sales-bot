# Promoloco Sales Bot

Ce dépôt contient un bot Discord écrit en Node.js qui comptabilise les ventes postées dans un salon Discord et publie chaque jour, à 21 h (heure du Québec), le TOP 3 des meilleurs vendeurs. Il fournit également une commande slash `/top3` qui permet d’afficher instantanément le classement du jour.

## Fonctionnalités

- **Analyse des messages de ventes** : le bot écoute uniquement les messages dans le salon dont l’ID est défini par la variable `SALES_CHANNEL_ID`. Un message est considéré comme une vente s’il correspond à l’un des formats suivants : `+5 (1200$)`, `5 (1 200$)`, `5(1,200$)`, `+3 (1.200$)`, etc. Le premier nombre représente le nombre de ventes ; le nombre entre parenthèses représente le chiffre d’affaires en dollars (les espaces, virgules ou points sont tolérés comme séparateurs de milliers).
- **Agrégation quotidienne par utilisateur** : pour chaque jour (fuseau horaire `America/Toronto`), le bot conserve uniquement l’entrée ayant le chiffre d’affaires le plus élevé pour chaque utilisateur (en cas d’égalité, la plus récente est conservée).
- **Classement quotidien** : tous les jours à 21 h, un message est envoyé dans le salon défini pour annoncer le TOP 3 des vendeurs, suivi du chiffre d’affaires total de la journée. Si aucune donnée n’a été recueillie, un message indiquant « Aucune donnée de ventes aujourd’hui » est envoyé.
- **Commande slash `/top3`** : permet d’afficher à tout moment le classement du jour dans le même format que le message programmé.
- **Persistance** : les données sont enregistrées dans le fichier `data/sales.json`. Seuls les 14 derniers jours sont conservés.

## Pré-requis

- Node 18 ou plus.
- Un bot Discord configuré avec les permissions « Guilds », « GuildMessages » et « MessageContent ». Le token du bot doit être fourni via la variable d’environnement `DISCORD_TOKEN`.

## Installation et exécution locale

```bash
git clone <ce dépôt>
cd sales-bot
npm install

# Copier les variables d’environnement dans un fichier .env (facultatif)
cat > .env <<'EOF'
DISCORD_TOKEN=VotreJetonDiscord
GUILD_ID=1129848544925331468
SALES_CHANNEL_ID=1129850204812755105
TZ=America/Toronto
EOF

npm start
```

À la première exécution, le bot enregistre automatiquement la commande slash `/top3` pour la guilde indiquée. Vous devriez voir apparaître la commande dans Discord quelques secondes après le démarrage.

## Déploiement sur Railway

1. Créez un compte gratuit sur [railway.app](https://railway.app/) et ouvrez un nouveau projet.
2. Importez ce dépôt depuis votre compte GitHub **ou** créez un service « Empty Project » et connectez votre repository GitHub par la suite.
3. Dans l’onglet **Settings** → **Variables**, définissez les variables d’environnement suivantes :

   | Nom               | Valeur                                      |
   |-------------------|---------------------------------------------|
   | `DISCORD_TOKEN`   | (collez votre jeton de bot Discord)         |
   | `GUILD_ID`        | `1129848544925331468`                       |
   | `SALES_CHANNEL_ID`| `1129850204812755105`                       |
   | `TZ`              | `America/Toronto`                           |

4. Railway détectera automatiquement un projet Node.js et utilisera `npm install` puis `npm start` comme commandes de build et de démarrage. Aucun Dockerfile n’est nécessaire.
5. Démarrez le service. Le statut « Running » doit apparaître et votre bot devrait être en ligne sur Discord.

Railway offre un quota gratuit mensuel. Si votre service s’endort, vous pouvez le redémarrer depuis le tableau de bord Railway sans fournir de carte de crédit.

## Tests rapides

1. **Test des ventes** : dans le salon dont l’ID est `1129850204812755105`, envoyez quelques messages au format `+5 (1200$)` avec différents comptes Discord. Ensuite, exécutez la commande `/top3` dans ce même salon : le classement doit s’afficher instantanément.
2. **Test du cron** : pour vérifier l’envoi automatique sans attendre 21 h, modifiez temporairement l’expression cron dans `index.js` (remplacez `'0 21 * * *'` par `'*/2 * * * *'`) afin que le message s’envoie toutes les deux minutes. Redémarrez le bot, observez les messages, puis remettez l’expression initiale.
3. **Test d’édition** : modifiez un message déjà posté pour augmenter le chiffre d’affaires (par exemple, passez de `+3 (500$)` à `+3 (800$)`) et vérifiez que la modification est prise en compte dans le classement en exécutant `/top3`.

## Notes complémentaires

- Le bot ignore tous les messages qui ne correspondent pas au format requis et ne traite que le canal désigné. Les messages d’autres canaux ne sont jamais analysés.
- Les logs dans la console indiquent les événements clés : démarrage, enregistrement de la commande slash, détection d’un message de vente, exécution du cron, etc. N’hésitez pas à consulter ces logs pour le débogage.

Bonnes ventes !