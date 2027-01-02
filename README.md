# App ménage

Application à deux pour organiser les tâches ménagères : répartition par points,
état des pièces, tâches ponctuelles et médailles. Installable sur Android et sur
ordinateur (PWA), utilisable hors ligne.

## Lancer le projet

```bash
npm install
npm run dev      # version de développement, sur http://localhost:5173
npm test         # tests du moteur de règles
npm run build    # version à héberger, dans le dossier dist/
```

Pour installer l'app sur un téléphone, le contenu de `dist/` doit être servi en
HTTPS par un hébergeur (GitHub Pages, Cloudflare Pages, Netlify...). Les chemins
sont relatifs, donc n'importe quel sous-dossier convient.

## Pour qui

Au premier lancement, l'app demande le genre de foyer : seul, en couple, en colocation
ou en famille, puis les prénoms et les animaux éventuels. Elle prépare des pièces et des
tâches courantes adaptées, toutes modifiables, ou un foyer vide. Il n'y a aucune donnée
personnelle par défaut.

- **Seul** : la médaille se gagne en tenant au moins 80 % de ce qu'on avait prévu.
- **À plusieurs** : la répartition, l'alternance (chacun son tour), les échanges, les merci
  et les médailles fonctionnent quel que soit le nombre de personnes.

## Synchronisation (Supabase)

L'app garde toujours ses données sur l'appareil, ce qui permet de s'en servir hors ligne,
et sans compte. Avec un compte, elle les synchronise entre les appareils.

- Chaque personne peut avoir son compte ou non (un petit enfant, par exemple, est géré
  par les autres). On ne modifie que son propre prénom, chat et son, ainsi que ceux des
  personnes sans compte.
- Un foyer se met en ligne depuis les réglages ; il reçoit un code. Les autres le rejoignent
  avec ce code : ils voient le nom du foyer et ses personnes, et choisissent qui ils sont
  (ou s'ajoutent).
- Un compte peut faire partie de plusieurs foyers (un enfant entre deux maisons, par
  exemple). Chaque foyer ne voit que ses propres membres et ses propres données.

Mise en place, une seule fois :

1. Dans Supabase, **SQL Editor** : coller le contenu de `supabase/schema.sql` et cliquer
   sur Run. Le script peut être relancé sans risque, et il garde les données des versions
   précédentes.
2. L'adresse du projet et sa clé publique sont dans le fichier `.env`. Cette clé est faite
   pour être publique : la sécurité repose sur les règles de la base. Ne jamais y mettre la
   clé secrète.
3. Dans Supabase, Authentication > URL Configuration : mettre l'adresse de l'app en ligne
   dans "Site URL", pour que le lien de confirmation reçu par e-mail ramène au bon endroit.

Le fichier `supabase/schema.test.ts` vérifie ces règles sur un vrai Postgres en mémoire :
aperçu par code, choix de la personne, foyers séparés, accès refusés, passage de la version 2.

## Mettre en ligne (GitHub Pages)

Le fichier `.github/workflows/deploy.yml` teste, fabrique et publie l'app à chaque
modification de la branche `main`. Dans le dépôt : Settings > Pages > Source,
choisir "GitHub Actions". L'adresse de l'app s'affiche ensuite au même endroit.

Pour installer l'app sur Android : ouvrir l'adresse dans Chrome, menu ⋮ >
"Ajouter à l'écran d'accueil" (ou "Installer l'application"). Sur ordinateur :
l'icône d'installation dans la barre d'adresse de Chrome ou d'Edge.

## Rappels (notifications)

Les rappels partent d'une Edge Function Supabase, `notify`, lancée toutes les 5 minutes par
pg_cron. Pour chaque appareil abonné, elle relit les tâches du foyer, calcule le plan du jour
(le même moteur que l'app) et envoie : le résumé du matin, les tâches à heure fixe à l'heure
dite, et ce qui reste le soir. Un rappel n'est jamais envoyé deux fois le même jour.

Elle annonce aussi ce qui se passe entre les personnes du foyer : un petit mot laissé, une tâche
proposée (et la réponse), un merci. Pour ne pas attendre le passage suivant, l'app appelle la
fonction dès qu'un mot ou une proposition est parti vers le serveur (`announceNow`, avec le jeton
de la personne connectée) : la fonction vérifie qu'elle est bien membre du foyer, puis fait un
passage pour ce seul foyer. Ces annonces portent l'identifiant de la chose (`mot:…`, `echange:…`,
`reponse:…`, `merci:…`) et le serveur s'en souvient d'un jour sur l'autre, pour qu'un mot laissé
juste avant minuit ne sonne pas deux fois. Les mercis d'une même demi-heure partent ensemble.

Chaque appareil choisit ce qu'il reçoit, type par type (Réglages, onglet Notifications) : ses
choix voyagent avec son abonnement (`prefs`), et `fullPrefs` complète ceux qu'une ancienne version
a enregistrés. Le foyer voit qui a activé les notifications (`pushDevices` sur chaque personne),
et l'app le dit au moment de laisser un mot.

**Après toute modification de `supabase/functions-src/notify.ts` ou de `src/notify/plan.ts`** :
`npm run build:notify`, puis recoller `supabase/functions/notify/index.ts` dans Supabase et
vérifier que « Verify JWT » est resté désactivé (un test échoue si le fichier assemblé n'est pas
à jour ; il ne peut pas vérifier que Supabase a bien reçu la nouvelle version).

Mise en place (une fois) :

1. Relancer `supabase/schema.sql` (version 4) dans le SQL Editor.
2. Edge Functions > créer la fonction `notify` dans l'éditeur, y coller
   `supabase/functions/notify/index.ts` (fichier assemblé par `npm run build:notify` à partir
   de `supabase/functions-src/notify.ts`), déployer, puis désactiver « Verify JWT » dans ses
   réglages : la fonction vérifie elle-même qui l'appelle.
3. Secrets de la fonction : `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (générées avec
   `npx web-push generate-vapid-keys`), `VAPID_SUBJECT` (`mailto:` + une adresse) et
   `CRON_SECRET` (une longue chaîne au hasard). La clé publique va aussi dans `.env`
   (`VITE_VAPID_PUBLIC_KEY`).
4. Remplir puis exécuter `supabase/cron.sql`.

Dans l'app : Réglages, onglet Notifications, « Activer les notifications », puis « Envoyer un essai ».

## Organisation du code

- `src/engine/` : le moteur de règles, sans interface, couvert par les tests
  - `engine.ts` : poids, cycles, jauges, plan du jour, besoin de la semaine, médailles
  - `actions.ts` : toutes les modifications de données (cocher, créer une tâche...)
  - `dates.ts`, `types.ts`
- `src/store.ts` : stockage des données sur l'appareil
- `src/ui/Onboarding.tsx` : l'écran d'accueil ; `src/ui/Account.tsx` : comptes et foyers
- `src/sync/` : la synchronisation
  - `core.ts` : quoi envoyer, comment intégrer ce qui arrive (la modification la plus récente l'emporte)
  - `session.ts` : la synchronisation d'un appareil avec un compte
  - `client.ts`, `manager.ts` : la connexion à Supabase, les comptes et le foyer
- `supabase/schema.sql` : la base à créer dans Supabase (foyers, membres, données, abonnements aux rappels)
- `src/notify/` : les rappels (`plan.ts` : quoi envoyer et quand, partagé avec la fonction serveur ;
  `client.ts` : permission et abonnement de l'appareil) ; `public/push-sw.js` : leur affichage
- `src/ui/` : les écrans (Aujourd'hui, Pièces, Semaine, Bilan) et les feuilles
  (fiche et édition d'une tâche, tâche ponctuelle, réglages)
- `src/engine/catalog.ts` : le catalogue de courses ; `src/engine/finance.ts` : dépenses, divisions, soldes
- `src/ui/Courses.tsx`, `src/ui/Finances.tsx` : leurs écrans ; `src/ui/tagIcons.ts` : les icônes des étiquettes
- `src/engine/prices.ts` : les prix des articles (historique, prix habituel en médiane, dernier prix repris) ; `src/ui/linePrice.tsx` : les champs du prix d'une ligne achetée, partagés par le panier et la dépense d'un passage en caisse. Sans prix noté, le champ montre le dernier prix (× la quantité) en pâle : le toucher le confirme, ce qui l'ajoute à l'historique ; sinon il ne compte que comme estimation
- `src/engine/ticket.ts` : les articles d'un ancien ticket (une dépense faite depuis le panier) : corriger une ligne (quantité, sorte, autre article, le prix suit), la retirer, ajouter un oubli ; la liste lisible de la dépense (`items`) suit ses lignes (`lines`)
- `src/ui/Animals.tsx` : les fiches des animaux ; `src/ui/Ceremony.tsx` : la remise des médailles
- `src/ui/catArt.ts` : le pixel art des chats et du chien (pelages, humeurs, accessoires) et de la médaille
- `src/ui/coat.ts` : le pelage sur mesure (motif, taches, poil, couleurs, yeux), écrit en une courte chaîne dans `fur` ;
  `src/ui/CoatMaker.tsx` : l'écran pour le composer
- `src/ui/sprites.tsx` : son rendu, et les icônes
- `src/ui/roomHD.ts` : les scènes des pièces (64 × 48 pixels), leur saleté et leur lumière ;
  `src/ui/furniture.ts` : les meubles ; `src/ui/roomCanvas.ts` : la toile et les règles du dessin

## Règles principales

- Poids d'une tâche = (durée + 1 minute de mise en route) × coefficient de pénibilité
  (0,75 / 0,9 / 1 / 1,25 / 1,5 pour une pénibilité de 1 à 5).
- Une tâche globale fait sauter les tâches de pièce qu'elle englobe si elles
  tombent le même jour. La cocher les marque faites aussi.
- L'attribution automatique suit les points que chacun prend par jour, et tient
  compte de ce qui a déjà été fait dans la semaine, imprévus compris.
- La médaille d'une période va à celui qui a tenu la plus grande part de ce
  qu'il avait prévu. Égalité : une médaille chacun.
- Synchronisation : chaque tâche, pièce ou ligne d'historique est une entité à part.
  Pour une même entité modifiée sur deux appareils, la modification la plus récente
  l'emporte. Une tâche cochée des deux côtés le même jour ne compte qu'une fois.

## Au quotidien

- **Cocher** une tâche : avec un compte, c'est la personne connectée qui est créditée ;
  sans compte, la personne prévue. La fiche de la tâche permet de choisir.
- **Merci** : le cœur sur une tâche faite par l'autre. Il reçoit un message sur son appareil.
- **Échange** : depuis la fiche d'une de ses tâches du jour, « Proposer à Jennifer » en duo, ou « Proposer à… »
  puis le choix de la personne à plusieurs. L'autre accepte ou refuse. Sur la tâche de quelqu'un d'autre, la fiche
  propose « Récupérer la tâche » : elle passe aussitôt chez soi, sans rien demander (`takeTask`, un échange noté
  accepté), l'autre en est prévenu et on peut la lui rendre.
- **Vacances** : une absence dont la personne est `HOUSEHOLD` (« Tout le foyer »), ou tout le monde absent le même jour
  (`homeAway`). Aucune tâche ce jour-là, donc aucun rappel de tâche ; `dueWith` calcule l'échéance selon le mode
  de la tâche (`task.away`, sinon deviné par `guessAway` dans `awayMode.ts`) : `pause` (cycle de 4 jours ou moins : repart
  à zéro au retour ; plus long : compteur figé), `grow` (due au retour), `do` (faite par qui passe ; `grow` si personne),
  `pets-…` (seulement si des animaux restent, `absence.stay`). `src/engine/holidays.ts` : réglages du départ, liste pour
  qui passe (`visitTasks`, `visitText`), rappel de la veille (`beforeLeaving`) ; écran `src/ui/Holidays.tsx`.
- **Absence** : onglet Semaine. Les tâches passent à l'autre, et ces jours-là ne comptent
  pas pour les médailles.
- **Sons** : un son par personne (Réglages), synthétisé en direct par `src/ui/sounds.ts`.
  Le volume et la coupure se règlent par appareil.
- **Avatar** : un chat (pelage et accessoire) ou une photo, réduite en 32 x 32 pixels.
- **Conditions** (fiche d'une tâche) : « Jamais pour » une personne, et « Seulement après »
  une ou plusieurs autres tâches. Avec plusieurs, l'une d'elles suffit (la serpillière après le balai OU
  l'aspirateur) ou il les faut toutes, au choix. La tâche attend, hors de la liste du jour, tant que la
  condition n'est pas remplie depuis sa dernière fois. Dans les données : `after` (un identifiant, ou une
  liste à partir de deux) et `afterAll` ; `afterOf` dans `src/engine/engine.ts` les lit tous.
- **À la suite** (fiche d'une tâche > Cycle) : une tâche peut en suivre une autre, juste après, quelques heures
  après ou le lendemain (étendre le linge 1 h 30 après la machine, puis le ranger le lendemain). Dans la liste du
  jour, toute la chaîne est annoncée sous la tâche qui la déclenche, en retrait et sans case à cocher ; une fois
  celle-ci cochée, la suite prend sa ligne juste dessous, avec son heure. Un rappel part à cette heure à la
  personne à qui elle revient (si elle n'a aucun appareil abonné, à celle qui a fait la tâche d'avant), puis un
  second 30 minutes plus tard si elle n'est toujours pas cochée (`chainRecipients` et `CHAIN_NUDGE` dans
  `src/notify/plan.ts`).
- **Tâches cochées en bas** : une tâche cochée reste un instant à sa place (le tampon, le chat qui saute) puis
  glisse en bas de la liste du jour, et les autres remontent ; décochée, elle reprend sa place parmi celles à faire.
  Le glissement (`useSlide` dans `src/ui/Today.tsx`) note la position de chaque ligne et la fait partir de
  l'ancienne ; il est coupé quand l'appareil demande moins d'animations.
- **Le score du jour** (les barres en haut d'Aujourd'hui, `dayScores`) : l'objectif de chacun, ce sont ses tâches
  prévues ; tout coché fait 100 %. Ce qu'on fait en plus (tâche ponctuelle, tâche ajoutée à la main, récupérée ou
  acceptée d'un autre, tâche d'un autre cochée) ne change pas la taille de la barre : elle représente toute la
  journée, la part prévue à gauche d'un trait et le travail en plus en or à droite (`ScoreBar` dans
  `src/ui/Today.tsx`) ; chaque ajout fait reculer le trait avec un éclat doré. Sous les points : « +12 en plus ».
  Une tâche prévue pour l'un et cochée par l'autre sort de l'objectif du premier.
  Une tâche reçue par un échange accepté (ou récupérée, ou ajoutée à la main) sort de l'objectif de qui l'avait et
  devient un bonus à faire pour l'autre (`DayScore.bonus`) : de l'or éteint au bout de sa barre, « +8 à faire »,
  qui s'allume une fois la tâche cochée.
- **Le temps d'une tâche** : le chronomètre au bout de chaque ligne de la liste du jour ouvre une fenêtre avec deux
  choix. Lancer un chrono (l'icône s'allume, et cocher la tâche enregistre la durée mesurée), ou entrer le temps
  passé à la main, pour les fois où on ne l'a pas chronométrée mais où elle a duré bien plus que prévu. Sur une
  tâche déjà cochée, la même icône corrige son temps. Dans les deux cas les points suivent la durée et
  l'estimation de la tâche s'ajuste (`setEntryMinutes` dans `src/engine/actions.ts` ; `typed` sur l'entrée du
  journal distingue un temps saisi d'un temps mesuré).
- **Une tâche pas faite reste à la même personne** (Réglages > Ménage > Règles de répartition, coché par défaut ;
  `rules.keepLate`) : elle reste à qui l'avait la dernière fois qu'elle était dans une journée. L'app note chaque jour qui a
  quoi (`state.owners`, `rememberDay`, 45 jours) ; si elle n'a pas été ouverte ce jour-là, `dayPlan` recalcule les
  journées passées, deux semaines au plus. Elle change de main pendant une absence (et revient ensuite) ou après un
  échange, et si la journée de cette personne est pleine elle attend plutôt que de passer à l'autre.
- **Retard** (`src/engine/late.ts`, `src/ui/Late.tsx`) : il se mesure en parts de cycle (`pressure`), pour l'ordre comme pour
  les mots. Jusqu'au quart du cycle, « À faire depuis n j » (`isGrace`) ; ensuite « En retard », puis « Urgent » à la moitié.
  - *Pas besoin cette fois* (`skipTask`) : une entrée du journal `skip`, sans personne ni points, qui fait repartir le cycle.
    `lastEntry` la voit (échéances), `lastDone` non (affichage, alternance, suites).
  - *Repartir à neuf* (`startFresh`) : proposé à partir de 6 tâches en retard ; `task.later` donne le nouveau jour, tant
    que la tâche n'a pas été faite depuis.
  - *Rythme* (`paceIdea`) : sur les 4 derniers intervalles au plus, hors vacances ; une question par jour au maximum, et
    pas deux fois la même avant 60 jours (`task.paceAsked`).
- **Maximum par jour** (Réglages > Règles de répartition) : au-delà, la tâche passe à l'autre
  s'il a de la place, sinon elle est reportée. Les tâches à heure fixe ne comptent pas.
- **Cinq onglets** : Ménage (Aujourd'hui, Pièces, Semaine), Courses, Finances, Nous et Bilan.
- **Bilan** : médailles et statistiques du ménage, puis courses (articles les plus achetés, rayons,
  qui fait les courses), finances (par mois, par étiquette, payé et consommé) et Nous (envies
  réalisées, petits mots), sur le mois, 3 mois ou 12 mois.
- **Courses** : la liste rangée par sections et sous-sections (Alimentation › Fruits), un catalogue
  où tout article saisi est enregistré, ajout et retrait d'un toucher, favoris (5, 10, 20 ou 30
  articles), suggestions pendant la saisie, catalogue modifiable (sections, sous-sections, articles).
- **Finances** : dépenses et remboursements avec étiquette en image (icône en pixels ou photo,
  étiquettes personnalisables), date, nom, payeur, montant et devise (taux BCE via Frankfurter,
  modifiable), division égale, en pourcentage ou en montants (les parts non touchées se mettent
  à jour) ; sous-onglet Soldes : solde de chacun, virements pour tout remettre à zéro, détail
  de qui doit à qui entre chaque personne, derniers remboursements.
- **Nous** (ou Ensemble, ou Perso) : envies et sorties avec « moi aussi » et tirage au hasard ;
  petits mots, dessinés comme des pense-bêtes en pixels. Sur l'écran Aujourd'hui ne restent que les mots qui attendent
  d'être lus : celui qui en reçoit un le voit jusqu'à ce qu'il le lise, celui qui l'a écrit le voit avec « Pas encore
  lu par ... » (trois jours au plus). Une fois lu, le mot s'enlève des deux côtés ; il reste dans l'onglet Mots.
- **Plan de l'appartement** (Pièces > Plan) : une scène en pixel art par pièce, meublée d'après
  son nom, poussiéreuse ou brillante selon son état, avec les animaux qui s'y promènent.
  Les meubles suivent les règles du pixel art de jeu vidéo : une silhouette qu'on reconnaît d'abord, une seule
  lumière (en haut à gauche), trois ou quatre tons par matière (le reflet tire vers le jaune, l'ombre vers le
  violet), et un trait sombre de la teinte du meuble autour de chaque objet. Pour en ajouter un : le dessiner sur
  un calque (`layer`, `panel`, ou lettre par lettre avec `stamp`), puis le poser avec `place`, qui ajoute le
  contour et l'ombre au sol.
- **Statistiques** (Bilan > Statistiques) : points par semaine ou par mois face à ce qui était
  prévu, temps par pièce, tâches souvent faites en retard, tâches les plus faites.
- **Animaux** : une fiche par animal (Pièces > Nos animaux), avec ses soins et la dernière fois.
  Les tâches qui parlent de chats ou de chien leur sont reliées d'office.
  Son pelage se choisit parmi des modèles ou se compose (« Composer son pelage ») : un motif (lisse, tigré, tacheté,
  pointes, écaille), des taches (museau, front, tour de l'œil, un ou deux côtés), le poil court ou long, puis les
  couleurs du fond, du motif et des taches, et celle des yeux (vairons compris).
- **Saisons** : une tâche peut n'être active que certains mois (arrosage d'été) ; hors saison, elle est en pause.
- **Import** (Réglages > Sauvegarde > Importer) : un fichier `menage-import` remplace pièces et tâches
  en gardant personnes, avatars et historique.
- **Pièces et groupes** : choisis dans des menus, avec « + Nouvelle pièce » ou « + Nouveau
  groupe » en bas ; ajout, renommage et suppression dans les réglages.
- **Ajouter à aujourd'hui** (`src/ui/AddSheet.tsx`, `addableTasks`) : n'importe quelle tâche peut rejoindre la journée à la
  main (`task.pulled`), même pas encore due, à la demande, hors saison ou remplacée par une autre. Elle compte en plus de
  l'objectif, et n'est valable que ce jour-là.
- **Toutes les tâches** (`src/ui/AllTasks.tsx`) : sous les pièces, avant les animaux, repliées par défaut ; rangées par
  pièce, par groupe ou selon l'attribution. L'ouverture et le classement sont retenus sur l'appareil.
- **Pièce prioritaire** (`rules.priorityRoom`, une case dans chaque pièce, une seule à la fois) : absente = tout
  l'appartement, null = aucune. Seules les tâches de cette pièce en remplacent d'autres (`coversOf`). La cocher ajoute à
  leurs `covers` les tâches du même groupe et du même nom des autres pièces ; le reste se choisit dans la tâche, sous la
  pièce et le groupe. Les choix d'une pièce qui n'est plus prioritaire sont gardés, sans effet.
  Pour les sols, c'est d'office (`autoCovers`) : l'aspirateur remplace le balai de la même pièce, et celui de la pièce
  prioritaire tous les balais, sauf dehors ; ce qu'on décoche va dans `uncovers`. Faite, elle remet à zéro celles qu'elle remplace
  (`resetCovers`, oui par défaut ; sinon elles sautent seulement ce jour-là). Une tâche qui en remplace d'autres
  un jour donné n'est pas repoussée à un jour moins chargé.

## Partage des dépenses : ce qui est garanti

`src/engine/finance-audit.test.ts` vérifie toutes les options à 2, 3 et 4 personnes : 50/50 (parts égales),
pourcentage, selon les revenus (prorata, même reste, écart choisi) sur chaque période, et chaque division d'une
dépense (égal, pourcentage, montants, règle du foyer, devise étrangère, remboursement). Les parts font toujours le
total au centime, les soldes font zéro, les virements proposés les remettent à zéro.

- Changer la règle (`setRule`) vaut à partir du mois en cours : l'ancienne règle est gardée dans
  `finance.ruleHistory` pour les mois passés qui ont des dépenses « Foyer » (`ruleAt`), si bien que les soldes
  ne bougent pas. Les réglages sans effet sur le partage (étiquettes, rappel, masquage) ne figent rien.
- Sur plusieurs mois de revenus, la période ne remonte pas avant la première dépense « Foyer ».
- Une personne partie compte encore pour les mois où elle avait des dépenses « Foyer » ; à son départ,
  elle sort des dépenses récurrentes, et celles qu'elle payait se mettent en pause.

## Plusieurs foyers sur un même appareil

Un appareil abonné aux notifications dans plusieurs foyers reçoit chaque notification avec le nom du foyer devant
le titre, et des étiquettes séparées par foyer (`pushPayload` dans `src/notify/plan.ts`). Chaque notification
emporte l'identifiant de son foyer : la toucher ouvre ce foyer-là (`?foyer=<id>` au lancement, ou un message du
service worker si l'app est déjà ouverte ; `requestHousehold` dans `src/sync/manager.ts`, qui ignore un foyer dont
on n'est pas membre).

## Icônes des onglets du bas

`src/ui/navAnim.tsx` : chaque onglet a son icône en petit objet de jeu (16 × 16), grise à l'arrêt et jaune quand
l'onglet est ouvert, avec une courte animation en s'ouvrant (vaporisateur qui pschitte, caddie qui file, pièce qui
tourne, cœur qui bat, coupe qui saute). Les images sont décrites par des lettres (L objet, d ombre, w reflet,
e effet) ; `shadeFrame` ajoute reflet, ombre et contour. Pas d'animation si l'appareil demande moins de mouvement.

## Thèmes de saison

Six thèmes de deux à trois semaines (Saint-Valentin, printemps, été, automne, Halloween, Noël) changent les couleurs, l'accessoire du chat du haut de page, ce qui flotte derrière les cartes et le décor des pièces. Les dates et les accessoires sont dans `src/ui/season.ts`, les couleurs à la fin de `src/styles.css`, le décor des pièces dans `seasonGround` et `seasonDecor` de `src/ui/roomHD.ts`. Chaque appareil peut les couper, en garder un ou les essayer tous (Réglages, onglet Moi).

Pendant un thème, les cartes et les tâches portent aussi un décor à cheval sur leur bord du haut : un dépôt (neige, mer et sable, citrouilles, feuilles, herbe, cœurs) et de petits objets, avec de temps en temps le chat qui regarde par-dessus le cadre. Les objets sont dessinés à la main dans `src/ui/seasonArt.ts` (un caractère par pixel), les dépôts et le choix de ce que porte chaque cadre sont dans `src/ui/seasonDeco.ts`, qui écrit une petite feuille de style seulement pendant la saison. Le décor reste léger et ne se répète pas. Le premier cadre de chaque page (celui sous le titre) est coiffé sur toute sa largeur. Ailleurs, ce que porte un cadre dépend de son rang dans la page (sept rangs de cartes, onze de lignes), compté d'un seul fil de haut en bas même quand la page est faite de plusieurs listes (rayons des courses, sections) : `rankDeco` pose `data-dc` et `data-dr` sur chaque carte et ligne et les remet à jour quand la page change, sinon chaque rayon recommencerait au même décor : le dépôt y prend chaque fois une autre forme (une congère contre le coin gauche ou droit, une butte, un petit tas dans chaque coin), d'autres rangs n'ont qu'un objet posé, d'autres rien (cinq lignes sur onze). D'une page à l'autre les rangs tournent et les motifs répétés glissent (`decoMix` dans `src/ui/season.ts`, lu par `data-mix` et `--d-shift`), si bien que deux pages ne portent pas le même paysage. La recette est en tête de `compose` (`FORMS`, `CARD_ITEMS`, `ROW_ITEMS`, `PEEK`), les formes juste au-dessus (`drift`, `mound`, `cap`). L'été, le sable fait les tas et la mer coiffe le premier cadre et un rang de temps en temps. Chaque appareil peut garder les couleurs du thème sans ce décor (Réglages, onglet Moi).

Pour revoir tous les objets agrandis après une retouche, la planche se fait avec un petit script de capture (hors dépôt) ; les tests de `src/ui/seasonDeco.test.ts` vérifient que chaque dessin est bien formé et que la recette tient sa promesse (formes différentes, cadres nus, mélanges par page).

## Nouveautés affichées dans l'app

Quand une nouvelle version est en ligne, le bandeau « Nouvelle version prête » a un bouton « i » qui dit ce qui change avant de recharger. La liste est aussi dans Réglages, onglet Moi.

Elle vient de `src/nouveautes.json`, la plus récente en premier. **À chaque mise en ligne qui change quelque chose de visible, ajouter une entrée en tête** : un `id` plus grand que le précédent (date du jour et numéro, par exemple `2026-12-16-1`), la `date`, et une à trois phrases courtes dans `items`. Sans nouvelle entrée, le bouton affiche « Des corrections et de petites améliorations ».

## Ce qui n'est pas encore fait

- Quitter un foyer depuis l'app.
