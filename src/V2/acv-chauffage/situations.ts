import rules from './model.publicodes.js';

/**
 * Paramètres acceptés par une règle, extraits de la signature `evaluate` émise
 * dans le JSDoc du module compilé.
 */
type RuleParameters<Rule> = Rule extends {
  evaluate: (...args: infer Args) => unknown;
}
  ? NonNullable<Args[0]>
  : never;

/**
 * Règle sur laquelle sont typées les situations. Le bilan total dépend de toutes
 * les autres règles : ses paramètres couvrent donc l'ensemble des entrées du
 * modèle, et une clé inconnue devient une erreur de compilation.
 */
export const referenceRule = 'CEREN . empreinte électricité par m2';

export type Situation = Partial<
  RuleParameters<(typeof rules)[typeof referenceRule]>
>;

export interface NamedSituation {
  titre: string;
  description: string;
  situation: Situation;
}

const namedSituations: Record<string, NamedSituation> = {
  'surface moyenne': {
    titre: 'Surface moyenne',
    description: "Calcul de la consommation d'énergie pour une surface moyenne",
    situation: {},
  },
};

export default Object.values(namedSituations).map(({ situation }) => situation);
