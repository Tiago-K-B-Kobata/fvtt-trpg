/**
 * Confirmação antes de apagar (lixeiras da ficha). Shift+clique apaga sem perguntar.
 * @param {string} label            o que será apagado (ex.: nome do item)
 * @param {Event} [event]           clique de origem (Shift pula a confirmação)
 * @param {string} [kind="item"]    tipo, só para o texto ("item", "efeito", "nota"...)
 * @returns {Promise<boolean>}      true se pode apagar
 */
export async function confirmDelete(label, event, kind = "item") {
	if (event?.shiftKey) return true;
	const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
	const name = esc(label) || `este ${esc(kind)}`;
	const ok = await foundry.applications.api.DialogV2.confirm({
		window: { title: `Apagar ${kind}?`, icon: "fas fa-trash" }, // título é texto puro (o Foundry já escapa)
		classes: ["dnd5e", "trpg-config-app", "trpg-confirm-delete"],
		content: `<p>Apagar <strong>${name}</strong>? Isso não pode ser desfeito.</p><p class="hint">Dica: Shift+clique na lixeira apaga sem perguntar.</p>`,
		yes: { label: "Apagar", icon: "fas fa-trash" },
		no: { label: "Cancelar", icon: "fas fa-xmark", default: true },
		rejectClose: false,
		modal: true,
	});
	return ok === true;
}
