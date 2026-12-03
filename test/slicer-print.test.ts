import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSlicerPrint } from '../src/slicer-print.ts';

test('usa o peso e tempo totais do fatiador com vírgula decimal', () => {
  assert.deepEqual(parseSlicerPrint(`
    Resumo do fatiamento
    Peso do modelo: 75,20 g
    Suportes: 10,25 g
    Purga: 7,80 g
    Peso total do filamento: 93,25 g
    Tempo do modelo: 1h 20min
    Tempo total de impressão: 1h 37min 22s
  `), { grams: 93.25, minutes: 98 });
});

test('lê filamento em gramas mesmo quando o mesmo resumo mostra metros e custo', () => {
  assert.deepEqual(parseSlicerPrint(`
    Total filament: 8.55 m 25.47 g 0.69 $
    Model printing time: 17m
    Total time: 30m35s
  `), { grams: 25.47, minutes: 31 });
});

test('lê valores separados das legendas em linhas consecutivas', () => {
  assert.deepEqual(parseSlicerPrint('Filamento usado\n0,125 kg\nTempo estimado\n02:35:00'), { grams: 125, minutes: 155 });
  assert.deepEqual(parseSlicerPrint('Total\n12.55 g\nTotal time\n1d 2h 04m'), { grams: 12.55, minutes: 1564 });
});

test('aceita grupos de milhar quando o separador decimal é explícito', () => {
  for (const weight of ['1.234,50', '1,234.50', '1 234,50']) {
    assert.equal(parseSlicerPrint('Peso total: ' + weight + ' g').grams, 1234.5);
  }
});

test('deixa em branco valores ilegíveis, conflitantes ou sem unidade identificável', () => {
  assert.deepEqual(parseSlicerPrint('Peso do modelo: 45 g\nTempo de preparação: 6m'), { grams: null, minutes: null });
  assert.deepEqual(parseSlicerPrint('Total filament: 1,234 g\nTotal time: 01:35'), { grams: null, minutes: null });
  assert.deepEqual(parseSlicerPrint('Peso total: 12 g\nPeso total: 23 g\nTempo de impressão: 45 minutos'),
    { grams: null, minutes: 45 });
  assert.deepEqual(parseSlicerPrint('Filament used: 23 m\nTempo estimado: 2 horas 25 minutos'), { grams: null, minutes: 145 });
  assert.deepEqual(parseSlicerPrint('Peso total: -23 g\nTotal time: 0m'), { grams: null, minutes: null });
});
