(() => {
  "use strict";

  const API = browser;
  const CHAVE_TRABALHO = "consultaHistoricoTrabalho";
  const CHAVE_RESULTADO = "consultaHistoricoResultado";

  function limpar(valor) {
    return String(valor || "").replace(/\s+/g, " ").trim();
  }

  function normalizar(valor) {
    return limpar(valor)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function converterDataHora(dataHora) {
    const resultado = limpar(dataHora).match(
      /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/
    );

    if (!resultado) return null;

    return new Date(
      Number(resultado[3]),
      Number(resultado[2]) - 1,
      Number(resultado[1]),
      Number(resultado[4]),
      Number(resultado[5]),
      Number(resultado[6])
    );
  }

  function ordenarEventos(eventos) {
    return eventos
      .map((evento) => ({
        ...evento,
        dataOrdenacao: converterDataHora(evento.dataHora)
      }))
      .sort((a, b) => {
        if (!a.dataOrdenacao && !b.dataOrdenacao) return 0;
        if (!a.dataOrdenacao) return 1;
        if (!b.dataOrdenacao) return -1;
        return a.dataOrdenacao - b.dataOrdenacao;
      });
  }

  function correspondeAAlgum(situacao, termos) {
    const valor = normalizar(situacao);
    return termos.some((termo) => valor.includes(termo));
  }

  function resumirOcorrencia(tipo, rotulo, eventos) {
    if (!eventos.length) return null;

    const ordenados = ordenarEventos(eventos);
    const primeiro = ordenados[0];
    const maisRecente = ordenados[ordenados.length - 1];

    return {
      tipo,
      rotulo,
      quantidade: eventos.length,
      primeira: {
        dataHora: primeiro.dataHora,
        local: primeiro.local,
        situacao: primeiro.situacao
      },
      maisRecente: {
        dataHora: maisRecente.dataHora,
        local: maisRecente.local,
        situacao: maisRecente.situacao
      }
    };
  }

  function analisarOcorrenciasOperacionais(eventos) {
    const termosAusente = [
      "destinatario ausente",
      "carteiro nao atendido",
      "nao atendido",
      "ausente"
    ];

    const termosMalEnderecado = [
      "endereco incorreto",
      "endereco insuficiente",
      "endereco nao localizado",
      "numero inexistente",
      "logradouro incorreto",
      "destinatario desconhecido no endereco",
      "mal-enderecado",
      "mal enderecado"
    ];

    const termosMalEncaminhado = [
      "objeto mal encaminhado",
      "objeto encaminhado incorretamente",
      "encaminhamento incorreto",
      "mal-encaminhado",
      "mal encaminhado"
    ];

    const ausentes = eventos.filter((evento) =>
      correspondeAAlgum(evento.situacao, termosAusente)
    );

    const malEnderecados = eventos.filter((evento) =>
      correspondeAAlgum(evento.situacao, termosMalEnderecado)
    );

    const malEncaminhados = eventos.filter((evento) =>
      correspondeAAlgum(evento.situacao, termosMalEncaminhado)
    );

    const ocorrencias = [
      resumirOcorrencia("MAL_ENDERECADO", "Mal-enderecado", malEnderecados),
      resumirOcorrencia("MAL_ENCAMINHADO", "Mal-encaminhado", malEncaminhados),
      resumirOcorrencia("AUSENTE", "Destinatario ausente", ausentes)
    ].filter(Boolean);

    return {
      ocorrencias,
      ocorrenciaPrioritaria: ocorrencias[0] || null
    };
  }

  function classificar(eventos) {
    const saidas = eventos.filter((evento) =>
      normalizar(evento.situacao).includes("saiu para entrega")
    );

    const entregas = eventos.filter((evento) => {
      const situacao = normalizar(evento.situacao);
      return situacao === "entregue" || situacao.includes("objeto entregue");
    });

    const analiseOperacional = analisarOcorrenciasOperacionais(eventos);
    const houveTentativa = analiseOperacional.ocorrencias.some(
      (ocorrencia) => ocorrencia.tipo === "AUSENTE" || ocorrencia.tipo === "MAL_ENDERECADO"
    );

    let status = "SEM_SAIDA";
    let jaSaiuParaEntrega = false;

    if (entregas.length) {
      status = "ENTREGUE";
      jaSaiuParaEntrega = true;
    } else if (saidas.length) {
      status = "JA_SAIU";
      jaSaiuParaEntrega = true;
    } else if (houveTentativa) {
      status = "HOUVE_TENTATIVA";
      jaSaiuParaEntrega = true;
    } else if (analiseOperacional.ocorrenciaPrioritaria?.tipo === "MAL_ENCAMINHADO") {
      status = "MAL_ENCAMINHADO";
      jaSaiuParaEntrega = false;
    }

    return {
      status,
      jaSaiuParaEntrega,
      quantidadeSaidas: saidas.length,
      quantidadeEntregas: entregas.length,
      ocorrenciasOperacionais: analiseOperacional.ocorrencias,
      ocorrenciaPrioritaria: analiseOperacional.ocorrenciaPrioritaria
    };
  }

  function extrairDetalhes(codigosEsperados) {
    const porObjeto = new Map(codigosEsperados.map((codigo) => [codigo, []]));
    const tabelas = [...document.querySelectorAll("table")];

    for (const tabela of tabelas) {
      const conteudo = limpar(tabela.textContent).toUpperCase();
      const codigo = codigosEsperados.find((item) => conteudo.includes(item));
      if (!codigo) continue;

      for (const linha of tabela.querySelectorAll("tr")) {
        const celulas = [...linha.querySelectorAll(":scope > td")];
        if (celulas.length < 4) continue;

        const dataHora = limpar(celulas[1]?.textContent);
        const local = limpar(celulas[2]?.textContent);
        const situacao = limpar(celulas[3]?.textContent);

        if (!dataHora || !situacao || normalizar(situacao) === "situacao") {
          continue;
        }

        const chave = `${dataHora}|${local}|${situacao}`;
        const eventosObjeto = porObjeto.get(codigo);

        if (!eventosObjeto.some((evento) => evento.chave === chave)) {
          eventosObjeto.push({ chave, dataHora, local, situacao });
        }
      }
    }

    return codigosEsperados.map((objeto) => {
      const eventos = porObjeto.get(objeto).map(({ chave, ...evento }) => evento);

      if (!eventos.length) {
        return {
          objeto,
          status: "ERRO",
          jaSaiuParaEntrega: false,
          mensagem: "Historico nao encontrado",
          ocorrenciasOperacionais: [],
          ocorrenciaPrioritaria: null,
          eventos: []
        };
      }

      return { objeto, ...classificar(eventos), eventos };
    });
  }

  async function executar() {
    const dados = await API.storage.local.get(CHAVE_TRABALHO);
    const trabalho = dados[CHAVE_TRABALHO];
    if (!trabalho?.objetos?.length) return;

    const codigos = trabalho.objetos.map((item) => item.objeto.toUpperCase());
    const campo = document.getElementById("objetos");
    const pesquisar = document.getElementById("btnPesquisar");

    if (campo && pesquisar && trabalho.status === "NOVO") {
      trabalho.status = "PESQUISANDO";
      await API.storage.local.set({ [CHAVE_TRABALHO]: trabalho });
      campo.value = codigos.join(";");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
      campo.dispatchEvent(new Event("change", { bubbles: true }));
      pesquisar.click();
      return;
    }

    const detalhar = document.querySelector('a[name="DetalhesTodos"]');

    if (detalhar && trabalho.status === "PESQUISANDO") {
      trabalho.status = "DETALHANDO";
      await API.storage.local.set({ [CHAVE_TRABALHO]: trabalho });

      const hrefDetalhar = detalhar.getAttribute("href") || "";
      const argumentos = [...hrefDetalhar.matchAll(/'([^']*)'/g)]
        .map((resultado) => resultado[1]);
      const janelaPagina = window.wrappedJSObject || window;
      const funcaoDetalhes = janelaPagina.DetalhesTodos;

      if (typeof funcaoDetalhes !== "function") {
        throw new Error("A funcao DetalhesTodos nao foi encontrada na pagina.");
      }

      funcaoDetalhes.apply(janelaPagina, argumentos);
      return;
    }

    if (trabalho.status === "DETALHANDO") {
      const resultados = extrairDetalhes(codigos);
      const encontrados = resultados.filter((resultado) => resultado.status !== "ERRO").length;
      const pacote = {
        trabalhoId: trabalho.id,
        completo: encontrados === codigos.length,
        enviados: codigos.length,
        encontrados,
        concluidoEm: Date.now(),
        resultados
      };

      trabalho.status = "CONCLUIDO";
      await API.storage.local.set({
        [CHAVE_TRABALHO]: trabalho,
        [CHAVE_RESULTADO]: pacote
      });

      await API.runtime.sendMessage({ tipo: "FOCAR_ORIGEM" });
    }
  }

  setTimeout(() => {
    executar().catch(async (erro) => {
      const dados = await API.storage.local.get(CHAVE_TRABALHO);
      const trabalho = dados[CHAVE_TRABALHO];

      await API.storage.local.set({
        [CHAVE_RESULTADO]: {
          trabalhoId: trabalho?.id,
          completo: false,
          enviados: trabalho?.objetos?.length || 0,
          encontrados: 0,
          resultados: (trabalho?.objetos || []).map((item) => ({
            objeto: item.objeto,
            status: "ERRO",
            jaSaiuParaEntrega: false,
            mensagem: erro.message,
            ocorrenciasOperacionais: [],
            ocorrenciaPrioritaria: null,
            eventos: []
          }))
        }
      });
    });
  }, 600);
})();
