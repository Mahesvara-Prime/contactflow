# Document API et application ContactFlow

Ce document resume l'etat actuel de ContactFlow, ses capacites, ses limites et les pistes d'amelioration possibles. Il est pense pour aider a comprendre ce que l'API apporte, ce que l'application affiche, et ce qui depend encore des donnees disponibles chez Hunter.io.

## A. Points concernant l'API

### Fonctionnement general

L'API est le backend de ContactFlow. Elle recoit les criteres saisis dans l'interface, interroge les services externes disponibles, enrichit les donnees trouvees, puis renvoie une fiche prospect structuree au frontend.

Aujourd'hui, l'API s'appuie principalement sur Hunter.io pour recuperer les informations de prospection. Elle utilise plusieurs capacites de Hunter selon la configuration activee dans le fichier `.env` :

- recherche de contacts lies a un domaine ou une entreprise ;
- resolution d'un domaine a partir d'un nom d'entreprise ;
- enrichissement d'entreprise ;
- recherche d'email a partir d'un nom et prenom ;
- enrichissement combine personne + entreprise a partir d'un email ;
- verification optionnelle de la validite d'un email.

Le frontend ne contacte pas Hunter.io directement. Toute la logique passe par l'API NestJS, ce qui permet de garder la cle API cote serveur et de controler les appels effectues.

### Capacites actuelles

L'API peut actuellement :

- rechercher des prospects a partir d'une entreprise, d'un domaine, d'un poste, d'un role ou d'un departement ;
- utiliser Hunter Discover pour identifier ou confirmer le domaine d'une entreprise ;
- utiliser Domain Search pour obtenir des emails professionnels associes a un domaine ;
- utiliser Email Finder lorsque le nom d'une personne ciblee est fourni ;
- utiliser Company Enrichment pour enrichir les informations d'entreprise ;
- utiliser Combined Enrichment pour recuperer des informations supplementaires liees a une personne ou a une entreprise ;
- enrichir les fiches avec email, telephone, adresse de bureau, localisation publique, LinkedIn, X/Twitter lorsque disponible, site web et code postal lorsque l'API le fournit ;
- attribuer une source et un niveau de fiabilite aux informations ;
- appliquer une verification email optionnelle ;
- proteger la recherche via un acces par mot de passe/code, avec session par cookie ;
- gerer les erreurs courantes de l'API externe, par exemple cle invalide, quota depasse, limite de plan, timeout ou absence de resultat.

### Contraintes techniques

L'API depend de plusieurs elements techniques :

- Node.js et NestJS pour le serveur backend ;
- un fichier `.env` cote API pour definir les variables de configuration ;
- une cle Hunter.io valide (`HUNTER_API_KEY`) ;
- les quotas et autorisations du plan Hunter.io utilise ;
- une connexion reseau stable vers les endpoints Hunter.io ;
- un build des types partages (`@contactflow/types`) lorsque les DTO changent ;
- le proxy Vite en developpement pour permettre au frontend d'appeler l'API locale ;
- les cookies de session pour proteger l'acces a la recherche lorsque `APP_ACCESS_PASSWORD` est defini.

Certaines fonctionnalites consomment plus de credits que d'autres. Par exemple, enrichir chaque email avec Combined Enrichment peut utiliser davantage de credits qu'une simple recherche de domaine. C'est pourquoi l'application permet de limiter le nombre de contacts enrichis via `HUNTER_COMBINED_MAX`.

### Limites et dependances

L'API ne peut pas inventer les informations absentes de Hunter.io. Si Hunter ne fournit pas un telephone personnel, une adresse complete, un code postal, un profil X/Twitter ou un LinkedIn, ContactFlow doit afficher que l'information n'est pas disponible ou masquer la ligne selon le comportement UI choisi.

Les principales limites actuelles sont :

- les resultats dependent fortement de la qualite de la base Hunter.io ;
- les quotas, limites et endpoints disponibles dependent du plan Hunter.io ;
- certains plans gratuits ou limites peuvent restreindre le nombre d'emails retournes ;
- les donnees personnelles sensibles sont rarement disponibles et doivent etre utilisees avec prudence ;
- les adresses personnelles ne sont souvent que des localisations publiques approximatives ;
- la verification email n'est pas une garantie absolue de delivrabilite ;
- les appels externes peuvent echouer a cause du reseau, de quotas ou de limitations temporaires ;
- il n'y a pas encore de base de donnees locale pour conserver l'historique des recherches ;
- il n'y a pas encore de cache pour eviter de consommer plusieurs fois des credits sur une meme recherche ;
- il n'y a pas encore de gestion multi-utilisateur avec roles, comptes ou quotas par equipe.

L'API doit aussi rester conforme aux regles applicables a la prospection, a la confidentialite et a la protection des donnees personnelles.

## B. Points concernant l'application

### Ce que l'application peut faire

L'application ContactFlow permet de lancer une recherche de prospects depuis une interface web simple. Elle transforme les donnees brutes recues par l'API en fiches lisibles et exploitables.

Elle peut actuellement :

- saisir une entreprise, un domaine, un poste, un role ou un departement cible ;
- saisir une personne precise avec prenom, nom ou nom complet ;
- afficher une liste de profils trouves lorsque plusieurs resultats existent ;
- afficher une fiche prospect detaillee ;
- afficher les informations professionnelles : nom, poste, entreprise, departement, email, telephone, adresse de bureau, code postal du siege et site web ;
- afficher les informations privees uniquement lorsqu'elles existent : email personnel, telephone personnel, adresse personnelle et code postal personnel ;
- afficher les presences en ligne : LinkedIn, X/Twitter et autres profils publics si disponibles ;
- masquer les lignes non renseignees dans certaines sections pour garder une fiche propre ;
- afficher une seule mention "Non renseigne pour cette fiche" lorsqu'une section entiere ne contient aucune information ;
- indiquer la provenance ou la fiabilite de certaines donnees ;
- proteger l'acces a l'application par mot de passe/code ;
- conserver une session temporaire pour eviter de redemander le code a chaque navigation ;
- se deconnecter manuellement.

L'objectif est de permettre une evaluation rapide de la valeur des donnees retournees par Hunter.io avant de s'engager sur un abonnement plus couteux.

### Ce que l'application ne fait pas actuellement

L'application ne fait pas encore certaines choses qui seraient utiles pour une version plus avancee :

- elle ne sauvegarde pas les recherches dans une base de donnees ;
- elle ne permet pas encore de creer des listes de prospects persistantes ;
- elle ne permet pas d'exporter les resultats en CSV, Excel ou CRM ;
- elle ne synchronise pas encore les contacts avec HubSpot, Salesforce, Pipedrive ou un autre outil commercial ;
- elle ne gere pas plusieurs utilisateurs avec comptes separes ;
- elle ne gere pas des droits differents selon les utilisateurs ;
- elle ne garde pas d'historique complet des actions ;
- elle ne dedoublonne pas encore les prospects sur plusieurs recherches sauvegardees ;
- elle ne fait pas d'envoi email automatise ;
- elle ne gere pas de campagnes de prospection ;
- elle ne verifie pas automatiquement la conformite juridique de chaque contact ;
- elle ne combine pas encore Hunter.io avec d'autres sources externes comme LinkedIn officiel, registres d'entreprise, CRM ou bases internes.

### Limites fonctionnelles et techniques

Les limites cote application viennent principalement de trois points : les donnees disponibles, les quotas API et l'absence de persistance locale.

Fonctionnellement :

- si Hunter.io ne renvoie pas une information, l'application ne peut pas l'afficher ;
- certains contacts n'ont qu'un email professionnel sans telephone ou adresse ;
- les adresses peuvent etre incompletes ou seulement geographiques ;
- les numeros de telephone doivent etre verifies avant usage commercial ;
- les profils LinkedIn ou X/Twitter peuvent etre absents ou approximatifs ;
- les resultats peuvent varier selon le domaine fourni, le poste cible ou le nom de l'entreprise ;
- une entreprise avec beaucoup d'employes ne signifie pas que Hunter retournera tous les contacts disponibles avec le plan utilise.

Techniquement :

- l'application depend de l'API locale ou hebergee ;
- le frontend doit pouvoir joindre l'API ;
- le backend doit avoir une cle Hunter.io valide ;
- les types partages doivent etre reconstruits apres certains changements ;
- les donnees ne sont pas encore stockees ;
- le cache n'est pas encore implemente ;
- les sessions d'acces sont simples et basees sur un mot de passe/code partage ;
- l'application n'est pas encore optimisee pour une forte charge ou un usage multi-equipe.

### Possibilites d'amelioration futures

Plusieurs evolutions peuvent rendre ContactFlow plus utile et plus robuste :

- ajouter une base de donnees PostgreSQL pour sauvegarder les recherches et les prospects ;
- ajouter un cache pour reduire les appels repetes a Hunter.io et economiser les credits ;
- ajouter un export CSV, Excel ou Google Sheets ;
- ajouter une integration CRM ;
- ajouter des listes de prospects et un systeme de favoris ;
- ajouter un systeme de tags, notes et statut commercial ;
- ajouter un score de qualite plus avance base sur la completude des donnees ;
- ajouter une vue entreprise avec plusieurs contacts regroupes par departement ;
- ajouter une gestion multi-utilisateur avec roles et permissions ;
- ajouter un tableau de bord des credits consommes et des recherches effectuees ;
- ajouter une meilleure gestion RGPD, consentement, base legale et suppression de donnees ;
- ajouter des controles pour choisir quelles sources Hunter utiliser afin de maitriser les couts ;
- ajouter un mode "recherche economique" et un mode "enrichissement complet" ;
- ajouter une page d'administration pour regler les limites sans modifier le `.env` ;
- ajouter des tests automatises sur les scenarios critiques ;
- ajouter un deploiement production avec domaine, HTTPS, logs et monitoring.

## Conclusion

ContactFlow est aujourd'hui une application de prospection centree sur l'exploitation de Hunter.io. Elle permet deja de tester la richesse des donnees disponibles, d'afficher des fiches prospects structurees et de proteger l'acces par mot de passe/code.

Sa principale force est de centraliser plusieurs capacites Hunter.io dans une interface simple. Sa principale limite est que la qualite finale depend directement des donnees et du plan Hunter.io utilise. Pour passer a une version plus professionnelle, les prochaines etapes importantes seraient la sauvegarde des recherches, l'export des prospects, le cache API, la gestion multi-utilisateur et un meilleur pilotage des couts de credits.
