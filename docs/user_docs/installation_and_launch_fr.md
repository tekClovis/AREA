# Installation et lancement du projet

[Link to the English version / Lien vers la version anglaise](installation_and_launch.md)

> ⚠️ **État :** la stack ne peut pas encore être lancée. `.env.example` ([#34](https://github.com/tekClovis/AREA/issues/34)), `compose.yaml` ([#29](https://github.com/tekClovis/AREA/issues/29)) et le build de l'APK ([#33](https://github.com/tekClovis/AREA/issues/33)) sont **non implémentés pour le moment**. Ce guide décrit la procédure cible du [plan du MVP](../../planning/mvp-issues.md). Les valeurs marquées *non décidé pour le moment* seront complétées quand ces issues seront fusionnées.

## 1. Prérequis

Sur votre ordinateur :

| Outil | Pourquoi | Vérification |
| --- | --- | --- |
| [Git](https://git-scm.com/install/) | Cloner le dépôt | `git --version` |
| [Clé SSH ajoutée à votre compte GitHub](https://git-scm.com/book/fr/v2/Git-sur-le-serveur-G%C3%A9n%C3%A9ration-des-cl%C3%A9s-publiques-SSH) | Cloner en SSH | `ssh -T git@github.com` |
| [Docker](https://docs.docker.com/get-started/get-docker/) avec Docker Compose v2 | Construire et lancer toute la stack | `docker --version` et `docker compose version` |

Pour le client mobile :

- un téléphone Android sur le même réseau (Wi-Fi) que l'ordinateur ;
- un moyen d'envoyer l'APK sur le téléphone : [LocalSend](https://localsend.org/) ou un câble USB.

## 2. Récupérer le projet

```bash
git clone git@github.com:EpitechPGE3-2026/G-YEP-500-LIL-5-1-area-14.git
```

Puis entrez dans le dossier du projet :

```bash
cd G-YEP-500-LIL-5-1-area-14
```

## 3. Configurer l'environnement

*Non implémenté pour le moment ([#34](https://github.com/tekClovis/AREA/issues/34)).*

Copiez le fichier d'exemple :

```bash
cp .env.example .env
```

Puis ouvrez `.env` et remplissez chaque valeur : `.env.example` décrit chaque variable. `.env` contient des secrets (clés, secrets des clients OAuth). Il est ignoré par git : ne le commitez jamais.

## 4. Lancer la stack

*Non implémenté pour le moment ([#29](https://github.com/tekClovis/AREA/issues/29)).*

```bash
docker compose up --build
```

Le premier build télécharge les images et les dépendances, il peut donc prendre plusieurs minutes. Ajoutez `-d` pour lancer la stack en arrière-plan.

La stack démarre la base de données (PostgreSQL), le serveur d'API, le worker qui exécute les hooks, le client web et Mailpit, qui intercepte les e-mails de confirmation en développement.

| Quoi | Adresse |
| --- | --- |
| Client web | <http://localhost:8081> (port prévu) |
| Serveur d'API | Port *non décidé pour le moment* |
| Documentation de l'API (Swagger UI) | `<adresse du serveur d'API>/api/docs` |
| Mailpit (e-mails de confirmation) | Port *non décidé pour le moment* |

## 5. Installer l'application Android

*Non implémenté pour le moment ([#33](https://github.com/tekClovis/AREA/issues/33)).*

1. **Construire l'APK.** La commande Docker Compose et le dossier où arrive l'APK sont *non décidés pour le moment*.
2. **Envoyer l'APK sur le téléphone**, avec LocalSend (téléphone et ordinateur sur le même Wi-Fi) ou avec un câble USB (choisissez « Transfert de fichiers » sur le téléphone, puis copiez l'APK dans `Download`).
3. **L'installer.** Ouvrez l'APK depuis l'application Fichiers du téléphone. Quand Android le demande, autorisez cette application à installer des applications inconnues. Google Play Protect peut analyser l'application avant de l'installer.
4. **Régler l'adresse du serveur.** Ouvrez AREA, allez dans les paramètres et entrez `http://<IP de l'ordinateur>:<port du serveur d'API>`. N'utilisez pas `localhost` : sur le téléphone, `localhost` désigne le téléphone lui-même.

Pour trouver l'adresse IP de l'ordinateur sur le réseau local :

| Système | Commande |
| --- | --- |
| Linux | `hostname -I` |
| macOS | `ipconfig getifaddr en0` |
| Windows | `ipconfig` (ligne « Adresse IPv4 ») |

Si l'application n'arrive pas à joindre le serveur, vérifiez que le téléphone et l'ordinateur sont sur le même réseau, et que le pare-feu de l'ordinateur autorise le port du serveur d'API.

## 6. Arrêter le projet

- Faites `Ctrl + C` dans le terminal où tourne `docker compose up`.
- Si la stack tourne en arrière-plan (`-d`), lancez depuis le dossier du projet :

```bash
docker compose down
```

- Pour supprimer aussi les volumes Docker, lancez la commande ci-dessous. **Toutes les données sont perdues** (comptes, workflows, historique) :

```bash
docker compose down -v
```

[Retour à la documentation principale](../../README_FR.md)
