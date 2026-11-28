import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { expect, type Page, test } from '@playwright/test';

import { resumirPdf } from '../../tests/helpers/pdf-layout.js';
import { USUARIOS } from '../apoio/ambiente.js';
import { abrirAba, abrirAppLogado, fecharConfiguracoesSeAbrir } from '../apoio/app.js';
import { pastaTemporaria } from '../apoio/arquivos.js';

// OP com a fixture sintética (RPA_OP_MOCK=1, tests/fixtures/pedido-op.json): nada vai ao Bling. A geração
// reserva números de OP só no banco `rpa_e2e`.

const OBSERVACAO = 'Entregar com caixa reforçada (texto fictício).';

async function irParaOpDaRoma(janela: Page): Promise<void> {
  await janela.locator('#empresa').click();
  await janela.locator('dialog#empresas').getByRole('button', { name: /Roma/ }).click();
  await fecharConfiguracoesSeAbrir(janela);
  await abrirAba(janela, 'OP');
}

async function buscarPedido(janela: Page, numero: string): Promise<void> {
  await janela.locator('#op-numeros').fill(numero);
  await janela.locator('#op-confirmar').click();
  await expect(janela.locator('#op-pedidos .op-item', { hasText: '900001' })).toBeVisible({
    timeout: 20_000,
  });
}

const item900001 = (janela: Page) => janela.locator('#op-pedidos .op-item', { hasText: '900001' });

test('observação do pedido: pré-preenche, sai no PDF e, apagada, não volta ao buscar de novo', async () => {
  test.setTimeout(180_000);
  const { app, janela } = await abrirAppLogado(USUARIOS.admin);
  try {
    await irParaOpDaRoma(janela);
    await buscarPedido(janela, '101');

    // A observação da fixture entra como Observação da OP.
    await item900001(janela)
      .getByRole('button', { name: /Editar dados da OP|Pré-preencher OP/ })
      .click();
    const observacao = janela.locator('#op-detalhe').getByLabel('Observação');
    await expect(observacao).toHaveValue(OBSERVACAO);
    await janela.locator('#op-detalhe').getByRole('button', { name: 'Cancelar' }).click();

    // Gera a OP numa pasta temporária e confere o texto do PDF.
    const pasta = pastaTemporaria('op');
    await janela.locator('#op-pasta').fill(pasta);
    await expect(janela.locator('#op-gerar')).toBeEnabled();
    await janela.locator('#op-gerar').click();
    await janela.locator('#op-confirmacao-gerar').click();
    await expect(janela.locator('#op-resumo')).toHaveText(/1 de 1 OP\(s\) gerada\(s\)/, {
      timeout: 120_000,
    });
    const pdfs = readdirSync(pasta).filter((nome) => nome.toLowerCase().endsWith('.pdf'));
    expect(pdfs.length).toBeGreaterThan(0);
    const resumo = await resumirPdf(readFileSync(path.join(pasta, pdfs[0]!)));
    const texto = resumo.texto.replace(/\s+/g, ' ');
    expect(texto).toContain('Entregar com caixa reforçada');
    // Formato: Descrição curta do produto (fixture `produtos-op.json`), entre Insumos e o Processo.
    expect(texto).toMatch(/Insumos .*Formato Formato fictício: 35 x 35 cm .*Descrição do Processo/);
    expect(resumo.paginas).toBe(1);
    expect(texto).toContain('Descrição do Processo Máquina Quantidade Responsável Data Visto');
    expect(texto).toMatch(/1\) Folhas Acerto .*2\) Off-Set .*3\) Acoplagem .*4\) Corte e Vinco/);
    expect(texto).not.toMatch(/\bSim\b|\bNão\b|\( \)|\(X\)/);

    // Apagar a observação, salvar e buscar o pedido de novo: ela não volta.
    await item900001(janela)
      .getByRole('button', { name: /Editar dados da OP|Pré-preencher OP/ })
      .click();
    await observacao.fill('');
    await janela.locator('#op-detalhe').getByRole('button', { name: 'Salvar' }).click();
    await expect(
      item900001(janela).getByRole('button', { name: 'Pré-preencher OP' }),
    ).toBeVisible();
    await buscarPedido(janela, '101');
    await item900001(janela).getByRole('button', { name: 'Pré-preencher OP' }).click();
    await expect(observacao).toHaveValue('');
  } finally {
    await app.close();
  }
});

test('pré-preencher OP: quatro passos com Máquina, salva, reabre, gera o PDF e limpa os campos', async () => {
  test.setTimeout(180_000);
  const { app, janela } = await abrirAppLogado(USUARIOS.admin);
  try {
    await irParaOpDaRoma(janela);
    await buscarPedido(janela, '101');
    const editar = item900001(janela).getByRole('button', {
      name: /Editar dados da OP|Pré-preencher OP/,
    });
    await editar.click();
    const detalhe = janela.locator('#op-detalhe');
    const tabela = detalhe.locator('.op-preenchimento-processo');
    const passos = ['Folhas Acerto', 'Off-Set', 'Acoplagem', 'Corte e Vinco'];
    const maquinas = ['Acerto', 'Favorit', 'Rekord', 'Ultra'];
    await expect(tabela.locator('th')).toHaveText([
      'Passo',
      'Máquina',
      'Quantidade',
      'Responsável',
      'Data',
    ]);
    await expect(tabela.locator('tbody tr')).toHaveCount(4);
    await expect(tabela.locator('select')).toHaveCount(0);
    for (const [i, passo] of passos.entries()) {
      await expect(tabela.locator('tbody tr').nth(i).locator('td').first()).toHaveText(
        `${i + 1}) ${passo}`,
      );
      await expect(detalhe.getByLabel(`${passo}: máquina`)).toHaveValue('');
      await detalhe.getByLabel(`${passo}: máquina`).fill(maquinas[i]!);
      await detalhe.getByLabel(`${passo}: quantidade`).fill(String((i + 1) * 100));
      await detalhe.getByLabel(`${passo}: responsável`).fill(`Operador ${i + 1}`);
      await detalhe.getByLabel(`${passo}: data`).fill('2026-11-28');
    }
    await detalhe.getByRole('button', { name: 'Salvar', exact: true }).click();
    await editar.click();
    for (const [i, passo] of passos.entries()) {
      await expect(detalhe.getByLabel(`${passo}: máquina`)).toHaveValue(maquinas[i]!);
      await expect(detalhe.getByLabel(`${passo}: quantidade`)).toHaveValue(String((i + 1) * 100));
      await expect(detalhe.getByLabel(`${passo}: responsável`)).toHaveValue(`Operador ${i + 1}`);
      await expect(detalhe.getByLabel(`${passo}: data`)).toHaveValue('2026-11-28');
    }
    // Cancelar uma alteração não deve sobrescrever o que foi salvo.
    await detalhe.getByLabel('Off-Set: máquina').fill('Descartar');
    await detalhe.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await editar.click();
    await expect(detalhe.getByLabel('Off-Set: máquina')).toHaveValue('Favorit');
    await detalhe.getByRole('button', { name: 'Cancelar', exact: true }).click();
    const pasta = pastaTemporaria('op-preenchida');
    await janela.locator('#op-pasta').fill(pasta);
    await janela.locator('#op-gerar').click();
    await janela.locator('#op-confirmacao-gerar').click();
    await expect(janela.locator('#op-resumo')).toHaveText(/1 de 1 OP\(s\) gerada\(s\)/, {
      timeout: 120_000,
    });
    const nome = readdirSync(pasta).find((n) => n.toLowerCase().endsWith('.pdf'))!;
    const resumo = await resumirPdf(readFileSync(path.join(pasta, nome)));
    expect(resumo.paginas).toBe(1);
    const texto = resumo.texto.replace(/\s+/g, ' ');
    for (const [i, passo] of passos.entries()) {
      expect(texto).toContain(
        `${i + 1}) ${passo} ${maquinas[i]} ${(i + 1) * 100} Operador ${i + 1} 28/11/2026`,
      );
    }
    await editar.click();
    await detalhe.getByRole('button', { name: 'Limpar tudo', exact: true }).click();
    await detalhe.getByRole('button', { name: 'Salvar', exact: true }).click();
    await editar.click();
    for (const passo of passos) {
      for (const campo of ['máquina', 'quantidade', 'responsável', 'data']) {
        await expect(detalhe.getByLabel(`${passo}: ${campo}`)).toHaveValue('');
      }
    }
  } finally {
    await app.close();
  }
});
