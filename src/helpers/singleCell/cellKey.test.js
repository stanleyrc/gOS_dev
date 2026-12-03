import { cellKeyOf } from "./cellKey";

it("matches cell ids across report builds", () => {
  expect(cellKeyOf("BWH70_v7e_MR_1_pl1_10d")).toBe(cellKeyOf("BWH70_MR_1_pl1_10d"));
  expect(cellKeyOf("BWH69_v7d5_c11_MR_2_tube1_pl1_10A")).toBe(cellKeyOf("BWH69_MR_2_tube1_pl1_10A"));
  expect(cellKeyOf("MGH304_v7d4_c11_bl1_MR_1_pl2_10d")).toBe("mr_1_pl2_10d");
  expect(cellKeyOf("MGH303_T2_v7d6__MGH303T2_MR_4_pl5_9e")).toBe("mr_4_pl5_9e");
});
