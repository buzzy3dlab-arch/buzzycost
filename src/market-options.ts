/** Fixed lists of the Mercado page, kept apart so the data schema can read them without the calculations. */
export const marketSources = ['mercadolivre', 'shopee', 'elo7', 'instagram', 'other'] as const;
export type MarketSource = typeof marketSources[number];
export const marketSourceNames: Record<MarketSource, string> = {
  mercadolivre: 'Mercado Livre', shopee: 'Shopee', elo7: 'Elo7', instagram: 'Instagram', other: 'Outro'
};

export const marketStages = ['watching', 'testing', 'selling', 'dropped'] as const;
export type MarketStage = typeof marketStages[number];
export const marketStageNames: Record<MarketStage, string> = {
  watching: 'Monitorando', testing: 'Em teste', selling: 'Vendendo', dropped: 'Descartado'
};

export const marketLicenses = ['unknown', 'own', 'commercial', 'personal'] as const;
export type MarketLicense = typeof marketLicenses[number];
export const marketLicenseNames: Record<MarketLicense, string> = {
  unknown: 'Ainda não conferi', own: 'Modelo próprio', commercial: 'Permite venda', personal: 'Só uso pessoal'
};

export const marketDemands = ['low', 'medium', 'high', 'very-high'] as const;
export const marketDemandNames: Record<typeof marketDemands[number], string> = {
  low: 'Baixa', medium: 'Média', high: 'Alta', 'very-high': 'Muito alta'
};

export const marketEases = ['easy', 'medium', 'hard'] as const;
export const marketEaseNames: Record<typeof marketEases[number], string> = {
  easy: 'Fácil: imprime e entrega', medium: 'Média: suporte ou montagem', hard: 'Difícil: pintura ou muitas falhas'
};

export const marketSeasons = ['back-to-school', 'carnival', 'women', 'easter', 'mothers', 'valentines', 'june', 'fathers',
  'children', 'aparecida', 'teachers', 'halloween', 'black-friday', 'christmas'] as const;
export type MarketSeason = typeof marketSeasons[number];
export const marketSeasonNames: Record<MarketSeason, string> = {
  'back-to-school': 'Volta às aulas', carnival: 'Carnaval', women: 'Dia da Mulher', easter: 'Páscoa', mothers: 'Dia das Mães',
  valentines: 'Dia dos Namorados', june: 'Festa junina', fathers: 'Dia dos Pais', children: 'Dia das Crianças',
  aparecida: 'Nossa Senhora Aparecida', teachers: 'Dia dos Professores', halloween: 'Halloween',
  'black-friday': 'Black Friday', christmas: 'Natal'
};
