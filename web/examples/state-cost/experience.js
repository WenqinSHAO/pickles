const controls = ["state", "bandwidth", "compute", "wait"];
const $ = id => document.getElementById(id);
const seconds = value => `${value.toFixed(2)} s`;
function render() {
  const input = Object.fromEntries(controls.map(id => [id, Number($(id).value)]));
  const result = StateCost.calculate(input);
  const scale = Math.max(result.restore, result.compute, 0.1);
  $("state-value").textContent = `${result.state.toFixed(1)} GB`;
  $("bandwidth-value").textContent = `${result.bandwidth} Gbit/s`;
  $("compute-value").textContent = seconds(result.compute);
  $("wait-value").textContent = seconds(result.wait);
  $("restore-time").textContent = seconds(result.restore);
  $("compute-time").textContent = seconds(result.compute);
  $("restore-bar").style.width = `${100 * result.restore / scale}%`;
  $("compute-bar").style.width = `${100 * result.compute / scale}%`;
  $("verdict").textContent = Math.abs(result.delta) < .005 ? "The two paths meet here." : result.delta > 0
    ? `Restoring saves ${seconds(result.delta)}.` : `Recomputing saves ${seconds(-result.delta)}.`;
  $("explanation").textContent = `${seconds(result.transfer)} to transfer; ${seconds(Math.min(result.wait, result.transfer))} can fit inside the waiting window.`;
  $("boundary").textContent = `The boundary: restoring becomes faster above ${result.breakEvenBandwidth.toFixed(2)} Gbit/s under these assumptions. Try changing only the waiting window.`;
  Pickles.save(input);
}
controls.forEach(id => $(id).addEventListener("input", render));
$("reset").addEventListener("click", () => { controls.forEach(id => { $(id).value = StateCost.defaults[id]; }); render(); });
Pickles.ready(state => {
  const input = StateCost.normalize(state);
  controls.forEach(id => { $(id).value = input[id]; });
  render();
});
