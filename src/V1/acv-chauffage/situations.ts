import type { Situation } from 'publicodes';
import type { RuleName } from './publicodes-build/index.js';

export interface NamedSituation {
  titre: string;
  description: string;
  situation: Situation<RuleName>;
}

const namedSituations: Record<string, NamedSituation> = {
  'surface moyenne': {
    titre: 'Surface moyenne',
    description: "Calcul de la consommation d'énergie pour une surface moyenne",
    situation: {},
  },
};

export default Object.values(namedSituations).map(({ situation }) => situation);
