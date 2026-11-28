import { describe, expect, it } from 'vitest';

import { nomeOp } from '../../../src/processes/op/pdf.js';
import {
  ALTURA_ARTE_MM,
  escaparHtml,
  formatarDataOp,
  formatarQuantidade,
  htmlDaOp,
  PASSOS_PROCESSO,
} from '../../../src/processes/op/template.js';
import type { OrdemProducao } from '../../../src/processes/op/tipos.js';

const opBase = (): OrdemProducao => ({
  numero: 12,
  data: new Date(2026, 10, 2),
  empresa: 'Roma Embalagens',
  cliente: { nome: 'Cliente Ficticio Ltda', fantasia: 'Pizzaria Ficticia' },
  numeroPedido: '9001',
  previsaoInicial: new Date(2026, 9, 12),
  previsaoFinal: new Date(2026, 9, 20),
  item: { descricao: 'Caixa Sintetica 35', codigo: '900001', unidade: 'UN', quantidade: 1000 },
  insumos: [
    { nome: 'Papel sintetico A', unidade: 'UN', quantidadePorUnidade: 0.5 },
    { nome: 'Papel sintetico B', unidade: 'UN', quantidadePorUnidade: 1 },
  ],
});

const arte = { imagem: { bytes: new Uint8Array([1, 2, 3]), mime: 'image/png' } };

describe('formatação', () => {
  it('escapa os caracteres especiais de HTML', () => {
    expect(escaparHtml(`<b a="1" b='2'>&</b>`)).toBe(
      '&lt;b a=&quot;1&quot; b=&#39;2&#39;&gt;&amp;&lt;/b&gt;',
    );
  });

  it('formata datas locais e deixa a ausente como linha em branco', () => {
    expect(formatarDataOp(new Date(2026, 0, 5))).toBe('05/01/2026');
    expect(formatarDataOp(undefined)).toBe('__/__/____');
  });

  it('formata quantidades no padrão brasileiro com 2 casas', () => {
    expect(formatarQuantidade(1000)).toBe('1.000,00');
    expect(formatarQuantidade(0.5)).toBe('0,50');
  });
});

describe('htmlDaOp', () => {
  it('mostra número, datas, cliente fantasia e nº do pedido', () => {
    const html = htmlDaOp(opBase());
    expect(html).toContain('Ordem de Produção nº 12');
    expect(html).toContain('Data: 02/11/2026');
    expect(html).toContain('Pizzaria Ficticia');
    expect(html).not.toContain('Cliente Ficticio Ltda');
    expect(html).toContain('9001');
    expect(html).toContain('12/10/2026');
    expect(html).toContain('20/10/2026');
  });

  it('usa o nome do cliente quando não há fantasia', () => {
    const op = opBase();
    op.cliente = { nome: 'Cliente Ficticio Ltda', fantasia: '  ' };
    expect(htmlDaOp(op)).toContain('Cliente Ficticio Ltda');
  });

  it('deixa a previsão final em branco quando o pedido não tem data prevista', () => {
    const op = opBase();
    delete op.previsaoFinal;
    expect(htmlDaOp(op)).toMatch(/Previsão final<\/span><span class="valor">__\/__\/____/);
  });

  it('calcula a quantidade total de cada insumo pela quantidade do item', () => {
    const html = htmlDaOp(opBase());
    expect(html).toContain('500,00');
    expect(html).toMatch(/1,00<\/td>\s*<td class="num">1\.000,00/);
  });

  it('lista os 4 passos com Máquina em branco, sem Sim/Não nem parênteses de marcação', () => {
    const html = htmlDaOp(opBase());
    expect(html).toContain('<th class="maquina">Máquina</th>');
    PASSOS_PROCESSO.forEach((passo, i) => expect(html).toContain(`${i + 1}) ${passo}`));
    expect(html.match(/<td class="maquina"><\/td>/g)).toHaveLength(4);
    expect(html).not.toMatch(/>Sim<|>Não<|\( \)|\(X\)/);
    expect(html.match(/____\/____\/______/g)).toHaveLength(4);
  });

  it('deixa a data de entrega em branco sem pré-preenchimento e mostra a informada', () => {
    expect(htmlDaOp(opBase())).toMatch(
      /Data entrega de produção<\/span><span class="valor">__\/__\/____/,
    );
    const op = opBase();
    op.dataEntrega = new Date(2026, 10, 20);
    expect(htmlDaOp(op)).toMatch(
      /Data entrega de produção<\/span><span class="valor">20\/11\/2026/,
    );
  });

  it('preenche as quatro linhas, incluindo Folhas Acerto, sem deslocar os dados', () => {
    const op = opBase();
    op.processo = [
      { quantidade: '50' },
      {
        maquina: 'Favorit',
        quantidade: '1000',
        responsavel: 'Operador Ficticio',
        data: new Date(2026, 10, 3),
      },
      { maquina: 'Rekord', quantidade: '2000', responsavel: 'Operador B' },
      { quantidade: '3000', responsavel: 'Operador C' },
    ];
    const html = htmlDaOp(op);
    expect(html).toMatch(
      /1\) Folhas Acerto<\/td>\s*<td class="maquina"><\/td>\s*<td class="qtde">50<\/td><td class="responsavel"><\/td>\s*<td class="data">____\/____\/______<\/td>/,
    );
    expect(html).toMatch(
      /2\) Off-Set<\/td>\s*<td class="maquina">Favorit<\/td>\s*<td class="qtde">1000<\/td><td class="responsavel">Operador Ficticio<\/td>\s*<td class="data">03\/11\/2026<\/td>/,
    );
    expect(html).toMatch(
      /3\) Acoplagem<\/td>\s*<td class="maquina">Rekord<\/td>\s*<td class="qtde">2000<\/td><td class="responsavel">Operador B<\/td>/,
    );
    expect(html).toMatch(
      /4\) Corte e Vinco<\/td>\s*<td class="maquina"><\/td>\s*<td class="qtde">3000<\/td><td class="responsavel">Operador C<\/td>/,
    );
    expect(html.match(/____\/____\/______/g)).toHaveLength(3);
    expect(html.match(/<td class="maquina"><\/td>/g)).toHaveLength(2);
    expect(html).not.toMatch(/\(X\)|\( \)/);
  });

  it('Formato: entre Insumos e Descrição do Processo, escapado, com as quebras de linha', () => {
    const html = htmlDaOp({ ...opBase(), formato: 'Caixa 35 x 35\nTampa <b> & fundo' });
    expect(html).toMatch(
      /Insumos \(matéria prima\)[\s\S]*<h2>Formato<\/h2>[\s\S]*Descrição do Processo/,
    );
    expect(html).toContain(
      '<div class="caixa formato">Caixa 35 x 35\nTampa &lt;b&gt; &amp; fundo</div>',
    );
  });

  it('sem Formato (ausente ou só espaços), o bloco não sai', () => {
    for (const formato of [undefined, '', '  \n ']) {
      expect(htmlDaOp({ ...opBase(), formato })).not.toContain('<h2>Formato</h2>');
    }
  });

  it('usa a mesma sequência de quatro passos no PDF e no pré-preenchimento', () => {
    expect(PASSOS_PROCESSO).toEqual(['Folhas Acerto', 'Off-Set', 'Acoplagem', 'Corte e Vinco']);
    const html = htmlDaOp(opBase());
    expect(html).toMatch(
      /1\) Folhas Acerto[\s\S]*2\) Off-Set[\s\S]*3\) Acoplagem[\s\S]*4\) Corte e Vinco/,
    );
    for (const removido of ['Guilhotina', 'Colagem', 'Inspeção Final', 'Despacho', '5)']) {
      expect(html).not.toContain(removido);
    }
  });

  it('escapa a máquina, o responsável e a quantidade do processo', () => {
    const op = opBase();
    op.processo = [{ maquina: '<Ultra>', quantidade: '<1>', responsavel: 'Ana & <b>Bia</b>' }];
    const html = htmlDaOp(op);
    expect(html).toContain('&lt;1&gt;');
    expect(html).toContain('&lt;Ultra&gt;');
    expect(html).toContain('Ana &amp; &lt;b&gt;Bia&lt;/b&gt;');
    expect(html).not.toContain('<b>Bia</b>');
  });

  it('escapa os textos vindos do pedido e da observação', () => {
    const op = opBase();
    op.item.descricao = '<script>alert(1)</script>';
    op.observacao = 'Fundo & tampa <juntos>';
    const html = htmlDaOp(op);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('Fundo &amp; tampa &lt;juntos&gt;');
  });

  it('sem arte, não tem o bloco de arte', () => {
    const html = htmlDaOp(opBase());
    expect(html).not.toContain('class="arte"');
    expect(html).not.toContain('class="detalhes"');
  });

  it('com arte, mostra a imagem, as máquinas e a cor', () => {
    const op = { ...opBase(), arte: { ...arte, maquinas: ['Favorit', 'Rekord'], cor: '4x0' } };
    const html = htmlDaOp(op);
    expect(html).toContain('class="arte"');
    expect(html).toContain('src="data:image/png;base64,AQID"');
    expect(html).toContain('Favorit, Rekord');
    expect(html).toContain('4x0');
    expect(html).toContain(`height: ${ALTURA_ARTE_MM}mm`);
    expect(ALTURA_ARTE_MM).toBe(44);
  });

  it('com arte sem imagem, mostra o aviso no lugar da imagem', () => {
    const html = htmlDaOp({ ...opBase(), arte: { maquinas: [], cor: 'Preto' } });
    expect(html).toContain('Arte sem imagem cadastrada');
    expect(html).not.toContain('data:image');
    expect(html).toContain('Preto');
  });

  it('recusa imagem com tipo fora da lista', () => {
    const op = {
      ...opBase(),
      arte: { imagem: { bytes: new Uint8Array([1]), mime: 'text/html' }, maquinas: [], cor: 'x' },
    };
    expect(() => htmlDaOp(op)).toThrow(/não suportado/);
  });

  it('usa a logo quando existe, senão o nome da empresa', () => {
    expect(htmlDaOp(opBase())).toContain('<div class="empresa">Roma Embalagens</div>');
    const comLogo = htmlDaOp({ ...opBase(), logo: arte.imagem });
    expect(comLogo).toContain('class="logo" src="data:image/png;base64,AQID"');
    expect(comLogo).not.toContain('<div class="empresa">');
  });
});

describe('nomeOp', () => {
  it('monta o nome com número, cliente e código, sem caracteres inválidos', () => {
    const op = opBase();
    op.cliente.fantasia = 'Pizzaria: Ficticia/Sul';
    expect(nomeOp(op)).toBe('OP 12 Pizzaria_ Ficticia_Sul 900001.pdf');
  });
});
