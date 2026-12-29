// Skill-Merkmale, die sich aus dem Wortlaut der Beschreibung nicht automatisch ergeben. Jeder Eintrag ist an der englischen
// Beschreibung in Data Dragon geprüft, das Stichwort steht dabei. Ändert Riot den Text so, dass es fehlt, meldet sich das Bauskript.
// Block: hält einzelne Skills oder Geschosse auf (Spell Shield, Wind Wall).
export const EXTRA = {
  Aatrox: { W: ["CC", "dragged"] }, Alistar: { W: ["CC", "knocking the target back"] }, AurelionSol: { W: ["Mobility", "flies"] }, Caitlyn: { E: ["Mobility", "recoil knocks Caitlyn back"] },
  Cassiopeia: { W: ["CC", "cannot use Movement"] }, Chogath: { Q: ["CC", "popping enemy"], W: ["CC", "Silencing"] }, Corki: { W: ["Mobility", "flies"] }, Draven: { E: ["CC", "knocking them aside"] },
  Fiddlesticks: { E: ["CC", "silencing"] }, Garen: { Q: ["CC", "silencing"] }, Hecarim: { E: ["CC", "knocks the target back"] }, Hwei: { E: ["CC", "crowd control"] }, Jayce: { E: ["CC", "knocks them back"] },
  Kayn: { E: ["Mobility", "through terrain"] }, Lulu: { W: ["CC", "can't attack"] }, Lux: { Q: ["CC", "binds"], W: ["Shield", "protecting"] }, Morgana: { Q: ["CC", "binds"], E: ["Block", "barrier|shield|disabl"] },
  Nocturne: { W: ["Block", "barrier"] }, Riven: { E: ["Mobility", "steps forward"] }, Sejuani: { Q: ["Mobility", "charges forward"] }, Sivir: { E: ["Block", "blocks a single enemy ability"] },
  Taliyah: { W: ["CC", "throws enemies"] }, Thresh: { E: ["CC", "knocking all enemies"] }, Tristana: { W: ["Mobility", "propel"] }, TwistedFate: { W: ["CC", "card"] }, XinZhao: { E: ["Mobility", "charges to an enemy"] },
  Yasuo: { W: ["Block", "blocks all enemy projectiles"] }, Zac: { E: ["Mobility", "launching himself"] }, Smolder: { E: ["Mobility", "fl(y|ies)|terrain"] }, Kindred: { Q: ["Mobility", "tumble|hop|roll"] }, Tryndamere: { E: ["Mobility", "toward|slic"] }, Samira: { W: ["Block", "projectile|missile"] },
};
export function extraTags(id, i, text, tags) {
  const x = EXTRA[id]?.["QWER"[i]];
  if (!x) return tags;
  if (!new RegExp(x[1], "i").test(text)) { console.log("Merkmal prüfen:", id, "QWER"[i], text.slice(0, 160)); return tags; }
  return tags.includes(x[0]) ? tags : [x[0], ...tags];
}
