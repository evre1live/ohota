// Рельеф каждой локации — общий для браузера и сервера: по нему ходят звери (shared/herd.js), на нём стоит мир.
// Модуль локации считает свои поля (до реки, до троп) при первом обращении, так что чужая локация ничего не стоит.
import * as ridge from './ridge.js';
import * as taiga from './taiga.js';

export const LANDS = { ridge, taiga };
/** Рельеф локации по id; неизвестный id — кряж. */
export const landOf = (id) => LANDS[id] || ridge;
