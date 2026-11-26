# LaserMetal Studio

"Crée une application web professionnelle de CAO/DAO appelée 'LaserMetal Pro' conçue pour la découpe laser et plasma de tôles décoratives.

Fonctionnalités principales : 1. Import & Reproduction IA : Permet d'importer une photo ou un croquis d'un motif. Utilise l'API Gemini pour redresser la perspective, nettoyer les défauts et générer un dessin 2D strictement noir et blanc à bords ultra-nets. 2. Dimensions exactes & Préréglages Ouvrages (en mm) : Ajoute un panneau de configuration avec des champs Largeur (mm) et Hauteur (mm) personnalisables, ainsi qu'un sélecteur de préréglages :

Formats de tôle standards : 1000x2000 mm, 1250x2500 mm, 1500x3000 mm.*

Porte simple : 900x2100 mm / Portail (1 battant) : 1500x2200 mm.*

Fenêtre : 1200x1200 mm / Fenêtre haute : 1000x1400 mm.*

Garde-corps / Balcon : 1200x1000 mm (avec option d'angle d'inclinaison pour escalier).* 3. Paramètres de tôlerie :

Ajout automatique d'un cadre plein (marge de soudure réglable en mm, ex: 30 mm) autour du motif.*

Choix du mode d'ajustement : 'Adapter à la taille' ou 'Répéter le motif (Mosaïque)' sans déformation.*

Calculateur intégré : selon l'épaisseur choisie (1.5 mm, 2 mm, 3 mm, 4 mm), affiche les dimensions exactes, la surface en m² et le poids estimé de la tôle en acier.* 4. Vectorisation & Export à l'échelle 1:1 : Convertit le dessin en tracés vectoriels propres (via imagetracerjs) avec aperçu coté (affichage des cotes en mm sur le dessin) et boutons d'export en DXF (échelle réelle en mm) et SVG."

Bien coder le générateur DXF en JavaScript pur (c'est très simple à faire en texte brut au format LWPOLYLINE ou LINE avec les unités définies sur $INSUNITS = 4 pour les millimètres).

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/c55e0847-47f5-4fa8-bef1-f6798cd9f1fc).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
