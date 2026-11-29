import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

/**
 * Leitor e gravador mínimos de XLSX/XLSM (o arquivo é um ZIP com XML).
 * Escrito sem dependências externas para não carregar bibliotecas com vulnerabilidades conhecidas.
 * Lê os valores calculados das fórmulas (o Excel salva o último resultado no arquivo); macros são ignoradas.
 */

export type ValorCelula = string | number | boolean | null

export interface Aba {
  nome: string
  /** linhas[n] = linha n+1 da planilha; cada linha é um mapa coluna ("A", "AB") → valor */
  linhas: Map<number, Map<string, ValorCelula>>
}

const LIMITE_ARQUIVO = 50 * 1024 * 1024

function desescapar(texto: string): string {
  return texto
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#x([0-9A-Fa-f]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function atributo(atributos: string, nome: string): string | null {
  const m = new RegExp(`(?:^|\\s)${nome}="([^"]*)"`).exec(atributos)
  return m ? desescapar(m[1] ?? '') : null
}

function textoDosT(xml: string): string {
  let resultado = ''
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) resultado += desescapar(m[1] ?? '')
  return resultado
}

export function colunaParaIndice(coluna: string): number {
  let n = 0
  for (const ch of coluna) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}

export function indiceParaColuna(indice: number): string {
  let s = ''
  let n = indice
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function caminhoRelativo(alvo: string): string {
  if (alvo.startsWith('/')) return alvo.slice(1)
  return `xl/${alvo.replace(/^\.\//, '')}`
}

/** Lê todas as abas (ou só as pedidas) de um arquivo XLSX/XLSM. */
export function lerXlsx(bytes: Uint8Array, abasDesejadas?: string[]): Aba[] {
  if (bytes.length > LIMITE_ARQUIVO) throw new Error('Arquivo maior que 50 MB')
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('O arquivo não é um XLSX/XLSM válido')
  let arquivos: Record<string, Uint8Array>
  try {
    arquivos = unzipSync(bytes, {
      filter: (f) => f.name.startsWith('xl/') && f.name.endsWith('.xml') || f.name.endsWith('.rels'),
    })
  } catch {
    throw new Error('Não foi possível abrir o arquivo (ZIP corrompido)')
  }
  const ler = (nome: string): string | null => {
    const a = arquivos[nome]
    return a ? strFromU8(a) : null
  }
  const workbook = ler('xl/workbook.xml')
  const rels = ler('xl/_rels/workbook.xml.rels')
  if (!workbook || !rels) throw new Error('Estrutura do XLSX inválida')

  const destinos = new Map<string, string>()
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = atributo(m[1] ?? '', 'Id')
    const alvo = atributo(m[1] ?? '', 'Target')
    if (id && alvo) destinos.set(id, caminhoRelativo(alvo))
  }

  const compartilhadas: string[] = []
  const sst = ler('xl/sharedStrings.xml')
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) compartilhadas.push(textoDosT(m[1] ?? ''))

  const abas: Aba[] = []
  for (const m of workbook.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const nome = atributo(m[1] ?? '', 'name') ?? ''
    if (abasDesejadas && !abasDesejadas.includes(nome)) continue
    const rid = atributo(m[1] ?? '', 'r:id')
    const caminho = rid ? destinos.get(rid) : undefined
    const xml = caminho ? ler(caminho) : null
    if (!xml) continue
    abas.push({ nome, linhas: lerAba(xml, compartilhadas) })
  }
  return abas
}

function lerAba(xml: string, compartilhadas: string[]): Map<number, Map<string, ValorCelula>> {
  const linhas = new Map<number, Map<string, ValorCelula>>()
  const re = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) {
    const attrs = m[1] ?? ''
    const corpo = m[2] ?? ''
    const ref = atributo(attrs, 'r')
    if (!ref) continue
    const partes = /^([A-Z]+)(\d+)$/.exec(ref)
    if (!partes) continue
    const tipo = atributo(attrs, 't')
    const v = /<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1]
    let valor: ValorCelula = null
    if (tipo === 's') valor = v !== undefined ? (compartilhadas[Number(v)] ?? null) : null
    else if (tipo === 'inlineStr') valor = textoDosT(corpo)
    else if (tipo === 'str') valor = v !== undefined ? desescapar(v) : null
    else if (tipo === 'b') valor = v === '1'
    else if (tipo === 'e') valor = null
    else if (v !== undefined) {
      const n = Number(v)
      valor = Number.isFinite(n) ? n : desescapar(v)
    }
    if (valor === '' || valor === null) continue
    const linha = Number(partes[2])
    const mapa = linhas.get(linha) ?? new Map<string, ValorCelula>()
    mapa.set(partes[1] ?? '', valor)
    linhas.set(linha, mapa)
  }
  return linhas
}

/* ------------------------------------------------------------------ CSV */

/** Lê CSV com separador ";" ou "," e aspas. Devolve no mesmo formato de Aba. */
export function lerCsv(texto: string, nome = 'CSV'): Aba {
  const limpo = texto.replace(/^\uFEFF/, '')
  const primeira = limpo.split(/\r?\n/, 1)[0] ?? ''
  const sep = (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) ? ';' : ','
  const linhas = new Map<number, Map<string, ValorCelula>>()
  let linha = 1
  let coluna = 1
  let campo = ''
  let aspas = false
  let atual = new Map<string, ValorCelula>()
  const fecharCampo = () => {
    const t = campo.trim()
    if (t !== '') {
      const n = Number(t)
      atual.set(indiceParaColuna(coluna), /^-?\d+(\.\d+)?$/.test(t) && Number.isFinite(n) ? n : t)
    }
    campo = ''
    coluna += 1
  }
  for (let i = 0; i < limpo.length; i++) {
    const ch = limpo[i]
    if (aspas) {
      if (ch === '"' && limpo[i + 1] === '"') {
        campo += '"'
        i++
      } else if (ch === '"') aspas = false
      else campo += ch
      continue
    }
    if (ch === '"') aspas = true
    else if (ch === sep) fecharCampo()
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && limpo[i + 1] === '\n') i++
      fecharCampo()
      if (atual.size > 0) linhas.set(linha, atual)
      atual = new Map()
      linha += 1
      coluna = 1
    } else campo += ch
  }
  if (campo !== '' || atual.size > 0) {
    fecharCampo()
    if (atual.size > 0) linhas.set(linha, atual)
  }
  return { nome, linhas }
}

/* ------------------------------------------------------------------ gravação */

export interface PlanilhaSaida {
  nome: string
  /** linhas antes do cabeçalho (ex.: título e legenda) */
  linhasAntes?: (string | number | null)[][]
  cabecalho: string[]
  linhas: (string | number | null)[][]
  larguras?: number[]
}

function escaparXml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // remove caracteres de controle que o Excel não aceita (mantém \t, \n e \r)
    .split('')
    .filter((c) => {
      const n = c.charCodeAt(0)
      return n >= 32 || n === 9 || n === 10 || n === 13
    })
    .join('')
}

function nomeAbaSeguro(nome: string, usados: Set<string>): string {
  let base = nome.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Planilha'
  let n = 2
  while (usados.has(base)) base = `${base.slice(0, 28)} ${n++}`
  usados.add(base)
  return base
}

/** Gera um XLSX com cabeçalho azul FICO, filtro e primeira linha congelada. */
export function gerarXlsx(planilhas: PlanilhaSaida[], titulo?: string): Uint8Array {
  const usados = new Set<string>()
  const nomes = planilhas.map((p) => nomeAbaSeguro(p.nome, usados))
  const arquivos: Record<string, Uint8Array> = {}
  arquivos['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${planilhas
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('')}</Types>`,
  )
  arquivos['_rels/.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  )
  arquivos['xl/workbook.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${nomes
      .map((n, i) => `<sheet name="${escaparXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
  )
  arquivos['xl/_rels/workbook.xml.rels'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${planilhas
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${planilhas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  )
  // estilos: 0 normal · 1 cabeçalho (branco em azul FICO) · 2 título
  arquivos['xl/styles.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="13"/><color rgb="FF2E4FA8"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2E4FA8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>`,
  )
  planilhas.forEach((p, i) => {
    const antes = p.linhasAntes ?? []
    const deslocamento = (titulo ? 2 : 0) + antes.length
    const linhasXml: string[] = []
    if (titulo) linhasXml.push(`<row r="1"><c r="A1" t="inlineStr" s="2"><is><t>${escaparXml(titulo)}</t></is></c></row>`)
    const montar = (valores: (string | number | null)[], r: number, estilo: number) =>
      `<row r="${r}">${valores
        .map((v, c) => {
          const ref = `${indiceParaColuna(c + 1)}${r}`
          const s = estilo ? ` s="${estilo}"` : ''
          if (v === null || v === undefined || v === '') return ''
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`
          return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${escaparXml(String(v))}</t></is></c>`
        })
        .join('')}</row>`
    antes.forEach((linha, j) => linhasXml.push(montar(linha, (titulo ? 3 : 1) + j, 0)))
    linhasXml.push(montar(p.cabecalho, 1 + deslocamento, 1))
    p.linhas.forEach((linha, j) => linhasXml.push(montar(linha, j + 2 + deslocamento, 0)))
    const larguras = p.cabecalho.map((h, c) => p.larguras?.[c] ?? Math.min(60, Math.max(10, h.length + 2, ...p.linhas.slice(0, 200).map((l) => String(l[c] ?? '').length + 2))))
    const ultimaCol = indiceParaColuna(Math.max(1, p.cabecalho.length))
    const linhaCab = 1 + deslocamento
    arquivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${linhaCab}" topLeftCell="A${linhaCab + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larguras
        .map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`)
        .join('')}</cols><sheetData>${linhasXml.join('')}</sheetData><autoFilter ref="A${linhaCab}:${ultimaCol}${linhaCab + p.linhas.length}"/></worksheet>`,
    )
  })
  return zipSync(arquivos, { level: 6 })
}
