import { json, requireAdmin } from "../../lib/shared.js";
const services = [
  ["Gel manicure", 300],
  ["Hard gel", 399],
  ["Soft gel", 500],
  ["Hard gel extension", 699],
];
const art = [
  ["Full chrome", 30],
  ["Chrome design", 20],
  ["Ombre", 20],
  ["Cat-eye", 20],
  ["French tip", 20],
  ["Embossed", 20],
  ["Marble", 20],
  ["Blooming gel", 20],
  ["3D design", 20],
  ["Hand-drawn art", 30],
  ["Liner design", 15],
  ["Rhinestone", 5],
  ["Charm", 5],
];
const removal = [
  ["Soft gel removal", 200],
  ["Gel removal", 100],
];

export function onRequestGet({ request, env }) {
  if (!requireAdmin(request, env))
    return json({ error: "Owner sign-in required." }, 401);
  return json({ services, art, removal });
}
