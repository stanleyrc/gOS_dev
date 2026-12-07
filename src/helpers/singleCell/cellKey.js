// d3-free: one key per sequenced well across report builds (read-slice read groups vs report cell ids).
/** Cell id without the patient / build tokens ("BWH70_v7e_MR_1_pl1_10d" and "BWH70_MR_1_pl1_10d" -> "mr_1_pl1_10d"). */
export const cellKeyOf = (id) =>
  `${id ?? ""}`
    .replace(/^.*__/, "")
    .split("_")
    .filter((tok, k) => !(k === 0 && /^[A-Za-z]+\d+(T2)?$/.test(tok)) && !/^(v\d[0-9a-z]*|c1\d|bl\d|nt)$/i.test(tok))
    .join("_")
    .toLowerCase();

