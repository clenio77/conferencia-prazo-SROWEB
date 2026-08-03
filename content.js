(() => {
  "use strict";

  const ID_PREVISAO = "divPrevisaoEntrega";
  const ID_AVISO = "alerta-extensao-prazo";

  let ultimaPrevisaoAnalisada = "";
  let temporizadorAtualizacao = null;

  function localizarContainerPrevisao() {
    return document.getElementById(ID_PREVISAO);
  }

  function localizarElementoData(container) {
    const elementos = container.querySelectorAll("span");

    for (const elemento of elementos) {
      const texto = (elemento.textContent || "").trim();

      if (/\b\d{1,2}\/\d{1,2}\/\d{4}\b/.test(texto)) {
        return elemento;
      }
    }

    return container;
  }

  function extrairDataBrasileira(texto) {
    const resultado = texto.match(
      /\b(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])\/(\d{4})\b/
    );

    if (!resultado) {
      return null;
    }

    const dia = Number(resultado[1]);
    const mes = Number(resultado[2]);
    const ano = Number(resultado[3]);
    const data = new Date(ano, mes - 1, dia);

    if (
      data.getDate() !== dia ||
      data.getMonth() !== mes - 1 ||
      data.getFullYear() !== ano
    ) {
      return null;
    }

    return {
      data: data,
      texto: resultado[0]
    };
  }

  function obterDataAtual() {
    const agora = new Date();

    return new Date(
      agora.getFullYear(),
      agora.getMonth(),
      agora.getDate()
    );
  }

  function calcularDiferencaEmDias(dataPrevisao, dataAtual) {
    const previsaoUTC = Date.UTC(
      dataPrevisao.getFullYear(),
      dataPrevisao.getMonth(),
      dataPrevisao.getDate()
    );

    const atualUTC = Date.UTC(
      dataAtual.getFullYear(),
      dataAtual.getMonth(),
      dataAtual.getDate()
    );

    return Math.round((previsaoUTC - atualUTC) / 86400000);
  }

  function removerAviso() {
    const aviso = document.getElementById(ID_AVISO);

    if (aviso) {
      aviso.remove();
    }
  }

  function removerDestaques() {
    const elementos = document.querySelectorAll(
      ".prazo-entrega-hoje, .prazo-entrega-vencido"
    );

    elementos.forEach((elemento) => {
      elemento.classList.remove(
        "prazo-entrega-hoje",
        "prazo-entrega-vencido"
      );
      elemento.removeAttribute("title");
    });
  }

  function criarAviso(tipo, titulo, descricao) {
    removerAviso();

    const aviso = document.createElement("div");
    aviso.id = ID_AVISO;
    aviso.className = `alerta-prazo alerta-prazo--${tipo}`;

    const icone = "!";

    aviso.innerHTML = `
      <div class="alerta-prazo__icone">${icone}</div>
      <div class="alerta-prazo__conteudo">
        <strong>${titulo}</strong>
        <span>${descricao}</span>
      </div>
      <button
        type="button"
        class="alerta-prazo__fechar"
        title="Fechar aviso"
        aria-label="Fechar aviso"
      >X</button>
    `;

    const botaoFechar = aviso.querySelector(".alerta-prazo__fechar");

    if (botaoFechar) {
      botaoFechar.addEventListener("click", () => aviso.remove());
    }

    document.body.appendChild(aviso);

    requestAnimationFrame(() => {
      aviso.classList.add("alerta-prazo--visivel");
    });
  }

  function analisarPrevisao() {
    const container = localizarContainerPrevisao();

    if (!container) {
      return;
    }

    const textoCompleto = (container.textContent || "").trim();
    const previsao = extrairDataBrasileira(textoCompleto);

    if (!previsao) {
      ultimaPrevisaoAnalisada = "";
      removerAviso();
      removerDestaques();
      return;
    }

    const hoje = obterDataAtual();
    const diferencaEmDias = calcularDiferencaEmDias(previsao.data, hoje);
    const chaveAtual = `${previsao.texto}:${diferencaEmDias}`;

    if (chaveAtual === ultimaPrevisaoAnalisada) {
      return;
    }

    ultimaPrevisaoAnalisada = chaveAtual;
    removerAviso();
    removerDestaques();

    const elementoData = localizarElementoData(container);

    if (diferencaEmDias === 0) {
      elementoData.classList.add("prazo-entrega-hoje");
      elementoData.title = "Atencao: o prazo de entrega vence hoje.";

      criarAviso(
        "hoje",
        "ATENCAO: O PRAZO VENCE HOJE",
        `Previsao de entrega: ${previsao.texto}`
      );

      return;
    }

    if (diferencaEmDias < 0) {
      const diasAtrasados = Math.abs(diferencaEmDias);
      const palavraDia = diasAtrasados === 1 ? "dia" : "dias";

      elementoData.classList.add("prazo-entrega-vencido");
      elementoData.title =
        `Prazo vencido ha ${diasAtrasados} ${palavraDia}.`;

      criarAviso(
        "vencido",
        "PERIGO: PRAZO DE ENTREGA VENCIDO",
        `Previsao: ${previsao.texto} - atraso de ${diasAtrasados} ${palavraDia}.`
      );
    }
  }

  function iniciarObservacao() {
    const observador = new MutationObserver(() => {
      clearTimeout(temporizadorAtualizacao);

      temporizadorAtualizacao = setTimeout(() => {
        analisarPrevisao();
      }, 300);
    });

    observador.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });

    analisarPrevisao();
  }

  iniciarObservacao();
})();
