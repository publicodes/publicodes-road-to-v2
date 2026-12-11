/**
 * Compile un modèle avec l'un des deux moteurs. La version est obligatoire :
 * il y a une commande par compilateur, aucune n'en déclenche deux.
 *
 * Les sources et les fichiers de sortie sont déduits du nom du modèle (cf.
 * `model.ts`), ce qui remplace les longues commandes `publicodes compile …` /
 * `publicodes2 compile -C src/V2 … --default-to-public`.
 *
 * Usage :
 *   node scripts/compile.ts --v1 <modèle>     # `publicodes compile` (V1)
 *   node scripts/compile.ts --v2 <modèle>     # `publicodes2 compile` (V2)
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { binDir, fail, modelPaths, readModelArg } from './model.ts';

const targets = ['v1', 'v2'] as const;

type Target = (typeof targets)[number];

/**
 * Le compilateur détaille déjà ses erreurs sur stderr : on propage son code de
 * sortie au lieu de laisser remonter la pile d'appels de `execFileSync`.
 */
const run = (bin: string, args: string[]): void => {
  try {
    execFileSync(path.join(binDir, bin), args, { stdio: 'inherit' });
  } catch (error) {
    const { status } = error as { status?: unknown };
    process.exit(typeof status === 'number' ? status : 1);
  }
};

/** Compilateur historique : lit un répertoire de `.publicodes`, écrit du JSON. */
const compileV1 = (model: string): void => {
  const { v1Source, v1Build } = modelPaths(model);
  run('publicodes', ['compile', v1Source, '-o', v1Build]);
};

/**
 * Compilateur V2 : produit un module JS où chaque règle expose son `evaluate`.
 *
 * `--default-to-public` est nécessaire pour que toutes les règles soient
 * exportées, sans quoi la comparaison serait limitée aux règles `public: oui`.
 *
 * `-C src/V2` n'est pas décoratif : les imports partagés (`importer: commun`)
 * sont résolus depuis ce répertoire, pas depuis celui du modèle.
 */
const compileV2 = (model: string): void => {
  const { v2Source, v2Model } = modelPaths(model);
  run('publicodes2', [
    'compile',
    '-C',
    path.dirname(v2Source),
    path.basename(v2Source),
    '-o',
    v2Model,
    '--default-to-public',
  ]);
};

const args = process.argv.slice(2);
const requested = targets.filter((target) => args.includes(`--${target}`));

if (requested.length !== 1) {
  fail(
    `Indique la version à compiler : --v1 ou --v2.\n` +
      `Usage : pnpm compile:v1 <modèle>\n        pnpm compile:v2 <modèle>`,
  );
}

const target = requested[0];
const model = readModelArg(args, `pnpm compile:${target} <modèle>`);

if (target === 'v1') {
  compileV1(model);
} else {
  compileV2(model);
}
