/**
 * Shop scaffold. Shows planned categories as "Coming soon" tiles. When real
 * products are added to PRODUCTS (assets/js/data/programmes.js) they render as
 * product cards. There is no cart or checkout: payments must go through a hosted
 * checkout (e.g. Billplz / ToyyibPay) once approved. Never collect card details here.
 */
import { $, esc } from '../lib/util.js';
import { MERCH_CATEGORIES, PRODUCTS } from '../data/programmes.js';
import { productCard, badge } from '../components/cards.js';

$('#shop-categories').innerHTML = MERCH_CATEGORIES.map((c) => `<div class="category-tile"><h3>${esc(c)}</h3><p class="muted small">Details will be announced at launch.</p>${badge('tba', 'Coming soon')}</div>`).join('');

if (PRODUCTS.length) {
  const box = $('#shop-products');
  box.innerHTML = PRODUCTS.map(productCard).join('');
  box.hidden = false;
}
