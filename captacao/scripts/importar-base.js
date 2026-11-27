// Importa a base pelo terminal: npm run importar -- caminho/da/base.csv
import fs from 'node:fs';
import { lerCSV, montarBase, salvarBase, resumoBase } from '../lib/base.js';

const arq = process.argv[2];
if (!arq || !fs.existsSync(arq)) {
  console.error('Uso: npm run importar -- caminho/base-completa-curitiba-rmc-2026-11-27.csv');
  process.exit(1);
}
const lista = montarBase(lerCSV(fs.readFileSync(arq, 'utf8')));
salvarBase(lista);
console.log('Base importada:', resumoBase());
