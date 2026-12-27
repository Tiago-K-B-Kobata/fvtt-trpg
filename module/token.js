import { healthWord, hpView } from "./vida-token.js";

const setting = (key, def) => { try { return game.settings.get("trpg", key); } catch { return def; } };

/**
 * Extend the base TokenDocument class to implement system-specific HP bar logic.
 * @extends {TokenDocument}
 */
export class TokenDocument5e extends foundry.documents.TokenDocument {
	/** Barra automática: vale na tela, inclusive para tokens antigos; nada é gravado no token. */
	prepareBaseData() {
		super.prepareBaseData();
		if (this.displayBars === CONST.TOKEN_DISPLAY_MODES.NONE && setting("autoBars", true)) this.displayBars = CONST.TOKEN_DISPLAY_MODES.ALWAYS;
	}

	/** @inheritdoc */
	getBarAttribute(barName, options={}) {
		const data = super.getBarAttribute(barName, options);
		if (data && data.attribute === "attributes.hp") {
			const hp = this.actor?.system.attributes.hp || {};
			data.value += hp.temp || 0;
			data.max += hp.tempmax || 0;
		} else if (data && data.attribute === "attributes.mp") {
			const mp = this.actor?.system.attributes.mp || {};
			data.value += mp.temp || 0;
			data.max += mp.tempmax || 0;
		}
		return data;
	}
}

/* -------------------------------------------- */

/**
 * Extend the base Token class to implement additional system-specific logic.
 * @extends {Token}
 */
export class Token5e extends foundry.canvas.placeables.Token {
	/** @inheritdoc */
	_drawBar(number, bar, data) {
		const actor = this.document.actor, full = game.user.isGM || Boolean(actor?.testUserPermission(game.user, "OBSERVER"));
		if (data.attribute !== "attributes.hp") return full ? super._drawBar(number, bar, data) : void bar.clear(); // os PM do inimigo não aparecem
		const view = hpView({ mode: setting("enemyHp", "bar"), full, hero: actor.type === "character" && actor.hasPlayerOwner, hidden: Boolean(actor.flags?.trpg?.hideHp) });
		if (view.bar) this._drawHPBar(number, bar, data);
		else { bar.clear(); bar.position.set(0, number === 0 ? this.h : 0); }
		this._drawHPLabel(number, bar, view);
	}

	/** Palavra (Ferido…) ou PV exatos junto da barra. */
	_drawHPLabel(number, bar, view) {
		const hp = this.document.actor.system.attributes.hp;
		const text = view.word ? healthWord(hp) : view.number ? `${(Number(hp.value) || 0) + (Number(hp.temp) || 0)}/${(Number(hp.max) || 0) + (Number(hp.tempmax) || 0)}` : "";
		let label = bar.trpgLabel;
		if (!text) { if (label) label.visible = false; return; }
		if (!label || label.destroyed) {
			const style = CONFIG.canvasTextStyle.clone();
			label = bar.trpgLabel = bar.addChild(new foundry.canvas.containers.PreciseText("", style));
			label.anchor.set(0.5, number === 0 ? 1 : 0);
		}
		label.style.fontSize = Math.max(14, Math.round(canvas.dimensions.size / 6));
		label.text = text;
		label.visible = true;
		label.position.set(this.w / 2, number === 0 ? -2 : Math.max(canvas.dimensions.size / 12, 8) + 2);
	}

	/* -------------------------------------------- */

	/**
	 * Specialized drawing function for HP bars.
	 * @param {number} number      The Bar number
	 * @param {PIXI.Graphics} bar  The Bar container
	 * @param {object} data        Resource data for this bar
	 * @private
	 */
	_drawHPBar(number, bar, data) {
		// Extract health data
		let { value, max, temp, tempmax } = this.document.actor.system.attributes.hp;
		temp = Number(temp || 0);
		tempmax = Number(tempmax || 0);

		// Differentiate between effective maximum and displayed maximum
		const effectiveMax = Math.max(0, max + tempmax);
		const displayMax = Math.max(1, max + Math.max(tempmax, 0));

		// Allocate percentages of the total
		const tempPct = Math.clamp(temp, 0, displayMax) / displayMax;
		const valuePct = Math.clamp(value, 0, effectiveMax) / displayMax;
		const colorPct = Math.clamp(value, 0, effectiveMax) / displayMax;

		// Determine colors to use
		const blk = 0x000000;
		const hpColor = (Math.round(255 * (1 - colorPct / 2)) << 16) | (Math.round(255 * colorPct) << 8);
		const c = CONFIG.TRPG.tokenHPColors;

		// Determine the container size (logic borrowed from core)
		const w = this.w;
		let h = Math.max(canvas.dimensions.size / 12, 8);
		if (this.document.height >= 2) h *= 1.6;
		const bs = Math.clamp(h / 8, 1, 2);
		const bs1 = bs + 1;

		// Overall bar container
		bar.clear();
		bar.beginFill(blk, 0.5).lineStyle(bs, blk, 1.0).drawRoundedRect(0, 0, w, h, 3);

		// Temporary maximum HP
		if (tempmax > 0) {
			const pct = max / effectiveMax;
			bar.beginFill(c.tempmax, 1.0)
				.lineStyle(1, blk, 1.0)
				.drawRoundedRect(pct * w, 0, (1 - pct) * w, h, 2);
		}

		// Maximum HP penalty
		else if (tempmax < 0) {
			const pct = effectiveMax / displayMax;
			bar.beginFill(c.negmax, 1.0)
				.lineStyle(1, blk, 1.0)
				.drawRoundedRect(pct * w, 0, (1 - pct) * w, h, 2);
		}

		// Health bar
		bar.beginFill(hpColor, 1.0)
			.lineStyle(bs, blk, 1.0)
			.drawRoundedRect(0, 0, valuePct * w, h, 2);

		// Temporary hit points
		if (temp > 0) {
			bar.beginFill(c.temp, 1.0)
				.lineStyle(0)
				.drawRoundedRect(bs1, bs1, Math.max(0, tempPct * w - 2 * bs1), h - 2 * bs1, 1);
		}

		// Set position
		let posY = number === 0 ? this.h - h : 0;
		bar.position.set(0, posY);
	}
}
