// What the browser tests (ui-*.spec.js) share: ways to reach a model's info and the model browsers' cards.

const lookUp = (request, kind, file) => request.get(`/modelforge/model-info?kind=${kind}&file=${encodeURIComponent(file)}`);
const cardTitles = (page) => page.$$eval(".dflb .card", (cards) => cards.map((card) => card.querySelector(".title").innerText + (card.querySelector(".base") ? ` [${card.querySelector(".base").innerText}]` : "")));
// An item of a card's ⋯ menu in the model browsers.
async function cardMenu(page, card, item) {
  await card.locator("button.more").click();
  await page.locator(".df-menu button", { hasText: item }).click();
}

module.exports = { lookUp, cardTitles, cardMenu };
