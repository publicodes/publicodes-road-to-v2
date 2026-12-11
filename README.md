# publicodes-road-to-v2

Environment to test model across publicodes V1 and V2

## Compiling

Un modèle vit dans `src/V1/<modèle>` et `src/V2/<modèle>`. Les chemins d'entrée
et de sortie étant conventionnels, les scripts se contentent du nom du modèle
(cf. `scripts/model.ts`) :

| Commande                   | Effet                                                         |
| -------------------------- | ------------------------------------------------------------- |
| `pnpm compile:v1 <modèle>` | `publicodes compile` → `src/V1/<modèle>/publicodes-build/`     |
| `pnpm compile:v2 <modèle>` | `publicodes2 compile` → `src/V2/<modèle>/model.publicodes.js` |

Chaque commande ne lance qu'un compilateur : la migration se fait en enchaînant
`compile:v2` sur le modèle, `compare`, puis les corrections.

Les modèles disponibles sont les répertoires de `src/V2` qui contiennent un
`situations.ts` (aujourd'hui `acv-chauffage`, `acv-numerique`, `ekofest`).

### Comparer les résultats

`pnpm compare <modèle>` évalue chaque situation avec les deux moteurs et
compare la valeur et l'unité de toutes les règles communes aux deux modèles. Le
code de sortie vaut `1` dès qu'une situation diverge. Le script ne compile
rien : il lit les artefacts produits par `compile:v1` et `compile:v2`.

### Compilateurs

Deux compilateurs coexistent : `@publicodes/tools` (V1) et `@publicodes/cli`
(V2). Interface du compilateur V2 (cf. `packages/compiler/bin/cmd_compile.ml`) :

| Argument                    | Description                                             |
| --------------------------- | ------------------------------------------------------- |
| `DIR` (positionnel, requis) | répertoire contenant les `.publicodes` (`-` pour stdin) |
| `-o`, `--output-file FILE`  | fichier de sortie (déf. `model.publicodes.<ext>`)       |
| `-t`, `--output-type TYPE`  | `js` (déf.) \| `debug_eval_tree` \| `json_doc`          |
| `--default-to-public`       | exporte toutes les règles comme publiques               |
| `--without-trace`           | désactive la génération de la trace d'évaluation        |

> Seules les règles marquées `public: oui` (ou toutes avec
> `--default-to-public`) apparaissent dans `export default rules`.

> Le compilateur doit tourner depuis `src/V2` (`-C src/V2`) : les imports
> partagés (`importer: commun`) sont résolus depuis ce répertoire, pas depuis
> celui du modèle. `scripts/compile.ts` s'en charge.
