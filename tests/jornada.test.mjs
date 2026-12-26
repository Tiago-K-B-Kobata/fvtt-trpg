// Jornada: viagem, clima, custo de vida, eventos e testes estendidos.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as J from "../module/jornada.js";

test("viagem: tabela do livro e o exemplo de floresta com chuva (36 → 9 km)", () => {
	assert.deepEqual([4.5, 6, 7.5, 9, 12, 15].map((speed) => J.travel({ speed }).perDay), [18, 24, 30, 36, 48, 60]);
	assert.equal(J.travel({ speed: 9 }).perHour, 4.5);
	assert.equal(J.travel({ speed: 9, rough: true, badWeather: true }).perDay, 9);
	assert.deepEqual([J.travel({ km: 100, speed: 9 }).days, J.travel({ km: 72, speed: 9 }).days, J.travel({ km: 10, speed: 0 }).days], [3, 2, 0]);
	assert.deepEqual([J.noticeDC(3), J.recoverDC(3), J.runDC(2)], [17, 18, 17]);
});
test("clima: chances somam 100 e todo resultado existe", () => {
	for (const [id, r] of Object.entries(J.REGIONS)) {
		assert.equal(Object.values(r.odds).reduce((a, b) => a + b, 0), 100, id);
		for (let d = 1; d <= 100; d++) assert.ok(J.WEATHER[J.rollWeather(id, d)], `${id} ${d}`);
	}
	assert.equal(J.rollWeather("seco", 1), "limpo"); assert.equal(J.rollWeather("umido", 100), "furacao");
});
test("clima e padrão de vida só somam quando ligados, e NPC não paga aluguel", () => {
	assert.deepEqual(J.journeyFx({ weather: "chuva", active: false }), []);
	assert.deepEqual(J.journeyFx({ weather: "chuva", active: true }).map((e) => [e.target, e.value, e.source]), [["skill.prc", -4, "Chuva"], ["attack.ranged", -2, "Chuva"]]);
	assert.equal(J.journeyFx({}, "luxuoso").length, 7); assert.equal(J.journeyFx({}, "luxuoso", false).length, 0); assert.equal(J.journeyFx({}, "medio").length, 0); assert.equal(J.journeyFx({}, "pobre")[0].value, -2);
});
test("pagar o mês: faz troco, não deixa dever", () => {
	assert.deepEqual(J.payFrom({ gp: 60 }, 50), { pp: 0, gp: 10, sp: 0, cp: 0 });
	assert.deepEqual(J.payFrom({ pp: 2, gp: 0, sp: 5 }, 10), { pp: 1, gp: 0, sp: 5, cp: 0 });
	assert.deepEqual(J.payFrom({ gp: 9, sp: 9, cp: 10 }, 10), { pp: 0, gp: 0, sp: 0, cp: 0 });
	assert.equal(J.payFrom({ gp: 9 }, 10), null);
});
test("eventos: peso, linha simples e lista vazia", () => {
	const l = J.readEvents("3 | Chove\n\nCorvos | dois deles\nLobos");
	assert.deepEqual(l.map((e) => e.weight), [3, 1, 1]); assert.equal(l[1].text, "Corvos | dois deles");
	assert.equal(J.rollEvent(l, () => 0).text, "Chove"); assert.equal(J.rollEvent(l, () => 0.999).text, "Lobos"); assert.equal(J.rollEvent([]), null);
	assert.ok(J.readEvents(J.DEFAULT_EVENTS).length >= 12);
});
test("teste estendido: 3 falhas encerram, sucesso encerra, depois não anda mais", () => {
	let t = { ...J.newTask("Achar a guilda"), goal: 3, step: -2 };
	t = J.advance(J.advance(t, "ok"), "bad"); assert.equal(J.taskState(t), "andando"); assert.equal(J.taskPenalty(t), -2);
	const lost = J.advance(J.advance(t, "bad"), "bad"); assert.equal(J.taskState(lost), "falha"); assert.equal(J.advance(lost, "ok"), lost);
	assert.equal(J.taskState(J.advance(J.advance(t, "ok"), "ok")), "sucesso");
});
