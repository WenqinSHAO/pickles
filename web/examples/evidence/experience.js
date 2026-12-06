const boxes = ["engagement", "alternative", "missing"];
const note = document.getElementById("evidence-note");
function save() { Pickles.save({ considered: boxes.filter(id => document.getElementById(id).checked), distinguishingEvidence: note.value }); }
boxes.forEach(id => document.getElementById(id).addEventListener("change", save));
note.addEventListener("input", save);
Pickles.ready(state => {
  boxes.forEach(id => { document.getElementById(id).checked = Array.isArray(state.considered) && state.considered.includes(id); });
  note.value = typeof state.distinguishingEvidence === "string" ? state.distinguishingEvidence.slice(0, 8000) : "";
  save();
});
