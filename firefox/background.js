const API = browser;

API.runtime.onMessage.addListener(async (mensagem, remetente) => {
  if (mensagem?.tipo === "ABRIR_RASTREAMENTO") {
    const openerTabId = remetente.tab?.id;
    await API.storage.local.set({ consultaHistoricoOrigemTabId: openerTabId });
    const propriedades = {
      url: "https://srointranet.correios.com.br/rastreamento",
      active: true
    };
    if (Number.isInteger(openerTabId)) propriedades.openerTabId = openerTabId;
    await API.tabs.create(propriedades);
    return;
  }

  if (mensagem?.tipo === "FOCAR_ORIGEM") {
    const dados = await API.storage.local.get("consultaHistoricoOrigemTabId");
    const tabId = dados.consultaHistoricoOrigemTabId;
    if (Number.isInteger(tabId)) await API.tabs.update(tabId, { active: true });
  }
});
