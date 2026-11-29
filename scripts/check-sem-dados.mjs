// Falha se houver dados reais no repositório (seção 10.1 do prompt).
// Regras: nenhuma planilha/ZIP/CSV fora de tests/fixtures; nenhum JSON com cara de registro do sistema fora de tests/.
import { execSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'

let arquivos
try {
  arquivos = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' }).split('\n').filter(Boolean)
} catch {
  console.error('Rode dentro de um repositório git.')
  process.exit(1)
}
const problemas = []
for (const f of arquivos) {
  if (!existsSync(f)) continue
  if (/\.(xlsx|xlsm|xls|csv|zip)$/i.test(f) && !f.startsWith('tests/fixtures/')) problemas.push(`${f}: planilha/ZIP no repositório`)
  if (/(^|\/)(FROTA-FICO-DADOS|dados)\//i.test(f)) problemas.push(`${f}: pasta de dados no repositório`)
  if (f.endsWith('.json') && !f.startsWith('tests/') && !/^(package(-lock)?|tsconfig.*)\.json$/.test(f)) {
    const t = readFileSync(f, 'utf8')
    if (/"(veiculo_placa|registro_id|ultimo_evento_id|km_ultima_preventiva)"/.test(t)) problemas.push(`${f}: parece um registro de dados`)
  }
}
if (problemas.length) {
  console.error('Dados encontrados no repositório:\n' + problemas.join('\n'))
  process.exit(1)
}
console.error(`OK: ${arquivos.length} arquivos verificados, nenhum dado real.`)
