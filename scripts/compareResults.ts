/**
 * Compare les résultats des modèles Publicodes V1 et V2 sur chaque situation.
 *
 * Les deux modèles doivent décrire le même modèle métier : les règles exposées
 * par les deux modèles sont comparées. Une règle exposée par le modèle V2 mais
 * absente du modèle V1 ne peut pas être comparée : elle est signalée par un
 * avertissement puis exclue de la comparaison, sans interrompre le script.
 *
 * Pour chaque situation, la règle de référence et l'ensemble des règles du
 * modèle sont évalués avec les deux moteurs : les valeurs (avec une tolérance
 * pour les arrondis flottants) et les unités doivent être identiques. En cas
 * d'écart, le détail des règles divergentes est affiché afin d'identifier
 * l'origine du problème.
 *
 * Seule la logique de comparaison vit ici : le formatage et le rendu console
 * sont délégués à `utils.ts`.
 *
 * Le modèle comparé est passé en argument : ses artefacts de compilation sont
 * lus aux emplacements conventionnels décrits par `model.ts`. La compilation
 * n'est pas déclenchée ici : `compare` lit ce qui a été compilé.
 *
 * Usage : node scripts/compareResults.ts <modèle>
 */

import { pathToFileURL } from 'node:url';

import LegacyEngine, { serializeUnit } from 'publicodes';

import { assertCompiled, modelPaths, readModelArg } from './model.ts';
import {
  type ComparedValue,
  type Divergence,
  type SituationReport,
  formatError,
  isEmpty,
  isNoUnit,
  isNumeric,
  printHeader,
  printSituationReport,
  printSkippedSituation,
  printSummary,
  printWarning,
} from './utils.ts';

/** Une situation : les entrées du modèle, par nom de règle. */
type Situation = Record<string, unknown>;

/** Contrat commun aux `situations.ts` d'un modèle. */
interface SituationsModule {
  default: Situation[];
  referenceRule: string;
}

/**
 * Les types du modèle V2 (`Evaluated`, `Options`…) sont déclarés en JSDoc
 * `@private` dans le fichier généré et ne sont pas exportés par `publicodes`,
 * dont l'`EvaluatedNode` décrit la forme V1. Le modèle étant chargé
 * dynamiquement (son nom vient de la ligne de commande), on décrit ici la seule
 * surface qu'utilise la comparaison.
 */
interface V2Rule {
  /** Unité statique de la règle, absente des règles non numériques. */
  unit?: string;
  evaluate: (situation: Situation) => { value: unknown };
}

type V2Rules = Record<string, V2Rule>;

type RuleName = keyof V2Rules;

type V1Situation = Parameters<LegacyEngine['setSituation']>[0];

const args = process.argv.slice(2);
const model = readModelArg(args, 'pnpm compare <modèle>');
const paths = modelPaths(model);

assertCompiled(model);

/** Import dynamique : le modèle comparé n'est connu qu'à l'exécution. */
const loadModule = <T>(file: string): Promise<T> =>
  import(pathToFileURL(file).href) as Promise<T>;

/** Le modèle V1 est sérialisé en JSON, d'où l'attribut d'import `type: json`. */
const loadJson = async <T>(file: string): Promise<T> =>
  (await import(pathToFileURL(file).href, { with: { type: 'json' } }))
    .default as T;

const v1Rules = await loadJson<Record<string, unknown>>(paths.v1Model);
const v1Situations = (
  await loadModule<{ default: V1Situation[] }>(paths.v1Situations)
).default;
const rules = (await loadModule<{ default: V2Rules }>(paths.v2Model)).default;
const { default: situations, referenceRule } =
  await loadModule<SituationsModule>(paths.v2Situations);

/** Tolérance relative pour absorber les erreurs d'arrondi flottant. */
const RELATIVE_TOLERANCE = 1e-9;

const v1RuleNames = new Set(Object.keys(v1Rules));
const v2RuleNames = Object.keys(rules) as RuleName[];

const missingInV1 = v2RuleNames.filter((rule) => !v1RuleNames.has(rule));
const comparedRules = v2RuleNames.filter((rule) => v1RuleNames.has(rule));

/**
 * Sans la règle de référence dans les deux modèles, le rapport n'a plus de sens :
 * c'est la seule règle dont l'absence interrompt le script.
 */
const assertReferenceRuleIsComparable = (): void => {
  if (!(referenceRule in rules)) {
    throw new Error(
      `La règle de référence « ${referenceRule} » est absente du modèle V2.`,
    );
  }
  if (!v1RuleNames.has(referenceRule)) {
    throw new Error(
      `La règle de référence « ${referenceRule} » est absente du modèle V1.`,
    );
  }
};

/** L'unité est absente des règles non numériques. */
const unitOf = (rule: RuleName): string | undefined => {
  const candidate: unknown = rules[rule];
  if (typeof candidate !== 'object' || candidate === null) return undefined;
  return 'unit' in candidate && typeof candidate.unit === 'string'
    ? candidate.unit
    : undefined;
};

/** Le moteur V1 confond « non applicable » et « non défini » (valeur `null`). */
const valuesAreEqual = (v1: unknown, v2: unknown): boolean => {
  if (v1 === v2) return true;
  if (isNumeric(v1) && isNumeric(v2)) {
    return (
      Math.abs(v1 - v2) <=
      RELATIVE_TOLERANCE * Math.max(1, Math.abs(v1), Math.abs(v2))
    );
  }
  return isEmpty(v1) && isEmpty(v2);
};

/**
 * Les deux moteurs expriment l'absence d'unité différemment (`""` en V1,
 * `"aucune"` en V2) : ces deux notations sont équivalentes. En revanche,
 * « aucune » face à une unité réelle est une divergence.
 */
const unitsAreEqual = (v1?: string, v2?: string): boolean =>
  isNoUnit(v1) && isNoUnit(v2) ? true : v1 === v2;

/** Écart relatif utilisé pour classer les divergences par importance. */
const divergenceScore = (v1: unknown, v2: unknown): number => {
  if (!isNumeric(v1) || !isNumeric(v2)) return Infinity;
  if (v1 === 0) return Math.abs(v2);
  return Math.abs((v2 - v1) / v1);
};

const errorValue = (error: unknown): ComparedValue => ({
  value: `⚠ ${formatError(error)}`,
});

const compareRule = (
  rule: RuleName,
  v1Engine: LegacyEngine,
  situation: Situation,
): Divergence | undefined => {
  let v1: ComparedValue;
  let v2: ComparedValue;
  let failed = false;

  try {
    const evaluated = v1Engine.evaluate(rule);
    v1 = {
      value: evaluated.nodeValue,
      unit: serializeUnit(evaluated.unit),
    };
  } catch (error) {
    v1 = errorValue(error);
    failed = true;
  }

  try {
    const evaluated = rules[rule].evaluate(situation);
    v2 = { value: evaluated.value, unit: unitOf(rule) };
  } catch (error) {
    v2 = errorValue(error);
    failed = true;
  }

  const valueMismatch = !failed && !valuesAreEqual(v1.value, v2.value);

  // Une unité n'est comparable que si les deux moteurs ont évalué une valeur.
  const unitMismatch =
    !failed &&
    !isEmpty(v1.value) &&
    !isEmpty(v2.value) &&
    !unitsAreEqual(v1.unit, v2.unit);

  if (failed || valueMismatch || unitMismatch) {
    return {
      rule,
      v1,
      v2,
      failed,
      valueMismatch,
      unitMismatch,
      score: divergenceScore(v1.value, v2.value),
    };
  }
  return undefined;
};

/**
 * Un écart d'unité n'est pas observable sur une valeur nulle : le moteur V1 perd
 * l'unité d'une évaluation qui vaut `0`, alors que V2 expose l'unité statique de
 * la règle. Ces écarts sont donc signalés sans être comptés comme divergences.
 */
const isUnitWarning = (divergence: Divergence): boolean =>
  !divergence.failed &&
  !divergence.valueMismatch &&
  divergence.unitMismatch &&
  divergence.v1.value === 0 &&
  divergence.v2.value === 0;

const compareSituation = (
  situation: Situation,
  v1Engine: LegacyEngine,
): SituationReport => {
  const v1Reference = v1Engine.evaluate(referenceRule);
  const v2Reference = rules[referenceRule].evaluate(situation);
  const v1ReferenceValue: ComparedValue = {
    value: v1Reference.nodeValue,
    unit: serializeUnit(v1Reference.unit),
  };
  const v2ReferenceValue: ComparedValue = {
    value: v2Reference.value,
    unit: unitOf(referenceRule),
  };

  const divergences = comparedRules
    .map((rule) => compareRule(rule, v1Engine, situation))
    .filter((divergence): divergence is Divergence => divergence !== undefined);

  return {
    index: 0,
    situation,
    referenceRule,
    v1Reference: v1ReferenceValue,
    v2Reference: v2ReferenceValue,
    referenceMatches:
      valuesAreEqual(v1ReferenceValue.value, v2ReferenceValue.value) &&
      unitsAreEqual(v1ReferenceValue.unit, v2ReferenceValue.unit),
    divergences: divergences.filter((divergence) => !isUnitWarning(divergence)),
    unitWarnings: divergences.filter(isUnitWarning),
    comparedRulesCount: comparedRules.length,
  };
};

assertReferenceRuleIsComparable();

printHeader({
  referenceRule,
  situationsCount: situations.length,
  comparedRulesCount: comparedRules.length,
});

if (missingInV1.length > 0) {
  printWarning(
    `${missingInV1.length} règle(s) du modèle V2 absente(s) du modèle V1, exclue(s) de la comparaison :\n` +
      missingInV1.map((rule) => `  - ${rule}`).join('\n'),
  );
}

let divergentSituationsCount = 0;
let totalDivergences = 0;
/** Écarts d'unité non bloquants, dédoublonnés par règle pour le récapitulatif. */
const unitWarnings = new Map<string, Divergence>();

situations.forEach((situation, index) => {
  const situationNumber = index + 1;
  const v1Situation = v1Situations[index];

  if (!v1Situation) {
    printSkippedSituation(
      situationNumber,
      'pas de situation V1 correspondante',
    );
    return;
  }

  const v1Engine = new LegacyEngine(
    v1Rules as ConstructorParameters<typeof LegacyEngine>[0],
  );

  try {
    v1Engine.setSituation(v1Situation);
  } catch (error) {
    printSkippedSituation(
      situationNumber,
      `erreur V1 à l'initialisation : ${formatError(error)}`,
    );
    divergentSituationsCount += 1;
    return;
  }

  const report = compareSituation(situation, v1Engine);
  report.index = situationNumber;
  printSituationReport(report);

  if (!report.referenceMatches || report.divergences.length > 0) {
    divergentSituationsCount += 1;
    totalDivergences += report.divergences.length;
  }
  report.unitWarnings.forEach((warning) =>
    unitWarnings.set(warning.rule, warning),
  );
});

printSummary({
  referenceRule,
  situationsCount: situations.length,
  comparedRulesCount: comparedRules.length,
  divergentSituationsCount,
  totalDivergences,
  unitWarnings: [...unitWarnings.values()],
});

if (divergentSituationsCount > 0) {
  process.exitCode = 1;
}
