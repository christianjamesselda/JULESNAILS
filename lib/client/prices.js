export function setupPrices(panel, { services, art, removal }) {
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
    '<p>Owner preview only. These estimates are hidden from customers.</p><footer><output aria-live="polite"></output><button type="button">Reset</button></footer>';
  const controls = [...panel.querySelectorAll("input,select")];
  const prices = [...services, ...art, ...removal];
  function update() {
    let total = 0;

    controls.forEach((el, i) => {
      const count = el.type === "radio" ? Number(el.checked) : Number(el.value);
      if (!count) return;
      const [, price] = prices[i];
      total += price * count;
    });
    const value = "Estimate ₱" + total.toLocaleString("en-PH");
    panel.querySelector("output").value = value;
    panel.querySelector("summary").textContent = total
      ? "Price list - " + value
      : "Price list & calculator (preview)";
  }
  panel.addEventListener("change", update);
  panel.querySelector("button").onclick = () => {
    controls.forEach((el) =>
      el.type === "radio" ? (el.checked = false) : (el.selectedIndex = 0),
    );
    update();
  };
  update();
}
