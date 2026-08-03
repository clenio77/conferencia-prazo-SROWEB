(() => {
  "use strict";

  const API = browser;
  const ID_BOTAO = "ext-listar-vencem-hoje";
  const ID_RESULTADO = "ext-resultado-vencem-hoje";
  const CODIGO_OBJETO = /\b[A-Z]{2}\d{9}[A-Z]{2}\b/i;
  const CHAVE_TRABALHO = "consultaHistoricoTrabalho";
  const CHAVE_RESULTADO = "consultaHistoricoResultado";

  let analisando = false;
  let objetosAtuais = [];
  let resultadosHistorico = new Map();

  function fecharPainelResultado() {
    const painel = document.getElementById(ID_RESULTADO);

    if (painel) {
      painel.remove();
    }
  }

  document.addEventListener("keydown", (evento) => {
    if (evento.key !== "Escape") {
      return;
    }

    fecharPainelResultado();
  });

  function texto(elemento) {
    return (elemento && elemento.textContent ? elemento.textContent : "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function corRGB(elemento) {
    const valor = getComputedStyle(elemento).color;
    const partes = valor.match(/\d+(?:\.\d+)?/g);
    if (!partes || partes.length < 3) return null;
    return partes.slice(0, 3).map(Number);
  }

  function ehLaranja(elemento) {
    const rgb = corRGB(elemento);
    if (!rgb) return false;
    const [r, g, b] = rgb;
    return r >= 160 && g >= 55 && g <= 190 && b <= 120 && r > g && g > b && r - g >= 45;
  }

  function localizarElementoCodigo(celula) {
    const internos = [...celula.querySelectorAll("a, span, strong, b, font")];
    return [...internos, celula].find((el) => CODIGO_OBJETO.test(texto(el).toUpperCase())) || null;
  }

  function localizarElementoColorido(celula, elementoCodigo) {
    const candidatos = [elementoCodigo, ...celula.querySelectorAll("a, span, strong, b, font"), celula];
    return candidatos.find((el) => CODIGO_OBJETO.test(texto(el).toUpperCase()) && ehLaranja(el)) || null;
  }

  function localizarTabela() {
    return [...document.querySelectorAll("table")].find((tabela) => {
      const conteudo = texto(tabela).toLowerCase();
      return conteudo.includes("objeto") && (conteudo.includes("endereço") || conteudo.includes("endereco"));
    }) || null;
  }

  function mapearColunas(tabela) {
    const cabecalhos = [...tabela.querySelectorAll("thead th")];
    if (!cabecalhos.length) {
      const primeiraLinha = tabela.querySelector("tr");
      if (primeiraLinha) cabecalhos.push(...primeiraLinha.querySelectorAll("th, td"));
    }
    const nomes = cabecalhos.map((th) => texto(th).toLowerCase());
    let objeto = nomes.findIndex((v) => v.includes("objeto"));
    let endereco = nomes.findIndex((v) => v.includes("endereço") || v.includes("endereco"));
    let ordem = nomes.findIndex((v) => v.includes("ordem"));
    let cep = nomes.findIndex((v) => v === "cep" || v.startsWith("cep "));
    return {
      objeto: objeto < 0 ? 0 : objeto,
      endereco: endereco < 0 ? 2 : endereco,
      ordem: ordem < 0 ? 1 : ordem,
      cep: cep < 0 ? 3 : cep
    };
  }

  function coletarLinhas(tabela, colunas, encontrados) {
    const corpo = [...tabela.querySelectorAll("tbody tr")];
    const linhas = corpo.length ? corpo : [...tabela.querySelectorAll("tr")].slice(1);

    for (const linha of linhas) {
      const celulas = [...linha.querySelectorAll("td")];
      if (!celulas.length || !celulas[colunas.objeto]) continue;
      const celulaObjeto = celulas[colunas.objeto];
      const elementoCodigo = localizarElementoCodigo(celulaObjeto);
      if (!elementoCodigo) continue;
      if (!localizarElementoColorido(celulaObjeto, elementoCodigo)) continue;
      const match = texto(elementoCodigo).toUpperCase().match(CODIGO_OBJETO);
      if (!match) continue;
      const codigo = match[0];
      encontrados.set(codigo, {
        objeto: codigo,
        endereco: texto(celulas[colunas.endereco]) || "Endereço não identificado",
        ordem: texto(celulas[colunas.ordem]),
        cep: texto(celulas[colunas.cep])
      });
    }
  }

  function localizarAreaRolagem(tabela) {
    let atual = tabela.parentElement;
    while (atual && atual !== document.body) {
      const estilo = getComputedStyle(atual);
      if (/(auto|scroll)/.test(estilo.overflowY) && atual.scrollHeight > atual.clientHeight + 5) return atual;
      atual = atual.parentElement;
    }
    return null;
  }

  function esperar(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function varrerTabela(tabela, atualizarStatus) {
    const encontrados = new Map();
    const colunas = mapearColunas(tabela);
    const area = localizarAreaRolagem(tabela);
    coletarLinhas(tabela, colunas, encontrados);
    atualizarStatus(`Analisando... ${encontrados.size} encontrado(s)`);
    if (!area) return [...encontrados.values()];

    const inicio = area.scrollTop;
    let anterior = -1;
    let travadas = 0;
    try {
      area.scrollTop = 0;
      await esperar(250);
      for (let passo = 0; passo < 120; passo++) {
        coletarLinhas(tabela, colunas, encontrados);
        atualizarStatus(`Analisando a lista... ${encontrados.size} encontrado(s)`);
        if (area.scrollTop + area.clientHeight >= area.scrollHeight - 3) {
          await esperar(250);
          coletarLinhas(tabela, colunas, encontrados);
          break;
        }
        anterior = area.scrollTop;
        area.scrollTop = Math.min(area.scrollTop + Math.max(120, Math.floor(area.clientHeight * 0.75)), area.scrollHeight);
        await esperar(220);
        travadas = area.scrollTop === anterior ? travadas + 1 : 0;
        if (travadas >= 3) break;
      }
    } finally {
      area.scrollTop = inicio;
    }
    return [...encontrados.values()];
  }

  function numeroLista() {
    const titulo = [...document.querySelectorAll("h1, h2, h3, h4, h5, .modal-title")]
      .map(texto)
      .find((v) => /Objetos da Lista/i.test(v));
    const match = titulo && titulo.match(/\d{6,}/);
    return match ? match[0] : "não identificada";
  }

  async function copiar(conteudo, botao) {
    try {
      await navigator.clipboard.writeText(conteudo);
    } catch (_) {
      const area = document.createElement("textarea");
      area.value = conteudo;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    const anterior = botao.innerHTML;
    botao.textContent = "Copiado";
    setTimeout(() => { botao.innerHTML = anterior; }, 1500);
  }

  function classeStatus(resultado) {
    if (!resultado) return "aguardando";
    if (resultado.jaSaiuParaEntrega) return "confirmado";
    if (resultado.status === "ERRO") return "erro";
    return "pendente";
  }

  function rotuloStatus(resultado) {
    if (!resultado) return "Histórico ainda não consultado";
    if (resultado.status === "ENTREGUE") return "Entregue; houve saída para entrega";
    if (resultado.status === "JA_SAIU") return `Já saiu para entrega (${resultado.quantidadeSaidas || 1} vez(es))`;
    if (resultado.status === "HOUVE_TENTATIVA") return "Houve tentativa de entrega";
    if (resultado.status === "MAL_ENCAMINHADO") return "Mal-encaminhado sem saida para entrega";
    if (resultado.status === "SEM_SAIDA") return "Sem saida para entrega identificada";
    return resultado.mensagem || "Não foi possível analisar";
  }



  function classeOcorrencia(tipo) {
    if (tipo === "MAL_ENDERECADO") return "mal-enderecado";
    if (tipo === "MAL_ENCAMINHADO") return "mal-encaminhado";
    return "ausente";
  }

  function montarOcorrenciasOperacionais(resultado) {
    if (!resultado) return "";

    const ocorrencias = resultado.ocorrenciasOperacionais || [];

    if (!ocorrencias.length) {
      return `
        <div class="ext-ocorrencias ext-ocorrencias--ausente">
          <small>Ocorrencias operacionais</small>
          <strong>Nenhuma ocorrencia prioritaria identificada</strong>
        </div>`;
    }

    return `
      <div class="ext-ocorrencias">
        <small>Ocorrencias operacionais</small>
        ${ocorrencias.map((ocorrencia) => `
          <div class="ext-ocorrencia ext-ocorrencia--${classeOcorrencia(ocorrencia.tipo)}">
            <div class="ext-ocorrencia-titulo">
              <strong>${ocorrencia.rotulo}</strong>
              <b>${ocorrencia.quantidade} ocorrencia(s)</b>
            </div>
            <span>Primeira: ${ocorrencia.primeira.dataHora}</span>
            <span>Mais recente: ${ocorrencia.maisRecente.dataHora}</span>
            <span>${ocorrencia.maisRecente.local}</span>
          </div>`).join("")}
      </div>`;
  }

  function renderizarItens() {
    const lista = document.querySelector(`#${ID_RESULTADO} .ext-lista-objetos`);
    if (!lista) return;
    lista.innerHTML = objetosAtuais.length ? objetosAtuais.map((item, i) => {
      const resultado = resultadosHistorico.get(item.objeto);
      const tiposOcorrencia = (resultado?.ocorrenciasOperacionais || [])
        .map((ocorrencia) => ocorrencia.tipo)
        .join(",");

      return `
        <li data-objeto="${item.objeto}" data-status="${classeStatus(resultado)}" data-ocorrencias="${tiposOcorrencia}">
          <div class="ext-item-numero">${i + 1}</div>
          <div class="ext-item-conteudo">
            <strong>${item.objeto}</strong>
            <span>${item.endereco}</span>
            <em class="ext-status ext-status--${classeStatus(resultado)}">${rotuloStatus(resultado)}</em>
            ${montarOcorrenciasOperacionais(resultado)}
          </div>
        </li>`;
    }).join("") : '<li class="ext-vazio">Nenhum objeto laranja foi identificado.</li>';
    lista.scrollTop = 0;
  }

  function obterEstatisticas() {
    const resultados = [...resultadosHistorico.values()];

    const estatisticas = {
      total: objetosAtuais.length,
      consultados: resultados.length,
      confirmados: 0,
      pendentes: 0,
      erros: 0,
      ausentes: 0,
      malEnderecados: 0,
      malEncaminhados: 0
    };

    for (const resultado of resultados) {
      if (resultado.status === "ERRO") {
        estatisticas.erros++;
      } else if (resultado.jaSaiuParaEntrega) {
        estatisticas.confirmados++;
      } else {
        estatisticas.pendentes++;
      }

      const tipos = new Set(
        (resultado.ocorrenciasOperacionais || []).map(
          (ocorrencia) => ocorrencia.tipo
        )
      );

      if (tipos.has("AUSENTE")) estatisticas.ausentes++;
      if (tipos.has("MAL_ENDERECADO")) estatisticas.malEnderecados++;
      if (tipos.has("MAL_ENCAMINHADO")) estatisticas.malEncaminhados++;
    }

    return estatisticas;
  }

  function formatarDataHora(timestamp) {
    if (!timestamp) return "";

    return new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short",
      timeStyle: "medium"
    }).format(new Date(timestamp));
  }

  function atualizarContadoresFiltros() {
    const painel = document.getElementById(ID_RESULTADO);
    if (!painel) return;

    const e = obterEstatisticas();
    const valores = {
      todos: e.total,
      pendente: e.pendentes,
      confirmado: e.confirmados,
      erro: e.erros,
      AUSENTE: e.ausentes,
      MAL_ENDERECADO: e.malEnderecados,
      MAL_ENCAMINHADO: e.malEncaminhados
    };

    painel.querySelectorAll("[data-filtro]").forEach((botao) => {
      const contador = botao.querySelector(".ext-contador");
      if (contador) contador.textContent = valores[botao.dataset.filtro] ?? 0;
    });

    const repetir = painel.querySelector(".ext-repetir-erros");
    if (repetir) repetir.disabled = e.erros === 0;

    const copiarPendentes = painel.querySelector(".ext-copiar-pendentes");
    if (copiarPendentes) copiarPendentes.disabled = e.pendentes === 0;
  }

  function atualizarResumo(pacote = null) {
    const painel = document.getElementById(ID_RESULTADO);
    const resumo = painel?.querySelector(".ext-resumo-historico");
    const consulta = painel?.querySelector(".ext-ultima-consulta");
    const aviso = painel?.querySelector(".ext-aviso-incompleto");

    if (!resumo) return;

    const e = obterEstatisticas();

    resumo.textContent = e.consultados
      ? `Com saida: ${e.confirmados} | Sem saida: ${e.pendentes} | Erros: ${e.erros}`
      : "Historicos ainda nao consultados";

    if (consulta) {
      consulta.textContent = pacote?.concluidoEm
        ? `Ultima consulta: ${formatarDataHora(pacote.concluidoEm)}`
        : "";
    }

    if (aviso) {
      const incompleta = pacote && !pacote.completo;
      aviso.hidden = !incompleta;
      aviso.textContent = incompleta
        ? `Consulta incompleta: ${pacote.encontrados} de ${pacote.enviados} historicos encontrados.`
        : "";
    }

    atualizarContadoresFiltros();
  }

  function aplicarFiltro(filtro) {
    const painel = document.getElementById(ID_RESULTADO);
    if (!painel) return;

    painel.querySelectorAll("[data-filtro]").forEach((botao) => {
      botao.classList.toggle("ext-filtro--ativo", botao.dataset.filtro === filtro);
    });

    painel.querySelectorAll(".ext-lista-objetos li[data-objeto]").forEach((li) => {
      const filtroStatus = ["pendente", "confirmado", "erro"].includes(filtro);
      const filtroOcorrencia = ["AUSENTE", "MAL_ENDERECADO", "MAL_ENCAMINHADO"].includes(filtro);

      if (filtro === "todos") {
        li.hidden = false;
      } else if (filtroStatus) {
        li.hidden = li.dataset.status !== filtro;
      } else if (filtroOcorrencia) {
        li.hidden = !String(li.dataset.ocorrencias || "")
          .split(",")
          .includes(filtro);
      }
    });
  }

  function objetosPorStatus(status) {
    return objetosAtuais.filter((item) => {
      const resultado = resultadosHistorico.get(item.objeto);
      if (!resultado) return false;
      if (status === "erro") return resultado.status === "ERRO";
      if (status === "pendente") return !resultado.jaSaiuParaEntrega && resultado.status !== "ERRO";
      return false;
    });
  }

  function montarTextoObjetos(objetos) {
    return objetos
      .map((item) => {
        const resultado = resultadosHistorico.get(item.objeto);
        const ocorrencia = resultado?.ocorrenciaPrioritaria?.rotulo || "";
        return `${item.objeto}\t${item.endereco}\t${rotuloStatus(resultado)}\t${ocorrencia}`;
      })
      .join("\n");
  }

  function exportarCSV() {
    const linhas = [
      ["Objeto", "Endereco", "Situacao", "Ocorrencia prioritaria", "Quantidade de saidas"]
    ];

    for (const item of objetosAtuais) {
      const resultado = resultadosHistorico.get(item.objeto);
      linhas.push([
        item.objeto,
        item.endereco,
        rotuloStatus(resultado),
        resultado?.ocorrenciaPrioritaria?.rotulo || "",
        resultado?.quantidadeSaidas ?? ""
      ]);
    }

    const escapar = (valor) => `"${String(valor ?? "").replace(/"/g, '""')}"`;
    const conteudo = "\ufeff" + linhas.map((linha) => linha.map(escapar).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([conteudo], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `LOEC-${numeroLista()}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function iniciarConsultaHistorico(botao, objetosConsulta = objetosAtuais) {
    if (!objetosConsulta.length) return;

    botao.disabled = true;
    botao.textContent = "Abrindo rastreamento...";

    if (objetosConsulta.length === objetosAtuais.length) {
      resultadosHistorico.clear();
      renderizarItens();
      atualizarResumo();
    }

    const trabalho = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      criadoEm: Date.now(),
      status: "NOVO",
      lista: numeroLista(),
      objetos: objetosConsulta
    };

    await API.storage.local.set({
      [CHAVE_TRABALHO]: trabalho,
      [CHAVE_RESULTADO]: null
    });

    API.runtime.sendMessage({ tipo: "ABRIR_RASTREAMENTO", trabalhoId: trabalho.id });
    botao.textContent = "Consulta em andamento...";
  }

  function exibirResultado(objetos) {
    objetosAtuais = objetos;
    resultadosHistorico.clear();
    document.getElementById(ID_RESULTADO)?.remove();

    const painel = document.createElement("section");
    painel.id = ID_RESULTADO;
    painel.innerHTML = `
      <div class="ext-resultado-cabecalho">
        <div>
          <strong>Objetos que vencem hoje</strong>
          <small>Lista ${numeroLista()} | Total: ${objetos.length}</small>
          <small class="ext-resumo-historico">Historicos ainda nao consultados</small>
          <small class="ext-ultima-consulta"></small>
          <small class="ext-aviso-incompleto" hidden></small>
        </div>
        <button type="button" class="ext-fechar" title="Fechar">X</button>
      </div>
      <div class="ext-filtros">
        <button type="button" data-filtro="todos" class="ext-filtro--ativo">Todos <span class="ext-contador">${objetos.length}</span></button>
        <button type="button" data-filtro="pendente">Sem saida <span class="ext-contador">0</span></button>
        <button type="button" data-filtro="confirmado">Com saida <span class="ext-contador">0</span></button>
        <button type="button" data-filtro="erro">Erros <span class="ext-contador">0</span></button>
        <button type="button" data-filtro="AUSENTE">Ausentes <span class="ext-contador">0</span></button>
        <button type="button" data-filtro="MAL_ENDERECADO">Mal-end. <span class="ext-contador">0</span></button>
        <button type="button" data-filtro="MAL_ENCAMINHADO">Mal-encam. <span class="ext-contador">0</span></button>
      </div>
      <ol class="ext-lista-objetos"></ol>
      <div class="ext-acoes ext-acoes--grade">
        <button type="button" class="ext-consultar" ${objetos.length ? "" : "disabled"}>Consultar historicos</button>
        <button type="button" class="ext-repetir-erros" disabled>Repetir erros</button>
        <button type="button" class="ext-copiar-pendentes" disabled>Copiar pendentes</button>
        <button type="button" class="ext-copiar">Copiar visiveis</button>
        <button type="button" class="ext-exportar-csv">Exportar CSV</button>
      </div>`;

    painel.querySelector(".ext-fechar").addEventListener("click", fecharPainelResultado);

    painel.querySelectorAll("[data-filtro]").forEach((botao) => {
      botao.addEventListener("click", () => aplicarFiltro(botao.dataset.filtro));
    });

    const botaoConsultar = painel.querySelector(".ext-consultar");
    botaoConsultar.addEventListener("click", () => iniciarConsultaHistorico(botaoConsultar));

    const botaoRepetir = painel.querySelector(".ext-repetir-erros");
    botaoRepetir.addEventListener("click", () => {
      iniciarConsultaHistorico(botaoRepetir, objetosPorStatus("erro"));
    });

    const botaoPendentes = painel.querySelector(".ext-copiar-pendentes");
    botaoPendentes.addEventListener("click", () => {
      copiar(montarTextoObjetos(objetosPorStatus("pendente")), botaoPendentes);
    });

    const botaoCopiar = painel.querySelector(".ext-copiar");
    botaoCopiar.addEventListener("click", () => {
      const visiveis = objetosAtuais.filter((item) => {
        const li = painel.querySelector(`li[data-objeto="${item.objeto}"]`);
        return li && !li.hidden;
      });
      copiar(montarTextoObjetos(visiveis), botaoCopiar);
    });

    painel.querySelector(".ext-exportar-csv").addEventListener("click", exportarCSV);

    document.body.appendChild(painel);
    renderizarItens();
    atualizarContadoresFiltros();
  }

  async function analisar(botao) {
    if (analisando) return;
    const tabela = localizarTabela();
    if (!tabela) {
      alert("A tabela de objetos não foi localizada. Abra a janela 'Objetos da Lista' e tente novamente.");
      return;
    }
    analisando = true;
    const original = botao.innerHTML;
    botao.disabled = true;
    botao.textContent = "Analisando...";
    try {
      const objetos = await varrerTabela(tabela, (status) => { botao.textContent = status; });
      exibirResultado(objetos);
    } finally {
      analisando = false;
      botao.disabled = false;
      botao.innerHTML = original;
    }
  }

  function localizarModalDaLista() {
    const tabela = localizarTabela();
    if (!tabela) return null;
    let atual = tabela.parentElement;
    while (atual && atual !== document.body) {
      if (texto(atual).includes("Objetos da Lista")) return atual;
      atual = atual.parentElement;
    }
    return tabela.parentElement;
  }

  function inserirBotao() {
    if (document.getElementById(ID_BOTAO)) return;
    const modal = localizarModalDaLista();
    if (!modal) return;
    const botao = document.createElement("button");
    botao.id = ID_BOTAO;
    botao.type = "button";
    botao.innerHTML = '<span class="ext-botao-icone" aria-hidden="true">&#128269;</span><span>Verificar vencimentos de hoje</span>';
    botao.addEventListener("click", () => analisar(botao));
    const alvo = [...modal.querySelectorAll("button")].find((b) => texto(b).toLowerCase().includes("gravar resto de mesa"));
    if (alvo) alvo.insertAdjacentElement("afterend", botao);
    else modal.insertBefore(botao, modal.firstChild);
  }

  API.storage.onChanged.addListener((mudancas, area) => {
    if (area !== "local" || !mudancas[CHAVE_RESULTADO]?.newValue) return;

    const pacote = mudancas[CHAVE_RESULTADO].newValue;

    for (const resultado of pacote.resultados || []) {
      resultadosHistorico.set(resultado.objeto, resultado);
    }

    renderizarItens();
    atualizarResumo(pacote);
    aplicarFiltro("todos");

    const botao = document.querySelector(`#${ID_RESULTADO} .ext-consultar`);
    if (botao) {
      botao.disabled = false;
      botao.textContent = "Consultar novamente";
    }
  });

  new MutationObserver(inserirBotao).observe(document.body, { childList: true, subtree: true });
  inserirBotao();
})();
