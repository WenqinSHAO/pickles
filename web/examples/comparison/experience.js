const slider = document.getElementById("reuse");
function render() {
  const reuse = Number(slider.value);
  const cost = 2 + (1 - reuse / 100) * 8;
  document.getElementById("reuse-value").textContent = `${reuse}%`;
  document.getElementById("keep-cost").textContent = `${cost.toFixed(1)} units`;
  document.getElementById("keep-card").classList.toggle("preferred", cost < 8);
  document.getElementById("regenerate-card").classList.toggle("preferred", cost > 8);
  document.getElementById("comparison-result").textContent = cost === 8 ? "The expected costs meet at 25% reuse." : `${cost < 8 ? "Keeping" : "Regenerating"} has the lower expected cost here. What cost or benefit is missing?`;
  Pickles.save({ reuse });
}
slider.addEventListener("input", render);
document.getElementById("reset").addEventListener("click", () => { slider.value = 50; render(); });
Pickles.ready(state => { slider.value = Number.isFinite(state.reuse) ? Math.min(100, Math.max(0, state.reuse)) : 50; render(); });
