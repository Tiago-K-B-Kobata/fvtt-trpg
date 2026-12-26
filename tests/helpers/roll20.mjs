// Ficha do Roll20 inventada para os testes e o preview (nenhum dado de jogador).
let n = 0;
const rows = (section, list) => list.flatMap((o) => { const id = `-T${String(++n).padStart(18, "0")}`; return Object.entries(o).map(([k, v]) => ({ name: `repeating_${section}_${id}_${k}`, current: String(v), max: "" })); });
export const attr = (name, current, max = "") => ({ name, current: String(current), max: String(max) });
/** Qareen, Swashbuckler 1 / Feiticeiro 4 / Lâmina do Sol 2, com erros de digitação de gente de verdade. */
export function sample({ add = [], drop = [] } = {}) {
	const single = [
		attr("Raca", "Qarenn (Fogo)"), attr("Classe", "Swash 1/ Feiticiero (Linhagem) 4/ Lâmina do Sol 2"), attr("ND", 7), attr("XP", "", 28000), attr("HP", 40, 52), attr("PM", 10, 19),
		attr("BBA", 5), attr("Tamanho", 0), attr("ca_mod_tam", 0), attr("Tendencia", "CB"), attr("Divindade", "Wyna"), attr("Deslocamento", "9m T/ 12 Voo"),
		attr("for", 8), attr("des", 16), attr("con", 12), attr("int", 14), attr("sab", 10), attr("car", 21),
		attr("for_mod", -1), attr("des_mod", 3), attr("des_mod_ca", 3), attr("con_mod", 1), attr("int_mod", 2), attr("sab_mod", 0), attr("car_mod", 5),
		attr("armadura_nome", "Autoconfiança"), attr("armadura", 5), attr("armadura_desmax", 8), attr("escudo_nome", "Escudo leve"), attr("escudo", 1), attr("ca_mod", 1),
		attr("fortitude_mod", 2), attr("reflexos_mod", 4), attr("vontade_mod", 2), attr("melee_outro", 1), attr("ranged_outro", 0),
		attr("percepcaoflag", 1), attr("percepcaomod", 3), attr("diplomaciaflag", 1), attr("furtividadeflag", 0), attr("iniciativaflag", 1),
		attr("tibarouro", " 1.250"), attr("rd", "RE 5 Fogo"), attr("historia", "Nasceu no deserto.\nFugiu cedo."), attr("aparencia", "Alta & ruiva"), attr("notas", "Deve 10 TO ao ferreiro"), attr("Idade", 23),
	].filter((a) => !drop.includes(a.name));
	const attribs = [...single,
		...rows("raciais", [{ raciais_nome: "Desejos" }, { raciais_nome: "Marca de nascença", descraciais: "Uma <chama> na mão." }]),
		...rows("classe", [{ classe_nome: "Autoconfiança", descclasse: "Car na CA" }, { classe_nome: "Talentos adicionais", descclasse: "Magias em Combate, Coisa da Mesa" }, { classe_nome: "Golpe Solar 2x/Dia", descclasse: "+[[2d6]] de fogo" }]),
		...rows("talento", [{ talento_nome: "Magias em combate Desv" }, { talento_nome: "Foco em arma (Gládio) Nv 3" }, { talento_nome: "Nv5 - Vitalidade" }, { talento_nome: "Faro para o medo nv 7", desctalento: "Rerrola 1" }]),
		...rows("magianivel1", [{ nomemagia: "Misseis Magicos", magiaflag: 0 }, { nomemagia: "Beijo da Salamandra", descmagia: "Cospe fogo [gif](https://exemplo.com/fogo.gif)", alcancemagia: "9m", tipomagia: "Arcana" }]),
		...rows("armas", [{ nomearma: "Gladio", bonusarma: 1, danoarma: "1d6+3+2", critrangearma: 19, tipoarma: "Perf", distanciaarma: "---", efeitoarma: "Brilha [gif](https://exemplo.com/gladio.gif) **CD** [[22]]" }, { nomearma: "Arco Curto", rangearma: "[[1]]", atributochavearma: "@{des_mod}", multiplierarma: 3, danoarma: "1d6+3", tipoarma: "Perfuração", distanciaarma: "18m", bonusarma: 0 }, { nomearma: "Sopro", danoarma: "(2d6+3)*2", tipoarma: "Fogo", bonusarma: "" }]),
		...rows("equipamento", [{ equip_nome: "Mochila", equip_peso: 1 }, { equip_nome: "Gládio", equip_peso: 1 }, { equip_nome: "1250 TOs" }, { equip_nome: "100x Flechas", equip_peso: 5 }, { equip_nome: "Anel do sustento", descitem: "Não precisa comer" }]),
		...rows("oficio", [{ oficiotipo: "Conhecimento: Arcano", oficiotipo_mod: 2 }, { oficiotipo: "Con: Historia" }, { oficiotipo: "Alquimia" }, { oficiotipo: "Lendas" }]),
	];
	return { schema_version: 3, type: "character", character: { name: "Zahra Teste", avatar: "https://s3.exemplo.com/a/med.png?123", bio: "", attribs: [...attribs.filter((a) => !add.some((b) => b.name === a.name)), ...add] } };
}
