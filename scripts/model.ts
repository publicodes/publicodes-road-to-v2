/**
 * Résolution du modèle ciblé par les scripts.
 *
 * Les deux versions d'un modèle vivent dans `src/V1/<modèle>` et
 * `src/V2/<modèle>` et leurs artefacts de compilation ont des emplacements
 * conventionnels : le nom du modèle est la seule information à donner en ligne
 * de commande.
 */

import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** Racine du dépôt : les scripts vivent dans `<racine>/scripts`. */
export const rootDir = path.resolve(import.meta.dirname, '..');

/** Répertoires des binaires installés (`publicodes`, `publicodes2`). */
export const binDir = path.join(rootDir, 'node_modules', '.bin');

const modelDir = (version: 'V1' | 'V2', model: string): string =>
  path.join(rootDir, 'src', version, model);

const hasSituations = (model: string): boolean =>
  existsSync(path.join(modelDir('V2', model), 'situations.ts'));

/**
 * Modèles disponibles : les répertoires de `src/V2` qui décrivent des
 * situations (`commun`, qui n'en a pas, en est donc exclu).
 */
export const modelNames: string[] = readdirSync(
  path.join(rootDir, 'src', 'V2'),
  { withFileTypes: true },
)
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .filter(hasSituations)
  .sort();

export interface ModelPaths {
  /** Répertoire des `.publicodes` compilés par `@publicodes/tools` (V1). */
  v1Source: string;
  /** Répertoire de sortie du compilateur V1 (JSON + types). */
  v1Build: string;
  /** Modèle sérialisé produit par le compilateur V1. */
  v1Model: string;
  v1Situations: string;
  /** Répertoire des `.publicodes` compilés par `publicodes2`. */
  v2Source: string;
  /** Module généré par `publicodes2` (`export default rules`). */
  v2Model: string;
  v2Situations: string;
}

export const modelPaths = (model: string): ModelPaths => ({
  v1Source: modelDir('V1', model),
  v1Build: path.join(modelDir('V1', model), 'publicodes-build'),
  v1Model: path.join(
    modelDir('V1', model),
    'publicodes-build',
    'publicodes-road-to-v2.model.json',
  ),
  v1Situations: path.join(modelDir('V1', model), 'situations.ts'),
  v2Source: modelDir('V2', model),
  v2Model: path.join(modelDir('V2', model), 'model.publicodes.js'),
  v2Situations: path.join(modelDir('V2', model), 'situations.ts'),
});

export const fail = (message: string): never => {
  console.error(`${message}\n`);
  process.exit(1);
};

/**
 * Lit le nom du modèle parmi les arguments positionnels (`--flag` ignorés) et
 * vérifie qu'il correspond à un modèle connu.
 */
export const readModelArg = (args: string[], usage: string): string => {
  const available = modelNames.join(', ');
  const [model] = args.filter((arg) => !arg.startsWith('-'));

  if (model === undefined) {
    fail(`Modèle manquant.\nUsage : ${usage}\nModèles disponibles : ${available}`);
  }
  if (!modelNames.includes(model)) {
    fail(`Modèle inconnu : « ${model} ».\nModèles disponibles : ${available}`);
  }
  return model;
};

/**
 * Les scripts de comparaison lisent les artefacts de compilation : les générer
 * explicitement donne un message clair, là où un import échouerait sur un
 * fichier absent.
 */
export const assertCompiled = (model: string): void => {
  const { v1Model, v2Model } = modelPaths(model);
  const missing = [
    { file: v1Model, target: 'v1' },
    { file: v2Model, target: 'v2' },
  ].filter(({ file }) => !existsSync(file));

  if (missing.length > 0) {
    const files = missing.map(({ file }) => path.relative(rootDir, file));
    const commands = missing.map(
      ({ target }) => `pnpm compile:${target} ${model}`,
    );
    fail(
      `Modèle non compilé : ${files.join(', ')}.\n` +
        `Lance d'abord : ${commands.join(' et ')}`,
    );
  }
};
