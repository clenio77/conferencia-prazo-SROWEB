const API = chrome;

API.runtime.onMessage.addListener((mensagem, remetente, responder) => {
  if (mensagem?.tipo === "ABRIR_RASTREAMENTO") {
    const openerTabId = remetente.tab?.id;

    API.storage.local.set({
      consultaHistoricoOrigemTabId: openerTabId
    });

    API.tabs.create({
      url: "https://srointranet.correios.com.br/rastreamento",
      active: true,
      openerTabId
    });

    return;
  }

  if (mensagem?.tipo === "FOCAR_ORIGEM") {
    API.storage.local.get("consultaHistoricoOrigemTabId").then((dados) => {
      const tabId = dados.consultaHistoricoOrigemTabId;
      if (Number.isInteger(tabId)) {
        API.tabs.update(tabId, { active: true });
      }
    });
    return;
  }

  if (mensagem?.tipo === "EXECUTAR_DETALHES_TODOS") {
    const tabId = remetente.tab?.id;

    if (!tabId) {
      responder({ ok: false, erro: "Aba do rastreamento nao identificada." });
      return;
    }

    API.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func: (hrefDetalhar) => {
        const funcao = window.DetalhesTodos;

        if (typeof funcao !== "function") {
          throw new Error("A funcao DetalhesTodos nao foi encontrada na pagina.");
        }

        const argumentos = [...String(hrefDetalhar || "").matchAll(/'([^']*)'/g)]
          .map((resultado) => resultado[1]);

        if (!argumentos.length) {
          throw new Error("Os argumentos de DetalhesTodos nao foram encontrados.");
        }

        funcao(...argumentos);
      },
      args: [mensagem.hrefDetalhar || ""]
    }).then(() => {
      responder({ ok: true });
    }).catch((erro) => {
      responder({ ok: false, erro: erro.message });
    });

    return true;
  }
});
