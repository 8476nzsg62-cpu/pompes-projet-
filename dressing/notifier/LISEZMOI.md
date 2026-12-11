# Notifications du matin — service gratuit (Cloudflare)

Une app web ne peut pas programmer seule une notification à 7 h 30 : il faut un petit
« réveil » en ligne qui l'envoie. Ce dossier contient ce réveil, prêt à l'emploi.
Il tourne gratuitement sur Cloudflare Workers (offre gratuite largement suffisante :
il se réveille 288 fois par jour, la limite gratuite est de 100 000).

Ce qu'il fait :

- chaque matin à ton heure de réveil, il t'envoie une notification avec la météo du jour
  (« Bonjour Alex ! ☁️ 9° ce matin, 12° au plus chaud… ») ; la toucher ouvre ta tenue du jour ;
- il relaie ton agenda (lien iCal privé) pour que l'app devine l'occasion du jour ;
- un seul appareil peut s'y abonner : le tien. Les autres reçoivent un refus.

Il ne voit jamais tes vêtements ni tes photos : il ne connaît que ton heure de réveil,
ta ville (pour la météo), ton prénom et l'adresse de ton agenda si tu la donnes.

## Prérequis

- Avoir installé Dressing sur l'écran d'accueil de l'iPhone (Safari › Partager › « Sur l'écran
  d'accueil »). Sur iPhone, les notifications web ne fonctionnent que dans une app installée
  (iOS 16.4 ou plus récent).
- Un compte Cloudflare gratuit : https://dash.cloudflare.com/sign-up

## Installation en un clic (recommandé)

1. Ouvre ce lien (le dossier doit déjà être sur la branche `main` du dépôt) :
   **https://deploy.workers.cloudflare.com/?url=https://github.com/8476nzsg62-cpu/pompes-projet-/tree/main/dressing/notifier**
2. Connecte-toi à Cloudflare (ou crée un compte gratuit), puis autorise l'accès à GitHub quand
   c'est demandé : Cloudflare copie le service dans un nouveau dépôt de ton compte GitHub.
3. Touche *Deploy*. Cloudflare crée tout seul l'espace de stockage `DRESSING` et le réveil
   toutes les 5 minutes (ils sont décrits dans `wrangler.toml`). À la première utilisation,
   il te demandera peut-être de choisir ton sous-domaine `workers.dev`.
4. Copie l'adresse du service, du type `https://dressing-notifier.<ton-nom>.workers.dev`.
   En l'ouvrant, tu dois lire « Dressing notifier : en ligne. »
5. Passe directement à l'étape 7 ci-dessous (relier l'app).

## Installation à la main dans le navigateur (si le bouton ne marche pas)

Plus confortable sur un ordinateur, mais faisable depuis le téléphone.

1. **Créer le Worker** — Dans le tableau de bord Cloudflare : *Workers & Pages* › *Create* ›
   *Create Worker*. Nomme-le `dressing-notifier`, puis *Deploy*.
2. **Coller le code** — *Edit code*, efface le contenu de `worker.js` (ou `index.js`), colle tout
   le contenu du fichier [`worker.js`](worker.js) de ce dossier, puis *Deploy*.
3. **Créer le stockage** — *Storage & Databases* › *KV* › *Create namespace*, nom : `DRESSING`.
4. **Relier le stockage** — Retourne sur ton Worker › *Settings* › *Bindings* › *Add* ›
   *KV namespace*. Variable name : `DRESSING` (en majuscules), namespace : `DRESSING`. Enregistre.
5. **Programmer le réveil** — Toujours dans *Settings* › *Trigger events* (ou *Triggers*) ›
   *Add* › *Cron Triggers* › expression `*/5 * * * *` (toutes les 5 minutes). Enregistre.
6. **Copier l'adresse** — En haut de la page du Worker, copie l'URL qui ressemble à
   `https://dressing-notifier.<ton-nom>.workers.dev`. En l'ouvrant, tu dois lire
   « Dressing notifier : en ligne. »
7. **Relier l'app** — Dans Dressing (ouverte depuis l'écran d'accueil) : *Profil* ›
   *Réveil et notifications*. Colle l'adresse, choisis ton heure de réveil, éventuellement ton
   lien d'agenda, puis *Activer les notifications* et accepte l'autorisation.
   Touche *Envoyer une notification de test* : elle doit arriver en quelques secondes.

## Installation en ligne de commande (si tu préfères)

```sh
cd dressing/notifier
npx wrangler login
npx wrangler deploy   # crée aussi l'espace KV « DRESSING » automatiquement
```

## Lien d'agenda (facultatif)

- **Google Agenda** (sur ordinateur) : Paramètres › clique sur ton agenda › *Intégrer l'agenda* ›
  *Adresse secrète au format iCal*.
- **iCloud** : app Calendrier › (i) à côté de l'agenda › *Calendrier public* › partager le lien
  (il commence par `webcal://`). Attention : un calendrier public iCloud est lisible par
  quiconque connaît le lien.
- **Outlook** : Paramètres › Calendrier › Calendriers partagés › *Publier un calendrier* › lien ICS.

## Mettre à jour ton service (nouvelle version du code)

**Si ton service est relié au projet GitHub** (Cloudflare › ton service › *Paramètres* ›
*Builds* montre le dépôt) : rien à faire. Chaque nouvelle version de Dressing est
redéployée toute seule sur ton service en 2 à 3 minutes. L'app revérifie d'elle-même ;
au besoin touche *Réessayer* dans *Profil* › *Réveil et notifications*.

**Sinon** (service créé une seule fois sans lien GitHub), depuis un **ordinateur** :
l'éditeur de code de Cloudflare n'affiche pas le clavier sur iPhone.

1. Copie le contenu de [`worker.js`](worker.js) (ou, dans l'app, le lien
   *copier le nouveau code*).
2. Sur [dash.cloudflare.com](https://dash.cloudflare.com) › *Workers et Pages* › ton service ›
   *Modifier le code*.
3. Sélectionne tout le code, remplace-le par celui copié, puis *Déployer*.

Tes réglages et ton abonnement sont gardés (ils sont dans l'espace KV, pas dans le code).

## Image de la tenue dans la notification (Raccourcis)

Les notifications Web Push sur iPhone n'affichent pas d'image. Le service garde donc
l'image de ta tenue (envoyée par l'app, gardée 3 jours, protégée par ta clé) :

- `/outfit.jpg?k=<ta clé>` : l'image de la tenue du jour (ou « Ouvre Dressing » si l'app n'a
  pas pu la préparer) ;
- `/outfit.txt?k=<ta clé>` : « Bonjour, la météo et les pièces », pour le texte.

L'app te donne ces liens (*Image de ma tenue (Raccourcis)*) et les étapes de l'automatisation.
Garde-les secrets.

## Changer d'appareil ou repartir de zéro

Le service n'accepte qu'un seul appareil. Pour en changer : dans Cloudflare, ouvre
*KV* › `DRESSING` et supprime la clé `state`, puis réactive les notifications depuis l'app.

## En cas de souci

- Pas de notification de test : vérifie que l'app est bien ouverte depuis l'écran d'accueil,
  que les notifications de « Dressing » sont autorisées (Réglages de l'iPhone › Notifications),
  et que l'adresse du Worker est correcte.
- Message « Liaison KV manquante » : refais l'étape 4 (le nom de variable doit être `DRESSING`).
- Pas de notification le matin : vérifie le déclencheur Cron (étape 5). L'heure utilisée est
  celle du fuseau horaire de ton téléphone au moment de l'activation.
