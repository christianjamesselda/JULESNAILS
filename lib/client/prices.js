const panel = document.querySelector("#estimate");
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
const options = Array.from(
  { length: 11 },
  (_, n) => "<option>" + n + "</option>",
).join("");
function group(title, items, type) {
  return (
    "<h3>" +
    title +
    "</h3>" +
    items
      .map(([name, price]) => {
        const control =
          type === "art"
            ? '<select aria-label="' +
              name +
              ' quantity">' +
              options +
              "</select>"
            : '<input type="radio" name="' + type + '" value="' + name + '">';
        return (
          "<label><span>" + name + "</span>₱" + price + control + "</label>"
        );
      })
      .join("")
  );
}
panel.querySelector("div").innerHTML =
  group("Nails", services, "base") +
  group("Nail art per nail", art, "art") +
  group("Removal", removal, "removal") +
  '<p>Estimate only. Jules confirms your final price.</p><footer><output aria-live="polite"></output><button type="button">Reset</button></footer>';
const controls = [...panel.querySelectorAll("input,select")];
const prices = [...services, ...art, ...removal];
function update() {
  let total = 0;
  const lines = [];
  controls.forEach((el, i) => {
    const count = el.type === "radio" ? Number(el.checked) : Number(el.value);
    if (!count) return;
    const [name, price] = prices[i];
    total += price * count;
    lines.push(name + " x " + count);
  });
  const value = "Estimate ₱" + total.toLocaleString("en-PH");
  panel.querySelector("output").value = value;
  panel.querySelector("summary").textContent = total
    ? "Price list - " + value
    : "Price list & calculator";
  panel.dataset.quote = total ? value + " - " + lines.join(", ") : "";
}
panel.addEventListener("change", update);
panel.querySelector("button").onclick = () => {
  controls.forEach((el) =>
    el.type === "radio" ? (el.checked = false) : (el.selectedIndex = 0),
  );
  update();
};
panel.closest("form").addEventListener("reset", () => queueMicrotask(update));
document.querySelector(".price-link").onclick = () => {
  panel.open = true;
};
window.addEventListener("pageshow", update);
update();
